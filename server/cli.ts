#!/usr/bin/env node
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { MediaInfo, Project, ServerEvent } from "../shared/schema.ts";
import { ProjectFile } from "./project.ts";
import { peaks, probe, serveFile } from "./media.ts";
import { runExport } from "./export.ts";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");

function parseArgs(argv: string[]) {
  const args = { dev: false, port: 5317, file: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dev") args.dev = true;
    else if (a === "--port") args.port = Number(argv[++i]);
    else if (!a.startsWith("--")) args.file = a;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.file) {
  console.error("Usage: cutloom <project.cutloom.json> [--port 5317] [--dev]");
  process.exit(1);
}

const projectFile = new ProjectFile(args.file);
const clients = new Set<ServerResponse>();
let last: { project: Project; media: Record<string, MediaInfo> } | undefined;
let lastError: string | undefined;
let exporting = false;

function send(res: ServerResponse, event: ServerEvent) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}
function broadcast(event: ServerEvent) {
  for (const res of clients) send(res, event);
}

async function reload() {
  const result = await projectFile.load();
  if (!result.ok) {
    lastError = result.error;
    broadcast({ type: "invalid", error: result.error });
    return;
  }
  const media: Record<string, MediaInfo> = {};
  await Promise.all(
    Object.entries(result.project.media).map(async ([id, ref]) => {
      media[id] = await probe(projectFile.resolveMedia(ref.path)).catch(() => ({ duration: 0, hasVideo: false, hasAudio: false, hdr: false, missing: true }));
    }),
  );
  last = { project: result.project, media };
  lastError = undefined;
  broadcast({ type: "project", project: result.project, media, file: projectFile.file });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function mediaPath(id: string): string | undefined {
  const ref = last?.project.media[id];
  return ref ? projectFile.resolveMedia(ref.path) : undefined;
}

function fontFile(): string | undefined {
  const font = last?.project.captionStyle.font;
  return font ? projectFile.resolveMedia(font) : undefined;
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const path = url.pathname;

  if (path === "/api/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    clients.add(res);
    if (last) send(res, { type: "project", ...last, file: projectFile.file });
    if (lastError) send(res, { type: "invalid", error: lastError });
    const ping = setInterval(() => res.write(": ping\n\n"), 20000);
    req.on("close", () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return true;
  }

  const mediaMatch = path.match(/^\/media\/([^/]+)$/);
  if (mediaMatch) {
    const file = mediaPath(decodeURIComponent(mediaMatch[1]));
    if (!file) return json(res, 404, { error: "unknown media" }), true;
    await serveFile(req, res, file);
    return true;
  }

  const peaksMatch = path.match(/^\/api\/peaks\/([^/]+)$/);
  if (peaksMatch) {
    const file = mediaPath(decodeURIComponent(peaksMatch[1]));
    if (!file) return json(res, 404, { error: "unknown media" }), true;
    json(res, 200, { rate: 50, peaks: await peaks(file, 50) });
    return true;
  }

  if (path === "/api/font") {
    const file = fontFile();
    if (!file) return json(res, 404, { error: "no font" }), true;
    await serveFile(req, res, file);
    return true;
  }

  if (path === "/api/notes" && req.method === "POST") {
    const { t, text } = await body(req);
    if (typeof t !== "number" || typeof text !== "string" || !text.trim()) return json(res, 400, { error: "t and text required" }), true;
    json(res, 200, await projectFile.addNote(t, text.trim()));
    return true;
  }

  const doneMatch = path.match(/^\/api\/notes\/([^/]+)\/done$/);
  if (doneMatch && req.method === "POST") {
    const { done } = await body(req);
    await projectFile.setNoteDone(decodeURIComponent(doneMatch[1]), done !== false);
    json(res, 200, { ok: true });
    return true;
  }

  if (path === "/api/export" && req.method === "POST") {
    if (!last) return json(res, 409, { error: "project is not valid" }), true;
    if (exporting) return json(res, 409, { error: "export already running" }), true;
    const { project, media } = last;
    const output = projectFile.resolveMedia(project.output ?? `${project.name.replace(/[^\w.-]+/g, "-")}.mp4`);
    exporting = true;
    json(res, 202, { output });
    broadcast({ type: "export", state: "running", progress: 0, output });
    runExport(project, media, (id) => mediaPath(id)!, fontFile(), output, (progress) => broadcast({ type: "export", state: "running", progress, output }))
      .then(() => broadcast({ type: "export", state: "done", progress: 1, output }))
      .catch((err: Error) => broadcast({ type: "export", state: "error", progress: 0, output, error: err.message }))
      .finally(() => (exporting = false));
    return true;
  }

  return false;
}

const STATIC_TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

async function main() {
  await reload();
  projectFile.watch(() => void reload());

  let vite: { middlewares: (req: IncomingMessage, res: ServerResponse, next: () => void) => void } | undefined;
  const httpServer = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (await api(req, res, url)) return;
      if (vite) return vite.middlewares(req, res, () => json(res, 404, { error: "not found" }));
      const dist = join(ROOT, "web", "dist");
      let file = join(dist, url.pathname === "/" ? "index.html" : url.pathname);
      if (!file.startsWith(dist) || !(await stat(file).catch(() => null))?.isFile()) file = join(dist, "index.html");
      res.writeHead(200, { "Content-Type": STATIC_TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(await readFile(file));
    } catch (err) {
      if (!res.headersSent) json(res, 500, { error: (err as Error).message });
      else res.end();
    }
  });

  if (args.dev) {
    const { createServer: createVite } = await import("vite");
    vite = await createVite({ configFile: join(ROOT, "vite.config.ts"), root: join(ROOT, "web"), server: { middlewareMode: true, hmr: { server: httpServer } }, appType: "spa" });
  }

  httpServer.listen(args.port, "127.0.0.1", () => {
    console.log(`Cutloom: http://localhost:${args.port}  (${projectFile.file})`);
  });
}

void main();
