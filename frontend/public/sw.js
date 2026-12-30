const CACHE_NAME = "agroedge-offline-v6";
const CORE_ASSETS = [
  "/",
  "/login",
  "/mapa",
  "/manifest.json",
  "/model/model.json",
  "/model/group1-shard1of3.bin",
  "/model/group1-shard2of3.bin",
  "/model/group1-shard3of3.bin",
];

const isHtmlResponse = (response) =>
  response.headers.get("content-type")?.toLowerCase().includes("text/html");

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await self.skipWaiting();
      const cache = await caches.open(CACHE_NAME);

      await Promise.allSettled(
        CORE_ASSETS.map(async (asset) => {
          try {
            const response = await fetch(asset);
            if (
              response.status === 200 &&
              !isHtmlResponse(response)
            ) {
              await cache.put(asset, response);
            } else {
              console.warn(
                `[Service Worker] Falha ao pré-carregar ${asset}: HTTP ${response.status} ou resposta HTML.`,
              );
            }
          } catch (error) {
            console.warn(
              `[Service Worker] Falha ao pré-carregar ${asset}.`,
              error,
            );
          }
        }),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (cacheName) =>
              cacheName.startsWith("agroedge-offline-") &&
              cacheName !== CACHE_NAME,
          )
          .map((cacheName) => caches.delete(cacheName)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);

  if (
    request.method !== "GET" ||
    requestUrl.origin !== self.location.origin ||
    requestUrl.pathname === "/api" ||
    requestUrl.pathname.startsWith("/api/")
  ) {
    return;
  }

  const isModelAsset =
    requestUrl.pathname.startsWith("/model/") &&
    /\.(?:json|bin)$/i.test(requestUrl.pathname);

  if (isModelAsset) {
    event.respondWith(
      (async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse && !isHtmlResponse(cachedResponse)) {
          return cachedResponse;
        }

        try {
          const response = await fetch(request);
          if (
            response.status === 200 &&
            !isHtmlResponse(response)
          ) {
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, response.clone())),
            );
            return response;
          }
        } catch {
          // Return a non-HTML response when the model is unavailable offline.
        }

        return new Response("Modelo indisponível offline.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })(),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.status === 200) {
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, response.clone())),
            );
          }
          return response;
        } catch {
          const cachedPage = await caches.match(request, {
            ignoreSearch: true,
          });
          if (cachedPage) {
            return cachedPage;
          }

          const cachedHome = await caches.match("/");
          if (cachedHome) {
            return cachedHome;
          }

          return new Response("Offline — recarregue assim que houver sinal.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })(),
    );
    return;
  }

  const isStaticAsset =
    requestUrl.pathname.startsWith("/_next/static/") ||
    /\.(?:js|css|json|bin|png|svg|woff2)$/i.test(requestUrl.pathname);

  if (isStaticAsset) {
    event.respondWith(
      (async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }

        const response = await fetch(request);
        if (response.status === 200) {
          event.waitUntil(
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, response.clone())),
          );
        }
        return response;
      })(),
    );
  }
});
