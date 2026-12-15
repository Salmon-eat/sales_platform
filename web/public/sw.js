/**
 * Service worker for the installed app.
 *
 * Conservative caching: listings change all the time, and serving yesterday's page from a cache is
 * worse than having no worker. So:
 *   - files with a hashed name (/_next/static, icons) are served from the cache, they never change;
 *   - everything else goes to the network first, and only falls back to the cache when there is none;
 *   - anything that is not a plain GET is never touched.
 */

// v4: pages are cached only when they are real pages (the browser check answers 401, a busy site 503)
// v5: static files too: a chunk that failed once during a deploy (404/502) was kept for good, and
// the part of the page it carries (the ad cards) never came back; the new name clears those caches
const VERSION = "v5";
// local dev: /_next/static names don't change between edits, so caching them would freeze the site
const DEV = ["localhost", "127.0.0.1"].includes(self.location.hostname);
const STATIC = `citobazar-static-${VERSION}`;
const PAGES = `citobazar-pages-${VERSION}`;
const OFFLINE = "/offline.html";
// offline.html picks one of these itself; both are cached up front, the server may be the thing down
const OFFLINE_FILES = [OFFLINE, "/offline/offline.webp", "/offline/server.webp"];
// what the proxy answers when the site behind it is down or restarting
const SERVER_DOWN = [502, 503, 504];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(OFFLINE_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => !name.endsWith(VERSION)).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

function isStatic(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/media/") ||
    /\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (DEV || request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // the admin and everything personal must never sit in a cache on a shared phone
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/v1/my")) return;

  if (isStatic(url)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (!response.ok) return response;
            const copy = response.clone();
            caches.open(STATIC).then((cache) => cache.put(request, copy));
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode !== "navigate") return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (SERVER_DOWN.includes(response.status)) return fallback(request);
        // a browser check, an error or a redirect is never kept as the page's offline copy
        if (!response.ok || response.redirected) return response;
        const copy = response.clone();
        caches.open(PAGES).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => fallback(request)),
  );
});

// the last copy of the page if there is one, otherwise the "no connection / server down" page
function fallback(request) {
  return caches.match(request).then((hit) => hit ?? caches.match(OFFLINE));
}
