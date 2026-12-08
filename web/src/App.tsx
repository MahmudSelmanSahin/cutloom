import { FileText, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { projectDuration } from "../../shared/schema.ts";
import { Banners } from "./Banners.tsx";
import { Header } from "./Header.tsx";
import { t } from "./i18n.ts";
import { Preview } from "./Preview.tsx";
import { ResizeHandle } from "./ResizeHandle.tsx";
import { Sidebar } from "./Sidebar.tsx";
import type { SidebarTab } from "./Sidebar.tsx";
import { loadHeight, saveHeight } from "./split.ts";
import { Timeline } from "./Timeline.tsx";
import { Transport } from "./Transport.tsx";
import { Badge, Button } from "./ui.tsx";
import { startExport, useProject } from "./useProject.ts";

type Theme = "light" | "dark";
const THEME_KEY = "cutloom-theme";
const TOAST_MS = 2500;

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be unavailable; fall back to the system setting.
  }
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Re-renders every second so relative times ("12 s") stay current. */
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const COMMAND = "node server/cli.ts --dev path/to/project.cutloom.json";

function WaitingState({ invalid }: { invalid: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="waiting">
      <span className="waiting-icon">
        <FileText size={22} strokeWidth={1.5} />
      </span>
      <h1 className="title-text">{invalid ? t.invalidWaitTitle : t.waitingTitle}</h1>
      <p className="secondary">{invalid ? t.invalidWaitBody : t.waitingBody}</p>
      {!invalid && (
        <>
          <div className="command mono">
            <span className="muted">$</span>
            <span>{COMMAND}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(COMMAND).then(() => setCopied(true));
              }}
            >
              {copied ? t.copied : t.copy}
            </Button>
          </div>
          <span className="small muted waiting-retry">
            <LoaderCircle size={14} strokeWidth={1.5} className="spin warning" />
            {t.reconnecting}
          </span>
        </>
      )}
    </div>
  );
}

export function App() {
  const { project, media, file, error, connected, activity, flash, exportState } = useProject();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pps, setPps] = useState(96);
  const [timelineHeight, setTimelineHeight] = useState(loadHeight);
  const [tab, setTab] = useState<SidebarTab>("notes");
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [exportError, setExportError] = useState<string>();
  const [toastKey, setToastKey] = useState<number>();
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const now = useNow();
  const duration = project ? projectDuration(project) : 0;
  const fps = project?.fps ?? 30;
  const latest = activity[0];

  const seek = useCallback((value: number) => setTime(Math.max(0, Math.min(duration, value))), [duration]);
  const toggle = useCallback(() => {
    setPlaying((p) => {
      if (!p && time >= duration) setTime(0);
      return !p;
    });
  }, [time, duration]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Not critical.
    }
  }, [theme]);

  useEffect(() => saveHeight(timelineHeight), [timelineHeight]);

  // Show a short toast over the preview for each new save.
  useEffect(() => {
    if (!latest) return;
    setToastKey(latest.key);
    const id = setTimeout(() => setToastKey(undefined), TOAST_MS);
    return () => clearTimeout(id);
  }, [latest?.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        const delta = (e.shiftKey ? 1 : 1 / fps) * (e.key === "ArrowRight" ? 1 : -1);
        setTime((v) => Math.max(0, Math.min(duration, v + delta)));
      } else if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setPlaying(false);
        setTab("notes");
        requestAnimationFrame(() => noteInput.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, duration, fps]);

  useEffect(() => {
    document.title = project ? `${project.name} — Cutloom` : "Cutloom";
  }, [project?.name]);

  const header = (
    <Header
      project={project}
      file={file}
      connected={connected}
      invalid={!!error}
      lastSave={latest}
      now={now}
      theme={theme}
      onTheme={() => setTheme((v) => (v === "dark" ? "light" : "dark"))}
      exportState={exportState}
      onExport={() => {
        setExportError(undefined);
        startExport().catch((err: Error) => setExportError(err.message));
      }}
    />
  );

  if (!project) {
    return (
      <div className="app">
        {header}
        {error && <Banners error={error} media={{}} hasProject={false} />}
        <WaitingState invalid={!!error && connected} />
      </div>
    );
  }

  const toast = toastKey !== undefined && latest?.key === toastKey ? latest : undefined;

  return (
    <div className="app">
      {project.captionStyle.font && <style>{`@font-face { font-family: "CutloomCaption"; src: url("/api/font"); }`}</style>}
      {header}
      <Banners error={error} exportState={exportState} exportError={exportError} media={media} />
      <div className="body">
        <main className="main">
          <div className="preview-area">
            {toast && (
              <div className="save-toast" role="status">
                <Badge kind={toast.by} />
                <b>{toast.changes.length === 1 ? t.savedOne : t.savedMany.replace("{n}", String(toast.changes.length))}</b>
                <span className="small secondary">
                  {toast.changes
                    .slice(0, 2)
                    .map((c) => `${c.kind} ${c.id}`)
                    .join(" · ")}
                  {toast.changes.length > 2 ? ` · +${toast.changes.length - 2}` : ""}
                </span>
              </div>
            )}
            <Preview project={project} media={media} duration={duration} time={time} playing={playing} onTime={setTime} onEnded={() => setPlaying(false)} />
            <span className="caption-text muted">
              {project.width}×{project.height} · {project.fps} fps
            </span>
          </div>
          <ResizeHandle onResize={setTimelineHeight} />
          <Transport time={time} duration={duration} fps={fps} playing={playing} onToggle={toggle} onSeek={seek} pps={pps} onZoom={setPps} />
          <Timeline project={project} media={media} duration={duration} time={time} playing={playing} flash={flash} pps={pps} height={timelineHeight} onZoom={setPps} onSeek={seek} />
        </main>
        <Sidebar tab={tab} onTab={setTab} notes={project.notes} activity={activity} time={time} now={now} flash={flash} noteInput={noteInput} onSeek={seek} />
      </div>
    </div>
  );
}
