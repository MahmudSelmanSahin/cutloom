import { useState } from "react";
import type { RefObject } from "react";
import type { Note } from "../../shared/schema.ts";
import { clockTime, timecode } from "./format.ts";
import { t } from "./i18n.ts";
import { addNote, setNoteDone } from "./useProject.ts";
import type { ActivityEntry } from "./useProject.ts";

interface Props {
  notes: Note[];
  activity: ActivityEntry[];
  time: number;
  flash: Set<string>;
  noteInput: RefObject<HTMLInputElement | null>;
  onSeek: (t: number) => void;
}

export function Sidebar({ notes, activity, time, flash, noteInput, onSeek }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const sorted = [...notes].sort((a, b) => a.t - b.t);

  const submit = async () => {
    if (!text.trim()) return;
    try {
      await addNote(time, text);
      setText("");
      setError(undefined);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <aside className="sidebar">
      <section>
        <h2>{t.notes}</h2>
        <form
          className="note-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label>
            {t.addNote} <b>{timecode(time)}</b>
          </label>
          <input ref={noteInput} value={text} placeholder={t.notePlaceholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          {error && <p className="error-text">{error}</p>}
        </form>
        {sorted.length === 0 && <p className="muted">{t.noNotes}</p>}
        <ul className="notes">
          {sorted.map((n) => (
            <li key={n.id} className={`${n.done ? "done" : ""} ${flash.has(n.id) ? "flash" : ""}`}>
              <input type="checkbox" checked={n.done} onChange={(e) => void setNoteDone(n.id, e.target.checked)} />
              <button className="link" onClick={() => onSeek(n.t)}>
                {timecode(n.t)}
              </button>
              <span className="note-text">{n.text}</span>
              <span className="author">{n.author === "agent" ? t.agent : t.you}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="activity">
        <h2>{t.activity}</h2>
        {activity.length === 0 && <p className="muted">{t.noActivity}</p>}
        <ul>
          {activity.map((entry) => (
            <li key={entry.key}>
              <span className="muted">{clockTime(entry.time)}</span>
              <ul>
                {entry.changes.map((c, i) => (
                  <li key={i} className={`change ${c.type}`}>
                    <button className="link" disabled={c.at === undefined} onClick={() => c.at !== undefined && onSeek(c.at)}>
                      {c.kind} {c.id}
                    </button>{" "}
                    <b>{t[c.type]}</b> <span className="detail">{c.detail}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
