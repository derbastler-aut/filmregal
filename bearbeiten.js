// FILMREGAL – Bearbeiten
// Abschnitte: 1 Rückfragen und Meldungen  2 Formular öffnen und schließen
//             3 Fotos  4 Speichern  5 Löschen  6 Speicherorte, Kategorien und Genres


// ---------- 1 RÜCKFRAGEN UND MELDUNGEN ----------

// Zeigt eine Rückfrage. Ergebnis: null bei Abbruch, sonst true oder der eingegebene Text.
// eingabe: Vorgabetext für ein Eingabefeld. nein: null = nur ein Knopf.
function frage({ text, ja = "OK", nein = "Abbrechen", eingabe }) {
  const fenster = document.getElementById("rueckfrage");
  const feld = document.getElementById("rueckfrage-eingabe");
  const knopfJa = document.getElementById("rueckfrage-ja");
  const knopfNein = document.getElementById("rueckfrage-nein");

  document.getElementById("rueckfrage-text").textContent = text;
  knopfJa.textContent = ja;
  knopfNein.textContent = nein ?? "";
  knopfNein.hidden = nein === null;
  feld.hidden = eingabe === undefined;
  feld.value = eingabe ?? "";

  return new Promise(erledigt => {
    fenster.returnValue = "";
    fenster.onclose = () => {
      if (fenster.returnValue !== "ja") erledigt(null);
      else erledigt(eingabe === undefined ? true : feld.value.trim());
    };
    fenster.showModal();
    (!feld.hidden ? feld : !knopfNein.hidden ? knopfNein : knopfJa).focus();
  });
}

function hinweis(text) {
  return frage({ text, nein: null });
}

// Kurze Meldung am unteren Rand, auf Wunsch mit einem Knopf wie "Rückgängig"
let meldungUhr;

function melde(text, knopfText, beiKlick) {
  const meldung = document.getElementById("meldung");
  meldung.replaceChildren(element("span", "", text));
  if (knopfText) {
    const knopf = element("button", "", knopfText);
    knopf.type = "button";
    knopf.addEventListener("click", () => { meldung.hidden = true; beiKlick(); });
    meldung.append(knopf);
  }
  meldung.hidden = false;
  clearTimeout(meldungUhr);
  meldungUhr = setTimeout(() => { meldung.hidden = true; }, knopfText ? 8000 : 3000);
}


// ---------- 2 FORMULAR ÖFFNEN UND SCHLIESSEN ----------

const formular = document.getElementById("formular");
let filmInArbeit = null;    // null = neuer Film
let neueFotos = {};         // siehe speichereFilm: Bild, null oder nicht angegeben
let ausDatenbank = {};      // Angaben von TMDB ohne eigenes Feld: Originaltitel, Trailer, Nummer
let etwasGeaendert = false;
let kategorieSelbstGewaehlt = false;   // dann macht die App keinen Vorschlag mehr

function oeffneFormular(film = null) {
  filmInArbeit = film;
  neueFotos = {};
  ausDatenbank = {};
  etwasGeaendert = false;
  kategorieSelbstGewaehlt = false;
  formular.reset();
  zeigeFehler("titel", "");
  zeigeFehler("ort", "");
  zeigeFehler("jahr", "");

  document.getElementById("formular-titel").textContent = film ? "Film bearbeiten" : "Neuer Film";
  if (film) {
    formular.titel.value = film.titel;
    formular.bemerkungen.value = film.bemerkungen;
    formular.jahr.value = film.jahr;
    formular.schauspieler.value = film.schauspieler.join(", ");
    formular.beschreibung.value = film.beschreibung;
  }
  fuelleAuswahl("ort", film?.ortId);
  fuelleAuswahl("kategorie", film?.kategorieId);
  zeigeGenres(film?.genres ?? []);
  for (const seite of ["vorne", "hinten"]) zeigeGespeichertesFoto(seite);

  bereiteSucheVor(film);
  oeffneEbene("formular");
  document.getElementById("formular-inhalt").scrollTop = 0;
  if (!film) (tmdbSchluessel() ? datenbankFeld : formular.titel).focus();
}

