/**
 * Horizontal swiping belongs to the app shell — it moves between the five main
 * sections and nothing else. Tab strips inside a page are tapped, not swiped,
 * so there is no nesting to arbitrate.
 *
 * These are the elements whose own horizontal gestures must never be turned
 * into a page swipe.
 */
/**
 * Keep this list MINIMAL. Only things that genuinely do something else with a
 * horizontal drag belong here — an over-broad list is what made the swipe feel
 * broken: `.timeline` covers the whole לו״ז page and `.tier-grid` covers half
 * of the home page, so almost nowhere was swipeable.
 *
 * Not listed on purpose: the long-press draggables (habit tiles, task rows).
 * dnd-kit cancels their activation as soon as the finger moves past its
 * tolerance, so a real swipe never turns into a drag.
 */
export const SWIPE_BLOCKERS =
  ".scroll-x, .step-bar, .drag-handle, .tl-grip, .tt-wrap, .nb-book, .tour," +
  " .sheet, .drawer, .compose-bar, .bulk-bar, .promote-sheet," +
  " input, textarea, select";
