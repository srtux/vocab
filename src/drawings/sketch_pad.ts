// Procedural hand-drawn Canvas sketch engine, per-scene drawers, and word-to-scene map.

export const PALETTE = {
  coral:  "#f26b5b",
  amber:  "#f4b942",
  teal:   "#2bb3a3",
  sky:    "#4a90e2",
  plum:   "#9b6bcc",
  mint:   "#52b788",
  pink:   "#ec6fa3",
  orange: "#f28c38",
  gold:   "#e8b923",
  slate:  "#7b8a97"
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getInkColors() {
  return { ink: "#1f242d", muted: "#6b7280", bg: "#fffdf6" };
}

export type SceneDrawer = (p: SketchPad, c1: string, c2: string, v: string) => void;
export type WordSceneSpec = readonly [string, string, string, string, string];

export class SketchPad {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  phase: number;
  rng: () => number;
  ink: string;
  muted: string;
  bg: string;

  constructor(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, phase = 0) {
    this.ctx = ctx;
    this.w = w;
    this.h = h;
    this.phase = phase;
    this.rng = mulberry32(seed);
    const c = getInkColors();
    this.ink = c.ink;
    this.muted = c.muted;
    this.bg = c.bg;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }
  jitter(amt = 2.0): number { return (this.rng() - 0.5) * amt * 2; }
  wash(x: number, y: number, rx: number, ry: number, color: string, alpha = 0.22): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(a) * rx * (0.9 + this.rng() * 0.22);
        const py = y + Math.sin(a) * ry * (0.9 + this.rng() * 0.22);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  line(x1: number, y1: number, x2: number, y2: number, color = this.ink, width = 2.2, rough = 1.6): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const segs = Math.max(2, Math.min(12, Math.round(dist / 22)));
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const wobble = (i === 0 || i === segs) ? rough * 0.5 : rough;
        const px = x1 + (x2 - x1) * t + this.jitter(wobble);
        const py = y1 + (y2 - y1) * t + this.jitter(wobble);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  poly(pts: ReadonlyArray<readonly number[]>, fill: string | null = null, stroke: string | null = this.ink, width = 2.2, close = true, alpha = 0.34): void {
    const ctx = this.ctx;
    if (fill) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const px = x + this.jitter(1.8), py = y + this.jitter(1.8);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      if (close) ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (stroke) {
      for (let i = 0; i < pts.length - 1; i++) this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], stroke, width, 1.4);
      if (close && pts.length > 2) this.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], stroke, width, 1.4);
    }
  }
  rect(x: number, y: number, w: number, h: number, fill: string | null = null, stroke: string | null = this.ink, width = 2.2, alpha = 0.32): void {
    this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, stroke, width, true, alpha);
  }
  circle(cx: number, cy: number, r: number, fill: string | null = null, stroke: string | null = this.ink, width = 2.2, alpha = 0.34): void {
    this.ellipse(cx, cy, r, r, fill, stroke, width, alpha);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, fill: string | null = null, stroke: string | null = this.ink, width = 2.2, alpha = 0.34): void {
    const ctx = this.ctx;
    if (fill) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(cx + this.jitter(1.4), cy + this.jitter(1.4), rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (stroke) {
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        const steps = 20;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2 + pass * 0.15;
          const px = cx + Math.cos(a) * rx + this.jitter(1.3);
          const py = cy + Math.sin(a) * ry + this.jitter(1.3);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  arc(cx: number, cy: number, r: number, a1: number, a2: number, stroke = this.ink, width = 2.2): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    const steps = 14;
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const a = a1 + (a2 - a1) * (i / steps);
        const px = cx + Math.cos(a) * r + this.jitter(1.1);
        const py = cy + Math.sin(a) * r + this.jitter(1.1);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  arrow(x1: number, y1: number, x2: number, y2: number, color = this.ink, width = 2.4): void {
    this.line(x1, y1, x2, y2, color, width, 1.3);
    const ang = Math.atan2(y2 - y1, x2 - x1), len = 11;
    this.line(x2, y2, x2 - Math.cos(ang - 0.5) * len, y2 - Math.sin(ang - 0.5) * len, color, width, 1);
    this.line(x2, y2, x2 - Math.cos(ang + 0.5) * len, y2 - Math.sin(ang + 0.5) * len, color, width, 1);
  }
  star(cx: number, cy: number, r: number, fill = PALETTE.amber, stroke = this.ink): void {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
    }
    this.poly(pts, fill, stroke, 1.9, true, 0.55);
  }
  sparkle(cx: number, cy: number, r = 8, color = PALETTE.amber): void {
    const pulse = r * (0.85 + 0.25 * Math.sin(this.phase * 3 + cx * 0.1));
    this.line(cx - pulse, cy, cx + pulse, cy, color, 2, 0.6);
    this.line(cx, cy - pulse, cx, cy + pulse, color, 2, 0.6);
    this.line(cx - pulse * 0.6, cy - pulse * 0.6, cx + pulse * 0.6, cy + pulse * 0.6, color, 1.5, 0.4);
    this.line(cx + pulse * 0.6, cy - pulse * 0.6, cx - pulse * 0.6, cy + pulse * 0.6, color, 1.5, 0.4);
  }
  heart(cx: number, cy: number, s = 14, fill = PALETTE.coral): void {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      pts.push([cx + (x / 16) * s, cy + (y / 16) * s]);
    }
    this.poly(pts, fill, this.ink, 1.8, true, 0.5);
  }
  cloud(cx: number, cy: number, s = 1, fill = PALETTE.sky): void {
    const drift = Math.sin(this.phase * 1.4 + cx * 0.05) * 3;
    cx += drift;
    this.wash(cx, cy, 38 * s, 18 * s, fill, 0.3);
    this.circle(cx - 18 * s, cy + 4 * s, 14 * s, fill, this.ink, 1.9, 0.25);
    this.circle(cx, cy - 4 * s, 18 * s, fill, this.ink, 1.9, 0.25);
    this.circle(cx + 20 * s, cy + 4 * s, 13 * s, fill, this.ink, 1.9, 0.25);
    this.line(cx - 26 * s, cy + 16 * s, cx + 28 * s, cy + 16 * s, this.ink, 2, 1.2);
  }
  glyph(text: string, x: number, y: number, size = 22, color = this.ink): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `700 ${size}px "Chalkboard SE", "Comic Sans MS", cursive, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + this.jitter(0.8), y + this.jitter(0.8));
    ctx.restore();
  }
  person(cx: number, cy: number, scale = 1, fill = PALETTE.amber, pose = "neutral"): void {
    const s = scale;
    this.circle(cx, cy - 28 * s, 11 * s, fill, this.ink, 2.1, 0.45);
    this.circle(cx - 3.5 * s, cy - 30 * s, 1.4 * s, this.ink, this.ink, 1, 1);
    this.circle(cx + 3.5 * s, cy - 30 * s, 1.4 * s, this.ink, this.ink, 1, 1);
    if (pose === "happy" || pose === "cheer") {
      this.arc(cx, cy - 26 * s, 4.5 * s, 0.2, Math.PI - 0.2, this.ink, 1.7);
    } else if (pose === "sad" || pose === "angry") {
      this.arc(cx, cy - 22 * s, 4.5 * s, Math.PI + 0.3, Math.PI * 2 - 0.3, this.ink, 1.7);
      if (pose === "angry") {
        this.line(cx - 7 * s, cy - 34 * s, cx - 2 * s, cy - 32 * s, this.ink, 1.7, 0.6);
        this.line(cx + 7 * s, cy - 34 * s, cx + 2 * s, cy - 32 * s, this.ink, 1.7, 0.6);
      }
    } else {
      this.line(cx - 3.5 * s, cy - 24 * s, cx + 3.5 * s, cy - 24 * s, this.ink, 1.5, 0.5);
    }
    this.line(cx, cy - 17 * s, cx, cy + 8 * s, this.ink, 2.4, 1.2);
    const wave = Math.sin(this.phase * 3) * 3 * s;
    if (pose === "cheer" || pose === "happy") {
      this.line(cx, cy - 10 * s, cx - 18 * s, cy - 22 * s + wave, this.ink, 2.2, 1.1);
      this.line(cx, cy - 10 * s, cx + 18 * s, cy - 22 * s - wave, this.ink, 2.2, 1.1);
    } else if (pose === "shrug") {
      this.line(cx, cy - 10 * s, cx - 15 * s, cy - 5 * s, this.ink, 2.2, 1);
      this.line(cx - 15 * s, cy - 5 * s, cx - 21 * s, cy - 14 * s, this.ink, 2.2, 1);
      this.line(cx, cy - 10 * s, cx + 15 * s, cy - 5 * s, this.ink, 2.2, 1);
      this.line(cx + 15 * s, cy - 5 * s, cx + 21 * s, cy - 14 * s, this.ink, 2.2, 1);
    } else if (pose === "pointR") {
      this.line(cx, cy - 10 * s, cx - 12 * s, cy + 2 * s, this.ink, 2.2, 1);
      this.line(cx, cy - 10 * s, cx + 22 * s, cy - 12 * s, this.ink, 2.2, 1);
    } else if (pose === "bow") {
      this.line(cx, cy - 10 * s, cx + 16 * s, cy + 4 * s, this.ink, 2.2, 1);
      this.line(cx, cy - 10 * s, cx + 12 * s, cy + 8 * s, this.ink, 2.2, 1);
    } else {
      this.line(cx, cy - 10 * s, cx - 15 * s, cy + 2 * s, this.ink, 2.2, 1);
      this.line(cx, cy - 10 * s, cx + 15 * s, cy + 2 * s, this.ink, 2.2, 1);
    }
    this.line(cx, cy + 8 * s, cx - 12 * s, cy + 30 * s, this.ink, 2.4, 1.2);
    this.line(cx, cy + 8 * s, cx + 12 * s, cy + 30 * s, this.ink, 2.4, 1.2);
  }
  bubble(cx: number, cy: number, rx: number, ry: number, fill = PALETTE.sky, tailX = cx - rx * 0.5, tailY = cy + ry + 14): void {
    this.ellipse(cx, cy, rx, ry, fill, this.ink, 2, 0.25);
    this.line(cx - rx * 0.2, cy + ry * 0.85, tailX, tailY, this.ink, 2, 1);
    this.line(cx + rx * 0.12, cy + ry * 0.9, tailX, tailY, this.ink, 2, 1);
  }
  ground(y: number): void { this.line(26, y, this.w - 26, y, this.muted, 1.6, 1.5); }
}