async function brichFormularAb() {
  if (etwasGeaendert) {
    const verwerfen = await frage({ text: "Deine Änderungen sind noch nicht gespeichert.", ja: "Verwerfen", nein: "Weiter bearbeiten" });
    if (!verwerfen) return;
  }
  schliesseEbene();
}

// Füllt die Auswahl für Speicherort oder Kategorie. Der letzte Punkt legt einen neuen Eintrag an.
function fuelleAuswahl(art, gewaehlt) {
  const auswahl = formular[art];
  auswahl.replaceChildren(
    new Option("Bitte wählen", ""),
    ...listen.filter(eintrag => eintrag.art === art).map(eintrag => new Option(eintrag.name, eintrag.id)),
    new Option(LISTEN_TEXTE[art].neu, "neu"));
  auswahl.value = gewaehlt ?? "";
  auswahl.dataset.vorher = auswahl.value;
}

async function auswahlGeaendert(art) {
  const auswahl = formular[art];
  const vorher = auswahl.dataset.vorher;
  if (auswahl.value === "neu") {
    const eintrag = await neuerListeneintrag(art);
    fuelleAuswahl(art, eintrag ? eintrag.id : vorher);
  }
  auswahl.dataset.vorher = auswahl.value;

  if (art === "kategorie" && auswahl.value !== vorher) kategorieSelbstGewaehlt = true;
  if (art === "ort" && !filmInArbeit && !kategorieSelbstGewaehlt) {
    fuelleAuswahl("kategorie", ueblicheKategorie(Number(auswahl.value)));
  }
}

// Vorschlag für neue Filme: die Kategorie, die fast alle Filme an diesem Speicherort haben.
// Ergebnis: ihre Nummer oder null, wenn der Ort gemischt ist oder dort erst wenige Filme stehen.
const VORSCHLAG_AB_FILMEN = 5;
const VORSCHLAG_AB_ANTEIL = 0.9;   // 0.9 = 90 Prozent

function ueblicheKategorie(ortId) {
  const amOrt = filme.filter(film => film.ortId === ortId);
  if (amOrt.length < VORSCHLAG_AB_FILMEN) return null;
  const uebliche = eintraegeDerArt("kategorie").find(kategorie =>
    amOrt.filter(film => film.kategorieId === kategorie.id).length >= amOrt.length * VORSCHLAG_AB_ANTEIL);
  return uebliche?.id ?? null;
}

// Alle Einträge einer Art. Genres stehen nach dem Alphabet, der Rest in der Reihenfolge des Anlegens.
function eintraegeDerArt(art) {
  const eintraege = listen.filter(eintrag => eintrag.art === art);
  return art === "genre" ? eintraege.sort((a, b) => a.name.localeCompare(b.name, "de")) : eintraege;
}

// Zeigt die Genres. gewaehlt: Namen, die schon ausgewählt sind.
// Zugeklappt sieht man nur die gewählten, das spart Platz. Aufgeklappt sieht man alle zum Antippen.
function zeigeGenres(gewaehlt, offen = false) {
  // Ein Genre von TMDB, das in der Liste fehlt, erscheint trotzdem und wird beim Speichern ergänzt
  const namen = eintraegeDerArt("genre").map(eintrag => eintrag.name);
  namen.push(...gewaehlt.filter(name => !hatGenre({ genres: namen }, name)));
  const marken = namen.map(name => {
    const marke = element("label", "marke");
    const haken = element("input");
    haken.type = "checkbox";
    haken.value = name;
    haken.checked = hatGenre({ genres: gewaehlt }, name);
    haken.disabled = !offen;
    marke.hidden = !offen && !haken.checked;
    marke.append(haken, element("span", "", name));
    return marke;
  });
  const neu = element("button", "textknopf", LISTEN_TEXTE.genre.neu);
  neu.type = "button";
  neu.hidden = !offen;
  neu.addEventListener("click", async () => {
    const eintrag = await neuerListeneintrag("genre");
    if (!eintrag) return;
    zeigeGenres([...gewaehlteGenres(), eintrag.name], true);
    etwasGeaendert = true;
  });
  const umschalter = element("button", "textknopf", offen ? "Fertig" : gewaehlt.length ? "Ändern" : "Genre wählen");
  umschalter.type = "button";
  umschalter.setAttribute("aria-expanded", offen);
  umschalter.addEventListener("click", () => {
    zeigeGenres(gewaehlteGenres(), !offen);
    document.querySelector("#genre-auswahl [aria-expanded]").focus();
  });
  document.getElementById("genre-auswahl").replaceChildren(...marken, neu, umschalter);
}

