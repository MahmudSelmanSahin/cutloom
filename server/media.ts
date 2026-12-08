import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { MediaInfo } from "../shared/schema.ts";

const HDR_TRANSFERS = new Set(["smpte2084", "arib-std-b67"]);

function run(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolvePromise(Buffer.concat(out)) : reject(new Error(err.trim() || `${cmd} exited with ${code}`))));
  });
}

const cache = new Map<string, { mtime: number; value: unknown }>();

async function cached<T>(key: string, file: string, make: () => Promise<T>): Promise<T> {
  const mtime = (await stat(file)).mtimeMs;
  const hit = cache.get(key);
  if (hit && hit.mtime === mtime) return hit.value as T;
  const value = await make();
  cache.set(key, { mtime, value });
  return value;
}

export async function probe(file: string): Promise<MediaInfo> {
  try {
    await stat(file);
  } catch {
    return { duration: 0, hasVideo: false, hasAudio: false, hdr: false, missing: true };
  }
  return cached(`probe:${file}`, file, async () => {
    const out = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,color_transfer,color_primaries:format=duration", "-of", "json", file]);
    const data = JSON.parse(out.toString()) as {
      streams: { codec_type: string; width?: number; height?: number; color_transfer?: string; color_primaries?: string }[];
      format: { duration?: string };
    };
    const video = data.streams.find((s) => s.codec_type === "video");
    const transfer = video?.color_transfer;
    const primaries = video?.color_primaries;
    return {
      duration: Number(data.format.duration ?? 0),
      width: video?.width,
      height: video?.height,
      hasVideo: Boolean(video),
      hasAudio: data.streams.some((s) => s.codec_type === "audio"),
      colorTransfer: transfer,
      colorPrimaries: primaries,
      hdr: (transfer !== undefined && HDR_TRANSFERS.has(transfer)) || primaries === "bt2020",
    };
  });
}

/** Peak amplitude (0–1) per 1/`rate` second, for drawing waveforms. */
export async function peaks(file: string, rate = 50): Promise<number[]> {
  return cached(`peaks:${rate}:${file}`, file, async () => {
    const sampleRate = 8000;
    const pcm = await run("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(sampleRate), "-f", "s16le", "-"]);
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2));
    const bucket = sampleRate / rate;
    const result: number[] = [];
    for (let i = 0; i < samples.length; i += bucket) {
      let max = 0;
      const end = Math.min(samples.length, i + bucket);
      for (let j = i; j < end; j++) max = Math.max(max, Math.abs(samples[j]));
      result.push(Math.round((max / 32768) * 1000) / 1000);
    }
    return result;
  });
}

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

/** Serves a file with HTTP range support so the browser can seek. */
export async function serveFile(req: IncomingMessage, res: ServerResponse, file: string): Promise<void> {
  const { size } = await stat(file);
  const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (!range) {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    createReadStream(file).pipe(res);
    return;
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${size}` });
    res.end();
    return;
  }
  res.writeHead(206, {
    "Content-Type": type,
    "Content-Length": end - start + 1,
    "Content-Range": `bytes ${start}-${end}/${size}`,
    "Accept-Ranges": "bytes",
  });
  createReadStream(file, { start, end }).pipe(res);
}
