import { useState } from "react";
import type { EntryKind, Meeting, ReminderOffset } from "../lib/types";
import { actions, useData } from "../lib/store";
import { minutesToTime, timeToMinutes, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Field, Segmented, useToast } from "./ui";
import { AreaCircles, DatePicker, ReminderPicker } from "./pickers";
import { applyReminders } from "../lib/notifications";

export function MeetingEditor({
  meeting,
  draftDate,
  draftTime,
  draftEndTime,
  draftTitle,
  draftKind,
  onClose,
}: {
  meeting?: Meeting;
  draftDate?: string;
  draftTime?: string;
  draftEndTime?: string;
  draftTitle?: string;
  /** New entries are אירוע unless something says otherwise. */
  draftKind?: EntryKind;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const editing = !!meeting;

  const [title, setTitle] = useState(meeting?.title ?? draftTitle ?? "");
  const [kind, setKind] = useState<EntryKind>(meeting?.kind ?? draftKind ?? "event");
  const [date, setDate] = useState<string | undefined>(
    meeting?.date ?? draftDate ?? todayISO(),
  );
  const [startTime, setStartTime] = useState(meeting?.startTime ?? draftTime ?? "10:00");
  const [endTime, setEndTime] = useState(meeting?.endTime ?? draftEndTime ?? "");
  const [location, setLocation] = useState(meeting?.location ?? "");
  const [people, setPeople] = useState(meeting?.people ?? "");
  const [notes, setNotes] = useState(meeting?.notes ?? "");
  const [areaId, setAreaId] = useState<string | undefined>(meeting?.areaId);
  const [reminder, setReminder] = useState<ReminderOffset>(meeting?.reminder ?? "30m");

  const canSave = title.trim().length > 0 && !!date && !!startTime;

  /** Keep the end time after the start time — default to +1h. */
  const onStartChange = (v: string) => {
    setStartTime(v);
    const s = timeToMinutes(v);
    const e = timeToMinutes(endTime);
    if (s != null && (e == null || e <= s)) setEndTime(minutesToTime(s + 60));
  };

  const save = () => {
    if (!canSave || !date) return;
    const payload = {
      title: title.trim(),
      kind,
      date,
      startTime,
      endTime: endTime || undefined,
      location: location.trim() || undefined,
      people: people.trim() || undefined,
      notes: notes.trim() || undefined,
      areaId,
      reminder,
    };
    if (meeting) actions.updateMeeting(meeting.id, payload);
    else actions.addMeeting(payload);
    void applyReminders();
    const noun = kind === "meeting" ? "הפגישה" : "האירוע";
    toast.show(`${noun} ${meeting ? "עודכן" : "נוסף"}`, kind === "meeting" ? "🤝" : "📅");
    onClose();
  };

  return (
    <Sheet
      title={
        editing
          ? kind === "meeting"
            ? "עריכת פגישה"
            : "עריכת אירוע"
          : kind === "meeting"
            ? "פגישה חדשה"
            : "אירוע חדש"
      }
      onClose={onClose}
      footer={
        <>
          {editing && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteMeeting(meeting.id);
                void applyReminders();
                toast.show(kind === "meeting" ? "הפגישה נמחקה" : "האירוע נמחק", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {editing ? "שמירה" : "הוספה"}
          </button>
        </>
      }
    >
      <Field label="סוג">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "event", label: "🗓️ אירוע" },
            { value: "meeting", label: "🤝 פגישה" },
          ]}
        />
      </Field>

      <Field label={kind === "meeting" ? "נושא הפגישה" : "מה קורה?"}>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "meeting" ? "לדוגמה: פגישה עם המרצה" : "לדוגמה: אימון בחדר כושר"}
          autoFocus={!editing && !title}
        />
      </Field>

      <DatePicker value={date} onChange={setDate} allowClear={false} />

      <div className="grid-2">
        <Field label="משעה">
          <input
            className="input"
            type="time"
            value={startTime}
            onChange={(e) => onStartChange(e.target.value)}
          />
        </Field>
        <Field label="עד שעה">
          <input
            className="input"
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
          />
        </Field>
      </div>

      <Field label="מיקום">
        <input
          className="input"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="כתובת, חדר, קישור לזום…"
        />
      </Field>

      {kind === "meeting" && (
        <Field label="משתתפים">
          <input
            className="input"
            value={people}
            onChange={(e) => setPeople(e.target.value)}
            placeholder="מי מגיע?"
          />
        </Field>
      )}

      <Field
        label={`נושא${areaId ? ` · ${data.areas.find((a) => a.id === areaId)?.name ?? ""}` : ""}`}
      >
        <AreaCircles areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <ReminderPicker value={reminder} onChange={setReminder} />

      <Field label="הערות">
        <textarea
          className="textarea"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="נושאים לדבר עליהם, מה להביא…"
        />
      </Field>
    </Sheet>
  );
}
