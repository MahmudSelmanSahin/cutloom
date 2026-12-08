import { Bot, Check, Film, MessageSquare, Music, Type, Volume2 } from "lucide-react";
import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import type { AudioClip, MediaInfo, Project, Track, VideoClip } from "../../shared/schema.ts";
import { captionRuns, clipEnd } from "../../shared/schema.ts";
import { timecode } from "./format.ts";
import { t } from "./i18n.ts";
import { MAX_PPS, MIN_PPS } from "./Transport.tsx";
import { loadPeaks } from "./useProject.ts";

interface Props {
  project: Project;
  media: Record<string, MediaInfo>;
  duration: number;
  time: number;
  playing: boolean;
  flash: Set<string>;
  pps: number;
  /** Height in px set with the divider; undefined fits the tracks. */
  height?: number;
  onZoom: (pps: number) => void;
  onSeek: (t: number) => void;
}

const HEAD_WIDTH = 168;
const LANE_PAD = 12;
const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120];
const RULER_HEIGHT = 28;
const ROW_HEIGHT: Record<Track["kind"], number> = { video: 56, caption: 40, audio: 48 };
const TRACK_ICON = { video: Film, caption: Type, audio: Music } as const;
const TRACK_NAME = { video: "Video", caption: "Captions", audio: "Audio" } as const;

function Waveform({ mediaId, version, from, to }: { mediaId: string; version: string; from: number; to: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    void loadPeaks(mediaId, version).then(({ rate, peaks }) => {
      const el = canvas.current;
      if (!alive || !el) return;
      const w = (el.width = el.clientWidth * devicePixelRatio);
      const h = (el.height = el.clientHeight * devicePixelRatio);
      const ctx = el.getContext("2d")!;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(el).color;
      // Bars 2 px wide with a 1 px gap, as in the design.
      const bar = 2 * devicePixelRatio;
      const gap = devicePixelRatio;
      const span = (to - from) * rate;
      for (let px = 0; px < w; px += bar + gap) {
        const i0 = Math.floor(from * rate + (px / w) * span);
        const i1 = Math.max(i0 + 1, Math.floor(from * rate + ((px + bar + gap) / w) * span));
        let v = 0;
        for (let i = i0; i < i1; i++) v = Math.max(v, peaks[i] ?? 0);
        const bh = Math.max(devicePixelRatio, v * h);
        ctx.fillRect(px, (h - bh) / 2, bar, bh);
      }
    });
    return () => {
      alive = false;
    };
  }, [mediaId, version, from, to]);
  return <canvas className="waveform" ref={canvas} />;
}

function EditTag() {
  return (
    <span className="edit-tag">
      <Bot size={10} strokeWidth={2} />
      edit
    </span>
  );
}

const signedDb = (g: number) => `${g > 0 ? "+" : g < 0 ? "−" : ""}${Math.abs(g)} dB`;

function trackMeta(track: Track): string {
  if (track.kind === "caption") return `${track.id} · ${track.items.length} ${t.items}`;
  if (track.kind === "audio" && track.clips.length === 1) return `${track.id} · ${signedDb(track.clips[0].gain)}`;
  return `${track.id} · ${track.clips.length} ${t.clips}`;
}

