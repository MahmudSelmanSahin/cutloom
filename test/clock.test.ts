import { test } from "node:test";
import assert from "node:assert/strict";
import { nextTime } from "../web/src/clock.ts";

const clip = { at: 10, in: 30, out: 40 };
const video = (extra: Partial<{ currentTime: number; paused: boolean; seeking: boolean; readyState: number }> = {}) => ({
  currentTime: 32,
  paused: false,
  seeking: false,
  readyState: 4,
  ...extra,
});

test("follows the video element while it plays the clip", () => {
  assert.equal(nextTime(11.7, 0.016, clip, video()), 12);
});

test("holds the playhead while the video buffers or seeks", () => {
  assert.equal(nextTime(12, 0.016, clip, video({ readyState: 2 })), 12);
  assert.equal(nextTime(12, 0.016, clip, video({ seeking: true })), 12);
});

test("uses the wall clock with no playing video", () => {
  assert.equal(nextTime(5, 0.5, undefined, undefined), 5.5);
  assert.equal(nextTime(12, 0.5, clip, video({ paused: true })), 12.5);
});

test("uses the wall clock when the element is still on another clip", () => {
  assert.equal(nextTime(12, 0.5, clip, video({ currentTime: 3 })), 12.5);
});
