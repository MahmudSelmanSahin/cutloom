import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AudioClip, MediaInfo, Project, VideoClip } from "../../shared/schema.ts";
import { captionRuns, clipEnd, dbToGain } from "../../shared/schema.ts";
import { nextTime } from "./clock.ts";

interface Props {
  project: Project;
  media: Record<string, MediaInfo>;
  duration: number;
  time: number;
  playing: boolean;
  onTime: (t: number) => void;
  onEnded: () => void;
}

const DRIFT = 0.2;

function activeVideo(p: Project, t: number): VideoClip | undefined {
  const track = p.tracks.find((tr) => tr.kind === "video");
  if (track?.kind !== "video") return undefined;
  // At the very end of a clip (the playhead parked at the end) keep its last frame.
  return track.clips.find((c) => t >= c.at && t < clipEnd(c)) ?? track.clips.find((c) => t > c.at && t <= clipEnd(c) + 1e-6);
}

function audioClips(p: Project): AudioClip[] {
  return p.tracks.flatMap((tr) => (tr.kind === "audio" ? tr.clips : []));
}

function audioGain(c: AudioClip, t: number): number {
  const local = t - c.at;
  const len = c.out - c.in;
  let g = dbToGain(c.gain);
  if (c.fadeIn > 0 && local < c.fadeIn) g *= Math.max(0, local / c.fadeIn);
  if (c.fadeOut > 0 && local > len - c.fadeOut) g *= Math.max(0, (len - local) / c.fadeOut);
  return Math.min(1, g);
}

function setSource(el: HTMLMediaElement, mediaId: string) {
  if (el.dataset.media === mediaId) return;
  el.dataset.media = mediaId;
  el.src = `/media/${encodeURIComponent(mediaId)}`;
}

/**
 * Plays the timeline. The active video element is the master clock (see
 * nextTime); audio elements are kept within a small drift of the playhead.
 */
export function Preview({ project, media, duration, time, playing, onTime, onEnded }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const audios = useRef(new Map<string, HTMLAudioElement>());
  const timeRef = useRef(time);
  const projectRef = useRef(project);
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  timeRef.current = time;
  projectRef.current = project;

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setScale(el.clientWidth / project.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [project.width]);

  // Sync media elements to the playhead.
  const sync = (t: number, isPlaying: boolean) => {
    const p = projectRef.current;
    const v = video.current;
    const clip = activeVideo(p, t);
    if (v) {
      if (clip && media[clip.media]?.hasVideo) {
        setSource(v, clip.media);
        v.style.visibility = "visible";
        const target = Math.min(clip.in + (t - clip.at), clip.out - 0.5 / p.fps);
        v.volume = Math.min(1, dbToGain(clip.volume));
        if (isPlaying) {
          if (v.paused) {
            v.currentTime = target;
            void v.play().catch(() => {});
          } else if (Math.abs(v.currentTime - target) > DRIFT) v.currentTime = target;
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - target) > 0.5 / p.fps) v.currentTime = target;
        }
      } else {
        if (!v.paused) v.pause();
        v.style.visibility = "hidden";
      }
    }
    for (const c of audioClips(p)) {
      const el = audios.current.get(c.id);
      if (!el) continue;
      const active = t >= c.at && t < clipEnd(c);
      if (!active || !isPlaying) {
        if (!el.paused) el.pause();
        continue;
      }
      setSource(el, c.media);
      const target = c.in + (t - c.at);
      el.volume = audioGain(c, t);
      if (el.paused) {
        el.currentTime = target;
        void el.play().catch(() => {});
      } else if (Math.abs(el.currentTime - target) > DRIFT) el.currentTime = target;
    }
  };

  useEffect(() => {
    if (!playing) {
      sync(timeRef.current, false);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const prev = timeRef.current;
      const clip = activeVideo(projectRef.current, prev);
      const v = video.current;
      const following = clip && v && v.dataset.media === clip.media && v.style.visibility !== "hidden" ? v : undefined;
      let t = nextTime(prev, dt, clip, following);
      if (t >= duration) {
        t = duration;
        sync(t, false);
        onTime(t);
        onEnded();
        return;
      }
      sync(t, true);
      onTime(t);
      raf = requestAnimationFrame(tick);
    };
    sync(timeRef.current, true);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration]);

  // Seeking while paused, or the project changing under the playhead.
  useEffect(() => {
    if (!playing) sync(time, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time, project, playing]);

  const style = project.captionStyle;
  const captions = project.tracks.flatMap((tr) => (tr.kind === "caption" ? tr.items.filter((c) => time >= c.start && time < c.end) : []));

  return (
    <div className="preview">
      <div className="frame" ref={frame} style={{ aspectRatio: `${project.width} / ${project.height}` }}>
        <video ref={video} playsInline preload="auto" />
        {captions.map((c) => (
          <div
            key={c.id}
            className="caption"
            style={{
              top: `${style.y * 100}%`,
              fontSize: style.size * scale,
              color: style.color,
              WebkitTextStroke: `${style.strokeWidth * 2 * scale}px ${style.stroke}`,
              fontFamily: style.font ? `"CutloomCaption", "Helvetica Neue", Arial, sans-serif` : undefined,
            }}
          >
            {captionRuns(c.text).map((run, i) => (
              <span key={i} style={run.highlight ? { color: style.highlight } : undefined}>
                {run.text}
              </span>
            ))}
          </div>
        ))}
      </div>
      {audioClips(project).map((c) => (
        <audio
          key={c.id}
          preload="auto"
          ref={(el) => {
            if (el) {
              setSource(el, c.media);
              audios.current.set(c.id, el);
            }
            else audios.current.delete(c.id);
          }}
        />
      ))}
    </div>
  );
}
