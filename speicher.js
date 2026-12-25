// FILMREGAL – Speicher
// Liest und speichert alles in der eingebauten Datenbank des Browsers (IndexedDB).
// Die Daten bleiben auf diesem Gerät und werden nirgendwohin geschickt.
// Abschnitte: 1 Daten im Arbeitsspeicher  2 Datenbank öffnen  3 Filme
//             4 Bilder  5 Speicherorte, Kategorien und Genres  6 Merklisten


// ---------- 1 DATEN IM ARBEITSSPEICHER ----------

// Beim Start wird alles einmal geladen. Die Bilder folgen erst, wenn man sie braucht.
let filme = [];
let listen = [];   // Alle Listeneinträge: { id, art: "ort", "kategorie", "genre" oder "merkliste", name }

const STANDARD_LISTEN = {
  ort: ["Regal 1. Stock", "Regal Wohnzimmer", "Buffalo Archiv", "Seagate Archiv",
        "Seagate Aufnahmen Archiv", "iTunes gekauft", "Amazon gekauft"],
  kategorie: ["Blu-ray gekauft", "DVD gekauft", "DVD gerippt", "Digital gekauft",
              "TV Aufnahme HD", "TV Aufnahme SD", "AVI-Datei"],
  genre: ["Abenteuer", "Action", "Animation", "Dokumentation", "Drama", "Familie", "Fantasy",
          "Historie", "Horror", "Komödie", "Krieg", "Krimi", "Musik", "Mystery", "Romantik",
          "Science-Fiction", "Thriller", "Western"],
  merkliste: ["Filmabend", "Nachsehen"],
};


// ---------- 2 DATENBANK ÖFFNEN ----------

let datenbank;

// Wartet auf die Antwort einer Datenbank-Anfrage
function antwort(anfrage) {
  return new Promise((erfolg, fehler) => {
    anfrage.onsuccess = () => erfolg(anfrage.result);
    anfrage.onerror = () => fehler(anfrage.error);
  });
}

// Wartet, bis ein Speichervorgang vollständig abgeschlossen ist
function abgeschlossen(vorgang) {
  return new Promise((erfolg, fehler) => {
    vorgang.oncomplete = () => erfolg();
    vorgang.onerror = () => fehler(vorgang.error);
    vorgang.onabort = () => fehler(vorgang.error);
  });
}

// Öffnet die Datenbank und lädt alles. Beim allerersten Start entstehen die Standard-Listen.
async function starteSpeicher() {
  const anfrage = indexedDB.open("filmregal", 1);
  anfrage.onupgradeneeded = () => {
    anfrage.result.createObjectStore("filme", { keyPath: "id" });
    anfrage.result.createObjectStore("bilder");   // Schlüssel z. B. "12-vorne"
    anfrage.result.createObjectStore("listen", { keyPath: "id" });
  };
  datenbank = await antwort(anfrage);

  const vorgang = datenbank.transaction(["filme", "listen"]);
  [filme, listen] = await Promise.all([
    antwort(vorgang.objectStore("filme").getAll()),
    antwort(vorgang.objectStore("listen").getAll()),
  ]);

  if (listen.length === 0) await legeStandardListenAn();
  for (const eintrag of fehlendeGenres(filme, listen)) await speichereListeneintrag(eintrag);
  await legeMerklistenEinmalAn();

  // Bittet das Gerät, die Daten nicht von sich aus zu löschen, wenn der Speicher knapp wird
  navigator.storage?.persist?.();
}

// Ersetzt die ganze Sammlung, z. B. durch eine Sicherung. bilder: Paare aus Schlüssel und Bild.
// Alles läuft in EINEM Vorgang: Geht etwas schief, bleibt der alte Stand vollständig erhalten.
async function ersetzeAlles(neueFilme, neueListen, bilder) {
  const vorgang = datenbank.transaction(["filme", "bilder", "listen"], "readwrite");
  for (const bereich of ["filme", "bilder", "listen"]) vorgang.objectStore(bereich).clear();
  for (const film of neueFilme) vorgang.objectStore("filme").put(film);
  for (const eintrag of neueListen) vorgang.objectStore("listen").put(eintrag);
  for (const [schluessel, bild] of bilder) vorgang.objectStore("bilder").put(bild, schluessel);
  await abgeschlossen(vorgang);
  for (const schluessel of [...bildAdressen.keys()]) vergissBild(schluessel);
  filme = neueFilme;
  listen = neueListen;
}

