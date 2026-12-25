// FILMREGAL – Sicherung
// Packt die ganze Sammlung in eine einzige Datei und liest sie wieder ein.
// Abschnitte: 1 Änderungen zählen  2 Sicherung erstellen  3 Datei prüfen
//             4 Wiederherstellen  5 Anzeige auf der Seite "Listen"


// ---------- 1 ÄNDERUNGEN ZÄHLEN ----------

const HINWEIS_AB = 10;   // ab so vielen ungesicherten Änderungen erscheint der Hinweis

function ungesichert() {
  return Number(localStorage.getItem("filmregal-aenderungen")) || 0;
}

function setzeZaehler(anzahl) {
  localStorage.setItem("filmregal-aenderungen", anzahl);
  zeigeSicherungshinweis();
}

function zaehleAenderung() {
  setzeZaehler(ungesichert() + 1);
}

function zeigeSicherungshinweis() {
  const anzahl = ungesichert();
  document.getElementById("sicherungshinweis").hidden = anzahl < HINWEIS_AB;
  document.getElementById("sicherungshinweis-text").textContent = anzahl + " Änderungen nicht gesichert";
}


// ---------- 2 SICHERUNG ERSTELLEN ----------

// Erhöhen, falls sich der Aufbau der Datei ändert. 2 = mit Genre-Liste, 3 = mit Merklisten
const DATEI_VERSION = 3;

// Verwandelt ein Bild in Text, damit es in die Datei passt
function alsText(bild) {
  return new Promise((erfolg, fehler) => {
    const leser = new FileReader();
    leser.onload = () => erfolg(leser.result);
    leser.onerror = () => fehler(leser.error);
    leser.readAsDataURL(bild);
  });
}

async function baueSicherung() {
  const bilder = {};
  for (const [schluessel, bild] of await leseAlleBilder()) bilder[schluessel] = await alsText(bild);
  const inhalt = { app: "Filmregal", version: DATEI_VERSION, erstellt: new Date().toISOString(), listen, filme, bilder };
  const tag = new Date().toLocaleDateString("sv");   // ergibt z. B. 2026-12-23
  return new File([JSON.stringify(inhalt)], `Filmregal-Sicherung-${tag}.json`, { type: "application/json" });
}

async function erstelleSicherung() {
  melde("Sicherung wird erstellt …");
  try {
    const datei = await baueSicherung();
    const groesse = (datei.size / 1024 / 1024).toLocaleString("de", { maximumFractionDigits: 1 });
    const speichern = await frage({ text: `Die Sicherung ist bereit: ${anzahlText(filme.length)}, ${groesse} MB.`, ja: "Speichern" });
    if (!speichern || !await gibDateiAus(datei)) return;
    localStorage.setItem("filmregal-letzte-sicherung", new Date().toISOString());
    setzeZaehler(0);
    zeigeListen();
    melde("Sicherung ausgegeben");
  } catch (fehler) {
    console.error(fehler);
    hinweis("Die Sicherung hat nicht geklappt. Deine Filme sind unverändert, bitte versuche es noch einmal.");
  }
}

// iPhone: öffnet das Teilen-Menü ("In Dateien sichern"). PC: legt die Datei in den Downloads ab.
// Ergebnis: false, wenn man im Teilen-Menü abbricht.
async function gibDateiAus(datei) {
  const mitFinger = matchMedia("(pointer: coarse)").matches;
  if (mitFinger && navigator.canShare?.({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei] });
      return true;
    } catch (fehler) {
      if (fehler.name === "AbortError") return false;
      throw fehler;
    }
  }
  const link = element("a");
  link.href = URL.createObjectURL(datei);
  link.download = datei.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}


// ---------- 3 DATEI PRÜFEN ----------