export function Timeline({ project, media, duration, time, playing, flash, pps, height, onZoom, onSeek }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const width = LANE_PAD + Math.max(duration + 5, 10) * pps;
  const x = (s: number) => LANE_PAD + s * pps;

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const px = x(time);
    const visible = el.clientWidth - HEAD_WIDTH;
    if (px < el.scrollLeft || px > el.scrollLeft + visible * 0.85) el.scrollLeft = Math.max(0, px - visible * 0.15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time, pps, playing]);

  // Ctrl/Cmd + wheel zooms. A native non-passive listener is needed so the
  // browser's own page zoom can be prevented.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      onZoom(Math.min(MAX_PPS, Math.max(MIN_PPS, ppsRef.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onZoom]);

  const seekFromEvent = (e: MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, (e.clientX - rect.left - LANE_PAD) / pps)));
  };

  // Seconds between labelled ticks: the smallest step that keeps labels ~64 px apart.
  const step = RULER_STEPS.find((s) => s * pps >= 64) ?? RULER_STEPS[RULER_STEPS.length - 1];
  const ticks: { s: number; major: boolean }[] = [];
  for (let i = 0; (i * step) / 2 <= duration + 5; i++) ticks.push({ s: (i * step) / 2, major: i % 2 === 0 });

  const mediaVersion = (id: string) => `${project.media[id]?.path}:${media[id]?.duration}`;
  const bodyHeight = RULER_HEIGHT + project.tracks.reduce((h, tr) => h + ROW_HEIGHT[tr.kind], 0);

  const clipBox = (id: string, kind: Track["kind"], from: number, to: number, extra = "") => ({
    className: `clip clip-${kind} ${flash.has(id) ? "changed" : ""} ${extra}`,
    style: { left: x(from) + 1, width: Math.max(4, (to - from) * pps - 2) },
  });

  const mediaClip = (c: VideoClip | AudioClip, kind: "video" | "audio") => {
    const info = media[c.media];
    const bad = info?.hdr || info?.missing;
    const w = Math.max(4, (clipEnd(c) - c.at) * pps - 2);
    const Icon = kind === "video" ? Film : Volume2;
    const audio = kind === "audio" ? (c as AudioClip) : undefined;
    const len = c.out - c.in;
    return (
      <div key={c.id} {...clipBox(c.id, kind, c.at, clipEnd(c), bad ? "bad" : "")} title={`${c.id} · ${c.media} ${timecode(c.in, 2)}–${timecode(c.out, 2)} @ ${timecode(c.at, 2)}`}>
        <span className="clip-edge" />
        <div className="clip-label">
          <Icon size={14} strokeWidth={1.5} className="clip-icon" />
          <span className="clip-name">{c.label ?? c.media}</span>
          <span className="clip-meta mono">{audio ? signedDb(audio.gain) : `${c.in.toFixed(1)} → ${c.out.toFixed(1)}`}</span>
        </div>
        {audio && info?.hasAudio && <Waveform mediaId={c.media} version={mediaVersion(c.media)} from={c.in} to={c.out} />}
        {audio && (audio.fadeIn > 0 || audio.fadeOut > 0) && (
          <svg className="fades" width={w} height="100%" preserveAspectRatio="none" viewBox={`0 0 ${w} 10`} aria-hidden>
            {audio.fadeIn > 0 && <path d={`M0 0 L${(audio.fadeIn / len) * w} 0 L0 10 Z`} />}
            {audio.fadeOut > 0 && <path d={`M${w - (audio.fadeOut / len) * w} 0 L${w} 0 L${w} 10 Z`} />}
          </svg>
        )}
        {flash.has(c.id) && w > 90 && <EditTag />}
      </div>
    );
  };

  return (
    <div className={`timeline ${height === undefined ? "" : "resized"}`} ref={scroller} style={{ height }}>
      <div className="timeline-inner" style={{ width: HEAD_WIDTH + width, height: bodyHeight }}>
        <div className="tl-row" style={{ height: RULER_HEIGHT }}>
          <div className="tl-head tl-corner caption-text muted">
            {project.tracks.length} {t.tracks} · {duration.toFixed(1)} s
          </div>
          <div className="lane ruler" style={{ width }} onMouseDown={seekFromEvent}>
            {ticks.map(({ s, major }) => (
              <div key={s} className={`tick ${major ? "major" : ""}`} style={{ left: x(s) }}>
                {major && <span>{duration < 60 ? `${s}s` : timecode(s, 0)}</span>}
              </div>
            ))}
            {project.notes.map((n) => {
              const Icon = n.done ? Check : n.author === "agent" ? Bot : MessageSquare;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={`note-marker ${n.done ? "done" : n.author === "agent" ? "agent" : "you"} ${flash.has(n.id) ? "changed" : ""}`}
                  style={{ left: x(n.t) }}
                  title={`${timecode(n.t, 2)} · ${n.text}`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onSeek(n.t);
                  }}
                >
                  <span className="note-marker-head">
                    <Icon size={11} strokeWidth={2} />
                  </span>
                  <span className="note-marker-stem" />
                </button>
              );
            })}
          </div>
        </div>

        {project.tracks.map((track) => {
          const Icon = TRACK_ICON[track.kind];
          return (
            <div key={track.id} className={`tl-row tl-row-${track.kind}`} style={{ height: ROW_HEIGHT[track.kind] }}>
              <div className={`tl-head ${flash.has(track.id) ? "changed" : ""}`}>
                <span className={`track-bar track-bar-${track.kind}`} />
                <Icon size={16} strokeWidth={1.5} className="secondary" />
                <span className="tl-head-text">
                  <b>{track.name ?? TRACK_NAME[track.kind]}</b>
                  <span className="caption-text muted">{trackMeta(track)}</span>
                </span>
              </div>
              <div className="lane" style={{ width }} onMouseDown={seekFromEvent}>
                {track.kind === "caption"
                  ? track.items.map((c) => (
                      <div key={c.id} {...clipBox(c.id, "caption", c.start, c.end)} title={`${c.id} · ${timecode(c.start, 2)}–${timecode(c.end, 2)}`}>
                        <span className="clip-edge" />
                        <span className="clip-name caption-runs">
                          {captionRuns(c.text).map((run, i) => (
                            <span key={i} className={run.highlight ? "hl" : undefined}>
                              {run.text}
                            </span>
                          ))}
                        </span>
                        {flash.has(c.id) && (c.end - c.start) * pps > 120 && <EditTag />}
                      </div>
                    ))
                  : track.clips.map((c) => mediaClip(c, track.kind))}
              </div>
            </div>
          );
        })}

        <div className="playhead" style={{ left: HEAD_WIDTH + x(time) }}>
          <svg width="13" height="14" viewBox="0 0 13 14" aria-hidden>
            <path d="M0 2a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6.2a2 2 0 0 1-.7 1.5L7.8 13.4a2 2 0 0 1-2.6 0L.7 9.7A2 2 0 0 1 0 8.2Z" />
          </svg>
        </div>
      </div>
    </div>
  );
}
