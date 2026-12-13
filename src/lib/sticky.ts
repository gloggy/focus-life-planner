import { useEffect, useState } from "react";

/**
 * Screen state that survives leaving the screen.
 *
 * Only the visible section is mounted (the pager destroys the others), so any
 * `useState` inside a screen dies the moment you tap another tab — which is why
 * לו״ז used to snap back to "this week" every time you came back to it. This
 * keeps the value in a module-level map: it lives as long as the app is open,
 * and a fresh launch starts from the default again, which is what you want for
 * things like "which week am I looking at".
 *
 * Deliberately NOT persisted to localStorage: opening the app tomorrow should
 * land on today, not on the Tuesday you were browsing last week.
 */
const memory = new Map<string, unknown>();

export function useSticky<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() =>
    memory.has(key) ? (memory.get(key) as T) : initial,
  );

  // Mirrored in an effect rather than by wrapping the setter, so the returned
  // setter keeps React's full signature — updater functions included.
  useEffect(() => {
    memory.set(key, value);
  }, [key, value]);

  return [value, setValue] as const;
}

/** Forget a remembered value (nothing needs it yet; here for completeness). */
export function forgetSticky(key: string) {
  memory.delete(key);
}
