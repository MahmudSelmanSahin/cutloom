import { useEffect, useRef, useState } from "react";
import { projectDuration } from "../../shared/schema.ts";
import { timecode } from "./format.ts";
import { t } from "./i18n.ts";
import { Preview } from "./Preview.tsx";
import { Sidebar } from "./Sidebar.tsx";
import { Timeline } from "./Timeline.tsx";
import { startExport, useProject } from "./useProject.ts";

export function App() {
  const { project, media, file, error, connected, activity, flash, exportState } = useProject();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const noteInput = useRef<HTMLInputElement>(null);
  const duration = project ? projectDuration(project) : 0;
  const fps = project?.fps ?? 30;

  const seek = (value: number) => setTime(Math.max(0, Math.min(duration, value)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!playing && time >= duration) setTime(0);
        setPlaying((p) => !p);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        const delta = (e.shiftKey ? 1 : 1 / fps) * (e.key === "ArrowRight" ? 1 : -1);
        setTime((v) => Math.max(0, Math.min(duration, v + delta)));
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        setPlaying(false);
        noteInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, time, duration, fps]);

  useEffect(() => {
    if (project) document.title = `${project.name} — Cutloom`;
  }, [project?.name]);

  if (!project) {
    return (
      <div className="empty">
        <p>{connected ? t.connecting : t.disconnected}</p>
        {error && <pre className="error-box">{error}</pre>}
      </div>
    );
  }

  const problems = Object.entries(media).filter(([, m]) => m.hdr || m.missing);
  const exportLabel =
    exportState?.state === "running"
      ? `${t.exporting} ${Math.round(exportState.progress * 100)}%`
      : exportState?.state === "done"
        ? `${t.exported} ✓`
        : t.export;

  return (
    <div className="app">
      {project.captionStyle.font && <style>{`@font-face { font-family: "CutloomCaption"; src: url("/api/font"); }`}</style>}
      <header>
        <div className="title">
          <span className="logo">cutloom</span>
          <b>{project.name}</b>
          <span className="muted" title={file}>
            {project.width}×{project.height} · {project.fps} fps · {timecode(duration)}
          </span>
        </div>
        <div className="status">
          <span className={`dot ${connected ? "on" : ""}`} title={connected ? "live" : t.disconnected} />
          <button
            className="primary"
            disabled={exportState?.state === "running"}
            onClick={() => {
              setExportError(undefined);
              startExport().catch((err: Error) => setExportError(err.message));
            }}
          >
            {exportLabel}
          </button>
        </div>
      </header>

      {error && (
        <div className="banner error">
          <b>{t.invalid}</b>
          <pre>{error}</pre>
        </div>
      )}
      {(exportState?.state === "error" || exportError) && (
        <div className="banner error">
          <b>{t.exportFailed}</b>
          <pre>{exportError ?? exportState?.error}</pre>
        </div>
      )}
      {exportState?.state === "done" && <div className="banner ok">{exportState.output}</div>}
      {problems.length > 0 && (
        <div className="banner warn">
          {problems.map(([id, m]) => (
            <span key={id}>
              {id}: {m.missing ? t.missing : t.hdr}
            </span>
          ))}
        </div>
      )}

      <main>
        <div className="stage">
          <Preview
            project={project}
            media={media}
            duration={duration}
            time={time}
            playing={playing}
            onTime={setTime}
            onEnded={() => setPlaying(false)}
          />
          <div className="transport">
            <button
              onClick={() => {
                if (!playing && time >= duration) setTime(0);
                setPlaying((p) => !p);
              }}
            >
              {playing ? t.pause : t.play}
            </button>
            <span className="timecode">{timecode(time, 2)}</span>
            <span className="muted">{t.shortcuts}</span>
          </div>
        </div>
        <Sidebar notes={project.notes} activity={activity} time={time} flash={flash} noteInput={noteInput} onSeek={seek} />
      </main>

      <Timeline project={project} media={media} duration={duration} time={time} playing={playing} flash={flash} onSeek={seek} />
    </div>
  );
}
