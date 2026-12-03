# Cutloom

An open-source video editor built so you can **watch an AI agent edit in real time** and steer it.

The whole edit lives in one JSON file. An agent (or a script, or you in a text editor) writes the file; Cutloom watches it and redraws the timeline and preview the moment it changes, highlighting what moved. You leave timestamped notes on the timeline, they are saved back into the same file, and the agent reads them.

> Status: v0.1, early. macOS is the main target for now.

## Features

- **Live timeline**: video, caption and audio tracks with waveforms, redrawn on every save
- **Change feed**: each save is diffed by item id, so you see "caption t3 changed: end 9.4 → 7.9" and the item glows on the timeline
- **Preview player**: play, pause, frame step, captions with *highlighted* words
- **Notes**: pause anywhere, press `N`, type; notes are written into the project file
- **Export**: one click to MP4 with FFmpeg (H.264, AAC, tagged bt709); HDR sources are refused instead of producing broken colours
- **Safe while editing**: if the file is half-written or invalid, the last valid version stays on screen with the error shown

## Requirements

- Node.js 22.18 or newer (TypeScript runs natively, no build step for the server)
- FFmpeg and FFprobe on your `PATH`

## Quick start

```sh
npm install
npm run demo
```

`npm run demo` generates synthetic test media in `examples/demo/` and opens the editor at http://localhost:5317. Open `examples/demo/demo.cutloom.json` in any editor, change a caption, save, and watch the timeline.

To open your own project:

```sh
node server/cli.ts --dev path/to/project.cutloom.json
```

## Project file

```json
{
  "version": 1,
  "name": "My video",
  "width": 1080,
  "height": 1920,
  "fps": 30,
  "media": { "a": { "path": "footage/a.mp4" }, "music": { "path": "music.mp3" } },
  "tracks": [
    { "id": "v1", "kind": "video", "clips": [{ "id": "c1", "media": "a", "in": 2.0, "out": 5.5, "at": 0 }] },
    { "id": "cap", "kind": "caption", "items": [{ "id": "t1", "text": "No *perfect* start", "start": 0.2, "end": 2.0 }] },
    { "id": "m", "kind": "audio", "clips": [{ "id": "mus", "media": "music", "in": 0, "out": 30, "at": 0, "gain": -18, "fadeOut": 2 }] }
  ],
  "notes": []
}
```

- Times are in seconds. `in`/`out` are source points, `at` is the position on the timeline.
- Paths are relative to the project file.
- Every clip, caption and note needs a unique `id`; the change feed is keyed by it.
- `captionStyle` sets font file, size, colours, stroke and vertical position.
- The schema lives in [`shared/schema.ts`](shared/schema.ts).

## How it works

```
agent / script ──writes──▶ project.cutloom.json ◀──notes── browser
                                   │
                         server (Node, fs.watch)
                                   │ Server-Sent Events
                                   ▼
                     React timeline + preview + change feed
```

The server serves media with range requests, computes waveforms with FFmpeg and builds the export filtergraph. Captions are drawn to PNGs with `@napi-rs/canvas`, so FFmpeg builds without `drawtext` or `libass` work too.

## Development

```sh
npm run dev -- examples/demo/demo.cutloom.json   # server + Vite with hot reload
npm test                                          # unit tests
npm run typecheck
```

Contributions follow the branch model in [`CLAUDE.md`](CLAUDE.md#git-workflow-required): branch off `develop`, open a PR back into `develop`, Conventional Commits.

## License

[MIT](LICENSE)
