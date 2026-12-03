import { Check, FileWarning, LoaderCircle, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import type { MediaInfo } from "../../shared/schema.ts";
import { t } from "./i18n.ts";
import { IconButton } from "./ui.tsx";
import type { ExportState } from "./useProject.ts";

type Kind = "exporting" | "exported" | "warning" | "invalid";

const ICON = { exporting: LoaderCircle, exported: Check, warning: TriangleAlert, invalid: FileWarning } as const;

function Banner({ kind, title, detail, onDismiss, children }: { kind: Kind; title: string; detail?: ReactNode; onDismiss?: () => void; children?: ReactNode }) {
  const Icon = ICON[kind];
  return (
    <div className={`banner banner-${kind}`} role={kind === "invalid" ? "alert" : "status"}>
      <div className="banner-row">
        <Icon size={16} strokeWidth={1.5} className={`banner-icon ${kind === "exporting" ? "spin" : ""}`} />
        <b>{title}</b>
        {detail && <span className={`banner-detail ${kind === "invalid" ? "mono" : ""}`}>{detail}</span>}
        {onDismiss && (
          <IconButton label={t.dismiss} className="banner-close" onClick={onDismiss}>
            <X size={14} strokeWidth={1.5} />
          </IconButton>
        )}
      </div>
      {children}
    </div>
  );
}

interface Props {
  error?: string;
  exportState?: ExportState;
  exportError?: string;
  media: Record<string, MediaInfo>;
  /** False before the first valid version arrives: there is nothing older to show. */
  hasProject?: boolean;
}

export function Banners({ error, exportState, exportError, media, hasProject = true }: Props) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const hide = (key: string) => setDismissed((s) => new Set(s).add(key));
  const show = (key: string) => !dismissed.has(key);
  const problems = Object.entries(media).filter(([, m]) => m.hdr || m.missing);
  const failure = exportError ?? (exportState?.state === "error" ? exportState.error : undefined);
  const items: ReactNode[] = [];

  if (error) items.push(<Banner key="invalid" kind="invalid" title={hasProject ? t.invalidTitle : t.invalidFirstTitle} detail={error} />);
  if (exportState?.state === "running") {
    const pct = Math.round(exportState.progress * 100);
    items.push(
      <Banner key="exporting" kind="exporting" title={`${t.exporting} ${pct}%`} detail={exportState.output}>
        <div className="progress">
          <div className="progress-value" style={{ width: `${pct}%` }} />
        </div>
      </Banner>,
    );
  }
  if (exportState?.state === "done" && show(`done:${exportState.output}`))
    items.push(<Banner key="done" kind="exported" title={t.exported} detail={exportState.output} onDismiss={() => hide(`done:${exportState.output}`)} />);
  if (failure && show(`fail:${failure}`)) items.push(<Banner key="fail" kind="invalid" title={t.exportFailed} detail={failure} onDismiss={() => hide(`fail:${failure}`)} />);
  for (const [id, m] of problems) {
    if (!show(`media:${id}`)) continue;
    items.push(
      <Banner
        key={`media:${id}`}
        kind="warning"
        title={m.missing ? t.missingTitle : t.hdrTitle}
        detail={m.missing ? id : `${id} ${t.hdrBody}`}
        onDismiss={() => hide(`media:${id}`)}
      />,
    );
  }
  if (!items.length) return null;
  return <div className="banner-area">{items}</div>;
}
