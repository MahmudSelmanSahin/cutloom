// Generates a small demo project with synthetic media, so Cutloom can be tried without any footage.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(fileURLToPath(import.meta.url), "../../examples/demo");
mkdirSync(dir, { recursive: true });

const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
const make = (name: string, args: string[]) => {
  if (!existsSync(join(dir, name))) ffmpeg(...args, join(dir, name));
};

const video = (pattern: string, freq: number) => [
  "-f", "lavfi", "-i", `${pattern}=size=1080x1920:rate=30:duration=8`,
  "-f", "lavfi", "-i", `sine=frequency=${freq}:duration=8`,
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
  "-c:a", "aac", "-shortest",
];
make("a.mp4", video("testsrc2", 330));
make("b.mp4", video("smptehdbars", 440));
make("music.wav", ["-f", "lavfi", "-i", "aevalsrc='0.3*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*2*t))':s=48000:d=20"]);

const project = {
  version: 1,
  name: "Cutloom demo",
  width: 1080,
  height: 1920,
  fps: 30,
  output: "demo-export.mp4",
  media: { a: { path: "a.mp4" }, b: { path: "b.mp4" }, music: { path: "music.wav" } },
  tracks: [
    {
      id: "v1",
      kind: "video",
      name: "Main",
      clips: [
        { id: "c1", media: "a", in: 0, out: 3, at: 0, volume: -12, label: "Intro" },
        { id: "c2", media: "b", in: 1, out: 4, at: 3, volume: -12, label: "Bars" },
        { id: "c3", media: "a", in: 4, out: 7, at: 6.5, volume: -12, label: "Outro" },
      ],
    },
    {
      id: "cap",
      kind: "caption",
      name: "Captions",
      items: [
        { id: "t1", text: "There is no *perfect* start", start: 0.2, end: 2.8 },
        { id: "t2", text: "Stories get better as you go", start: 3.1, end: 5.8 },
        { id: "t3", text: "Let's *begin*", start: 6.6, end: 9.4 },
      ],
    },
    {
      id: "m1",
      kind: "audio",
      name: "Music",
      clips: [{ id: "mus", media: "music", in: 0, out: 9.5, at: 0, gain: -14, fadeIn: 0.5, fadeOut: 1.5 }],
    },
  ],
  notes: [],
};
const file = join(dir, "demo.cutloom.json");
if (!existsSync(file)) writeFileSync(file, JSON.stringify(project, null, 2) + "\n");
console.log(`Demo project: ${file}`);
