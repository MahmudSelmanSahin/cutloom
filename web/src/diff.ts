import type { Project } from "../../shared/schema.ts";

export interface Change {
  id: string;
  kind: "clip" | "caption" | "note" | "track" | "project";
  type: "added" | "removed" | "changed";
  /** Short human description of what changed. */
  detail: string;
  /** Timeline position to jump to, if any. */
  at?: number;
}

type Entry = { kind: Change["kind"]; label: string; data: Record<string, unknown>; at?: number };

function entries(p: Project): Map<string, Entry> {
  const map = new Map<string, Entry>();
  for (const track of p.tracks) {
    map.set(`track:${track.id}`, { kind: "track", label: track.name ?? track.id, data: { kind: track.kind, name: track.name } });
    if (track.kind === "caption") {
      for (const c of track.items) map.set(c.id, { kind: "caption", label: `“${c.text}”`, data: { ...c, track: track.id }, at: c.start });
    } else {
      for (const c of track.clips) map.set(c.id, { kind: "clip", label: c.label ?? c.id, data: { ...c, track: track.id }, at: c.at });
    }
  }
  for (const n of p.notes) map.set(n.id, { kind: "note", label: `“${n.text}”`, data: { ...n }, at: n.t });
  return map;
}

const short = (v: unknown) => {
  const s = typeof v === "number" ? String(Number(v.toFixed(3))) : JSON.stringify(v);
  return s.length > 40 ? `${s.slice(0, 37)}…` : s;
};

/** Compares two versions of a project item by item, keyed by id. */
export function diffProjects(prev: Project, next: Project): Change[] {
  const changes: Change[] = [];
  const a = entries(prev);
  const b = entries(next);
  for (const [id, e] of b) {
    const old = a.get(id);
    const name = id.startsWith("track:") ? id.slice(6) : id;
    if (!old) {
      changes.push({ id: name, kind: e.kind, type: "added", detail: e.label, at: e.at });
      continue;
    }
    const fields = Object.keys({ ...old.data, ...e.data }).filter((k) => JSON.stringify(old.data[k]) !== JSON.stringify(e.data[k]));
    if (fields.length) {
      const detail = fields.map((k) => `${k}: ${short(old.data[k])} → ${short(e.data[k])}`).join(", ");
      changes.push({ id: name, kind: e.kind, type: "changed", detail, at: e.at });
    }
  }
  for (const [id, e] of a) {
    if (!b.has(id)) changes.push({ id: id.startsWith("track:") ? id.slice(6) : id, kind: e.kind, type: "removed", detail: e.label, at: e.at });
  }
  const top = (["name", "width", "height", "fps", "captionStyle", "media"] as const).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
  for (const k of top) changes.push({ id: k, kind: "project", type: "changed", detail: `${k}: ${short(prev[k])} → ${short(next[k])}` });
  return changes;
}
