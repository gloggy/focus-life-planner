/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// Notification Triggers API (Chromium) — not in lib.dom yet.
declare class TimestampTrigger {
  constructor(timestamp: number);
}

interface NotificationOptions {
  showTrigger?: TimestampTrigger;
}

interface ServiceWorkerRegistration {
  getNotifications(options?: {
    tag?: string;
    includeTriggered?: boolean;
  }): Promise<Notification[]>;
}
