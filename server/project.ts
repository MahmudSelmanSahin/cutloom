import { readFile, rename, writeFile } from "node:fs/promises";
import { watch } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { Project } from "../shared/schema.ts";
import type { Note } from "../shared/schema.ts";

export type LoadResult = { ok: true; project: Project } | { ok: false; error: string };

export class ProjectFile {
  readonly file: string;
  readonly dir: string;

  constructor(file: string) {
    this.file = resolve(file);
    this.dir = dirname(this.file);
  }

  resolveMedia(path: string): string {
    return isAbsolute(path) ? path : resolve(this.dir, path);
  }

  async load(): Promise<LoadResult> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (err) {
      return { ok: false, error: `Cannot read ${this.file}: ${(err as Error).message}` };
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (err) {
      return { ok: false, error: `Invalid JSON: ${(err as Error).message}` };
    }
    const parsed = Project.safeParse(json);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
      return { ok: false, error: issues.join("\n") };
    }
    return { ok: true, project: parsed.data };
  }

  /** Calls `onChange` (debounced) whenever the project file is written or replaced. */
  watch(onChange: () => void): () => void {
    let timer: NodeJS.Timeout | undefined;
    const name = basename(this.file);
    // Watch the directory: editors and scripts often replace the file with an atomic rename.
    const watcher = watch(this.dir, (_event, changed) => {
      if (changed && changed.toString() !== name) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, 60);
    });
    return () => watcher.close();
  }

  /** Edits the raw JSON so fields this version does not know about survive. */
  async update(edit: (json: Record<string, unknown>) => void): Promise<void> {
    const json = JSON.parse(await readFile(this.file, "utf8")) as Record<string, unknown>;
    edit(json);
    const tmp = `${this.file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(json, null, 2) + "\n");
    await rename(tmp, this.file);
  }

  async addNote(t: number, text: string, author: Note["author"] = "user"): Promise<Note> {
    const note: Note = { id: `n-${randomUUID().slice(0, 8)}`, t: Math.max(0, t), text, author, createdAt: new Date().toISOString(), done: false };
    await this.update((json) => {
      const notes = Array.isArray(json.notes) ? json.notes : [];
      notes.push(note);
      json.notes = notes;
    });
    return note;
  }

  async setNoteDone(id: string, done: boolean): Promise<void> {
    await this.update((json) => {
      const notes = Array.isArray(json.notes) ? (json.notes as Note[]) : [];
      const note = notes.find((n) => n.id === id);
      if (!note) throw new Error(`Note ${id} not found`);
      note.done = done;
    });
  }
}
