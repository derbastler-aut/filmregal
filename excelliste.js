// FILMREGAL – Liste für Excel
// Schreibt alle Filme in eine CSV-Datei, zum Prüfen und zum Finden von Doppelten.
// CSV = einfache Textdatei, eine Zeile pro Film. Die Filme werden hier nur gelesen, nie geändert.
// Abschnitte: 1 Denselben Film finden  2 Datei bauen  3 Anzeige auf der Seite "Listen"


// ---------- 1 DENSELBEN FILM FINDEN ----------

// Zwei Einträge gelten als derselbe Film, wenn die Nummer der Filmdatenbank gleich ist
// oder wenn Titel und Jahr passen. Beim Jahr ist ein Jahr Unterschied erlaubt.
function istDerselbeFilm(a, b) {
  if (a.imdb && a.imdb === b.imdb) return true;
  if (a.tmdb && a.tmdb === b.tmdb) return true;
  const jahrPasst = !a.jahr || !b.jahr || Math.abs(a.jahr - b.jahr) <= 1;
  return jahrPasst && a.vergleichstitel === b.vergleichstitel;
}

// Die Speicherorte aller anderen Einträge desselben Films, z. B. "Amazon, Seagate Archiv"
function auchHier(film, alleFilme) {
  const orte = alleFilme
    .filter(anderer => anderer.id !== film.id && istDerselbeFilm(film, anderer))
    .map(anderer => nameVon(anderer.ortId) || "ohne Speicherort");
  return [...new Set(orte)].join(", ");
}


// ---------- 2 DATEI BAUEN ----------

const EXCEL_SPALTEN = ["Titel", "Jahr", "Speicherort", "Kategorie", "Bemerkung", "Geprüft", "Auch hier"];

// Excel macht aus manchen Texten eine Zahl, ein Datum oder eine Formel. Texte, die mit einer Ziffer
// oder einem Rechenzeichen beginnen, schreiben wir deshalb als ="Text". Dann bleiben sie, wie sie sind.
function excelText(text) {
  const einzeilig = text.trim().replace(/\s*[\r\n]+\s*/g, " / ");
  if (!/^[\d=+\-@]/.test(einzeilig)) return einzeilig;
  if (einzeilig.length > 250) return "'" + einzeilig;     // so lange Texte erlaubt Excel in ="Text" nicht
  return `="${einzeilig.replaceAll('"', '""')}"`;
}

// Jedes Feld steht in Anführungszeichen. So stören Strichpunkte im Text nicht.
function excelZeile(felder) {
  return felder.map(feld => `"${feld.replaceAll('"', '""')}"`).join(";");
}

function baueExcelListe() {
  // Den vereinfachten Titel nur einmal je Film berechnen, das spart viel Zeit
  const alle = sortiert(filme).map(film => ({ ...film, vergleichstitel: vereinfacht(sortiertitel(film)) }));
  const zeilen = alle.map(film => excelZeile([
    excelText(film.titel),
    film.jahr,
    excelText(nameVon(film.ortId)),
    excelText(nameVon(film.kategorieId)),
    excelText(film.bemerkungen),
    istUngeprueft(film) ? "nein" : "ja",
    excelText(auchHier(film, alle)),
  ]));

  // \uFEFF am Anfang sagt Excel, dass Umlaute vorkommen. \n ist der Zeilenwechsel.
  // Nicht \r\n wie bei Windows: Beim Mailversand kommt noch ein \r dazu, und Excel zeigt dann Leerzeilen.
  const inhalt = "\uFEFF" + [excelZeile(EXCEL_SPALTEN), ...zeilen].join("\n") + "\n";
  const tag = new Date().toLocaleDateString("sv");   // ergibt z. B. 2026-12-25
  return new File([inhalt], `Filmregal-Liste-${tag}.csv`, { type: "text/csv" });
}

async function gibExcelListeAus() {
  try {
    if (await gibDateiAus(baueExcelListe())) melde("Liste ausgegeben: " + anzahlText(filme.length));
  } catch (fehler) {
    console.error(fehler);
    hinweis("Die Liste hat nicht geklappt. Deine Filme sind unverändert, bitte versuche es noch einmal.");
  }
}


// ---------- 3 ANZEIGE AUF DER SEITE "LISTEN" ----------

function excelAbschnitt() {
  const abschnitt = element("section", "listen-abschnitt");
  const knopf = element("button", "breiter-knopf", "Liste für Excel");
  knopf.addEventListener("click", gibExcelListeAus);
  abschnitt.append(
    element("h3", "", "Liste für Excel"),
    element("p", "listen-hinweis", "Alle Filme als Tabelle, zum Prüfen und zum Finden von Doppelten. Das ist keine Sicherung."),
    knopf);
  return abschnitt;
}
