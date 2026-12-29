const base = self.registration.scope;
const cacheName = base + "static-v4";
const assets = ["./", "index.html", "app.js?v=4", "style.css?v=3", "font.woff2",
  "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"
].map(path => new URL(path, base).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !assets.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return (await cache.match(request)) || Response.error();
    }
  })());
});