function gewaehlteGenres() {
  return [...document.querySelectorAll("#genre-auswahl input:checked")].map(haken => haken.value);
}

// Fehlertext direkt unter dem Feld. Leerer Text entfernt ihn wieder.
function zeigeFehler(feld, text) {
  document.getElementById("fehler-" + feld).textContent = text;
  formular[feld].setAttribute("aria-invalid", text ? "true" : "false");
}


// ---------- 3 FOTOS ----------

const FOTO_GROESSE = 1000;   // längste Seite in Bildpunkten, hält die Sammlung klein

function zeigeFoto(seite, adresse) {
  const platz = document.getElementById("foto-" + seite);
  const bild = platz.querySelector("img");
  bild.hidden = !adresse;
  if (adresse) bild.src = adresse;
  else bild.removeAttribute("src");
  platz.querySelector(".foto-leer").hidden = Boolean(adresse);
  platz.querySelector("button").hidden = !adresse;
}

async function zeigeGespeichertesFoto(seite) {
  const film = filmInArbeit;
  zeigeFoto(seite, "");
  if (!film) return;
  const adresse = await bildAdresse(film, seite);
  // Nur anzeigen, wenn noch derselbe Film offen ist und kein neues Foto gewählt wurde
  if (filmInArbeit === film && neueFotos[seite] === undefined) zeigeFoto(seite, adresse);
}

let fotoInArbeit = Promise.resolve();   // Speichern wartet, bis das letzte Foto fertig ist

async function fotoGewaehlt(seite, datei) {
  if (!datei) return;
  const fotos = neueFotos;               // gehört zu dem Film, der gerade offen ist
  try {
    const bild = await oeffneBild(datei);
    const bereich = await waehleAusschnitt(bild);
    if (!bereich) return;                        // abgebrochen
    fotos[seite] = await schneideZu(bild, bereich);
    if (fotos !== neueFotos) return;             // inzwischen ist ein anderer Film offen
    etwasGeaendert = true;
    zeigeFoto(seite, URL.createObjectURL(fotos[seite]));
  } catch {
    hinweis("Dieses Bild kann die App nicht lesen. Bitte wähle ein anderes, zum Beispiel ein JPG.");
  }
}

function entferneFoto(seite) {
  neueFotos[seite] = null;
  etwasGeaendert = true;
  zeigeFoto(seite, "");
}

async function oeffneBild(datei) {
  const bild = new Image();
  bild.src = URL.createObjectURL(datei);
  await bild.decode();
  return bild;
}

