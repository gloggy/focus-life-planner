/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from "workbox-precaching";

declare const self: ServiceWorkerGlobalScope;

// Precache the built app shell (injected by vite-plugin-pwa at build time).
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

// Activate an updated SW immediately so reminder logic stays fresh.
self.addEventListener("install", () => {
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([self.clients.claim(), refreshBadge()]));
});

// ---- the app-icon badge, while the app itself is closed ----
// The page writes a two-week schedule of counts (see src/lib/badge.ts); here we
// only read today's number and put it on the icon. Kept dependency-free: the
// service worker must not import the app's store.
const BADGE_CACHE = "maslul-badge";
const BADGE_URL = "/__badge-schedule.json";

function localISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function refreshBadge() {
  const nav = self.navigator as WorkerNavigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  if (!nav.setAppBadge) return;
  try {
    const cache = await caches.open(BADGE_CACHE);
    const res = await cache.match(BADGE_URL);
    if (!res) return;
    const schedule = (await res.json()) as Record<string, number>;
    const n = schedule[localISO(new Date())];
    if (n == null) return; // older than two weeks — leave whatever is shown
    if (n > 0) await nav.setAppBadge(n);
    else await nav.clearAppBadge?.();
  } catch {
    /* nothing to do */
  }
}

// Chrome on Android wakes an installed app now and then; use it to keep the
// number right across midnight.
self.addEventListener("periodicsync", ((event: ExtendableEvent & { tag?: string }) => {
  if (event.tag === "maslul-badge") event.waitUntil(refreshBadge());
}) as EventListener);

// Tapping a reminder focuses an open window, or opens the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  void refreshBadge();
  const data = event.notification.data as { url?: string } | undefined;
  const url = data?.url || "/";
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of all) {
        if ("focus" in client) {
          await client.focus();
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(url);
    })(),
  );
});

// Room for real web-push later without changing the client.
self.addEventListener("push", (event) => {
  let payload: { title?: string; body?: string } = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "פוקוס", {
      body: payload.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge.png",
      dir: "rtl",
      lang: "he",
    }),
  );
});
