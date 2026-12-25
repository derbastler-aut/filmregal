// FILMREGAL – Ansichten
// Abschnitte: 1 Hilfen  2 Sortieren  3 Suchen  4 Liste und Kacheln
//             5 Buchstabenleiste  6 Seiten öffnen und schließen  7 Details  8 Geprüft
//             9 Merklisten  10 Knöpfe über der Sammlung


// ---------- 1 HILFEN ----------

// Erzeugt ein Seitenelement, z. B. element("p", "zeile-info", "Text")
function element(art, klasse, text) {
  const neu = document.createElement(art);
  if (klasse) neu.className = klasse;
  if (text) neu.textContent = text;
  return neu;
}

// Erzeugt eines der Symbole, die in index.html festgelegt sind
function symbol(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const verweis = document.createElementNS("http://www.w3.org/2000/svg", "use");
  verweis.setAttribute("href", "#symbol-" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(verweis);
  return svg;
}

function anzahlText(anzahl) {
  return anzahl === 1 ? "1 Film" : anzahl + " Filme";
}

// Holt ein Bild erst aus der Datenbank, wenn es auf dem Bildschirm fast sichtbar ist.
// So bleibt die App auch mit vielen Filmen schnell.
const bildLader = new IntersectionObserver(eintraege => {
  for (const eintrag of eintraege) {
    if (!eintrag.isIntersecting) continue;
    bildLader.unobserve(eintrag.target);
    eintrag.target.ladeBild();
  }
}, { rootMargin: "400px" });

// Ein Foto des Films. seite ist "vorne" oder "hinten".
function filmBild(film, seite, klasse) {
  const bild = element("img", klasse);
  bild.alt = "";
  bild.ladeBild = async () => { bild.src = await bildAdresse(film, seite); };
  bildLader.observe(bild);
  return bild;
}

// Das Cover oder, wenn es keines gibt, ein Ersatzbild mit dem Titel
function coverBild(film) {
  return film.fotoVorne
    ? filmBild(film, "vorne", "cover")
    : element("div", "cover cover-ersatz", film.titel);
}

// Vereinfacht Text zum Vergleichen: Kleinbuchstaben, ä wird a, ß wird ss
function vereinfacht(text) {
  return text.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}


// ---------- 2 SORTIEREN ----------

// "Der, Die, Das, The" am Anfang zählen beim Sortieren nicht mit
function sortiertitel(film) {
  return film.titel.trim().replace(/^(der|die|das|the)\s+/i, "");
}

// Unter welchem Buchstaben steht der Film? Zahlen und Zeichen kommen unter #
function anfangsbuchstabe(film) {
  const zeichen = vereinfacht(sortiertitel(film)).charAt(0).toUpperCase();
  return zeichen >= "A" && zeichen <= "Z" ? zeichen : "#";
}

// numeric: Zahlen werden als Zahlen verglichen, also 2 vor 10
const vergleicher = new Intl.Collator("de", { numeric: true });

function sortiert(filme) {
  return [...filme].sort((a, b) =>
    (anfangsbuchstabe(b) === "#") - (anfangsbuchstabe(a) === "#") ||
    vergleicher.compare(sortiertitel(a), sortiertitel(b)) ||
    vergleicher.compare(nameVon(a.ortId), nameVon(b.ortId)));
}


// ---------- 3 SUCHEN ----------

// Jedes eingegebene Wort muss irgendwo im Film vorkommen
function gesucht(filme, eingabe) {
  const woerter = vereinfacht(eingabe).split(/\s+/).filter(Boolean);
  return filme.filter(film => {
    const alles = vereinfacht(
      [film.titel, film.originaltitel, film.bemerkungen, ...film.schauspieler].join(" "));
    return woerter.every(wort => alles.includes(wort));
  });
}


// ---------- 4 LISTE UND KACHELN ----------

// Zeigt die Filme an. ansicht ist "liste" oder "kacheln".
function zeigeSammlung(filme, ansicht) {
  const bereich = document.getElementById("filme");
  bereich.replaceChildren();

  if (filme.length === 0) {
    const text = suchfeld.value.trim()
      ? "Kein Film gefunden. Versuch es mit einem Teil des Titels."
      : "Noch keine Filme. Tippe auf +, um den ersten einzutragen.";
    bereich.append(element("p", "keine-treffer", text));
    return;
  }

  // Filme nach Anfangsbuchstaben in Gruppen aufteilen.
  // Beim Prüfen stehen Filme ohne Speicherort oder Kategorie in einer eigenen Gruppe ganz oben.
  const gruppen = new Map();
  if (nurUngepruefte && filme.some(angabeFehlt)) gruppen.set("Angaben fehlen", []);
  for (const film of sortiert(filme)) {
    const buchstabe = nurUngepruefte && angabeFehlt(film) ? "Angaben fehlen" : anfangsbuchstabe(film);
    if (!gruppen.has(buchstabe)) gruppen.set(buchstabe, []);
    gruppen.get(buchstabe).push(film);
  }

  for (const [buchstabe, gruppe] of gruppen) {
    const abschnitt = element("section");
    abschnitt.dataset.buchstabe = buchstabe;
    abschnitt.append(element("h2", "buchstabe", buchstabe));
    const behaelter = element("div", ansicht === "kacheln" ? "kacheln" : "");
    behaelter.append(...gruppe.map(ansicht === "kacheln" ? kachel : zeile));
    abschnitt.append(behaelter);
    bereich.append(abschnitt);
  }
}

// Ein Film in der Listenansicht
function zeile(film) {
  const knopf = element("button", "zeile");
  const text = element("span", "zeile-text");
  text.append(element("span", "zeile-titel", film.titel));

  const info = [film.jahr, film.genres.join(", ")].filter(Boolean).join(" · ");
  if (info) text.append(element("span", "zeile-info", info));

  const ortsname = nameVon(film.ortId);
  const kategorie = nameVon(film.kategorieId);
  const ort = element("span", "zeile-ort");
  ort.append(ortsname
    ? element("span", "ort", ortsname)
    : element("span", "fehlt", "Speicherort fehlt"));
  if (kategorie) ort.append(element("span", "kategorie", " · " + kategorie));
  text.append(ort);

  knopf.append(coverBild(film), text);
  knopf.addEventListener("click", () => zeigeDetails(film));
  return knopf;
}

// Ein Film in der Kachelansicht
function kachel(film) {
  const knopf = element("button", "kachel");
  knopf.append(coverBild(film), element("span", "kachel-titel", film.titel));
  knopf.addEventListener("click", () => zeigeDetails(film));
  return knopf;
}


// ---------- 5 BUCHSTABENLEISTE ----------

const ALPHABET = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

function zeigeBuchstaben(filme) {
  const vorhanden = new Set(filme.map(anfangsbuchstabe));
  document.getElementById("buchstaben").replaceChildren(
    ...ALPHABET.map(b => element("span", vorhanden.has(b) ? "" : "leer", b)));
}

// Springt zum Buchstaben. Gibt es dort keinen Film, dann zum nächsten vorhandenen.
function springeZu(buchstabe) {
  const bereich = document.getElementById("filme");
  const abschnitte = [...bereich.querySelectorAll("section")];
  const position = ALPHABET.indexOf(buchstabe);
  const ziel = abschnitte.find(a => ALPHABET.indexOf(a.dataset.buchstabe) >= position) || abschnitte.at(-1);
  if (ziel) bereich.scrollTop = ziel.offsetTop;
}


// ---------- 6 SEITEN ÖFFNEN UND SCHLIESSEN ----------

// Die Seiten liegen wie Blätter übereinander. Nur die oberste ist bedienbar.
const ebenen = ["sammlung"];

function oeffneEbene(name) {
  document.getElementById(ebenen.at(-1)).inert = true;
  ebenen.push(name);
  document.getElementById(name).hidden = false;
}

function schliesseEbene() {
  if (ebenen.length === 1) return;
  document.getElementById(ebenen.pop()).hidden = true;
  document.getElementById(ebenen.at(-1)).inert = false;
}


// ---------- 7 DETAILS ----------

let offenerFilm = null;

function zeigeDetails(film) {
  fuelleDetails(film);
  oeffneEbene("details");
  document.getElementById("details-inhalt").scrollTop = 0;
}

function fuelleDetails(film) {
  offenerFilm = film;
  const inhalt = document.getElementById("details-inhalt");
  inhalt.replaceChildren(filmKopf(film), standort(film));
  if (eintraegeDerArt("merkliste").length) inhalt.append(merkzeile(film));
  if (film.geprueft !== undefined) inhalt.append(gepruefthaken(film));

  abschnittDazu(inhalt, "Bemerkungen", film.bemerkungen);
  abschnittDazu(inhalt, "Beschreibung", film.beschreibung);
  abschnittDazu(inhalt, "Schauspieler", film.schauspieler.join(", "));

  if (film.fotoHinten) {
    const abschnitt = element("section", "abschnitt");
    const bild = filmBild(film, "hinten", "rueckseite");
    bild.alt = "Rückseite der Hülle";
    abschnitt.append(element("h3", "", "Rückseite"), bild);
    inhalt.append(abschnitt);
  }

  const loeschen = element("button", "loeschen", "Film löschen");
  loeschen.type = "button";
  loeschen.addEventListener("click", () => loescheMitRueckfrage(film));
  inhalt.append(loeschen);
}

// Cover, Titel, Jahr, Genre und Trailer
function filmKopf(film) {
  const kopf = element("div", "film-kopf");
  const text = element("div");
  text.append(element("h2", "", film.titel));
  if (film.originaltitel && film.originaltitel !== film.titel) {
    text.append(element("p", "", "Original: " + film.originaltitel));
  }
  if (film.jahr) text.append(element("p", "", film.jahr));
  if (film.genres.length) text.append(element("p", "", film.genres.join(", ")));

  if (film.trailer) {
    const link = element("a", "trailer");
    link.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(film.trailer);
    link.target = "_blank";
    link.rel = "noopener";
    link.append(symbol("abspielen"), "Trailer");
    text.append(link);
  }
  kopf.append(coverBild(film), text);
  return kopf;
}

// Speicherort und Kategorie
function standort(film) {
  const ortsname = nameVon(film.ortId);
  const kategorie = nameVon(film.kategorieId);
  const karte = element("div", "standort");
  const text = element("div");
  text.append(
    element("strong", ortsname ? "" : "fehlt", ortsname || "Speicherort fehlt"),
    element("span", kategorie ? "kategorie" : "fehlt", kategorie || "Kategorie fehlt"));
  karte.append(symbol("ort"), text);
  return karte;
}

// Abschnitt mit Überschrift, aber nur, wenn es etwas zu zeigen gibt
function abschnittDazu(inhalt, ueberschrift, text) {
  if (!text) return;
  const abschnitt = element("section", "abschnitt");
  abschnitt.append(element("h3", "", ueberschrift), element("p", "", text));
  inhalt.append(abschnitt);
}


// ---------- 8 GEPRÜFT ----------

// Importierte Filme haben geprueft: false, bis Thomas sie kontrolliert hat.
// Selbst eingetragene Filme haben diese Angabe nicht, sie gelten als geprüft.
let nurUngepruefte = false;   // zeigt die Sammlung gerade nur ungeprüfte Filme?

function istUngeprueft(film) {
  return film.geprueft === false;
}

function angabeFehlt(film) {
  return !nameVon(film.ortId) || !nameVon(film.kategorieId);
}

// Das Häkchen beim einzelnen Film. Es wird sofort gespeichert.
function gepruefthaken(film) {
  const zeile = element("label", "geprueft");
  const haken = element("input");
  haken.type = "checkbox";
  haken.checked = film.geprueft;
  haken.addEventListener("change", () => speichereSofort(film, { geprueft: haken.checked },
    haken.checked ? "Als geprüft gespeichert" : "Wieder als ungeprüft gespeichert"));
  zeile.append(haken, "Geprüft");
  return zeile;
}

// Speichert eine einzelne Änderung aus der Detailansicht und meldet es kurz.
// aenderung: nur die neuen Angaben, z. B. { geprueft: true }
async function speichereSofort(film, aenderung, meldung) {
  const seite = document.getElementById("details");
  seite.inert = true;     // verhindert weiteres Tippen, während gespeichert wird
  try {
    const gespeichert = await speichereFilm({ ...film, ...aenderung });
    zaehleAenderung();
    aktualisiere();
    if (offenerFilm === film) fuelleDetails(gespeichert);
    melde(meldung);
  } catch (fehler) {
    console.error(fehler);
    if (offenerFilm === film) fuelleDetails(film);     // zeigt wieder den alten Stand
    hinweis("Speichern hat nicht geklappt, bitte versuche es noch einmal.");
  } finally {
    seite.inert = false;
  }
}


// ---------- 9 MERKLISTEN ----------

let offeneMerkliste = null;   // Nummer der Merkliste, die die Sammlung gerade zeigt, sonst null

// Die Zeile "Merken" beim einzelnen Film: antippen = drauf, nochmals antippen = weg
function merkzeile(film) {
  const abschnitt = element("section", "abschnitt");
  const knoepfe = element("div", "merkknoepfe");
  for (const { id, name } of eintraegeDerArt("merkliste")) {
    const gemerkt = istGemerkt(film, id);
    knoepfe.append(wahlknopf(name, gemerkt, () => {
      const bisher = film.merklisten ?? [];
      const merklisten = gemerkt ? bisher.filter(nummer => nummer !== id) : [...bisher, id];
      speichereSofort(film, { merklisten }, gemerkt ? `Von „${name}“ entfernt` : `Auf „${name}“ gemerkt`);
    }));
  }
  abschnitt.append(element("h3", "", "Merken"), knoepfe);
  return abschnitt;
}

// Ein Knopf, der an oder aus ist. Ist er an, leuchtet er orange.
function wahlknopf(text, an, beiKlick) {
  const knopf = element("button", "wahlknopf", text);
  knopf.type = "button";
  knopf.setAttribute("aria-pressed", an);
  knopf.addEventListener("click", beiKlick);
  return knopf;
}


// ---------- 10 KNÖPFE ÜBER DER SAMMLUNG ----------

// "Nur ungeprüfte" und die Merklisten, jeweils mit Anzahl. Leere erscheinen nicht.
// Es ist immer höchstens ein Knopf an.
function zeigeAuswahlknoepfe() {
  const ungeprueft = filme.filter(istUngeprueft).length;
  const merklisten = eintraegeDerArt("merkliste")
    .map(eintrag => ({ ...eintrag, anzahl: anzahlVerwendet(eintrag) })).filter(eintrag => eintrag.anzahl > 0);

  // Ist die gezeigte Auswahl inzwischen leer, erscheint wieder die ganze Sammlung
  if (ungeprueft === 0) nurUngepruefte = false;
  if (!merklisten.some(eintrag => eintrag.id === offeneMerkliste)) offeneMerkliste = null;

  const knoepfe = merklisten.map(({ id, name, anzahl }) =>
    wahlknopf(`${name} (${anzahl})`, offeneMerkliste === id, () => waehleAus(false, offeneMerkliste === id ? null : id)));
  if (ungeprueft > 0) {
    knoepfe.unshift(wahlknopf(`Nur ungeprüfte (${ungeprueft})`, nurUngepruefte, () => waehleAus(!nurUngepruefte, null)));
  }
  const bereich = document.getElementById("auswahl");
  bereich.replaceChildren(...knoepfe);
  bereich.hidden = knoepfe.length === 0;
}

function waehleAus(ungepruefte, merkliste) {
  nurUngepruefte = ungepruefte;
  offeneMerkliste = merkliste;
  aktualisiere();
  document.getElementById("filme").scrollTop = 0;
}

// Die Filme, die zur gewählten Auswahl gehören. Ohne Auswahl sind das alle.
function ausgewaehlteFilme() {
  if (nurUngepruefte) return filme.filter(istUngeprueft);
  if (offeneMerkliste !== null) return filme.filter(film => istGemerkt(film, offeneMerkliste));
  return filme;
}
