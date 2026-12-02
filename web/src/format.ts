/** 83.456 → "01:23.4" */
export function timecode(seconds: number, digits = 1): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = (s - m * 60).toFixed(digits).padStart(digits ? 3 + digits : 2, "0");
  return `${String(m).padStart(2, "0")}:${rest}`;
}

export function clockTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
