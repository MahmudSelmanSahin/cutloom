import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clipEnd, projectDuration } from "../shared/schema.ts";
import type { MediaInfo, Project, VideoClip } from "../shared/schema.ts";
import { captionFamily, renderCaption } from "./captions.ts";

export interface CaptionImage {
  file: string;
  start: number;
  end: number;
  /** Top edge in pixels. */
  y: number;
}

export interface ExportPlan {
  args: string[];
  duration: number;
  warnings: string[];
}

const f = (n: number) => Number(n.toFixed(4)).toString();

/**
 * Builds the FFmpeg arguments for a project. The first video track is the main
 * picture; gaps become black. Every audio track is mixed on top of the clips' own sound.
 */
export function buildExport(
  project: Project,
  media: Record<string, MediaInfo>,
  resolveMedia: (id: string) => string,
  captions: CaptionImage[],
  output: string,
): ExportPlan {
  const { width: W, height: H, fps } = project;
  const duration = projectDuration(project);
  const warnings: string[] = [];
  const inputs: string[] = [];
  let inputCount = 0;
  // A filtergraph can read each input stream only once, so every clip gets its own input.
  const addInput = (file: string) => {
    inputs.push("-i", file);
    return inputCount++;
  };
  const input = (id: string) => addInput(resolveMedia(id));

  const hdr = Object.entries(media).filter(([, m]) => m.hdr).map(([id]) => id);
  if (hdr.length) throw new Error(`HDR media cannot be exported, convert to bt709 first: ${hdr.join(", ")}`);
  const missing = Object.entries(media).filter(([, m]) => m.missing).map(([id]) => id);
  if (missing.length) throw new Error(`Missing media: ${missing.join(", ")}`);

  const videoTracks = project.tracks.filter((t) => t.kind === "video");
  if (videoTracks.length > 1) warnings.push("Only the first video track is exported in v0.1.");
  const clips: VideoClip[] = [...(videoTracks[0]?.clips ?? [])].sort((a, b) => a.at - b.at);

  const filters: string[] = [];
  const segments: string[] = [];
  let cursor = 0;
  let n = 0;
  const gap = (dur: number) => {
    filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${f(dur)},format=yuv420p,setsar=1[v${n}]`);
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${f(dur)},asetpts=PTS-STARTPTS[a${n}]`);
    segments.push(`[v${n}][a${n}]`);
    n++;
  };
  for (const clip of clips) {
    let start = clip.in;
    if (clip.at < cursor) {
      start += cursor - clip.at;
      warnings.push(`Clip ${clip.id} overlaps the previous clip; its start was trimmed.`);
      if (start >= clip.out) continue;
    } else if (clip.at > cursor + 1e-3) gap(clip.at - cursor);
    const len = clip.out - start;
    const i = input(clip.media);
    filters.push(
      `[${i}:v]trim=start=${f(start)}:end=${f(clip.out)},setpts=PTS-STARTPTS,fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p[v${n}]`,
    );
    if (media[clip.media]?.hasAudio) {
      filters.push(`[${i}:a]atrim=start=${f(start)}:end=${f(clip.out)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${clip.volume}dB[a${n}]`);
    } else {
      filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${f(len)},asetpts=PTS-STARTPTS[a${n}]`);
    }
    segments.push(`[v${n}][a${n}]`);
    n++;
    cursor = Math.max(cursor, clipEnd(clip));
  }
  if (duration > cursor + 1e-3) gap(duration - cursor);
  filters.push(`${segments.join("")}concat=n=${n}:v=1:a=1[vbase][abase]`);

  let video = "vbase";
  captions.forEach((cap, k) => {
    const i = addInput(cap.file);
    filters.push(`[${video}][${i}:v]overlay=x=0:y=${Math.round(cap.y)}:enable='between(t,${f(cap.start)},${f(cap.end)})'[vc${k}]`);
    video = `vc${k}`;
  });

  // Tag the output as bt709; FFmpeg drops the -color_* flags when frames come out of a filtergraph.
  filters.push(`[${video}]setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]`);
  video = "vout";

  const mix = ["[abase]"];
  for (const track of project.tracks) {
    if (track.kind !== "audio") continue;
    for (const clip of track.clips) {
      if (!media[clip.media]?.hasAudio) continue;
      const i = input(clip.media);
      const len = clip.out - clip.in;
      const delay = Math.round(clip.at * 1000);
      const fades = [
        clip.fadeIn > 0 ? `afade=t=in:st=0:d=${f(clip.fadeIn)}` : "",
        clip.fadeOut > 0 ? `afade=t=out:st=${f(Math.max(0, len - clip.fadeOut))}:d=${f(clip.fadeOut)}` : "",
      ].filter(Boolean);
      const label = `m${mix.length}`;
      filters.push(
        [`[${i}:a]atrim=start=${f(clip.in)}:end=${f(clip.out)}`, "asetpts=PTS-STARTPTS", "aformat=sample_rates=48000:channel_layouts=stereo", `volume=${clip.gain}dB`, ...fades, `adelay=${delay}|${delay}`].join(",") + `[${label}]`,
      );
      mix.push(`[${label}]`);
    }
  }
  const audio = mix.length > 1 ? "amixed" : "abase";
  if (mix.length > 1) filters.push(`${mix.join("")}amix=inputs=${mix.length}:duration=first:normalize=0[amixed]`);

  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-progress",
    "pipe:1",
    ...inputs,
    "-filter_complex",
    filters.join(";"),
    "-map",
    `[${video}]`,
    "-map",
    `[${audio}]`,
    "-t",
    f(duration),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    "-movflags",
    "+faststart",
    output,
  ];
  return { args, duration, warnings };
}

/** Renders caption PNGs into a temp folder; returns their placement. */
export async function prepareCaptions(project: Project, fontFile: string | undefined): Promise<{ dir: string; images: CaptionImage[] }> {
  const dir = await mkdtemp(join(tmpdir(), "cutloom-"));
  const family = captionFamily(fontFile);
  const images: CaptionImage[] = [];
  for (const track of project.tracks) {
    if (track.kind !== "caption") continue;
    for (const item of track.items) {
      if (!item.text.trim()) continue;
      const { png, height } = renderCaption(item.text, project.captionStyle, project.width, family);
      const file = join(dir, `${images.length}.png`);
      await writeFile(file, png);
      images.push({ file, start: item.start, end: item.end, y: project.captionStyle.y * project.height - height / 2 });
    }
  }
  return { dir, images };
}

export async function runExport(
  project: Project,
  media: Record<string, MediaInfo>,
  resolveMedia: (id: string) => string,
  fontFile: string | undefined,
  output: string,
  onProgress: (progress: number) => void,
): Promise<string[]> {
  const { dir, images } = await prepareCaptions(project, fontFile);
  try {
    const plan = buildExport(project, media, resolveMedia, images, output);
    await new Promise<void>((resolvePromise, reject) => {
      const child = spawn("ffmpeg", plan.args, { stdio: ["ignore", "pipe", "pipe"] });
      let err = "";
      child.stdout.on("data", (d: Buffer) => {
        const match = /out_time_us=(\d+)/.exec(d.toString());
        if (match && plan.duration > 0) onProgress(Math.min(1, Number(match[1]) / 1e6 / plan.duration));
      });
      child.stderr.on("data", (d: Buffer) => (err += d.toString()));
      child.on("error", reject);
      child.on("close", (code) => (code === 0 ? resolvePromise() : reject(new Error(err.trim() || `ffmpeg exited with ${code}`))));
    });
    return plan.warnings;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
