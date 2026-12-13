import { useEffect, useState } from "react";
import { useData } from "../lib/store";
import { useRoute } from "../lib/router";
import { useSticky } from "../lib/sticky";
import type { JournalEntry } from "../lib/types";
import { todayISO } from "../lib/util";
import { SwipeTabs } from "./ui";
import { JournalEditor } from "./JournalView";
import { Notebook } from "./thoughts/Notebook";
import { DaySheet, MoodRow, dayPageOf } from "./thoughts/DayParts";
import { NotesHome } from "./notes/Notes";

type Tab = "notes" | "journal";

/**
 * פתקים — two things now:
 *
 *  • פתקים — Samsung-Notes style: coloured categories on top (each with its
 *    own icon, colour and paper), the latest notes below. What used to be
 *    רעיונות and מחשבות are two of those categories.
 *  • יומן — the notebook, with today's mood one tap away above it.
 */
export function ThoughtsView() {
  const data = useData();
  const route = useRoute();
  const paramTab = route.params.get("tab");
  const [tab, setTab] = useSticky<Tab>(
    "thoughts.tab3",
    paramTab === "journal" || paramTab === "today" ? "journal" : "notes",
  );
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [openEntry, setOpenEntry] = useState<JournalEntry | null>(null);

  // Old links (?tab=ideas, ?tab=today) still land somewhere sensible.
  useEffect(() => {
    if (paramTab === "journal" || paramTab === "today") setTab("journal");
    else if (paramTab === "ideas" || paramTab === "notes") setTab("notes");
  }, [paramTab]);

  const today = todayISO();
  const page = dayPageOf(data.days, today);

  return (
    <div className="stack">
      <SwipeTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "notes", label: "פתקים" },
          { value: "journal", label: "יומן" },
        ]}
      >
        {tab === "notes" ? (
          <NotesHome />
        ) : (
          <div className="stack">
            <Notebook onOpenDay={setOpenDay} onOpenEntry={setOpenEntry} />
            {/* Today's mood, one tap — under the book. */}
            <div className="journal-mood">
              <span className="journal-mood-q">איך מרגישים היום?</span>
              <MoodRow date={today} mood={page?.mood} />
            </div>
          </div>
        )}
      </SwipeTabs>

      {openDay && <DaySheet date={openDay} onClose={() => setOpenDay(null)} />}
      {openEntry && <JournalEditor entry={openEntry} onClose={() => setOpenEntry(null)} />}
    </div>
  );
}
