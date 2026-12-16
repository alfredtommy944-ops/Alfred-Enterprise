const CACHE_NAME = "alfred-enterprise-v6";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/download.html",
  "/manifest.webmanifest?v=2",
  "/icons/icon-192.jpg?v=2",
  "/icons/icon-512.jpg?v=2"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const asset of STATIC_ASSETS) {
        try {
          await cache.add(asset);
        } catch (err) {
          console.warn("Skipped precache asset:", asset, err);
        }
      }
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Always let Netlify Functions / API requests hit the network directly
  if (url.pathname.startsWith("/.netlify/")) return;

  // Network-first for HTML pages, manifest, and icons so updates always load cleanly
  const isHtmlRequest =
    request.mode === "navigate" ||
    url.pathname === "/" ||
    url.pathname.endsWith(".html");

  if (isHtmlRequest || url.pathname.includes("manifest") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      fetch(request)
        .then((networkRes) => {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return networkRes;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Cache-first with background refresh for other static assets
  event.respondWith(
    caches.match(request).then((cachedRes) => {
      const fetchPromise = fetch(request)
        .then((networkRes) => {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return networkRes;
        })
        .catch(() => cachedRes);
      return cachedRes || fetchPromise;
    })
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || "Alfred Enterprise — New Drop!";
  const options = {
    body: data.body || "New items are now available at IDA, Kenema City.",
    icon: data.icon || "/icons/icon-192.jpg?v=2",
    badge: data.badge || "/icons/icon-192.jpg?v=2",
    tag: data.tag || "alfred-enterprise-alert",
    renotify: true,
    requireInteraction: Boolean(data.requireInteraction),
    data: {
      url: data.url || "/#store-section"
    }
  };

  if (data.image) {
    options.image = data.image;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("message", (event) => {
  const payload = event.data;
  if (!payload || payload.type !== "INSTANT_NOTIFICATION") return;

  const title = payload.title || "🔔 Alfred Enterprise";
  const options = {
    body: payload.body || "Notifications are ON — you will receive instant pop-up messages.",
    icon: payload.icon || "/icons/icon-192.jpg?v=2",
    badge: payload.badge || "/icons/icon-192.jpg?v=2",
    tag: payload.tag || "alfred-instant-push-on",
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: payload.url || "/#store-section"
    }
  };

  if (payload.image) {
    options.image = payload.image;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/#store-section";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client && client.url !== targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch (e) {}
          }
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
