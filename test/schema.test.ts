import { test } from "node:test";
import assert from "node:assert/strict";
import { Project, captionRuns, projectDuration } from "../shared/schema.ts";
import { diffProjects } from "../web/src/diff.ts";

const project = (captionText = "Hello *world*") =>
  Project.parse({
    version: 1,
    media: { a: { path: "a.mp4" } },
    tracks: [
      { id: "v", kind: "video", clips: [{ id: "c1", media: "a", in: 2, out: 5, at: 1 }] },
      { id: "t", kind: "caption", items: [{ id: "x", text: captionText, start: 0, end: 6 }] },
    ],
  });

test("applies defaults and computes duration", () => {
  const p = project();
  assert.equal(p.width, 1080);
  assert.equal(p.captionStyle.highlight, "#FFD21F");
  assert.equal(projectDuration(p), 6);
});

test("rejects duplicate ids, unknown media and inverted ranges", () => {
  const result = Project.safeParse({
    version: 1,
    media: {},
    tracks: [{ id: "v", kind: "video", clips: [{ id: "v", media: "nope", in: 3, out: 1, at: 0 }] }],
  });
  assert.equal(result.success, false);
  const messages = result.error!.issues.map((i) => i.message).join("\n");
  assert.match(messages, /duplicate id "v"/);
  assert.match(messages, /unknown media "nope"/);
  assert.match(messages, /out must be after in/);
});

test("splits highlighted caption words", () => {
  assert.deepEqual(captionRuns("a *b c* d"), [
    { text: "a ", highlight: false },
    { text: "b c", highlight: true },
    { text: " d", highlight: false },
  ]);
});

test("diff reports what changed by id", () => {
  const changes = diffProjects(project(), project("Hello there"));
  assert.equal(changes.length, 1);
  assert.equal(changes[0].id, "x");
  assert.equal(changes[0].type, "changed");
  assert.match(changes[0].detail, /text:/);
});