// Zeigt das Foto hinter einem Rahmen im Cover-Format. Man verschiebt es und zoomt mit dem Regler.
// Ergebnis: der gewählte Bereich in Bildpunkten des Fotos oder null bei Abbruch.
function waehleAusschnitt(bild) {
  const fenster = document.getElementById("ausschnitt");
  const rahmen = document.getElementById("ausschnitt-rahmen");
  const regler = document.getElementById("ausschnitt-zoom");
  const anzeige = rahmen.querySelector("img");

  fenster.returnValue = "";
  fenster.showModal();
  const breite = rahmen.clientWidth, hoehe = rahmen.clientHeight;

  // Bei Zoom 1 füllt das Foto den Rahmen gerade aus. Start: genau in der Mitte.
  const grundgroesse = Math.max(breite / bild.naturalWidth, hoehe / bild.naturalHeight);
  let groesse = grundgroesse;
  let x = (breite - bild.naturalWidth * groesse) / 2;
  let y = (hoehe - bild.naturalHeight * groesse) / 2;

  // Zeichnet das Foto neu und verhindert dabei leere Ränder im Rahmen
  function zeichne() {
    x = Math.min(0, Math.max(breite - bild.naturalWidth * groesse, x));
    y = Math.min(0, Math.max(hoehe - bild.naturalHeight * groesse, y));
    anzeige.style.transform = `translate(${x}px, ${y}px) scale(${groesse})`;
  }

  regler.value = 0;
  regler.oninput = () => {
    // Regler ganz links = 0, ganz rechts = 1. Am Anfang zoomt er sehr fein, zum Ende hin gröber:
    // ein Viertel = 1,07-fach, Hälfte = 1,3-fach, ganz rechts = 3-fach
    const zoom = 3 ** (Number(regler.value) ** 2);
    // Die Mitte des Rahmens bleibt beim Zoomen an ihrem Platz
    const neu = grundgroesse * zoom;
    x = breite / 2 - (breite / 2 - x) * neu / groesse;
    y = hoehe / 2 - (hoehe / 2 - y) * neu / groesse;
    groesse = neu;
    zeichne();
  };

  let letzte = null;     // letzte Position des Fingers
  rahmen.onpointerdown = ereignis => {
    rahmen.setPointerCapture(ereignis.pointerId);
    letzte = ereignis;
  };
  rahmen.onpointermove = ereignis => {
    if (!letzte || ereignis.pointerId !== letzte.pointerId) return;
    x += ereignis.clientX - letzte.clientX;
    y += ereignis.clientY - letzte.clientY;
    letzte = ereignis;
    zeichne();
  };
  rahmen.onpointerup = rahmen.onpointercancel = () => { letzte = null; };

  anzeige.src = bild.src;
  zeichne();

  return new Promise(erledigt => {
    fenster.onclose = () => erledigt(fenster.returnValue !== "ja" ? null
      : { x: -x / groesse, y: -y / groesse, breite: breite / groesse, hoehe: hoehe / groesse });
  });
}

// Schneidet den Bereich aus und verkleinert ihn. Das Original auf dem Gerät bleibt unverändert.
async function schneideZu(bild, bereich) {
  const faktor = Math.min(1, FOTO_GROESSE / Math.max(bereich.breite, bereich.hoehe));
  const flaeche = document.createElement("canvas");
  flaeche.width = Math.round(bereich.breite * faktor);
  flaeche.height = Math.round(bereich.hoehe * faktor);
  flaeche.getContext("2d").drawImage(bild,
    bereich.x, bereich.y, bereich.breite, bereich.hoehe, 0, 0, flaeche.width, flaeche.height);
  URL.revokeObjectURL(bild.src);
  // toDataURL rechnet sofort. toBlob ließe sich je nach Browser mehrere Sekunden Zeit.
  return (await fetch(flaeche.toDataURL("image/jpeg", 0.82))).blob();
}


// ---------- 4 SPEICHERN ----------

// Macht aus "Bud Spencer, Terence Hill" eine Liste ohne Leerzeichen und leere Teile
function alsListe(text) {
  return text.split(",").map(teil => teil.trim()).filter(Boolean);
}

// Prüft die Eingaben und zeigt Fehler an. Springt zum ersten fehlerhaften Feld.
function eingabenStimmen() {
  const jahr = formular.jahr.value.trim();
  const fehler = {
    titel: formular.titel.value.trim() ? "" : "Bitte einen Titel eingeben.",
    ort: formular.ort.value ? "" : "Bitte einen Speicherort wählen.",
    jahr: jahr === "" || /^\d{4}$/.test(jahr) ? "" : "Bitte vier Ziffern eingeben, zum Beispiel 1984.",
  };
  for (const feld in fehler) zeigeFehler(feld, fehler[feld]);
  const erstes = Object.keys(fehler).find(feld => fehler[feld]);
  if (erstes) formular[erstes].focus();
  return !erstes;
}

