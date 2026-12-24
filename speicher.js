// FILMREGAL – Speicher
// Liest und speichert alles in der eingebauten Datenbank des Browsers (IndexedDB).
// Die Daten bleiben auf diesem Gerät und werden nirgendwohin geschickt.
// Abschnitte: 1 Daten im Arbeitsspeicher  2 Datenbank öffnen  3 Filme
//             4 Bilder  5 Speicherorte und Kategorien


// ---------- 1 DATEN IM ARBEITSSPEICHER ----------

// Beim Start wird alles einmal geladen. Die Bilder folgen erst, wenn man sie braucht.
let filme = [];
let listen = [];   // Speicherorte und Kategorien: { id, art: "ort" oder "kategorie", name }

const STANDARD_LISTEN = {
  ort: ["Regal 1. Stock", "Regal Wohnzimmer", "Buffalo Archiv", "Seagate Archiv",
        "Seagate Aufnahmen Archiv", "iTunes gekauft", "Amazon gekauft"],
  kategorie: ["Blu-ray gekauft", "DVD gekauft", "DVD gerippt", "Digital gekauft",
              "TV Aufnahme HD", "TV Aufnahme SD", "AVI-Datei"],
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


// ---------- 5 SPEICHERORTE UND KATEGORIEN ----------

async function legeStandardListenAn() {
  let nummer = 1;
  for (const art of ["ort", "kategorie"]) {
    for (const name of STANDARD_LISTEN[art]) await speichereListeneintrag({ id: nummer++, art, name });
  }
}

// Filme merken sich nur die Nummer. Deshalb wirkt Umbenennen sofort überall.
function nameVon(id) {
  return listen.find(eintrag => eintrag.id === id)?.name ?? "";
}

function anzahlVerwendet(id) {
  return filme.filter(film => film.ortId === id || film.kategorieId === id).length;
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
