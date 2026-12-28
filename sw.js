const CACHE = "magina-24";
const FILES = ["./", "index.html", "app.js", "pdf.min.js", "pdf.worker.min.js", "manifest.webmanifest", "icon180.png", "icon192.png", "icon512.png", "sounds/bip.wav", "sounds/chuong.wav", "sounds/reo.wav", "sounds/nhac.wav"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))));