// Prüft alles, BEVOR etwas verändert wird. Ergebnis: der Inhalt der Datei.
// Bei Problemen bricht die Funktion mit einem verständlichen Fehler ab.
async function leseSicherung(datei) {
  let inhalt;
  try {
    inhalt = JSON.parse(await datei.text());
  } catch {
    throw new Error("Die Datei ist beschädigt oder keine Sicherung von Filmregal.");
  }
  if (inhalt?.app !== "Filmregal") throw new Error("Das ist keine Sicherung von Filmregal.");
  if (inhalt.version > DATEI_VERSION) throw new Error("Die Sicherung stammt aus einer neueren Version von Filmregal.");

  const istText = wert => typeof wert === "string";
  const istTextliste = wert => Array.isArray(wert) && wert.every(istText);
  const istNummernliste = wert => Array.isArray(wert) && wert.every(Number.isFinite);
  const stimmt =
    !Number.isNaN(Date.parse(inhalt.erstellt)) &&
    Array.isArray(inhalt.listen) && inhalt.listen.length > 0 &&
    inhalt.listen.every(e => Number.isFinite(e?.id) && istText(e.name) && ["ort", "kategorie", "genre", "merkliste"].includes(e.art)) &&
    Array.isArray(inhalt.filme) &&
    inhalt.filme.every(f => Number.isFinite(f?.id) && istTextliste(f.genres) && istTextliste(f.schauspieler) &&
      [f.titel, f.originaltitel, f.jahr, f.beschreibung, f.bemerkungen, f.trailer].every(istText) &&
      (f.merklisten === undefined || istNummernliste(f.merklisten))) &&
    typeof inhalt.bilder === "object" && inhalt.bilder !== null &&
    Object.values(inhalt.bilder).every(b => istText(b) && b.startsWith("data:image/")) &&
    inhalt.filme.every(f => (!f.fotoVorne || inhalt.bilder[f.id + "-vorne"]) && (!f.fotoHinten || inhalt.bilder[f.id + "-hinten"]));
  if (!stimmt) throw new Error("Die Sicherung ist unvollständig oder beschädigt.");
  return inhalt;
}


// ---------- 4 WIEDERHERSTELLEN ----------

async function stelleWiederHer(datei) {
  if (!datei) return;
  let inhalt;
  try {
    inhalt = await leseSicherung(datei);
  } catch (fehler) {
    await hinweis(fehler.message + " Deine Sammlung wurde nicht verändert.");
    return;
  }

  const offen = ungesichert();
  const text = `Sicherung vom ${alsDatum(inhalt.erstellt)} einspielen (${anzahlText(inhalt.filme.length)})? ` +
    `Deine jetzige Sammlung (${anzahlText(filme.length)}) wird dadurch ersetzt.` +
    (offen ? ` Nicht gesicherte Änderungen (${offen}) gehen verloren.` : "");
  if (!await frage({ text, ja: "Einspielen" })) return;

  try {
    const bilder = [];
    for (const [schluessel, bildtext] of Object.entries(inhalt.bilder)) {
      bilder.push([schluessel, await (await fetch(bildtext)).blob()]);
    }
    // Ältere Sicherungen haben noch keine Genre-Liste, die wird hier ergänzt
    const neueListen = [...inhalt.listen, ...fehlendeGenres(inhalt.filme, inhalt.listen)];
    // Merklisten gibt es erst ab Datei-Version 3. Fehlen sie in einer neueren, hat Thomas sie gelöscht.
    if (inhalt.version < 3) neueListen.push(...startMerklisten(neueListen));
    await ersetzeAlles(inhalt.filme, neueListen, bilder);
  } catch (fehler) {
    console.error(fehler);
    await hinweis("Das Einspielen hat nicht geklappt. Deine Sammlung wurde nicht verändert.");
    return;
  }

  localStorage.setItem("filmregal-letzte-sicherung", inhalt.erstellt);
  setzeZaehler(0);
  suchfeld.value = "";
  zeigeListen();
  aktualisiere();
  melde(anzahlText(filme.length) + " wiederhergestellt");
}


// ---------- 5 ANZEIGE AUF DER SEITE "LISTEN" ----------

function alsDatum(zeitpunkt) {
  return new Date(zeitpunkt).toLocaleString("de", { dateStyle: "medium", timeStyle: "short" });
}

function sicherungsAbschnitt() {
  const abschnitt = element("section", "listen-abschnitt");
  const letzte = localStorage.getItem("filmregal-letzte-sicherung");
  const offen = ungesichert();
  const stand = (letzte ? "Letzte Sicherung: " + alsDatum(letzte) : "Noch keine Sicherung") +
    (offen ? ` · ${offen} ${offen === 1 ? "Änderung" : "Änderungen"} nicht gesichert` : "");

  const erstellen = element("button", "breiter-knopf", "Sicherung erstellen");
  erstellen.addEventListener("click", erstelleSicherung);

  // Das Dateifeld selbst ist unsichtbar, der Knopf öffnet es
  const wahl = element("input");
  wahl.type = "file";
  wahl.accept = ".json,application/json";
  wahl.hidden = true;
  wahl.addEventListener("change", () => {
    const datei = wahl.files[0];
    wahl.value = "";
    stelleWiederHer(datei);
  });
  const einspielen = element("button", "textknopf", "Aus Sicherung wiederherstellen");
  einspielen.addEventListener("click", () => wahl.click());

  abschnitt.append(element("h3", "", "Sicherung"), element("p", "listen-hinweis", stand), erstellen, einspielen, wahl);
  return abschnitt;
}
