import { Activity, Check, MessageSquare, Plus, X } from "lucide-react";
import { useState } from "react";
import type { RefObject } from "react";
import type { Note } from "../../shared/schema.ts";
import type { Change } from "./diff.ts";
import { ago, clockTime, timecode } from "./format.ts";
import { t } from "./i18n.ts";
import { Badge, Kbd } from "./ui.tsx";
import { addNote, setNoteDone } from "./useProject.ts";
import type { ActivityEntry } from "./useProject.ts";

export type SidebarTab = "notes" | "activity";

interface Props {
  tab: SidebarTab;
  onTab: (tab: SidebarTab) => void;
  notes: Note[];
  activity: ActivityEntry[];
  time: number;
  now: number;
  flash: Set<string>;
  noteInput: RefObject<HTMLTextAreaElement | null>;
  onSeek: (t: number) => void;
}

function Tab({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={active} className={`tab ${active ? "active" : ""}`} onClick={onClick}>
      {label}
      {count > 0 && <span className="tab-count">{count}</span>}
    </button>
  );
}

function NoteComposer({ time, noteInput }: { time: number; noteInput: Props["noteInput"] }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    if (!text.trim()) return;
    try {
      await addNote(time, text.trim());
      setText("");
      setError(undefined);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form
      className="note-input"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <span className="note-input-meta caption-text secondary">
        <MessageSquare size={14} strokeWidth={1.5} className="note-color" />
        {t.noteAt} {timecode(time, 2)}
      </span>
      <textarea
        ref={noteInput}
        rows={2}
        value={text}
        placeholder={t.notePlaceholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          } else if (e.key === "Escape") e.currentTarget.blur();
        }}
      />
      {error && <p className="error-text small">{error}</p>}
      <span className="note-input-footer caption-text muted">
        <Kbd>↵</Kbd> {t.toSave}
      </span>
    </form>
  );
}

function NoteItem({ note, now, flash, onSeek }: { note: Note; now: number; flash: boolean; onSeek: (t: number) => void }) {
  const agent = note.author === "agent";
  return (
    <li className={`note-item ${agent ? "agent" : ""} ${note.done ? "done" : ""} ${flash ? "changed" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={note.done}
        className="note-check"
        onClick={() => void setNoteDone(note.id, !note.done)}
      >
        {note.done && <Check size={12} strokeWidth={2.5} />}
      </button>
      <div className="note-body">
        <div className="note-meta">
          <button type="button" className="note-time mono" onClick={() => onSeek(note.t)}>
            {timecode(note.t, 2)}
          </button>
          <Badge kind={agent ? "agent" : "you"} />
          <span className="caption-text muted">{ago(note.createdAt, now, t.now)}</span>
        </div>
        <p className="note-text">{note.text}</p>
      </div>
    </li>
  );
}

const FEED_ICON = { added: Plus, changed: Activity, removed: X } as const;

function FeedItem({ change, time, now, fresh, onSeek }: { change: Change; time: Date; now: number; fresh: boolean; onSeek: (t: number) => void }) {
  const Icon = FEED_ICON[change.type];
  return (
    <li>
      <button
        type="button"
        className={`feed-item feed-${change.type} ${fresh && change.type === "changed" ? "fresh" : ""}`}
        disabled={change.at === undefined}
        onClick={() => change.at !== undefined && onSeek(change.at)}
      >
        <span className="feed-icon">
          <Icon size={13} strokeWidth={2} />
        </span>
        <span className="feed-body">
          <b>
            {change.kind} {change.id} {t[change.type]}
          </b>
          <span className="mono secondary">{change.detail}</span>
        </span>
        <span className="caption-text muted">{ago(time, now, t.now)}</span>
      </button>
    </li>
  );
}

export function Sidebar({ tab, onTab, notes, activity, time, now, flash, noteInput, onSeek }: Props) {
  const sorted = [...notes].sort((a, b) => a.t - b.t);
  const open = sorted.filter((n) => !n.done);
  const done = sorted.filter((n) => n.done);
  const changeCount = activity.reduce((n, e) => n + e.changes.length, 0);

  return (
    <aside className="sidebar">
      <div className="tabs" role="tablist">
        <Tab active={tab === "notes"} label={t.notes} count={open.length} onClick={() => onTab("notes")} />
        <Tab active={tab === "activity"} label={t.activity} count={changeCount} onClick={() => onTab("activity")} />
      </div>

      <div className="sidebar-scroll">
        {tab === "notes" ? (
          <>
            <NoteComposer time={time} noteInput={noteInput} />
            {sorted.length === 0 && <p className="small muted empty-hint">{t.noNotes}</p>}
            {open.length > 0 && (
              <>
                <h3 className="group-label">
                  {t.open} · {open.length}
                </h3>
                <ul className="note-list">
                  {open.map((n) => (
                    <NoteItem key={n.id} note={n} now={now} flash={flash.has(n.id)} onSeek={onSeek} />
                  ))}
                </ul>
              </>
            )}
            {done.length > 0 && (
              <>
                <h3 className="group-label">
                  {t.done} · {done.length}
                </h3>
                <ul className="note-list">
                  {done.map((n) => (
                    <NoteItem key={n.id} note={n} now={now} flash={flash.has(n.id)} onSeek={onSeek} />
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            {activity.length === 0 && <p className="small muted empty-hint">{t.noActivity}</p>}
            {activity.map((entry, i) => (
              <section key={entry.key} className={`save-group ${i > 0 ? "older" : ""}`}>
                <h3 className="group-label">
                  {t.save} · {entry.by === "agent" ? t.agent : t.you} · {clockTime(entry.time)} · {entry.changes.length}{" "}
                  {entry.changes.length === 1 ? t.change : t.changes}
                </h3>
                <ul className="feed-list">
                  {entry.changes.map((c, j) => (
                    <FeedItem key={j} change={c} time={entry.time} now={now} fresh={i === 0} onSeek={onSeek} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>

      <div className="shortcuts caption-text muted">
        <Kbd>Space</Kbd> {t.play}
        <Kbd>N</Kbd> {t.note}
        <Kbd>← →</Kbd> {t.frame}
      </div>
    </aside>
  );
}
