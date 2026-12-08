import { z } from "zod";

const id = z.string().min(1);
const seconds = z.number().nonnegative();

export const MediaRef = z.object({
  /** Path to the media file, relative to the project file or absolute. */
  path: z.string().min(1),
});

export const VideoClip = z.object({
  id,
  media: z.string(),
  /** Source in/out points in seconds. */
  in: seconds,
  out: seconds,
  /** Position on the timeline in seconds. */
  at: seconds,
  /** Gain of the clip's own audio in dB. */
  volume: z.number().default(0),
  label: z.string().optional(),
});

export const AudioClip = z.object({
  id,
  media: z.string(),
  in: seconds,
  out: seconds,
  at: seconds,
  /** Gain in dB. */
  gain: z.number().default(0),
  fadeIn: seconds.default(0),
  fadeOut: seconds.default(0),
  label: z.string().optional(),
});

export const Caption = z.object({
  id,
  /** Words wrapped in *asterisks* are drawn in the highlight colour. */
  text: z.string(),
  start: seconds,
  end: seconds,
});

export const Track = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("video"), name: z.string().optional(), clips: z.array(VideoClip) }),
  z.object({ id, kind: z.literal("audio"), name: z.string().optional(), clips: z.array(AudioClip) }),
  z.object({ id, kind: z.literal("caption"), name: z.string().optional(), items: z.array(Caption) }),
]);

export const Note = z.object({
  id,
  /** Timeline position in seconds. */
  t: seconds,
  text: z.string(),
  author: z.enum(["user", "agent"]).default("user"),
  createdAt: z.string(),
  done: z.boolean().default(false),
});

export const CaptionStyle = z.object({
  /** Optional font file (TTF/OTF), relative to the project file. */
  font: z.string().optional(),
  size: z.number().positive().default(84),
  color: z.string().default("#FFFFFF"),
  highlight: z.string().default("#FFD21F"),
  stroke: z.string().default("#000000"),
  strokeWidth: z.number().nonnegative().default(10),
  /** Vertical centre of the caption as a fraction of the frame height. */
  y: z.number().min(0).max(1).default(0.62),
});

export const Project = z
  .object({
    version: z.literal(1),
    name: z.string().default("Untitled"),
    width: z.number().int().positive().default(1080),
    height: z.number().int().positive().default(1920),
    fps: z.number().positive().default(30),
    /** Export target, relative to the project file. */
    output: z.string().optional(),
    media: z.record(z.string(), MediaRef),
    captionStyle: CaptionStyle.default(CaptionStyle.parse({})),
    tracks: z.array(Track),
    notes: z.array(Note).default([]),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>();
    const dup = (value: string, path: (string | number)[]) => {
      if (seen.has(value)) ctx.addIssue({ code: "custom", message: `duplicate id "${value}"`, path });
      seen.add(value);
    };
    p.tracks.forEach((track, ti) => {
      dup(track.id, ["tracks", ti, "id"]);
      if (track.kind === "caption") {
        track.items.forEach((c, ci) => {
          dup(c.id, ["tracks", ti, "items", ci, "id"]);
          if (c.end <= c.start) ctx.addIssue({ code: "custom", message: "end must be after start", path: ["tracks", ti, "items", ci] });
        });
        return;
      }
      track.clips.forEach((c, ci) => {
        dup(c.id, ["tracks", ti, "clips", ci, "id"]);
        if (c.out <= c.in) ctx.addIssue({ code: "custom", message: "out must be after in", path: ["tracks", ti, "clips", ci] });
        if (!(c.media in p.media)) ctx.addIssue({ code: "custom", message: `unknown media "${c.media}"`, path: ["tracks", ti, "clips", ci, "media"] });
      });
    });
    p.notes.forEach((n, ni) => dup(n.id, ["notes", ni, "id"]));
  });

export type Project = z.infer<typeof Project>;
export type Track = z.infer<typeof Track>;
export type VideoClip = z.infer<typeof VideoClip>;
export type AudioClip = z.infer<typeof AudioClip>;
export type Caption = z.infer<typeof Caption>;
export type Note = z.infer<typeof Note>;
export type CaptionStyle = z.infer<typeof CaptionStyle>;

export type VideoTrack = Extract<Track, { kind: "video" }>;
export type AudioTrack = Extract<Track, { kind: "audio" }>;
export type CaptionTrack = Extract<Track, { kind: "caption" }>;

export interface MediaInfo {
  duration: number;
  width?: number;
  height?: number;
  hasVideo: boolean;
  hasAudio: boolean;
  colorTransfer?: string;
  colorPrimaries?: string;
  /** True for HDR sources (bt2020 / PQ / HLG), which break the render. */
  hdr: boolean;
  missing?: boolean;
}

export type ServerEvent =
  | { type: "project"; project: Project; media: Record<string, MediaInfo>; file: string }
  | { type: "invalid"; error: string }
  | { type: "export"; state: "running" | "done" | "error"; progress: number; output?: string; error?: string };

export const clipEnd = (c: { at: number; in: number; out: number }) => c.at + (c.out - c.in);

export function projectDuration(p: Project): number {
  let end = 0;
  for (const t of p.tracks) {
    if (t.kind === "caption") for (const c of t.items) end = Math.max(end, c.end);
    else for (const c of t.clips) end = Math.max(end, clipEnd(c));
  }
  return end;
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);

/** Splits caption text into plain and *highlighted* runs. */
export function captionRuns(text: string): { text: string; highlight: boolean }[] {
  return text
    .split(/(\*[^*]+\*)/g)
    .filter(Boolean)
    .map((part) => (part.startsWith("*") && part.endsWith("*") ? { text: part.slice(1, -1), highlight: true } : { text: part, highlight: false }));
}
