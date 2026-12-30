const CACHE_NAME = "agroedge-offline-v8";
const PRECACHE_URLS = [
  "/",
  "/login",
  "/mapa",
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
        PRECACHE_URLS.map(async (url) => {
          let response;
          try {
            response = await fetch(new Request(url, { cache: "reload" }));
            const cloneForCache = response.clone();
            const isModelAsset = url.startsWith("/model/");
            const isValidResponse =
              response.ok &&
              !response.redirected &&
              (!isModelAsset || !isHtmlResponse(response));

            if (isValidResponse) {
              await cache.put(url, cloneForCache);
            } else {
              console.warn(
                `[Service Worker] Falha ao pré-carregar ${url}: status=${response.status}, redirected=${response.redirected}, content-type=${response.headers.get("content-type")}.`,
              );
            }
          } catch (error) {
            console.warn(
              `[Service Worker] Falha ao pré-carregar ${url}: status=${response?.status ?? "indisponível"}, redirected=${response?.redirected ?? "indisponível"}, content-type=${response?.headers.get("content-type") ?? "indisponível"}.`,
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
        const cache = await caches.open(CACHE_NAME);
        const cachedResponse = await cache.match(request, {
          ignoreSearch: true,
          ignoreVary: true,
        });
        if (cachedResponse && !isHtmlResponse(cachedResponse)) {
          return cachedResponse;
        }

        try {
          const response = await fetch(request);
          const cloneForCache = response.clone();
          if (response.ok && !response.redirected && !isHtmlResponse(response)) {
            event.waitUntil(cache.put(request, cloneForCache));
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
        let response;
        try {
          response = await fetch(request);
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cacheOptions = { ignoreSearch: true, ignoreVary: true };
          for (const cacheKey of [
            request,
            new URL(request.url).pathname,
            "/",
            "/login",
          ]) {
            const cachedPage = await cache.match(cacheKey, cacheOptions);
            if (cachedPage) {
              return cachedPage;
            }
          }

          return new Response("Offline - recarregue assim que houver sinal.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }

        const cloneForPathname = response.clone();
        const cloneForRequest = response.clone();
        const pathname = new URL(request.url).pathname;
        if (response.ok && !response.redirected) {
          const cache = await caches.open(CACHE_NAME);
          const writes = [cache.put(pathname, cloneForPathname)];
          if (pathname !== request.url) {
            writes.push(cache.put(request, cloneForRequest));
          }
          event.waitUntil(Promise.all(writes));
        }
        return response;
      })(),
    );
    return;
  }

  const isStaticAsset =
    requestUrl.pathname.startsWith("/_next/static/") ||
    /\.(?:js|css|json|bin|png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|eot)$/i.test(
      requestUrl.pathname,
    );

  if (isStaticAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const response = await fetch(request);
          if (response.ok) {
            event.waitUntil(cache.put(request, response.clone()));
          }
          return response;
        } catch (error) {
          const cachedResponse = await cache.match(request, {
            ignoreSearch: true,
            ignoreVary: true,
          });
          if (cachedResponse) {
            return cachedResponse;
          }
          throw error;
        }
      })(),
    );
  }
});
