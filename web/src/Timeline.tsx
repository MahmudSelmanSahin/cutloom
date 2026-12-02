import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import type { MediaInfo, Project } from "../../shared/schema.ts";
import { clipEnd } from "../../shared/schema.ts";
import { timecode } from "./format.ts";
import { loadPeaks } from "./useProject.ts";

interface Props {
  project: Project;
  media: Record<string, MediaInfo>;
  duration: number;
  time: number;
  playing: boolean;
  flash: Set<string>;
  onSeek: (t: number) => void;
}

const LABEL_WIDTH = 112;
const ROW_HEIGHT: Record<string, number> = { video: 64, audio: 56, caption: 40 };

function Waveform({ mediaId, version, from, to, color }: { mediaId: string; version: string; from: number; to: number; color: string }) {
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
      ctx.fillStyle = color;
      const span = (to - from) * rate;
      for (let x = 0; x < w; x++) {
        const i = Math.floor(from * rate + (x / w) * span);
        const v = peaks[i] ?? 0;
        const bar = Math.max(1, v * h * 0.9);
        ctx.fillRect(x, (h - bar) / 2, 1, bar);
      }
    });
    return () => {
      alive = false;
    };
  }, [mediaId, version, from, to, color]);
  return <canvas className="waveform" ref={canvas} />;
}

export function Timeline({ project, media, duration, time, playing, flash, onSeek }: Props) {
  const [pps, setPps] = useState(40);
  const scroller = useRef<HTMLDivElement>(null);
  const width = Math.max(duration + 5, 10) * pps;

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const x = time * pps;
    const visible = el.clientWidth - LABEL_WIDTH;
    if (x < el.scrollLeft || x > el.scrollLeft + visible * 0.85) el.scrollLeft = Math.max(0, x - visible * 0.15);
  }, [time, pps, playing]);

  const seekFromEvent = (e: MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, (e.clientX - rect.left) / pps)));
  };

  // Ctrl/Cmd + wheel zooms the timeline. A native non-passive listener is needed
  // so the browser's own page zoom can be prevented.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setPps((v) => Math.min(400, Math.max(4, v * (e.deltaY < 0 ? 1.15 : 1 / 1.15))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const step = pps >= 80 ? 1 : pps >= 30 ? 2 : pps >= 12 ? 5 : 10;
  const ticks: number[] = [];
  for (let s = 0; s <= duration + 5; s += step) ticks.push(s);

  const mediaVersion = (id: string) => `${project.media[id]?.path}:${media[id]?.duration}`;

  return (
    <div className="timeline">
      <div className="timeline-tools">
        <button onClick={() => setPps((v) => Math.max(4, v / 1.5))}>−</button>
        <button onClick={() => setPps((v) => Math.min(400, v * 1.5))}>+</button>
        <span className="muted">{timecode(time, 2)} / {timecode(duration, 2)}</span>
      </div>
      <div className="timeline-scroll" ref={scroller}>
        <div className="timeline-inner" style={{ width: width + LABEL_WIDTH }}>
          <div className="row ruler-row">
            <div className="label" />
            <div className="lane ruler" style={{ width }} onMouseDown={seekFromEvent}>
              {ticks.map((s) => (
                <div key={s} className="tick" style={{ left: s * pps }}>
                  <span>{timecode(s, 0)}</span>
                </div>
              ))}
              {project.notes.map((n) => (
                <div
                  key={n.id}
                  className={`note-marker ${n.done ? "done" : ""} ${flash.has(n.id) ? "flash" : ""}`}
                  style={{ left: n.t * pps }}
                  title={n.text}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onSeek(n.t);
                  }}
                />
              ))}
            </div>
          </div>

          {project.tracks.map((track) => (
            <div key={track.id} className={`row track-${track.kind}`} style={{ height: ROW_HEIGHT[track.kind] }}>
              <div className={`label ${flash.has(track.id) ? "flash" : ""}`}>
                <span className="kind">{track.kind}</span>
                <span>{track.name ?? track.id}</span>
              </div>
              <div className="lane" style={{ width }} onMouseDown={seekFromEvent}>
                {track.kind === "caption"
                  ? track.items.map((c) => (
                      <div
                        key={c.id}
                        className={`item caption-item ${flash.has(c.id) ? "flash" : ""}`}
                        style={{ left: c.start * pps, width: Math.max(2, (c.end - c.start) * pps) }}
                        title={`${c.id} · ${timecode(c.start, 2)}–${timecode(c.end, 2)}`}
                      >
                        {c.text.replaceAll("*", "")}
                      </div>
                    ))
                  : track.clips.map((c) => {
                      const info = media[c.media];
                      const bad = info?.hdr || info?.missing;
                      return (
                        <div
                          key={c.id}
                          className={`item clip ${flash.has(c.id) ? "flash" : ""} ${bad ? "bad" : ""}`}
                          style={{ left: c.at * pps, width: Math.max(2, (clipEnd(c) - c.at) * pps) }}
                          title={`${c.id} · ${c.media} ${timecode(c.in, 2)}–${timecode(c.out, 2)} @ ${timecode(c.at, 2)}`}
                        >
                          {info?.hasAudio && (
                            <Waveform
                              mediaId={c.media}
                              version={mediaVersion(c.media)}
                              from={c.in}
                              to={c.out}
                              color={track.kind === "audio" ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.28)"}
                            />
                          )}
                          <span className="clip-label">{c.label ?? c.id}</span>
                        </div>
                      );
                    })}
              </div>
            </div>
          ))}

          <div className="playhead" style={{ left: LABEL_WIDTH + time * pps }} />
        </div>
      </div>
    </div>
  );
}
