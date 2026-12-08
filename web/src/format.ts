/** 83.456 → "01:23.4" */
export function timecode(seconds: number, digits = 1): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = (s - m * 60).toFixed(digits).padStart(digits ? 3 + digits : 2, "0");
  return `${String(m).padStart(2, "0")}:${rest}`;
}

/** Short relative time: "now", "12 s", "3 min", "2 h". */
export function ago(date: Date | string, now: number, nowLabel: string): string {
  const s = Math.max(0, Math.round((now - new Date(date).getTime()) / 1000));
  if (s < 5) return nowLabel;
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h`;
}

export function clockTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
