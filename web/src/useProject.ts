import { useEffect, useRef, useState } from "react";
import type { MediaInfo, Project, ServerEvent } from "../../shared/schema.ts";
import { diffProjects } from "./diff.ts";
import type { Change } from "./diff.ts";

export interface ActivityEntry {
  key: number;
  time: Date;
  /** Who most likely made the save: note edits from the UI are "you", everything else is the agent. */
  by: "you" | "agent";
  changes: Change[];
}

function savedBy(changes: Change[], next: Project): ActivityEntry["by"] {
  const fromUi = changes.every((c) => c.kind === "note" && next.notes.find((n) => n.id === c.id)?.author !== "agent");
  return fromUi ? "you" : "agent";
}

export interface ExportState {
  state: "running" | "done" | "error";
  progress: number;
  output?: string;
  error?: string;
}

const FLASH_MS = 2500;

/** Subscribes to the server's live project stream and tracks what changed. */
export function useProject() {
  const [project, setProject] = useState<Project>();
  const [media, setMedia] = useState<Record<string, MediaInfo>>({});
  const [file, setFile] = useState<string>();
  const [error, setError] = useState<string>();
  const [connected, setConnected] = useState(false);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [exportState, setExportState] = useState<ExportState>();
  const prev = useRef<Project | undefined>(undefined);
  const key = useRef(0);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (msg) => {
      const event = JSON.parse(msg.data) as ServerEvent;
      if (event.type === "invalid") {
        setError(event.error);
        return;
      }
      if (event.type === "export") {
        setExportState(event);
        return;
      }
      setError(undefined);
      setMedia(event.media);
      setFile(event.file);
      const before = prev.current;
      prev.current = event.project;
      setProject(event.project);
      if (!before) return;
      const changes = diffProjects(before, event.project);
      if (!changes.length) return;
      setActivity((list) => [{ key: ++key.current, time: new Date(), by: savedBy(changes, event.project), changes }, ...list].slice(0, 200));
      const ids = changes.filter((c) => c.type !== "removed").map((c) => c.id);
      setFlash((s) => new Set([...s, ...ids]));
      setTimeout(() => setFlash((s) => new Set([...s].filter((id) => !ids.includes(id)))), FLASH_MS);
    };
    return () => source.close();
  }, []);

  return { project, media, file, error, connected, activity, flash, exportState };
}

export async function addNote(t: number, text: string) {
  const res = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t, text }) });
  if (!res.ok) throw new Error((await res.json()).error);
}

export async function setNoteDone(id: string, done: boolean) {
  await fetch(`/api/notes/${encodeURIComponent(id)}/done`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done }) });
}

export async function startExport() {
  const res = await fetch("/api/export", { method: "POST" });
  if (!res.ok) throw new Error((await res.json()).error);
}

const peaksCache = new Map<string, Promise<{ rate: number; peaks: number[] }>>();

export function loadPeaks(mediaId: string, version: string) {
  const key = `${mediaId}@${version}`;
  if (!peaksCache.has(key)) peaksCache.set(key, fetch(`/api/peaks/${encodeURIComponent(mediaId)}`).then((r) => r.json()));
  return peaksCache.get(key)!;
}
