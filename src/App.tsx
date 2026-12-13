import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { useData, useSettings } from "./lib/store";
import { back, navigate, useHash, useRoute } from "./lib/router";
import { startReminderService } from "./lib/notifications";
import { startBadgeService } from "./lib/badge";
import { startCloudSync } from "./lib/cloud";
import { startDigest } from "./lib/digest";
import { startCoach } from "./lib/coach";
import { startAcademicTasks } from "./lib/academicTasks";
import { startGoogleCalendar } from "./lib/gcal";
import { SWIPE_BLOCKERS } from "./lib/swipe";
import { useInstall } from "./lib/useInstall";
import { areaVars, formatLongDate, gradAttr, todayISO } from "./lib/util";
import { hebrewDateLabel } from "./lib/hebcal";
import { ToastHost } from "./components/ui";
import { Onboarding } from "./components/Onboarding";
import { HomeView } from "./components/HomeView";
import { ScheduleView } from "./components/ScheduleView";
import { QuotesView } from "./components/QuotesView";
import { HabitsView } from "./components/HabitsView";
import { ListsView } from "./components/AreasView";
import { SettingsView } from "./components/SettingsView";
import { ThoughtsView } from "./components/ThoughtsView";
import { AspirationDetail } from "./components/AspirationsView";
import { MissionFolderView, folders } from "./components/MissionFolders";
import { ReviewView } from "./components/ReviewView";
import { StatsView } from "./components/StatsView";
import { BirthdaysView } from "./components/Birthdays";
import { WallView } from "./components/WallView";
import { CoachView } from "./components/CoachView";
import {
  IconBook,
  IconNoteFile,
  IconCalendar,
  IconCheck,
  IconEdit,
  IconFlame,
  IconHome,
  IconChevronDown,
  IconChevronRight,
  IconMenu,
  IconNote,
  IconQuote,
  IconSettings,
  IconTarget,
  IconTrend,
  IconX,
} from "./components/icons";

interface NavEntry {
  path: string;
  label: string;
  icon: (p: { size?: number }) => JSX.Element;
}

/**
 * Order matters: this is also the left/right swipe order, and בית sits in the
 * middle so both neighbours are one swipe away in either direction.
 */
const PRIMARY: NavEntry[] = [
  // משימות moved inside לו״ז — one place where time lives. Its slot went to
  // מחשבות, which is where the journal and רעיונות ended up.
  { path: "/thoughts", label: "פתקים", icon: IconNoteFile },
  { path: "/schedule", label: "לו״ז", icon: IconCalendar },
  { path: "/", label: "בית", icon: IconHome },
  // הרגלים took the תחומים slot: it is the screen with a reason to be opened
  // every single day. תחומים lives in the drawer and on קיר המטרות.
  { path: "/habits", label: "הרגלים", icon: IconFlame },
  { path: "/wall", label: "מטרות", icon: IconTarget },
];

/** Everything in the app that is not a mission list. */
const MORE: NavEntry[] = [
  { path: "/missions/all", label: "כל המשימות", icon: IconCheck },
  { path: "/schedule", label: "לו״ז ואירועים", icon: IconCalendar },
  { path: "/birthdays", label: "ימי הולדת", icon: IconCalendar },
  { path: "/stats", label: "סטטיסטיקות", icon: IconTrend },
  { path: "/review", label: "סיכום שבועי", icon: IconTrend },
  { path: "/habits", label: "הרגלים", icon: IconFlame },
  { path: "/wall", label: "קיר המטרות", icon: IconTarget },
  { path: "/thoughts?tab=notes", label: "פתקים", icon: IconNote },
  { path: "/thoughts?tab=journal", label: "יומן", icon: IconBook },
  { path: "/quotes", label: "ציטוטים", icon: IconQuote },
];

/**
 * One section of the filmstrip. Every pane is the size of the viewport and
 * scrolls on its own, so sliding sideways never disturbs where you were
 * vertically — and the neighbour you are dragging in starts at its own top.
 *
 * `slot` is the pane's place relative to the one on screen: 0 is current, +1
 * sits off the right edge, -1 off the left. The track underneath moves; the
 * slots stay put.
 */
