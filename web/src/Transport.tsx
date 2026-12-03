import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward, ZoomIn, ZoomOut } from "lucide-react";
import { timecode } from "./format.ts";
import { t } from "./i18n.ts";
import { IconButton } from "./ui.tsx";

export const MIN_PPS = 4;
export const MAX_PPS = 400;

interface Props {
  time: number;
  duration: number;
  fps: number;
  playing: boolean;
  onToggle: () => void;
  onSeek: (t: number) => void;
  pps: number;
  onZoom: (pps: number) => void;
}

// The slider works on a log scale so each step feels the same at any zoom.
const toSlider = (pps: number) => Math.log(pps / MIN_PPS) / Math.log(MAX_PPS / MIN_PPS);
const fromSlider = (v: number) => MIN_PPS * Math.pow(MAX_PPS / MIN_PPS, v);

export function Transport({ time, duration, fps, playing, onToggle, onSeek, pps, onZoom }: Props) {
  const icon = { size: 16, strokeWidth: 1.5 };
  return (
    <div className="transport">
      <IconButton label={t.toStart} onClick={() => onSeek(0)}>
        <SkipBack {...icon} />
      </IconButton>
      <IconButton label={t.prevFrame} onClick={() => onSeek(time - 1 / fps)}>
        <ChevronLeft {...icon} />
      </IconButton>
      <IconButton label={playing ? t.pause : t.play} variant="primary" onClick={onToggle}>
        {playing ? <Pause {...icon} fill="currentColor" /> : <Play {...icon} fill="currentColor" />}
      </IconButton>
      <IconButton label={t.nextFrame} onClick={() => onSeek(time + 1 / fps)}>
        <ChevronRight {...icon} />
      </IconButton>
      <IconButton label={t.toEnd} onClick={() => onSeek(duration)}>
        <SkipForward {...icon} />
      </IconButton>
      <span className="timecode">
        <span>{timecode(time, 2)}</span>
        <span className="muted">/</span>
        <span className="secondary">{timecode(duration, 2)}</span>
      </span>
      <span className="spacer" />
      <IconButton label={t.zoomOut} onClick={() => onZoom(Math.max(MIN_PPS, pps / 1.5))}>
        <ZoomOut {...icon} />
      </IconButton>
      <input
        className="zoom-slider"
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={toSlider(pps)}
        aria-label={t.zoomIn}
        style={{ ["--value" as string]: `${toSlider(pps) * 100}%` }}
        onChange={(e) => onZoom(fromSlider(Number(e.target.value)))}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <IconButton label={t.zoomIn} onClick={() => onZoom(Math.min(MAX_PPS, pps * 1.5))}>
        <ZoomIn {...icon} />
      </IconButton>
    </div>
  );
}
