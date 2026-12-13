import { useSyncExternalStore } from "react";

/**
 * Tiny hash router. Hash-based so the app works from any static host and the
 * phone's back button walks the in-app history instead of leaving the PWA.
 *
 * Routes: #/ , #/schedule , #/tasks , #/quotes , #/goals , #/habits ,
 *         #/areas , #/area/<id> , #/settings
 */

function currentHash(): string {
  const h = window.location.hash.replace(/^#/, "");
  return h.startsWith("/") ? h : "/";
}

const listeners = new Set<() => void>();
let snapshot = currentHash();

function onHashChange() {
  snapshot = currentHash();
  for (const l of listeners) l();
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", onHashChange);
}

export function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
  );
}

export interface Route {
  /** e.g. "/area/area-fitness" without the query string */
  path: string;
  /** path split on "/" with empties dropped: ["area", "area-fitness"] */
  segments: string[];
  params: URLSearchParams;
}

export function useRoute(): Route {
  const hash = useHash();
  const [path, query = ""] = hash.split("?");
  return {
    path,
    segments: path.split("/").filter(Boolean),
    params: new URLSearchParams(query),
  };
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const target = `#${to.startsWith("/") ? to : `/${to}`}`;
  if (window.location.hash === target) return;
  if (opts.replace) window.history.replaceState(null, "", target);
  else window.location.hash = target;
  // Notify straight away instead of waiting for the browser's `hashchange`,
  // which is queued as a separate task. The swipe pager hands over to the new
  // section the moment it navigates, and a frame spent on the old route in
  // between is exactly the flicker it is trying to avoid. The queued event
  // still fires, but the snapshot is unchanged by then so nothing re-renders.
  onHashChange();
}

export function back() {
  if (window.history.length > 1) window.history.back();
  else navigate("/");
}