// Sucht einen anderen Film mit gleichem Titel
function schonVorhanden(titel) {
  const gesuchterTitel = vereinfacht(sortiertitel({ titel }));
  return filme.find(film =>
    vereinfacht(sortiertitel(film)) === gesuchterTitel || vereinfacht(film.originaltitel) === vereinfacht(titel));
}

async function speichereFormular() {
  if (!eingabenStimmen()) return;
  const titel = formular.titel.value.trim();

  if (!filmInArbeit) {
    const doppelt = schonVorhanden(titel);
    if (doppelt) {
      const ort = nameVon(doppelt.ortId) || "ohne Speicherort";
      const trotzdem = await frage({ text: `Schon vorhanden: ${doppelt.titel} (${ort}). Trotzdem hinzufügen?`, ja: "Hinzufügen" });
      if (!trotzdem) return;
    }
  }

  const film = {
    originaltitel: "", trailer: "",               // nur bei neuen Filmen leer
    ...(filmInArbeit ?? { id: neueNummer() }),    // sonst bleiben alle übrigen Angaben erhalten
    ...ausDatenbank,
    titel,
    ortId: Number(formular.ort.value),
    kategorieId: formular.kategorie.value ? Number(formular.kategorie.value) : null,
    bemerkungen: formular.bemerkungen.value.trim(),
    jahr: formular.jahr.value.trim(),
    genres: gewaehlteGenres(),
    schauspieler: alsListe(formular.schauspieler.value),
    beschreibung: formular.beschreibung.value.trim(),
  };

  const knopf = document.getElementById("knopf-speichern");
  knopf.disabled = true;
  try {
    await fotoInArbeit;
    const gespeichert = await speichereFilm(film, neueFotos);
    for (const eintrag of fehlendeGenres([film], listen)) await speichereListeneintrag(eintrag);
    zaehleAenderung();
    schliesseEbene();
    aktualisiere();
    if (filmInArbeit) fuelleDetails(gespeichert);
    else zeigeDetails(gespeichert);
    melde("Gespeichert");
  } catch (fehler) {
    console.error(fehler);
    hinweis("Speichern hat nicht geklappt. Deine Eingaben sind noch da, bitte versuche es noch einmal.");
  } finally {
    knopf.disabled = false;
  }
}


// ---------- 5 LÖSCHEN ----------

async function loescheMitRueckfrage(film) {
  const ort = nameVon(film.ortId) || "ohne Speicherort";
  if (!await frage({ text: `${film.titel} (${ort}) wirklich löschen?`, ja: "Löschen" })) return;

  try {
    const fotos = await loescheFilm(film);
    zaehleAenderung();
    schliesseEbene();
    aktualisiere();
    melde(film.titel + " gelöscht", "Rückgängig", async () => {
      await speichereFilm(film, fotos);
      zaehleAenderung();
      aktualisiere();
      melde(film.titel + " ist wieder da");
    });
  } catch (fehler) {
    console.error(fehler);
    hinweis("Löschen hat nicht geklappt. Der Film ist noch da.");
  }
}


// ---------- 6 SPEICHERORTE, KATEGORIEN UND GENRES ----------

const LISTEN_TEXTE = {
  ort:       { titel: "Speicherorte", neu: "+ Neuer Speicherort", frage: "Name des neuen Speicherorts" },
  kategorie: { titel: "Kategorien",   neu: "+ Neue Kategorie",    frage: "Name der neuen Kategorie" },
  genre:     { titel: "Genres",       neu: "+ Neues Genre",       frage: "Name des neuen Genres" },
  merkliste: { titel: "Merklisten",   neu: "+ Neue Merkliste",    frage: "Name der neuen Merkliste" },
};

function gleicherName(art, name) {
  return listen.find(eintrag => eintrag.art === art && vereinfacht(eintrag.name) === vereinfacht(name));
}

// Fragt nach einem Namen und legt den Eintrag an. Ergebnis: der Eintrag oder null.
async function neuerListeneintrag(art) {
  const name = await frage({ text: LISTEN_TEXTE[art].frage, ja: "Anlegen", eingabe: "" });
  if (!name) return null;
  const vorhanden = gleicherName(art, name);
  if (vorhanden) return vorhanden;
  const eintrag = { id: neueNummer(), art, name };
  await speichereListeneintrag(eintrag);
  zaehleAenderung();
  return eintrag;
}

