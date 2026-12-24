// FILMREGAL – Start
// Verbindet die Knöpfe mit den Funktionen, lädt die Daten und zeigt die Sammlung an.


// ---------- 1 ZULETZT BENUTZTE ANSICHT ----------

let ansicht = localStorage.getItem("filmregal-ansicht") === "kacheln" ? "kacheln" : "liste";

const knopfAnsicht = document.getElementById("knopf-ansicht");
const suchfeld = document.getElementById("suchfeld");
const buchstaben = document.getElementById("buchstaben");
const filmBereich = document.getElementById("filme");


// ---------- 2 ANZEIGE AUFFRISCHEN ----------

// Baut die Sammlung neu auf. Man bleibt dabei an der Stelle, an der man war.
function aktualisiere() {
  const stelle = filmBereich.scrollTop;
  zeigePruefknopf();
  const auswahl = nurUngepruefte ? filme.filter(istUngeprueft) : filme;
  const treffer = gesucht(auswahl, suchfeld.value);
  zeigeSammlung(treffer, ansicht);
  zeigeBuchstaben(treffer);
  filmBereich.scrollTop = stelle;

  const suchtGerade = suchfeld.value.trim() !== "";
  buchstaben.hidden = suchtGerade;
  document.getElementById("anzahl").textContent =
    suchtGerade || nurUngepruefte ? treffer.length + " von " + filme.length : anzahlText(filme.length);

  // Der Knopf zeigt immer die Ansicht, zu der er wechselt
  const andere = ansicht === "liste" ? "kacheln" : "liste";
  knopfAnsicht.replaceChildren(symbol(andere));
  knopfAnsicht.setAttribute("aria-label", andere === "kacheln" ? "Als Kacheln zeigen" : "Als Liste zeigen");
}


// ---------- 3 KNÖPFE DER SAMMLUNG ----------

knopfAnsicht.addEventListener("click", () => {
  ansicht = ansicht === "liste" ? "kacheln" : "liste";
  localStorage.setItem("filmregal-ansicht", ansicht);
  aktualisiere();
  filmBereich.scrollTop = 0;
});

suchfeld.addEventListener("input", () => {
  aktualisiere();
  filmBereich.scrollTop = 0;
});

document.getElementById("knopf-ungeprueft").addEventListener("click", () => {
  nurUngepruefte = !nurUngepruefte;
  aktualisiere();
  filmBereich.scrollTop = 0;
});

document.getElementById("knopf-neu").addEventListener("click", () => oeffneFormular());

document.getElementById("knopf-listen").addEventListener("click", () => {
  zeigeListen();
  oeffneEbene("listen");
});

document.getElementById("knopf-sichern").addEventListener("click", erstelleSicherung);

// Buchstabenleiste: antippen oder mit gedrücktem Finger darüberziehen
function buchstabeUnterFinger(ereignis) {
  const rahmen = buchstaben.getBoundingClientRect();
  const anteil = (ereignis.clientY - rahmen.top) / rahmen.height;
  const nummer = Math.floor(anteil * ALPHABET.length);
  springeZu(ALPHABET[Math.max(0, Math.min(ALPHABET.length - 1, nummer))]);
}

buchstaben.addEventListener("pointerdown", ereignis => {
  buchstaben.setPointerCapture(ereignis.pointerId);
  buchstabeUnterFinger(ereignis);
});

buchstaben.addEventListener("pointermove", ereignis => {
  if (ereignis.buttons) buchstabeUnterFinger(ereignis);
});


// ---------- 4 KNÖPFE DER ANDEREN SEITEN ----------

document.getElementById("knopf-zurueck").addEventListener("click", schliesseEbene);
document.getElementById("listen-zurueck").addEventListener("click", schliesseEbene);
document.getElementById("knopf-bearbeiten").addEventListener("click", () => oeffneFormular(offenerFilm));
document.getElementById("knopf-abbrechen").addEventListener("click", brichFormularAb);

formular.addEventListener("submit", ereignis => {
  ereignis.preventDefault();
  speichereFormular();
});
// Das Suchfeld der Filmdatenbank zählt nicht als Änderung am Film
formular.addEventListener("input", ereignis => { if (ereignis.target !== datenbankFeld) etwasGeaendert = true; });
formular.ort.addEventListener("change", () => auswahlGeaendert("ort"));
formular.kategorie.addEventListener("change", () => auswahlGeaendert("kategorie"));

document.getElementById("datenbank-knopf").addEventListener("click", sucheInDatenbank);
datenbankFeld.addEventListener("keydown", ereignis => {
  if (ereignis.key !== "Enter") return;
  ereignis.preventDefault();      // sonst würde Enter das Formular speichern
  sucheInDatenbank();
});

for (const seite of ["vorne", "hinten"]) {
  const platz = document.getElementById("foto-" + seite);
  const wahl = platz.querySelector("input");
  wahl.addEventListener("change", () => {
    const datei = wahl.files[0];
    wahl.value = "";       // damit man dasselbe Foto noch einmal wählen kann
    fotoInArbeit = Promise.all([fotoInArbeit, fotoGewaehlt(seite, datei)]);
  });
  platz.querySelector("button").addEventListener("click", () => entferneFoto(seite));
}

// Escape-Taste am PC: eine Seite zurück
document.addEventListener("keydown", ereignis => {
  if (ereignis.key !== "Escape" || document.querySelector("dialog[open]")) return;
  if (ebenen.at(-1) === "formular") brichFormularAb();
  else schliesseEbene();
});


// ---------- 5 LOS GEHT'S ----------

async function start() {
  try {
    await starteSpeicher();
    aktualisiere();
    zeigeSicherungshinweis();
  } catch (fehler) {
    console.error(fehler);
    filmBereich.replaceChildren(element("p", "keine-treffer",
      "Die Sammlung konnte nicht geladen werden. Schließe die App und öffne sie noch einmal."));
  }
}

start();


// ---------- 6 START OHNE INTERNET UND NEUE VERSIONEN ----------

// Geht nur, wenn die App aus dem Netz kommt, nicht beim Doppelklick am PC
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const lief = Boolean(navigator.serviceWorker.controller);   // false beim allerersten Start
  navigator.serviceWorker.register("service-worker.js", { updateViaCache: "none" }).catch(console.error);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (lief) melde("Neue Version von Filmregal geladen", "Neu starten", () => location.reload());
  });
}