// Eindeutige Nummer für neue Einträge (die aktuelle Zeit in Millisekunden)
function neueNummer() {
  return Date.now();
}


// ---------- 3 FILME ----------

// Speichert einen neuen oder geänderten Film.
// fotos.vorne und fotos.hinten: ein Bild = neu, null = entfernen, nicht angegeben = unverändert
async function speichereFilm(film, fotos = {}) {
  const gespeichert = { ...film };
  if (fotos.vorne !== undefined) gespeichert.fotoVorne = Boolean(fotos.vorne);
  if (fotos.hinten !== undefined) gespeichert.fotoHinten = Boolean(fotos.hinten);

  const vorgang = datenbank.transaction(["filme", "bilder"], "readwrite");
  vorgang.objectStore("filme").put(gespeichert);
  for (const seite of ["vorne", "hinten"]) {
    const schluessel = film.id + "-" + seite;
    if (fotos[seite]) vorgang.objectStore("bilder").put(fotos[seite], schluessel);
    if (fotos[seite] === null) vorgang.objectStore("bilder").delete(schluessel);
  }
  await abgeschlossen(vorgang);

  for (const seite of ["vorne", "hinten"]) {
    if (fotos[seite] !== undefined) vergissBild(film.id + "-" + seite);
  }
  filme = [...filme.filter(anderer => anderer.id !== film.id), gespeichert];
  return gespeichert;
}

// Löscht einen Film. Gibt seine Fotos zurück, damit "Rückgängig" sie wiederherstellen kann.
async function loescheFilm(film) {
  const fotos = {
    vorne: await leseBild(film.id + "-vorne"),
    hinten: await leseBild(film.id + "-hinten"),
  };
  const vorgang = datenbank.transaction(["filme", "bilder"], "readwrite");
  vorgang.objectStore("filme").delete(film.id);
  vorgang.objectStore("bilder").delete(film.id + "-vorne");
  vorgang.objectStore("bilder").delete(film.id + "-hinten");
  await abgeschlossen(vorgang);

  vergissBild(film.id + "-vorne");
  vergissBild(film.id + "-hinten");
  filme = filme.filter(anderer => anderer.id !== film.id);
  return fotos;
}


// ---------- 4 BILDER ----------

const bildAdressen = new Map();   // merkt sich schon geladene Bilder

async function leseBild(schluessel) {
  const bild = await antwort(datenbank.transaction("bilder").objectStore("bilder").get(schluessel));
  return bild ?? null;
}

// Alle Bilder als Paare aus Schlüssel und Bild, für die Sicherung
async function leseAlleBilder() {
  const bereich = datenbank.transaction("bilder").objectStore("bilder");
  const [schluessel, bilder] = await Promise.all([antwort(bereich.getAllKeys()), antwort(bereich.getAll())]);
  return schluessel.map((name, stelle) => [name, bilder[stelle]]);
}

// Liefert eine Adresse, die ein <img> anzeigen kann. seite ist "vorne" oder "hinten".
async function bildAdresse(film, seite) {
  const schluessel = film.id + "-" + seite;
  if (!bildAdressen.has(schluessel)) {
    const bild = await leseBild(schluessel);
    if (!bild) return "";
    if (!bildAdressen.has(schluessel)) bildAdressen.set(schluessel, URL.createObjectURL(bild));
  }
  return bildAdressen.get(schluessel);
}

function vergissBild(schluessel) {
  if (bildAdressen.has(schluessel)) URL.revokeObjectURL(bildAdressen.get(schluessel));
  bildAdressen.delete(schluessel);
}


// ---------- 5 SPEICHERORTE, KATEGORIEN UND GENRES ----------

async function legeStandardListenAn() {
  let nummer = 1;
  for (const art of ["ort", "kategorie"]) {
    for (const name of STANDARD_LISTEN[art]) await speichereListeneintrag({ id: nummer++, art, name });
  }
}

// Findet heraus, welche Genres in der Liste noch fehlen. Gibt es noch gar keine
// (erster Start oder alte Sicherung), sind das die Standard-Genres.
// Dazu kommt jedes Genre, das ein Film hat, das aber nicht in der Liste steht.
function fehlendeGenres(alleFilme, alleListen) {
  const vorhandene = alleListen.filter(eintrag => eintrag.art === "genre").map(eintrag => eintrag.name);
  const namen = [...(vorhandene.length ? [] : STANDARD_LISTEN.genre), ...alleFilme.flatMap(film => film.genres)];
  const bekannt = new Set(vorhandene.map(vereinfacht));
  const fehlende = [];
  for (const name of namen) {
    if (bekannt.has(vereinfacht(name))) continue;
    bekannt.add(vereinfacht(name));
    fehlende.push({ id: neueNummer() + fehlende.length, art: "genre", name });
  }
  return fehlende;
}

