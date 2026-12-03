import { Download, FolderOpen, LoaderCircle, Moon, Sun } from "lucide-react";
import type { Project } from "../../shared/schema.ts";
import { ago } from "./format.ts";
import { t } from "./i18n.ts";
import { Badge, BrandMark, Button, IconButton } from "./ui.tsx";
import type { ActivityEntry, ExportState } from "./useProject.ts";

interface Props {
  project?: Project;
  file?: string;
  connected: boolean;
  /** The server reported an invalid project file (so it is up). */
  invalid?: boolean;
  lastSave?: ActivityEntry;
  now: number;
  theme: "light" | "dark";
  onTheme: () => void;
  exportState?: ExportState;
  onExport: () => void;
}

export function Header({ project, file, connected, invalid, lastSave, now, theme, onTheme, exportState, onExport }: Props) {
  const exporting = exportState?.state === "running";
  const fileName = file?.split("/").pop();
  return (
    <header className="app-header">
      <div className="brand">
        <BrandMark />
        <span>Cutloom</span>
      </div>
      <span className="divider" />
      <div className="project">
        <FolderOpen size={14} strokeWidth={1.5} />
        <b>{project?.name ?? t.noProject}</b>
        <span className="mono muted" title={file}>
          {fileName ?? t.waiting}
        </span>
      </div>
      <span className="spacer" />
      <Badge kind={!connected ? (project ? "offline" : "connecting") : project || invalid ? "live" : "connecting"} />
      {lastSave && (
        <span className="small secondary">
          {lastSave.by === "agent" ? t.savedByAgent : t.savedByYou} · {ago(lastSave.time, now, t.now)}
        </span>
      )}
      <IconButton label={t.theme} onClick={onTheme}>
        {theme === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
      </IconButton>
      <Button variant="primary" disabled={!project || exporting} onClick={onExport}>
        {exporting ? <LoaderCircle size={16} strokeWidth={1.5} className="spin" /> : <Download size={16} strokeWidth={1.5} />}
        {exporting ? t.exporting : t.export}
      </Button>
    </header>
  );
}
