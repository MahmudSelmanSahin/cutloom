# Cutloom — guide for Claude

Cutloom is an open-source (MIT) video editor built so the maintainer can watch an AI agent edit in real time and steer it. The project lives in a plain JSON file that the agent writes; the app watches it and redraws the timeline and preview instantly.

## Working rules

- **Plan before building.** Don't start a new feature until the plan and tools for it are agreed with the maintainer.
- **Design in Figma first.** Any new screen or visible UI change is designed in Figma and approved by the maintainer before it is coded. The Figma file follows the Agentloom layout: Cover, Foundations (tokens, light + dark), Components, Screens.
- Maintainer speaks Turkish. Reply in Turkish; write code, comments, commits and public docs in English.
- Project notes live in the Obsidian vault: `~/obsidian kasa/Claude/Cutloom` (plan, roadmap, decisions, session notes). Update the session note at the end of each session.

## Git workflow (required)

- `main`: released versions only, tagged `vX.Y.Z` (SemVer). Never commit to it directly.
- `develop`: default integration branch. Changes land here through PRs.
- Branch off `develop` and PR back into `develop`:
  `feature/<kebab-name>`, `fix/…`, `docs/…`, `chore/…`, `refactor/…`, `test/…`
- `release/x.y.z` from develop → merge into `main` (tag) and back into `develop`.
- `hotfix/x.y.z` from main → merge into `main` (tag) and `develop`.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:` …).
- **No AI attribution.** All commits, PRs, tags and releases are authored by the maintainer's own account. Never add `Co-Authored-By: Claude`, "Generated with Claude Code" or similar lines.

## Editing a project as the agent

- The project is a `*.cutloom.json` file; schema in `shared/schema.ts`. Keep ids stable: the change feed and highlights are keyed by id.
- Write the whole file in one go (or write a temp file and rename). The app shows the last valid version while the file is invalid.
- Read `notes` before and after each pass. Mark notes you handled with `"done": true` and add your own with `"author": "agent"` to explain what you changed.
- Check exports from the rendered file (frames and audio), not from the preview.

## Layout

- `shared/` – schema, types and helpers used by both sides
- `server/` – Node server: file watching, SSE, media/peaks, notes API, FFmpeg export (`node server/cli.ts`)
- `web/` – React UI (Vite)
- `test/` – `node --test` unit tests
- `scripts/make-demo.ts` – synthetic demo media