async function benenneUm(eintrag) {
  const name = await frage({ text: `„${eintrag.name}“ umbenennen in`, ja: "Umbenennen", eingabe: eintrag.name });
  if (!name || name === eintrag.name) return;
  const vorhanden = gleicherName(eintrag.art, name);
  if (vorhanden && vorhanden.id !== eintrag.id) {
    await hinweis(`„${vorhanden.name}“ gibt es schon.`);
    return;
  }
  if (eintrag.art === "genre") await benenneGenreUm(eintrag, name);
  else await speichereListeneintrag({ ...eintrag, name });
  zaehleAenderung();
  zeigeListen();
  aktualisiere();
}

async function entferneListeneintrag(eintrag) {
  const anzahl = anzahlVerwendet(eintrag);
  if (eintrag.art === "merkliste") {
    await entferneMerkliste(eintrag, anzahl);
    return;
  }
  if (anzahl > 0) {
    await hinweis(`„${eintrag.name}“ wird noch von ${anzahl === 1 ? "einem Film" : anzahl + " Filmen"} verwendet und kann deshalb nicht gelöscht werden.`);
    return;
  }
  if (!await frage({ text: `„${eintrag.name}“ wirklich löschen?`, ja: "Löschen" })) return;
  await loescheListeneintrag(eintrag.id);
  zaehleAenderung();
  zeigeListen();
}

// Eine Merkliste darf man auch löschen, wenn noch Filme darauf stehen. Die Filme bleiben erhalten.
async function entferneMerkliste(eintrag, anzahl) {
  const zusatz = anzahl === 0 ? "" : anzahl === 1 ? " Der Film darauf bleibt in der Sammlung."
    : ` Die ${anzahl} Filme darauf bleiben in der Sammlung.`;
  if (!await frage({ text: `Merkliste „${eintrag.name}“ wirklich löschen?${zusatz}`, ja: "Löschen" })) return;
  await loescheMerkliste(eintrag);
  zaehleAenderung();
  zeigeListen();
  aktualisiere();
}

// Baut die Seite hinter dem Regler-Symbol auf: Sicherung, Liste für Excel, Filmdatenbank,
// Merklisten, Speicherorte, Kategorien, Genres
function zeigeListen() {
  const inhalt = document.getElementById("listen-inhalt");
  inhalt.replaceChildren(sicherungsAbschnitt(), excelAbschnitt(), datenbankAbschnitt());

  for (const art of ["merkliste", "ort", "kategorie", "genre"]) {
    const abschnitt = element("section", "listen-abschnitt");
    abschnitt.append(element("h3", "", LISTEN_TEXTE[art].titel));
    for (const eintrag of eintraegeDerArt(art)) {
      const zeile = element("div", "listen-zeile");
      const text = element("div", "listen-text");
      text.append(element("strong", "", eintrag.name), element("span", "", anzahlText(anzahlVerwendet(eintrag))));
      zeile.append(text,
        symbolKnopf("stift", eintrag.name + " umbenennen", () => benenneUm(eintrag)),
        symbolKnopf("korb", eintrag.name + " löschen", () => entferneListeneintrag(eintrag)));
      abschnitt.append(zeile);
    }
    const neu = element("button", "textknopf", LISTEN_TEXTE[art].neu);
    neu.addEventListener("click", async () => { if (await neuerListeneintrag(art)) zeigeListen(); });
    abschnitt.append(neu);
    inhalt.append(abschnitt);
  }

  inhalt.append(element("p", "listen-hinweis", "Filmregal Version " + APP_VERSION));
}

function symbolKnopf(name, beschreibung, beiKlick) {
  const knopf = element("button", "symbolknopf");
  knopf.type = "button";
  knopf.setAttribute("aria-label", beschreibung);
  knopf.append(symbol(name));
  knopf.addEventListener("click", beiKlick);
  return knopf;
}
