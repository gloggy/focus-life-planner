import { useState } from "react";
import { useData, useSettings } from "../lib/store";
import type { Birthday } from "../lib/types";
import { ageOn, birthISO, birthdaysOn, hebrewBirthdaysOn } from "../lib/selectors";
import { HOLIDAY_COLOR, hebrewAgeOn, holidaysOn } from "../lib/hebcal";
import { BirthdayEditor } from "./Birthdays";

const BIRTHDAY_COLOR = "#f472b6";

/**
 * The all-day strip: what owns a whole day rather than a slot in it — the
 * Jewish calendar, and the people whose day it is. Drawn as chips above the
 * hours, the way every calendar app does it.
 *
 * A birthday is a button (it opens its editor); a holiday is a fact, so it is
 * not. `self` handles its own editor, which is what the home screen wants.
 */
export function AllDayStrip({
  iso,
  onOpenBirthday,
}: {
  iso: string;
  onOpenBirthday?: (b: Birthday) => void;
}) {
  const data = useData();
  const settings = useSettings();
  const [own, setOwn] = useState<Birthday | null>(null);

  const holidays = settings.showHolidays === false ? [] : holidaysOn(iso);
  const birthdays = birthdaysOn(data, iso);
  const hebrew = hebrewBirthdaysOn(data, iso);
  if (!holidays.length && !birthdays.length && !hebrew.length) return null;

  const open = onOpenBirthday || setOwn;

  return (
    <div className="allday">
      {holidays.map((h) => (
        <span
          className="allday-chip"
          key={h.id}
          style={{ ["--area" as string]: HOLIDAY_COLOR[h.kind] }}
        >
          <span className="allday-ico">{h.emoji}</span>
          {h.title}
        </span>
      ))}
      {birthdays.map((b) => {
        const age = ageOn(b, iso);
        return (
          <button
            className="allday-chip"
            key={b.id}
            style={{ ["--area" as string]: BIRTHDAY_COLOR }}
            onClick={() => open(b)}
          >
            <span className="allday-ico">🎂</span>
            יום הולדת {b.name}
            {age !== undefined && <span className="allday-age">{age}</span>}
          </button>
        );
      })}

      {hebrew.map((b) => {
        const born = birthISO(b);
        const age = born ? hebrewAgeOn(born, iso) : undefined;
        return (
          <button
            className="allday-chip"
            key={`h-${b.id}`}
            style={{ ["--area" as string]: "#c084fc" }}
            onClick={() => open(b)}
          >
            <span className="allday-ico">🕯️</span>
            יום הולדת עברי · {b.name}
            {age !== undefined && <span className="allday-age">{age}</span>}
          </button>
        );
      })}

      {own && <BirthdayEditor birthday={own} onClose={() => setOwn(null)} />}
    </div>
  );
}

/** True when a date carries anything all-day — for the small calendar cells. */
export function allDayMark(
  data: ReturnType<typeof useData>,
  iso: string,
  showHolidays: boolean,
): string | undefined {
  const h = showHolidays ? holidaysOn(iso)[0] : undefined;
  if (h) return HOLIDAY_COLOR[h.kind];
  return birthdaysOn(data, iso).length || hebrewBirthdaysOn(data, iso).length
    ? BIRTHDAY_COLOR
    : undefined;
}
