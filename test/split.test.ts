import { test } from "node:test";
import assert from "node:assert/strict";
import { FIXED_ROWS, MIN_PREVIEW, MIN_TIMELINE, clampTimeline, parseHeight } from "../web/src/split.ts";

test("keeps a height that leaves room for both sides", () => {
  assert.equal(clampTimeline(300.4, 852), 300);
});

test("never shrinks the timeline or the preview below their minimum", () => {
  assert.equal(clampTimeline(10, 852), MIN_TIMELINE);
  assert.equal(clampTimeline(5000, 852), 852 - FIXED_ROWS - MIN_PREVIEW);
  assert.equal(clampTimeline(300, 100), MIN_TIMELINE);
});

test("ignores missing or broken stored heights", () => {
  assert.equal(parseHeight("240"), 240);
  for (const raw of [null, "", "abc", "-5", "12"]) assert.equal(parseHeight(raw), undefined);
});
