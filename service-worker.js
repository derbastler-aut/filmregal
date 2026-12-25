// FILMREGAL – Start ohne Internet
// Dieses Skript läuft im Hintergrund. Es legt eine Kopie aller App-Dateien auf dem Gerät ab
// und liefert sie bei jedem Start aus. So öffnet sich die App auch im Flugmodus.
// Die Filme liegen woanders (siehe speicher.js) und werden hier NICHT angefasst.

importScripts("version.js");

const ABLAGE = "filmregal-app-" + APP_VERSION;

const DATEIEN = [
  "./", "index.html", "aussehen.css", "version.js",
  "speicher.js", "ansichten.js", "bearbeiten.js", "filmdatenbank.js", "sicherung.js", "excelliste.js", "start.js",
  "manifest.webmanifest", "symbole/symbol-180.png", "symbole/symbol-192.png", "symbole/symbol-512.png",
];

// Neue Version gefunden: alle Dateien frisch aus dem Netz holen
self.addEventListener("install", ereignis => {
  ereignis.waitUntil((async () => {
    const ablage = await caches.open(ABLAGE);
    await ablage.addAll(DATEIEN.map(datei => new Request(datei, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

// Danach die Kopien älterer Versionen löschen
self.addEventListener("activate", ereignis => {
  ereignis.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("filmregal-app-") && name !== ABLAGE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// App-Dateien kommen aus der Kopie, alles andere (z. B. die Filmdatenbank) aus dem Netz
self.addEventListener("fetch", ereignis => {
  const eigeneDatei = new URL(ereignis.request.url).origin === location.origin;
  if (ereignis.request.method !== "GET" || !eigeneDatei) return;
  ereignis.respondWith((async () => {
    const ablage = await caches.open(ABLAGE);
    return await ablage.match(ereignis.request, { ignoreSearch: true }) ?? fetch(ereignis.request);
  })());
});
