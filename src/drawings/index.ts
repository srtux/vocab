import type { WordEntry } from "../types.ts";
import { SCENES } from "./scenes.ts";
import { PALETTE, SketchPad } from "./sketch_pad.ts";
import { WORD_SCENES } from "./word_scenes.ts";

export { PALETTE, SketchPad, type SceneDrawer, type WordSceneSpec } from "./sketch_pad.ts";
export { SCENES } from "./scenes.ts";
export { WORD_SCENES } from "./word_scenes.ts";

export function renderWordDrawing(canvas: HTMLCanvasElement | null, wordEntry: WordEntry | null | undefined, seedOffset = 0, phase = 0): void {
  if (!canvas || !wordEntry) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(180, Math.round(rect.width || 420));
  const cssH = Math.max(100, Math.round(rect.height || 205));
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const vw = 420, vh = 210;
  const scale = Math.min(cssW / vw, cssH / vh);
  const ox = (cssW - vw * scale) / 2;
  const oy = (cssH - vh * scale) / 2;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  const spec = WORD_SCENES[wordEntry.word] || ["lightbulbIdea", PALETTE.amber, PALETTE.sky, "", "Hand-drawn sketch"];
  const [sceneName, c1, c2, variant] = spec;
  const drawer = SCENES[sceneName] || SCENES.lightbulbIdea;

  const pad = new SketchPad(ctx, vw, vh, wordEntry.id * 997 + seedOffset * 131 + 17, phase);
  ctx.fillStyle = "#fffdf6";
  ctx.fillRect(0, 0, vw, vh);
  ctx.strokeStyle = "rgba(74, 144, 226, 0.13)";
  ctx.lineWidth = 1;
  for (let y = 28; y < vh; y += 26) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(vw - 14, y);
    ctx.stroke();
  }
  pad.line(10, 10, 24, 10, pad.muted, 1.3, 0.6);
  pad.line(10, 10, 10, 24, pad.muted, 1.3, 0.6);
  pad.line(vw - 10, vh - 10, vw - 24, vh - 10, pad.muted, 1.3, 0.6);
  pad.line(vw - 10, vh - 10, vw - 10, vh - 24, pad.muted, 1.3, 0.6);

  drawer(pad, c1, c2, variant);
  ctx.restore();
}
