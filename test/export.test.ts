import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExport } from "../server/export.ts";
import { Project } from "../shared/schema.ts";
import type { MediaInfo } from "../shared/schema.ts";

const info = (extra: Partial<MediaInfo> = {}): MediaInfo => ({ duration: 10, hasVideo: true, hasAudio: true, hdr: false, ...extra });

const base = (clips: { id: string; in: number; out: number; at: number }[]) =>
  Project.parse({
    version: 1,
    media: { a: { path: "a.mp4" }, m: { path: "m.wav" } },
    tracks: [
      { id: "v", kind: "video", clips: clips.map((c) => ({ ...c, media: "a" })) },
      { id: "s", kind: "audio", clips: [{ id: "mus", media: "m", in: 0, out: 4, at: 1, gain: -12 }] },
    ],
  });

const filter = (args: string[]) => args[args.indexOf("-filter_complex") + 1];

test("fills gaps with black and silence, and mixes music", () => {
  const plan = buildExport(base([{ id: "c1", in: 0, out: 2, at: 1 }]), { a: info(), m: info({ hasVideo: false }) }, (id) => `/media/${id}`, [], "out.mp4");
  const graph = filter(plan.args);
  assert.equal(plan.duration, 5);
  assert.match(graph, /^color=c=black:s=1080x1920:r=30:d=1,format=yuv420p,setsar=1\[v0\]/);
  assert.match(graph, /color=c=black:s=1080x1920:r=30:d=2,.*\[v2\]/);
  assert.match(graph, /concat=n=3:v=1:a=1/);
  assert.match(graph, /adelay=1000\|1000/);
  assert.match(graph, /amix=inputs=2:duration=first:normalize=0/);
  assert.deepEqual(plan.args.filter((a) => a.startsWith("/media/")), ["/media/a", "/media/m"]);
});

test("trims overlapping clips and warns", () => {
  const plan = buildExport(
    base([
      { id: "c1", in: 0, out: 3, at: 0 },
      { id: "c2", in: 5, out: 8, at: 2 },
    ]),
    { a: info(), m: info() },
    (id) => id,
    [],
    "out.mp4",
  );
  assert.match(filter(plan.args), /trim=start=6:end=8/);
  assert.equal(plan.warnings.length, 1);
});

test("refuses HDR media", () => {
  assert.throws(
    () => buildExport(base([{ id: "c1", in: 0, out: 2, at: 0 }]), { a: info({ hdr: true }), m: info() }, (id) => id, [], "out.mp4"),
    /HDR/,
  );
});

test("overlays captions in order", () => {
  const plan = buildExport(
    base([{ id: "c1", in: 0, out: 5, at: 0 }]),
    { a: info(), m: info() },
    (id) => id,
    [
      { file: "0.png", start: 0, end: 1, y: 1000 },
      { file: "1.png", start: 1, end: 2, y: 1000 },
    ],
    "out.mp4",
  );
  const graph = filter(plan.args);
  assert.match(graph, /\[vbase\]\[1:v\]overlay=x=0:y=1000:enable='between\(t,0,1\)'\[vc0\]/);
  assert.match(graph, /\[vc0\]\[2:v\]overlay/);
  assert.match(graph, /\[vc1\]setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709/);
  assert.ok(plan.args.includes("[vout]"));
  // Music comes after the caption images.
  assert.match(graph, /\[3:a\]atrim=start=0:end=4/);
});

test("gives every clip its own input so a file can be reused", () => {
  const plan = buildExport(
    base([
      { id: "c1", in: 0, out: 2, at: 0 },
      { id: "c2", in: 4, out: 6, at: 2 },
    ]),
    { a: info(), m: info() },
    (id) => id,
    [],
    "out.mp4",
  );
  const graph = filter(plan.args);
  assert.match(graph, /\[0:a\]atrim=start=0:end=2/);
  assert.match(graph, /\[1:a\]atrim=start=4:end=6/);
  assert.match(graph, /\[2:a\]atrim=start=0:end=4/);
});
