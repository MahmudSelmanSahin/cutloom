import type { KeyboardEvent, PointerEvent } from "react";
import { useRef, useState } from "react";
import { t } from "./i18n.ts";
import { clampTimeline } from "./split.ts";

const KEY_STEP = 16;

interface Props {
  /** Called with the new timeline height in px, or undefined for the default split. */
  onResize: (height: number | undefined) => void;
}

/** Divider between the preview and the timeline. Drag or use the arrow keys; double-click resets. */
export function ResizeHandle({ onResize }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; height: number }>(undefined);
  const [dragging, setDragging] = useState(false);

  const measure = () => {
    const column = el.current?.parentElement;
    const timeline = column?.querySelector<HTMLElement>(".timeline");
    return column && timeline ? { total: column.clientHeight, height: timeline.offsetHeight } : undefined;
  };
  const resize = (height: number) => {
    const m = measure();
    if (m) onResize(clampTimeline(height, m.total));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const m = measure();
    if (e.button !== 0 || !m) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, height: m.height };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (start.current) resize(start.current.height + start.current.y - e.clientY);
  };
  const stop = () => {
    start.current = undefined;
    setDragging(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const m = measure();
    if (m) resize(m.height + (e.key === "ArrowUp" ? KEY_STEP : -KEY_STEP));
  };

  return (
    <div
      ref={el}
      className={`resize-handle ${dragging ? "dragging" : ""}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label={t.resizeTimeline}
      title={t.resizeTimeline}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => onResize(undefined)}
      onKeyDown={onKeyDown}
    />
  );
}
