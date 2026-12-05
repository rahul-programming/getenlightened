const CACHE_NAME = "getenlightened-shell-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(["./", "./index.html"]))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Always fetch version.json fresh from GitHub Pages so updates propagate immediately
  if (url.pathname.endsWith("/data/version.json")) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }

  // Immutable hashed Vite assets, hashed JSON (?v=...), and SVG diagrams: Cache-First
  if (
    url.pathname.includes("/assets/") ||
    url.pathname.includes("/diagrams/") ||
    (url.pathname.includes("/data/") && url.searchParams.has("v"))
  ) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return resp;
          })
      )
    );
    return;
  }

  // App shell HTML: Network-First with cache fallback for offline support
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return resp;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match("./index.html")))
  );
});
