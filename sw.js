/* نَغَم لايت · يخلي التطبيق يفتح بدون نت ويجيب التحديثات بنفسه */
const VERSION = "2.8";
const CACHE = "nagham-" + VERSION;
const FILES = ["./", "andpc.js", "app.css", "app.js", "apple-touch-icon.png", "fonts.css", "fonts/arabic-400.woff2", "fonts/arabic-500.woff2", "fonts/arabic-600.woff2", "fonts/arabic-700.woff2", "fonts/latin-400.woff2", "fonts/latin-500.woff2", "fonts/latin-600.woff2", "fonts/latin-700.woff2", "icon-192.png", "icon-512.png", "index.html", "ios.js", "jsqr.js", "manifest.webmanifest", "meta.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("nagham-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(r, { ignoreSearch: true }).then((hit) => hit || (r.mode === "navigate" ? c.match("./") : null) || fetch(r))));
});
