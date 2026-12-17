const CACHE_NAME = "nova-shell-v3";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const appBase = new URL("./", self.registration.scope);
    const indexUrl = new URL("index.html", appBase);
    const cache = await caches.open(CACHE_NAME);
    const page = await fetch(appBase, { cache: "reload" });
    if (!page.ok) throw new Error("Impossible de mettre NOVA en cache.");
    await cache.put(appBase, page.clone());
    await cache.put(indexUrl, page.clone());
    await cache.addAll(
      ["manifest.webmanifest", "nova-icon.svg", "nova-icon-192.png", "nova-icon-512.png"]
        .map((path) => new URL(path, appBase)),
    );

    const html = await page.text();
    const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/gi)]
      .map((match) => new URL(match[1], appBase))
      .filter((url) => url.origin === self.location.origin && url.pathname.startsWith(appBase.pathname));
    await Promise.all(assets.map(async (url) => {
      try {
        const response = await fetch(url, { cache: "reload" });
        if (response.ok) await cache.put(url, response);
      } catch {
        // The shell remains usable online; assets can be cached on the next visit.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith("nova-shell-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const appBase = new URL("./", self.registration.scope);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(appBase.pathname)
  ) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
          await cache.put(appBase, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) || (await caches.match(appBase));
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