// Bei Speicherort und Kategorie merken sich Filme nur die Nummer. Umbenennen wirkt daher sofort überall.
function nameVon(id) {
  return listen.find(eintrag => eintrag.id === id)?.name ?? "";
}

// Bei Genres merken sich Filme den Namen selbst
function hatGenre(film, name) {
  return film.genres.some(genre => vereinfacht(genre) === vereinfacht(name));
}

function anzahlVerwendet({ id, art, name }) {
  if (art === "genre") return filme.filter(film => hatGenre(film, name)).length;
  if (art === "merkliste") return filme.filter(film => istGemerkt(film, id)).length;
  return filme.filter(film => film.ortId === id || film.kategorieId === id).length;
}

// Ändert den Namen in der Liste und in allen Filmen, in EINEM Vorgang
async function benenneGenreUm(eintrag, neuerName) {
  const geaendert = filme.filter(film => hatGenre(film, eintrag.name)).map(film => ({
    ...film,
    genres: film.genres.map(genre => vereinfacht(genre) === vereinfacht(eintrag.name) ? neuerName : genre),
  }));
  const vorgang = datenbank.transaction(["filme", "listen"], "readwrite");
  vorgang.objectStore("listen").put({ ...eintrag, name: neuerName });
  for (const film of geaendert) vorgang.objectStore("filme").put(film);
  await abgeschlossen(vorgang);
  listen = listen.map(anderer => anderer.id === eintrag.id ? { ...eintrag, name: neuerName } : anderer);
  filme = filme.map(film => geaendert.find(neu => neu.id === film.id) ?? film);
}

async function speichereListeneintrag(eintrag) {
  const vorgang = datenbank.transaction("listen", "readwrite");
  vorgang.objectStore("listen").put(eintrag);
  await abgeschlossen(vorgang);
  const stelle = listen.findIndex(anderer => anderer.id === eintrag.id);
  if (stelle >= 0) listen[stelle] = eintrag;
  else listen.push(eintrag);
}

async function loescheListeneintrag(id) {
  const vorgang = datenbank.transaction("listen", "readwrite");
  vorgang.objectStore("listen").delete(id);
  await abgeschlossen(vorgang);
  listen = listen.filter(eintrag => eintrag.id !== id);
}


// ---------- 6 MERKLISTEN ----------

// Ein Film merkt sich in "merklisten" die Nummern seiner Merklisten, z. B. [1798217000001].
// Die Angabe entsteht erst beim ersten Merken. Fehlt sie, steht der Film auf keiner Liste.
function istGemerkt(film, id) {
  return (film.merklisten ?? []).includes(id);
}

// Die Merklisten für den Anfang. Gibt es schon welche, ist das Ergebnis leer.
function startMerklisten(alleListen) {
  if (alleListen.some(eintrag => eintrag.art === "merkliste")) return [];
  const freieNummer = Math.max(neueNummer(), ...alleListen.map(eintrag => eintrag.id)) + 1;
  return STANDARD_LISTEN.merkliste.map((name, stelle) => ({ id: freieNummer + stelle, art: "merkliste", name }));
}

// Legt sie nur ein einziges Mal an. Sonst kämen gelöschte Merklisten beim nächsten Start zurück.
async function legeMerklistenEinmalAn() {
  if (localStorage.getItem("filmregal-merklisten") === "angelegt") return;
  for (const eintrag of startMerklisten(listen)) await speichereListeneintrag(eintrag);
  localStorage.setItem("filmregal-merklisten", "angelegt");
}

// Löscht die Merkliste und nimmt alle Filme herunter, in EINEM Vorgang. Die Filme selbst bleiben.
async function loescheMerkliste({ id }) {
  const geaendert = filme.filter(film => istGemerkt(film, id))
    .map(film => ({ ...film, merklisten: film.merklisten.filter(nummer => nummer !== id) }));
  const vorgang = datenbank.transaction(["filme", "listen"], "readwrite");
  vorgang.objectStore("listen").delete(id);
  for (const film of geaendert) vorgang.objectStore("filme").put(film);
  await abgeschlossen(vorgang);
  listen = listen.filter(eintrag => eintrag.id !== id);
  filme = filme.map(film => geaendert.find(neu => neu.id === film.id) ?? film);
}