/**
 * Where each screen was scrolled to, by path. Only the current pane is
 * mounted, so leaving a screen destroys its scroll container — without this,
 * coming back from a folder dropped you at the top of the home screen every
 * time. Module-level on purpose: it should survive the pane unmounting.
 */
const scrollMemory = new Map<string, number>();

function Pane({
  slot,
  path,
  onScroll,
  children,
}: {
  slot: number;
  path: string;
  onScroll: (top: number) => void;
  children: React.ReactNode;
}) {
  // Frozen at mount: a pane dragged in under your finger is already moving, so
  // playing the mount animation on top of that is the "it refreshed" flicker.
  // Only a pane that appears in place — a tap on the nav bar — should fade in.
  const fadeIn = useRef(slot === 0);
  const scroller = useRef<HTMLDivElement>(null);

  // Restore before paint, so it is never visible as a jump — and save again on
  // the way out. The scroll handler keeps it fresh; this cleanup is what makes
  // it correct even if no scroll event landed (a momentum scroll cut short by
  // the navigation, for instance).
  useLayoutEffect(() => {
    const el = scroller.current;
    const saved = scrollMemory.get(path);
    if (el && saved) {
      el.scrollTop = saved;
      onScroll(saved);
    }
    return () => {
      if (el) scrollMemory.set(path, el.scrollTop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return (
    <div className={`pane ${fadeIn.current ? "pane-in" : ""}`} style={{ ["--k" as string]: `${slot}` }}>
      <div
        className="pane-scroll"
        ref={scroller}
        onScroll={(e) => {
          scrollMemory.set(path, e.currentTarget.scrollTop);
          onScroll(e.currentTarget.scrollTop);
        }}
      >
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const settings = useSettings();
  const data = useData();
  const install = useInstall();
  const [drawer, setDrawer] = useState(false);
  // Closed by default: the drawer is for the mission lists; the rest of the
  // app is one tap further. Opens by itself if you are already on one of them.
  const [moreOpen, setMoreOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  /** The element that follows the finger while swiping between sections. */
  const pagerRef = useRef<HTMLDivElement>(null);

  // ---- theme ----
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const mode =
        settings.theme === "system" ? (media.matches ? "light" : "dark") : settings.theme;
      root.setAttribute("data-theme", mode);
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", mode === "light" ? "#f4f5fa" : "#080a14");
    };
    apply();
    if (settings.theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  useEffect(() => {
    startReminderService();
    startBadgeService();
    startCloudSync();
    startDigest();
    startCoach();
    startAcademicTasks();
    startGoogleCalendar();
  }, []);

  // Close the drawer whenever the route changes. Keyed by the raw hash string:
  // useRoute() returns a fresh params object every render, and depending on it
  // re-ran this effect constantly — which closed the drawer the moment it opened.
  const hashKey = useHash();
  useEffect(() => {
    setDrawer(false);
  }, [hashKey]);

  const folderId = route.segments[0] === "missions" ? route.segments[1] : undefined;
  const areaId = route.segments[0] === "area" ? route.segments[1] : undefined;
  const currentArea = areaId ? data.areas.find((a) => a.id === areaId) : undefined;
  const aspirationId =
    route.segments[0] === "aspiration" ? route.segments[1] : undefined;
  const currentAspiration = aspirationId
    ? data.goals.find((g) => g.id === aspirationId)
    : undefined;

  // Old links from earlier versions still work.
  useEffect(() => {
    // תחומי החיים is gone: the list editor took its place, and an old link to
    // one area opens that area's missions.
    if (route.path === "/initiatives" || route.path === "/areas")
      navigate("/lists", { replace: true });
    if (route.segments[0] === "area" && route.segments[1])
      navigate(`/missions/${route.segments[1]}`, { replace: true });
    if (route.path === "/goals") navigate("/wall", { replace: true });
    if (route.path === "/aspirations") navigate("/wall", { replace: true });
    // משימות folded into לו״ז; the journal folded into מחשבות, and פתקים
    // folded into רעיונות inside it.
    // משימות is not a screen any more: it is the folders, reached from home.
    if (route.path === "/tasks") navigate("/missions/all", { replace: true });
    if (route.path === "/reminders") navigate("/settings", { replace: true });
    if (route.path === "/journal") navigate("/thoughts", { replace: true });
    if (route.path === "/notes") navigate("/thoughts?tab=notes", { replace: true });
  }, [route.path]);

  const titles: Record<string, string> = {
    "/": "פוקוס",
    "/schedule": "לו״ז",
    "/quotes": "אוסף ציטוטים",
    "/thoughts": "פתקים",
    "/birthdays": "ימי הולדת",
    "/stats": "סטטיסטיקות",
    "/review": "סיכום שבועי",
    "/coach": "פינת הסוכן",
    "/wall": "קיר המטרות",
    "/habits": "הרגלים",
    "/lists": "עריכת הרשימות",
    "/settings": "הגדרות",
  };

  const folderArea = folderId ? data.areas.find((a) => a.id === folderId) : undefined;
  const drawerFolders = folders(data.areas, data.tasks, { includeEmpty: true });
  const openTotal = data.tasks.filter((t) => !t.done).length;
  const title = folderId
    ? folderArea?.name || (folderId === "all" ? "כל המשימות" : "ללא תחום")
    : currentArea
    ? currentArea.name
    : currentAspiration
      ? currentAspiration.horizon === "long"
        ? "שאיפה"
        : "מטרה"
      : titles[route.path] || "פוקוס";
  const subtitle =
    folderId
      ? "רשימת משימות"
      : route.path === "/"
      ? `${formatLongDate(new Date())} · ${hebrewDateLabel(todayISO())}`
      : currentArea
        ? "תחום חיים"
        : currentAspiration
          ? currentAspiration.horizon === "long"
            ? "טווח ארוך"
            : "טווח קצר"
          : undefined;

  /** A section by path — the pager renders up to three of these at once. */
  const viewFor = (path: string) => {
    switch (path) {
      case "/schedule":
        return <ScheduleView />;
      case "/quotes":
        return <QuotesView />;
      case "/review":
        return <ReviewView />;
      case "/coach":
        return <CoachView />;
      case "/stats":
        return <StatsView />;
      case "/birthdays":
        return <BirthdaysView />;
      case "/thoughts":
        return <ThoughtsView />;
      case "/wall":
        return <WallView />;
      case "/habits":
        return <HabitsView />;
      case "/lists":
        return <ListsView />;
      case "/settings":
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const view = folderId ? (
    <MissionFolderView folderId={folderId} />
  ) : aspirationId ? (
    <AspirationDetail id={aspirationId} />
  ) : (
    viewFor(route.path)
  );

  const isActive = (path: string) => {
    const base = path.split("?")[0];
    if (base === "/") return route.path === "/";
    return route.path === base || route.path.startsWith(`${base}/`);
  };

  // ---- swipe left/right between the five main sections ----------------------
  // The five sections are a filmstrip: the neighbours are real, mounted views
  // sitting one screen-width away, and a swipe slides the strip. Nothing fades,
  // nothing re-mounts on arrival — the pane you dragged in simply becomes the
  // current one, which is why the motion is continuous instead of a swap.
  const sectionIndex = PRIMARY.findIndex((p) => p.path === route.path);
  const sectionRef = useRef(sectionIndex);
  sectionRef.current = sectionIndex;

  /** True from the moment a sideways drag is recognised until it has landed. */
  const [sliding, setSliding] = useState(false);
  const slidingRef = useRef(false);
  /** Set while the strip is animating to a section it has not navigated to yet. */
  const pendingRef = useRef<1 | -1 | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number>();

  useEffect(() => {
    const pager = pagerRef.current;
    const track = trackRef.current;
    if (!pager || !track) return;

    let startX = 0;
    let startY = 0;
    let startT = 0;
    let dx = 0;
    let width = 1;
    let axis: "x" | "y" | null = null;
    let tracking = false;

    const setX = (px: number) => {
      track.style.transform = px ? `translate3d(${px}px,0,0)` : "";
    };

    const stopSliding = () => {
      slidingRef.current = false;
      setSliding(false);
    };

    const onStart = (e: TouchEvent) => {
      // Never interrupt a swipe that is still landing — the strip would jump.
      if (e.touches.length !== 1 || sectionRef.current < 0 || pendingRef.current) return;
      const target = e.target as HTMLElement;
      if (target.closest?.(SWIPE_BLOCKERS)) return;
      window.clearTimeout(timerRef.current);
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startT = e.timeStamp;
      width = pager.clientWidth || 1;
      dx = 0;
      axis = null;
      tracking = true;
      track.style.transition = "";
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const ddx = t.clientX - startX;
      const ddy = t.clientY - startY;

      if (!axis) {
        if (Math.abs(ddx) < 9 && Math.abs(ddy) < 9) return;
        // Ties go to scrolling: a page swipe has to be decisively sideways.
        axis = Math.abs(ddx) > Math.abs(ddy) * 1.25 ? "x" : "y";
        if (axis === "y") {
          tracking = false;
          return;
        }
        // Mount the neighbours the instant we know it is a swipe. The panes
        // are `touch-action: pan-y`, so the browser has already ruled itself
        // out of this gesture and we never have to preventDefault — that is
        // what keeps the listeners passive and the drag on the fast path.
        slidingRef.current = true;
        setSliding(true);
      }

      const i = sectionRef.current;
      // The strip is laid out in nav order, which RTL draws right to left:
      // index 0 is the rightmost pane. Dragging left therefore uncovers the
      // LOWER index.
      const stuck = (ddx < 0 && i <= 0) || (ddx > 0 && i >= PRIMARY.length - 1);
      dx = stuck ? ddx * 0.28 : ddx; // rubber-band at the two ends
      setX(dx);
    };

    const onEnd = (e: TouchEvent) => {
      if (!tracking || axis !== "x") {
        tracking = false;
        axis = null;
        if (slidingRef.current) stopSliding();
        return;
      }
      const travelled = Math.abs(dx);
      const speed = travelled / Math.max(1, e.timeStamp - startT); // px per ms
      // A short flick counts as much as a long slow drag.
      const commit = travelled > width * 0.3 || (travelled > 42 && speed > 0.35);
      const dir: 1 | -1 = dx < 0 ? -1 : 1;
      const i = sectionRef.current;
      const canGo = dir === -1 ? i > 0 : i < PRIMARY.length - 1;

      tracking = false;
      axis = null;

      if (!commit || !canGo) {
        track.style.transition = "transform .24s var(--ease)";
        setX(0);
        dx = 0;
        timerRef.current = window.setTimeout(() => {
          track.style.transition = "";
          stopSliding();
        }, 250);
        return;
      }

      // Carry the finger's motion to the end of its travel at roughly the
      // speed it was already going, so the release is not a separate movement.
      // The strip keeps going the way it was pushed: dragging left (dir -1)
      // pulls in the pane parked one width to the right, so the track has to
      // end one width to the left. Getting this sign backwards sends the page
      // back under your finger and shows the wrong neighbour on the way.
      const to = dir === -1 ? -width : width;
      const ms = Math.round(
        Math.max(140, Math.min(320, Math.abs(to - dx) / Math.max(0.7, speed))),
      );
      dx = 0;
      pendingRef.current = dir;
      track.style.transition = `transform ${ms}ms cubic-bezier(.22,.68,.3,1)`;
      setX(to);
      timerRef.current = window.setTimeout(() => {
        if (pendingRef.current == null) return;
        const next = sectionRef.current + pendingRef.current;
        if (next < 0 || next >= PRIMARY.length) {
          pendingRef.current = null;
          track.style.transition = "";
          setX(0);
          stopSliding();
          return;
        }
        // The pane is already where it belongs on screen; navigating only
        // renames which one is "current". handOff() below finishes the job in
        // the same frame, before anything is painted.
        navigate(PRIMARY[next].path);
      }, ms);
    };

    const onCancel = () => {
      if (pendingRef.current) return;
      tracking = false;
      axis = null;
      dx = 0;
      track.style.transition = "transform .24s var(--ease)";
      setX(0);
      timerRef.current = window.setTimeout(stopSliding, 250);
    };

    // All passive: `touch-action: pan-y` on the panes means the browser will
    // not scroll sideways on its own, so there is nothing to preventDefault.
    pager.addEventListener("touchstart", onStart, { passive: true });
    pager.addEventListener("touchmove", onMove, { passive: true });
    pager.addEventListener("touchend", onEnd, { passive: true });
    pager.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      window.clearTimeout(timerRef.current);
      pager.removeEventListener("touchstart", onStart);
      pager.removeEventListener("touchmove", onMove);
      pager.removeEventListener("touchend", onEnd);
      pager.removeEventListener("touchcancel", onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * The hand-off. When the route catches up, the pane that slid in is re-laid
   * out at slot 0 — so zeroing the strip's offset in the same commit leaves it
   * exactly where it already was on screen. A layout effect runs before paint,
   * which is what makes the swap invisible: no snap back, no second animation.
   */
  useLayoutEffect(() => {
    setScrolled(false);
    if (pendingRef.current == null) return;
    pendingRef.current = null;
    const track = trackRef.current;
    if (track) {
      track.style.transition = "none";
      track.style.transform = "";
      void track.offsetWidth; // flush, so the next transition is not inherited
      track.style.transition = "";
    }
    slidingRef.current = false;
    setSliding(false);
  }, [route.path]);

  // Up to three panes while a swipe is in flight, one otherwise. `slot` is the
  // offset from the pane on screen; slot 0 is always the current route.
  const panes =
    sliding && sectionIndex >= 0
      ? [1, 0, -1]
          .map((slot) => ({ slot, index: sectionIndex - slot }))
          .filter((p) => p.index >= 0 && p.index < PRIMARY.length)
          .map((p) => ({ slot: p.slot, path: PRIMARY[p.index].path }))
      : [{ slot: 0, path: route.path }];

  return (
    <ToastHost>
      {!settings.onboarded && <Onboarding />}
      <div className="app">
        <header className={`appbar ${scrolled ? "scrolled" : ""}`}>
          {/* A detail screen is off the nav strip, so it needs a way back that
              is not the phone's own button. RTL: back points right. A mission
              folder keeps the menu instead: the drawer lists every other
              folder, which is the move you actually want from inside one. */}
          {areaId || aspirationId ? (
            <button className="icon-btn ghost" onClick={() => back()} aria-label="חזרה">
              <IconChevronRight size={22} />
            </button>
          ) : (
            <button
              className="icon-btn ghost"
              onClick={() => setDrawer(true)}
              aria-label="תפריט"
            >
              <IconMenu size={22} />
            </button>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="appbar-title nowrap">{title}</div>
            {subtitle && <div className="appbar-sub nowrap">{subtitle}</div>}
          </div>
          {route.path !== "/settings" && (
            <button
              className="icon-btn ghost"
              onClick={() => navigate("/settings")}
              aria-label="הגדרות"
            >
              <IconSettings size={21} />
            </button>
          )}
        </header>

        {/* The pager and the strip stay mounted across navigations so the touch
            listeners survive and so a pane dragged in is reused, not rebuilt.
            Keying by path is what makes that reuse happen. */}
        <div className="pager" ref={pagerRef}>
          <div className="pager-track" ref={trackRef}>
            {panes.map((p) => (
              <Pane
                key={p.path}
                path={p.path}
                slot={p.slot}
                onScroll={(top) => setScrolled(top > 6)}
              >
                {p.slot === 0 ? view : viewFor(p.path)}
              </Pane>
            ))}
          </div>
        </div>

        <nav className="bottom-nav" aria-label="ניווט ראשי">
          {/* The highlight is one element that slides between the five slots,
              rather than a background that blinks on and off. It moves the same
              way the sections do, so the bar shows where you are AND which way
              the neighbours lie. */}
          <div
            className={`bottom-nav-inner ${sectionIndex < 0 ? "off-map" : ""}`}
            style={{ ["--nav-i" as string]: `${Math.max(0, sectionIndex)}` }}
          >
            <span className="nav-pill" aria-hidden="true" />
            {PRIMARY.map((item) => {
              const Icon = item.icon;
              const on = isActive(item.path);
              return (
                <button
                  key={item.path}
                  className={`nav-item ${on ? "on" : ""}`}
                  onClick={() => navigate(item.path)}
                  aria-current={on ? "page" : undefined}
                >
                  <span className="nav-ico">
                    <Icon size={21} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {drawer && (
          <>
            <div className="drawer-backdrop" onClick={() => setDrawer(false)} />
            {/* Built around the mission lists, the way a list app's menu is:
                the folders come first, each with its own colour and a count. */}
            <aside className="drawer" aria-label="תפריט צד">
              <div className="drawer-head">
                <button
                  className="icon-btn ghost drawer-close"
                  onClick={() => setDrawer(false)}
                  aria-label="סגירה"
                >
                  <IconX size={20} />
                </button>
                <img className="drawer-logo" src="/icons/logo.png" alt="" />
                <div className="drawer-title">פוקוס</div>
                <div className="drawer-sub">כל החיים שלך במקום אחד</div>
              </div>

              <div className="drawer-body">
                <button
                  className={`drawer-link ${!folderId && route.path === "/coach" ? "on" : ""}`}
                  onClick={() => {
                    setDrawer(false);
                    navigate("/coach");
                  }}
                >
                  <span className="ico">🧭</span>
                  <span className="grow">פינת הסוכן</span>
                </button>
                <div className="drawer-sep" />

                <div className="drawer-label">רשימות משימות</div>

                <button
                  className={`drawer-link ${folderId === "all" ? "on" : ""}`}
                  onClick={() => {
                    setDrawer(false);
                    navigate("/missions/all");
                  }}
                >
                  <span className="ico">
                    <IconHome size={18} />
                  </span>
                  <span className="grow">כל הרשימות</span>
                  {openTotal > 0 && <span className="drawer-badge">{openTotal}</span>}
                </button>

                {drawerFolders.map((f) => (
                  <button
                    key={f.id}
                    className={`drawer-link ${folderId === f.id ? "on" : ""}`}
                    data-grad={gradAttr(f.area)}
                    style={areaVars(f.area)}
                    onClick={() => {
                      setDrawer(false);
                      navigate(`/missions/${f.id}`);
                    }}
                  >
                    <span className="ico">{f.icon}</span>
                    <span className="grow">{f.name}</span>
                    {f.open > 0 && <span className="drawer-badge">{f.open}</span>}
                  </button>
                ))}

                <button
                  className="drawer-link edit"
                  onClick={() => {
                    setDrawer(false);
                    navigate("/lists");
                  }}
                >
                  <span className="ico">
                    <IconEdit size={17} />
                  </span>
                  <span className="grow">עריכת הרשימות</span>
                </button>

                <div className="drawer-sep" />
                <button
                  className="drawer-more"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-expanded={moreOpen || MORE.some((m) => !folderId && isActive(m.path))}
                >
                  <span className="grow">עוד באפליקציה</span>
                  <span
                    className={`chev ${moreOpen || MORE.some((m) => !folderId && isActive(m.path)) ? "open" : ""}`}
                  >
                    <IconChevronDown size={15} />
                  </span>
                </button>

                {(moreOpen || MORE.some((m) => !folderId && isActive(m.path))) &&
                  MORE.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      className={`drawer-link ${!folderId && isActive(item.path) ? "on" : ""}`}
                      onClick={() => {
                        setDrawer(false);
                        navigate(item.path);
                      }}
                    >
                      <span className="ico">
                        <Icon size={18} />
                      </span>
                      <span className="grow">{item.label}</span>
                    </button>
                  );
                  })}

                <div className="drawer-sep" />

                <button
                  className={`drawer-link ${isActive("/settings") ? "on" : ""}`}
                  onClick={() => {
                    setDrawer(false);
                    navigate("/settings");
                  }}
                >
                  <span className="ico">
                    <IconSettings size={18} />
                  </span>
                  <span className="grow">הגדרות</span>
                </button>

                {!install.isInstalled && install.canInstall && (
                  <button
                    className="btn primary block"
                    style={{ marginTop: 14 }}
                    onClick={() => void install.promptInstall()}
                  >
                    התקנה בטלפון
                  </button>
                )}
              </div>
            </aside>
          </>
        )}
      </div>
    </ToastHost>
  );
}
