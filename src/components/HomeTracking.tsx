import { navigate } from "../lib/router";
import { TrackList } from "./TrackList";
import { IconChevronLeft } from "./icons";

/**
 * מעקב — the bottom of the home screen: the running list of what is being kept
 * an eye on, and one door to the numbers. It sits UNDER the mission lists on
 * purpose.
 */
export function HomeTracking() {
  return (
    <>
      <TrackList />

      {/* Under the list, not over it: the numbers are what you look at after
          the list, not instead of it. */}
      <button className="track-cta" onClick={() => navigate("/stats")}>
        <span className="track-cta-ico">📊</span>
        <span className="grow" style={{ minWidth: 0 }}>
          <span className="row-title">הסטטיסטיקות שלי</span>
          <span className="tiny faint" style={{ display: "block" }}>
            מה פתוח ואיפה, ומה סיימת יום־יום
          </span>
        </span>
        <IconChevronLeft size={18} />
      </button>
    </>
  );
}
