/** Smallest preview area and timeline, in px, the divider can leave. */
export const MIN_PREVIEW = 160;
export const MIN_TIMELINE = 88;
/** Height of the divider plus the transport bar, which never shrink. */
export const FIXED_ROWS = 8 + 48;

const KEY = "cutloom-timeline-height";

/** Keeps both the preview and the timeline usable inside a column of `total` px. */
export function clampTimeline(height: number, total: number): number {
  const max = Math.max(MIN_TIMELINE, total - FIXED_ROWS - MIN_PREVIEW);
  return Math.round(Math.min(max, Math.max(MIN_TIMELINE, height)));
}

/** A stored height, or undefined for the default split. */
export function parseHeight(raw: string | null): number | undefined {
  const value = raw === null || raw.trim() === "" ? NaN : Number(raw);
  return Number.isFinite(value) && value >= MIN_TIMELINE ? value : undefined;
}

export function loadHeight(): number | undefined {
  try {
    return parseHeight(localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
}

export function saveHeight(height: number | undefined) {
  try {
    if (height === undefined) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(height));
  } catch {
    // Storage can be unavailable; the split just is not remembered.
  }
}
