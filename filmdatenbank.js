// FILMREGAL – Filmdatenbank
// Sucht Filme und Serien bei TMDB (themoviedb.org) und trägt den gewählten Treffer ins Formular ein.
// An TMDB gehen nur der Suchtext und der Schlüssel, nie etwas aus der eigenen Sammlung.
// Abschnitte: 1 Schlüssel  2 Anfragen  3 Suchen  4 Treffer übernehmen
//             5 Anzeige auf der Seite "Listen"


// ---------- 1 SCHLÜSSEL ----------

// Der Schlüssel liegt nur auf diesem Gerät. Er steht weder im Code noch in der Sicherung.
function tmdbSchluessel() {
  return localStorage.getItem("filmregal-tmdb") ?? "";
}

async function frageNachSchluessel() {
  const eingabe = await frage({ text: "Schlüssel von TMDB einfügen", ja: "Prüfen", eingabe: "" });
  const schluessel = eingabe?.replace(/\s/g, "");
  if (!schluessel) return;
  try {
    await frageTmdb("/configuration", {}, schluessel);   // nur zum Ausprobieren
  } catch (fehler) {
    await hinweis(fehler.message + " Der Schlüssel wurde nicht gespeichert.");
    return;
  }
  localStorage.setItem("filmregal-tmdb", schluessel);
  zeigeListen();
  melde("Der Schlüssel funktioniert");
}


// ---------- 2 ANFRAGEN ----------

