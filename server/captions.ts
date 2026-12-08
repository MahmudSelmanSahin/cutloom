import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { captionRuns } from "../shared/schema.ts";
import type { CaptionStyle } from "../shared/schema.ts";

export const SYSTEM_CAPTION_FONTS = `"Helvetica Neue", "Arial", sans-serif`;

let registered: string | undefined;

/** Returns the CSS font family to draw captions with, registering a custom font file if given. */
export function captionFamily(fontFile?: string): string {
  if (!fontFile) return SYSTEM_CAPTION_FONTS;
  if (registered !== fontFile) {
    GlobalFonts.registerFromPath(fontFile, "CutloomCaption");
    registered = fontFile;
  }
  return `"CutloomCaption", ${SYSTEM_CAPTION_FONTS}`;
}

interface Word {
  text: string;
  highlight: boolean;
  width: number;
}

/** Draws one caption as a transparent PNG as wide as the frame. */
export function renderCaption(text: string, style: CaptionStyle, frameWidth: number, family: string): { png: Buffer; height: number } {
  const font = `bold ${style.size}px ${family}`;
  const measure = createCanvas(1, 1).getContext("2d");
  measure.font = font;
  const space = measure.measureText(" ").width;

  const words: Word[] = [];
  for (const run of captionRuns(text)) {
    for (const w of run.text.split(/\s+/).filter(Boolean)) words.push({ text: w, highlight: run.highlight, width: measure.measureText(w).width });
  }

  const maxWidth = frameWidth * 0.86;
  const lines: Word[][] = [];
  let line: Word[] = [];
  let lineWidth = 0;
  for (const w of words) {
    const next = line.length ? lineWidth + space + w.width : w.width;
    if (line.length && next > maxWidth) {
      lines.push(line);
      line = [w];
      lineWidth = w.width;
    } else {
      line.push(w);
      lineWidth = next;
    }
  }
  if (line.length) lines.push(line);

  const lineHeight = Math.round(style.size * 1.15);
  const pad = Math.ceil(style.strokeWidth + style.size * 0.2);
  const height = Math.max(1, lines.length * lineHeight + pad * 2);
  const canvas = createCanvas(frameWidth, height);
  const ctx = canvas.getContext("2d");
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = style.strokeWidth * 2;
  ctx.strokeStyle = style.stroke;

  lines.forEach((ln, i) => {
    const total = ln.reduce((sum, w) => sum + w.width, 0) + space * (ln.length - 1);
    let x = (frameWidth - total) / 2;
    const y = pad + i * lineHeight + lineHeight / 2;
    for (const w of ln) {
      if (style.strokeWidth > 0) ctx.strokeText(w.text, x, y);
      ctx.fillStyle = w.highlight ? style.highlight : style.color;
      ctx.fillText(w.text, x, y);
      x += w.width + space;
    }
  });

  return { png: canvas.toBuffer("image/png"), height };
}