// Fragt TMDB und liefert die Antwort. Bei Problemen kommt ein Fehler mit verständlichem Text.
async function frageTmdb(pfad, angaben = {}, schluessel = tmdbSchluessel()) {
  const adresse = new URL("https://api.themoviedb.org/3" + pfad);
  for (const name in angaben) adresse.searchParams.set(name, angaben[name]);

  // TMDB vergibt zwei Schlüssel. Der kurze gehört in die Adresse, der lange in den Kopf der Anfrage.
  const kopf = {};
  if (schluessel.length <= 40) adresse.searchParams.set("api_key", schluessel);
  else kopf.Authorization = "Bearer " + schluessel;

  let antwort;
  try {
    antwort = await fetch(adresse, { headers: kopf, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("Die Filmdatenbank ist nicht erreichbar. Bist du mit dem Internet verbunden?");
  }
  if (antwort.status === 401) throw new Error("TMDB nimmt den Schlüssel nicht an.");
  if (!antwort.ok) throw new Error("Die Filmdatenbank antwortet gerade nicht richtig. Versuch es später noch einmal.");
  return antwort.json();
}

// groesse: "w154" für die Trefferliste, "w500" für das Cover
function tmdbBild(pfad, groesse) {
  return "https://image.tmdb.org/t/p/" + groesse + pfad;
}


// ---------- 3 SUCHEN ----------

const datenbankFeld = document.getElementById("datenbank-feld");
const datenbankHinweis = document.getElementById("datenbank-hinweis");
const datenbankTreffer = document.getElementById("datenbank-treffer");

// Zählt jede Suche und jedes Öffnen des Formulars mit. So erkennt die App Antworten,
// die zu spät kommen und nicht mehr zum offenen Formular gehören.
let suchNummer = 0;

// Setzt die Suche zurück, wenn sich das Formular öffnet
function bereiteSucheVor(film) {
  suchNummer++;
  const bereit = tmdbSchluessel() !== "";
  document.getElementById("datenbank-zeile").hidden = !bereit;
  datenbankFeld.value = film?.titel ?? "";
  datenbankTreffer.replaceChildren();
  datenbankHinweis.textContent = bereit ? ""
    : "Für die Filmsuche fehlt noch der TMDB-Schlüssel. Du trägst ihn auf der Seite hinter dem Regler-Symbol ein.";
}

async function sucheInDatenbank() {
  const text = datenbankFeld.value.trim();
  if (!text) return;
  const nummer = ++suchNummer;
  datenbankFeld.blur();                         // schließt die Tastatur
  datenbankTreffer.replaceChildren();
  datenbankHinweis.textContent = "Suche läuft …";

  try {
    const antwort = await frageTmdb("/search/multi", { query: text, language: "de-DE", include_adult: "false" });
    if (nummer !== suchNummer) return;
    const treffer = antwort.results.filter(t => t.media_type === "movie" || t.media_type === "tv");
    datenbankHinweis.textContent = treffer.length ? "" : "Nichts gefunden. Versuch es mit dem Originaltitel.";
    datenbankTreffer.replaceChildren(...treffer.map(trefferZeile));
    if (!filmInArbeit) datenbankTreffer.append(vonHandKnopf(text));
  } catch (fehler) {
    if (nummer === suchNummer) datenbankHinweis.textContent = fehler.message;
  }
}

function trefferZeile(treffer) {
  const titel = treffer.title ?? treffer.name;
  const original = treffer.original_title ?? treffer.original_name;
  const jahr = (treffer.release_date ?? treffer.first_air_date ?? "").slice(0, 4);

  const knopf = element("button", "zeile");
  knopf.type = "button";
  const text = element("span", "zeile-text");
  text.append(
    element("span", "zeile-titel", titel),
    element("span", "zeile-info", [jahr, treffer.media_type === "tv" ? "Serie" : "Film"].filter(Boolean).join(" · ")));
  if (original && original !== titel) text.append(element("span", "zeile-info", "Original: " + original));

  let bild = element("div", "cover cover-ersatz", titel);
  if (treffer.poster_path) {
    bild = element("img", "cover");
    bild.alt = "";
    bild.loading = "lazy";
    bild.src = tmdbBild(treffer.poster_path, "w154");
  }
  knopf.append(bild, text);
  knopf.addEventListener("click", () => uebernimmTreffer(treffer));
  return knopf;
}

// Letzter Punkt der Trefferliste: der getippte Titel wandert ins Formular
function vonHandKnopf(titel) {
  const knopf = element("button", "textknopf", "Nicht dabei? Von Hand eintragen");
  knopf.type = "button";
  knopf.addEventListener("click", () => {
    datenbankTreffer.replaceChildren();
    datenbankHinweis.textContent = "";
    formular.titel.value = titel;
    etwasGeaendert = true;
    formular.titel.focus();
  });
  return knopf;
}


// ---------- 4 TREFFER ÜBERNEHMEN ----------

const HOECHSTENS_SCHAUSPIELER = 15;

// Die Genre-Nummern von TMDB und unsere Namen dafür. Was hier fehlt, wird weggelassen.
const TMDB_GENRES = {
  12: ["Abenteuer"], 14: ["Fantasy"], 16: ["Animation"], 18: ["Drama"], 27: ["Horror"], 28: ["Action"],
  35: ["Komödie"], 36: ["Historie"], 37: ["Western"], 53: ["Thriller"], 80: ["Krimi"], 99: ["Dokumentation"],
  878: ["Science-Fiction"], 9648: ["Mystery"], 10402: ["Musik"], 10749: ["Romantik"], 10751: ["Familie"], 10752: ["Krieg"],
  // Nur bei Serien:
  10759: ["Action", "Abenteuer"], 10762: ["Familie"], 10765: ["Science-Fiction", "Fantasy"], 10768: ["Krieg"],
};

// Holt alle Angaben auf Deutsch. Fehlt Beschreibung oder Trailer, hilft die englische Fassung aus.
async function holeAngaben({ media_type: art, id }) {
  const besetzung = art === "tv" ? "aggregate_credits" : "credits";
  const deutsch = await frageTmdb(`/${art}/${id}`, { language: "de-DE", append_to_response: besetzung + ",videos" });
  let beschreibung = deutsch.overview ?? "";
  let trailer = findeTrailer(deutsch);
  if (!beschreibung || !trailer) {
    const englisch = await frageTmdb(`/${art}/${id}`, { language: "en-US", append_to_response: "videos" });
    beschreibung ||= englisch.overview ?? "";
    trailer ||= findeTrailer(englisch);
  }
  return {
    titel: deutsch.title ?? deutsch.name,
    originaltitel: deutsch.original_title ?? deutsch.original_name ?? "",
    jahr: (deutsch.release_date ?? deutsch.first_air_date ?? "").slice(0, 4),
    genres: [...new Set((deutsch.genres ?? []).flatMap(genre => TMDB_GENRES[genre.id] ?? []))],
    schauspieler: [...(deutsch[besetzung]?.cast ?? [])].sort((a, b) => a.order - b.order)
      .slice(0, HOECHSTENS_SCHAUSPIELER).map(person => person.name),
    beschreibung, trailer,
    tmdb: art + "-" + id,
    cover: deutsch.poster_path ?? "",
  };
}

function findeTrailer(angaben) {
  const trailer = (angaben.videos?.results ?? []).filter(v => v.site === "YouTube" && v.type === "Trailer");
  return (trailer.find(v => v.official) ?? trailer[0])?.key ?? "";
}

// Trägt den Treffer ins Formular ein. Gespeichert wird erst, wenn man auf "Speichern" tippt.
// Leere Angaben überschreiben nichts. Speicherort, Kategorie und Bemerkungen bleiben immer unberührt.
async function uebernimmTreffer(treffer) {
  const nummer = ++suchNummer;
  datenbankTreffer.replaceChildren();
  datenbankHinweis.textContent = "Angaben werden geholt …";

  let angaben;
  try {
    angaben = await holeAngaben(treffer);
  } catch (fehler) {
    if (nummer === suchNummer) datenbankHinweis.textContent = fehler.message;
    return;
  }
  if (nummer !== suchNummer) return;            // das Formular ist inzwischen geschlossen

  // Beim Bearbeiten bleibt der eigene Titel stehen, z. B. "Star Wars 2 - Das Imperium schlägt zurück"
  if (!filmInArbeit) formular.titel.value = angaben.titel;
  // Zweiter Versuch bei einem neuen Film: dann auch leeren, damit nichts vom falschen Treffer übrig bleibt
  const auchLeeren = !filmInArbeit && Boolean(ausDatenbank.tmdb);
  if (angaben.jahr || auchLeeren) formular.jahr.value = angaben.jahr;
  if (angaben.beschreibung || auchLeeren) formular.beschreibung.value = angaben.beschreibung;
  if (angaben.schauspieler.length || auchLeeren) formular.schauspieler.value = angaben.schauspieler.join(", ");
  if (angaben.genres.length || auchLeeren) zeigeGenres(angaben.genres);

  // Diese Angaben haben kein eigenes Feld, speichereFormular nimmt sie mit
  ausDatenbank = { originaltitel: angaben.originaltitel, tmdb: angaben.tmdb };
  if (angaben.trailer) ausDatenbank.trailer = angaben.trailer;

  etwasGeaendert = true;
  zeigeFehler("titel", "");
  zeigeFehler("jahr", "");
  datenbankHinweis.textContent = `„${angaben.titel}“ ist eingetragen. Prüfe die Angaben und tippe dann auf „Speichern“.`;
  fotoInArbeit = Promise.all([fotoInArbeit, holeCover(angaben.cover)]);
}

let coverAusDatenbank = null;   // das zuletzt von TMDB geholte Cover

// Lädt das Cover auf das Gerät, damit es auch ohne Internet sichtbar ist.
// Ein eigenes Foto wird nie ersetzt, ein Cover von TMDB schon.
async function holeCover(pfad) {
  const fotos = neueFotos;
  const eigenes = fotos.vorne ? fotos.vorne !== coverAusDatenbank
    : fotos.vorne === undefined && filmInArbeit?.fotoVorne;
  if (eigenes) return;

  // Ein Cover vom vorigen Treffer passt nicht mehr
  if (fotos.vorne) {
    delete fotos.vorne;
    zeigeFoto("vorne", "");
  }
  if (!pfad) return;

  try {
    const antwort = await fetch(tmdbBild(pfad, "w500"), { signal: AbortSignal.timeout(20000) });
    const bild = await antwort.blob();
    if (!antwort.ok || !bild.type.startsWith("image/")) throw new Error("kein Bild");
    if (fotos !== neueFotos || fotos.vorne) return;     // anderer Film offen oder inzwischen selbst fotografiert
    coverAusDatenbank = fotos.vorne = bild;
    zeigeFoto("vorne", URL.createObjectURL(bild));
  } catch (fehler) {
    console.error(fehler);
    if (fotos === neueFotos) melde("Das Cover ließ sich nicht laden");
  }
}


// ---------- 5 ANZEIGE AUF DER SEITE "LISTEN" ----------

function datenbankAbschnitt() {
  const abschnitt = element("section", "listen-abschnitt");
  const vorhanden = tmdbSchluessel() !== "";
  const knopf = element("button", "textknopf", vorhanden ? "Schlüssel ersetzen" : "Schlüssel eintragen");
  knopf.addEventListener("click", frageNachSchluessel);

  // TMDB verlangt das Logo und genau diesen englischen Satz
  const logo = element("img", "tmdb-logo");
  logo.alt = "TMDB";
  logo.src = "https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg";

  abschnitt.append(
    element("h3", "", "Filmdatenbank"),
    element("p", "listen-hinweis", vorhanden ? "Der Schlüssel ist eingetragen." : "Für die Filmsuche brauchst du einen kostenlosen Schlüssel von TMDB."),
    knopf, logo,
    element("p", "listen-hinweis", "This product uses the TMDB API but is not endorsed or certified by TMDB."));
  return abschnitt;
}
