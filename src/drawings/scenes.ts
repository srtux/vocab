import { PALETTE, type SceneDrawer } from "./sketch_pad.ts";

export const SCENES: Record<string, SceneDrawer> = {
  overflowBasket(p, c1, c2, v) {
    p.wash(p.w / 2, p.h * 0.55, 130, 62, c1, 0.16);
    p.ground(p.h - 24);
    const cx = p.w / 2, by = p.h - 32;
    p.poly([[cx - 62, by - 44], [cx + 62, by - 44], [cx + 46, by], [cx - 46, by]], c2, p.ink, 2.4, true, 0.45);
    for (let i = -36; i <= 36; i += 18) p.line(cx + i, by - 44, cx + i * 0.78, by, p.ink, 1.4, 1);
    const items: Array<[number, number, string]> = [[-42, -56, c1], [-18, -68, PALETTE.amber], [8, -72, PALETTE.mint], [34, -58, PALETTE.coral], [-28, -48, PALETTE.plum], [22, -48, PALETTE.sky], [0, -54, PALETTE.orange], [-66, -12, c1], [68, -10, PALETTE.amber]];
    items.forEach(([dx, dy, col]) => p.circle(cx + dx, by + dy, 13, col, p.ink, 1.9, 0.65));
    p.sparkle(cx - 78, 42, 9, c1);
    p.sparkle(cx + 82, 48, 8, PALETTE.amber);
    if (v === "notes") p.glyph("+++", cx, 30, 22, c1);
  },
  chameleon(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 135, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.56;
    p.line(48, cy + 28, p.w - 48, cy + 16, PALETTE.orange, 4.5, 2.2);
    p.ellipse(p.w - 64, cy + 8, 16, 7, PALETTE.mint, p.ink, 1.8, 0.55);
    p.ellipse(cx, cy - 2, 52, 26, c1, p.ink, 2.3, 0.45);
    p.line(cx - 20, cy - 24, cx - 18, cy + 20, c2, 7, 1.2);
    p.line(cx + 4, cy - 26, cx + 6, cy + 22, PALETTE.amber, 7, 1.2);
    p.line(cx + 26, cy - 20, cx + 26, cy + 18, PALETTE.plum, 6, 1.2);
    p.arc(cx - 60, cy + 12, 16, -0.4, Math.PI * 1.45, p.ink, 2.5);
    p.arc(cx - 58, cy + 12, 8, 0.2, Math.PI * 1.4, c2, 2);
    p.circle(cx + 56, cy - 10, 18, c2, p.ink, 2.2, 0.5);
    p.circle(cx + 62, cy - 14, 6, "#ffffff", p.ink, 1.8, 0.9);
    p.circle(cx + 63, cy - 14, 2.2, p.ink, p.ink, 1, 1);
    p.line(cx - 18, cy + 20, cx - 22, cy + 26, p.ink, 2.2);
    p.line(cx + 24, cy + 18, cx + 26, cy + 23, p.ink, 2.2);
    if (v === "multi") { p.sparkle(cx - 90, 42, 8, c1); p.sparkle(cx + 95, 42, 8, c2); p.star(cx, 32, 11, PALETTE.amber); }
  },
  megaphone(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.15);
    const cx = p.w / 2, cy = p.h * 0.55;
    p.person(cx - 75, cy + 8, 1.0, c2, v === "loud" ? "angry" : "happy");
    p.poly([[cx - 46, cy - 18], [cx + 28, cy - 48], [cx + 28, cy + 14], [cx - 46, cy - 4]], c1, p.ink, 2.4, true, 0.55);
    p.line(cx - 34, cy - 6, cx - 38, cy + 12, p.ink, 2.6, 1);
    for (let i = 1; i <= 3; i++) p.arc(cx + 32, cy - 16, 18 * i + Math.sin(p.phase * 4 + i) * 3, -0.65, 0.65, i % 2 ? c1 : c2, 2.4);
    if (v === "hotair") { p.cloud(cx + 88, cy - 28, 0.9, PALETTE.pink); p.glyph("!!", cx + 88, cy - 30, 18, c1); }
    else if (v === "crowd") { p.person(cx + 92, cy + 16, 0.72, PALETTE.amber, "cheer"); p.person(cx + 122, cy + 18, 0.72, PALETTE.sky, "cheer"); }
    else { p.heart(cx + 82, cy - 32, 13, PALETTE.coral); p.star(cx + 106, cy - 6, 12, PALETTE.amber); }
  },
  forkSignpost(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    p.rect(cx - 5, 42, 10, by - 42, PALETTE.orange, p.ink, 2.2, 0.5);
    p.poly([[cx - 10, 56], [cx - 96, 56], [cx - 114, 72], [cx - 96, 88], [cx - 10, 88]], c1, p.ink, 2.2, true, 0.5);
    p.poly([[cx + 10, 96], [cx + 96, 96], [cx + 114, 112], [cx + 96, 128], [cx + 10, 128]], c2, p.ink, 2.2, true, 0.5);
    p.glyph("?", cx - 58, 72, 22, p.ink);
    p.glyph(v === "feel" ? "♥" : "?", cx + 58, 112, 22, p.ink);
    if (v === "swing") { p.arc(cx, 38, 28, 0.25, Math.PI - 0.25, PALETTE.coral, 2.2); p.arrow(cx - 50, 38, cx + 50, 38, PALETTE.coral, 2); }
    else p.glyph("?", cx, 26, 20, c1);
  },
  magnifier(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.15);
    const cx = p.w / 2 - 18, cy = p.h * 0.46;
    p.rect(cx - 88, cy - 42, 92, 96, c2, p.ink, 2, 0.18);
    for (let i = 0; i < 4; i++) p.line(cx - 74, cy - 22 + i * 20, cx - 12, cy - 22 + i * 20, p.muted, 1.8, 1);
    const dx = Math.sin(p.phase * 2) * 3;
    p.circle(cx + 22 + dx, cy - 4, 42, c1, p.ink, 3, 0.26);
    p.circle(cx + 22 + dx, cy - 4, 33, "#ffffff", p.ink, 1.5, 0.35);
    p.line(cx + 52 + dx, cy + 26, cx + 98 + dx, cy + 70, PALETTE.orange, 7, 1.5);
    p.line(cx + 52 + dx, cy + 26, cx + 98 + dx, cy + 70, p.ink, 2.2, 1.4);
    if (v === "nitpick") { p.circle(cx + 22 + dx, cy - 4, 6, PALETTE.coral, p.ink, 1.8, 0.8); p.glyph("!", cx + 82, cy - 30, 26, PALETTE.coral); }
    else { p.star(cx + 22 + dx, cy - 4, 14, PALETTE.amber); p.sparkle(cx + 76, cy - 34, 9, c1); }
  },
  crystalBall(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 65, c1, 0.16);
    const cx = p.w / 2, cy = p.h * 0.45;
    if (v === "storm") {
      p.cloud(cx, cy - 18, 1.35, PALETTE.slate);
      p.poly([[cx - 6, cy + 4], [cx + 12, cy + 4], [cx, cy + 26], [cx + 14, cy + 26], [cx - 10, cy + 56], [cx - 2, cy + 32], [cx - 14, cy + 32]], PALETTE.amber, p.ink, 2, true, 0.85);
      p.line(cx - 48, cy + 16, cx - 56, cy + 38, PALETTE.sky, 2.2);
      p.line(cx + 46, cy + 16, cx + 38, cy + 38, PALETTE.sky, 2.2);
      return;
    }
    p.circle(cx, cy, 48, c1, p.ink, 2.5, 0.3);
    p.poly([[cx - 38, cy + 42], [cx + 38, cy + 42], [cx + 50, cy + 62], [cx - 50, cy + 62]], c2, p.ink, 2.3, true, 0.55);
    p.arc(cx, cy, 34, -2.5, -1.6, "#ffffff", 3);
    if (v === "guess") p.glyph("?", cx, cy, 34, c2);
    else { p.arrow(cx - 20, cy + 12, cx + 20, cy - 12, PALETTE.amber, 3); p.sparkle(cx - 72, cy - 26, 9, c1); p.sparkle(cx + 74, cy - 20, 10, PALETTE.amber); }
  },
  spotlight(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.15);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "glass") {
      p.rect(cx - 56, 36, 112, 118, c1, p.ink, 2.5, 0.18);
      p.line(cx - 40, 52, cx - 18, 74, "#ffffff", 3, 1);
      p.line(cx - 40, 74, cx - 26, 88, "#ffffff", 2.2, 1);
      p.heart(cx + 4, 96, 22, PALETTE.coral);
      p.sparkle(cx + 78, 52, 9, c2);
      return;
    }
    p.poly([[cx - 20, 18], [cx + 20, 18], [cx + 92, p.h - 24], [cx - 92, p.h - 24]], PALETTE.amber, null, 0, true, 0.25);
    p.rect(cx - 22, 10, 44, 16, c2, p.ink, 2.2, 0.65);
    p.star(cx, cy + 12, 30, c1, p.ink);
    p.sparkle(cx - 74, cy - 12, 9, c2);
    p.sparkle(cx + 74, cy - 12, 9, c1);
  },
  diceSpin(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "zigzag") {
      const pts = [[46, cy + 28], [96, cy - 36], [146, cy + 34], [198, cy - 42], [250, cy + 38], [302, cy - 32], [354, cy + 24]];
      const scaleX = (p.w - 70) / 310;
      const mapped = pts.map(([x, y]) => [35 + (x - 46) * scaleX, y]);
      p.poly(mapped, null, c1, 3.2, false);
      p.sparkle(mapped[3][0], mapped[3][1] - 16, 10, PALETTE.amber);
      p.glyph("?!", cx, 26, 22, c2);
      return;
    }
    if (v === "mood") {
      p.circle(cx - 60, cy, 32, PALETTE.amber, p.ink, 2.4, 0.55);
      p.circle(cx - 70, cy - 8, 3, p.ink, p.ink, 1, 1); p.circle(cx - 50, cy - 8, 3, p.ink, p.ink, 1, 1);
      p.arc(cx - 60, cy + 2, 12, 0.2, Math.PI - 0.2, p.ink, 2.2);
      p.arrow(cx - 18, cy - 8, cx + 18, cy - 8, c1, 2.2);
      p.arrow(cx + 18, cy + 10, cx - 18, cy + 10, c2, 2.2);
      p.circle(cx + 60, cy, 32, PALETTE.coral, p.ink, 2.4, 0.45);
      p.circle(cx + 50, cy - 8, 3, p.ink, p.ink, 1, 1); p.circle(cx + 70, cy - 8, 3, p.ink, p.ink, 1, 1);
      p.arc(cx + 60, cy + 16, 12, Math.PI + 0.3, Math.PI * 2 - 0.3, p.ink, 2.2);
      return;
    }
    p.rect(cx - 68, cy - 36, 56, 56, c1, p.ink, 2.4, 0.4);
    p.circle(cx - 52, cy - 20, 4, p.ink, p.ink, 1, 1); p.circle(cx - 40, cy - 8, 4, p.ink, p.ink, 1, 1); p.circle(cx - 28, cy + 4, 4, p.ink, p.ink, 1, 1);
    p.rect(cx + 12, cy - 22, 56, 56, c2, p.ink, 2.4, 0.4);
    p.circle(cx + 28, cy - 6, 4, p.ink, p.ink, 1, 1); p.circle(cx + 52, cy - 6, 4, p.ink, p.ink, 1, 1); p.circle(cx + 28, cy + 18, 4, p.ink, p.ink, 1, 1); p.circle(cx + 52, cy + 18, 4, p.ink, p.ink, 1, 1);
    p.glyph("?", cx, 28, 22, c1);
  },
  clipboardCheck(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 65, c1, 0.14);
    const cx = p.w / 2;
    p.rect(cx - 56, 30, 112, p.h - 52, c1, p.ink, 2.4, 0.22);
    p.rect(cx - 24, 18, 48, 20, c2, p.ink, 2.2, 0.65);
    for (let i = 0; i < 3; i++) {
      const y = 64 + i * 32;
      p.rect(cx - 38, y - 8, 16, 16, PALETTE.mint, p.ink, 1.8, 0.5);
      p.line(cx - 35, y, cx - 30, y + 5, p.ink, 2, 0.6);
      p.line(cx - 30, y + 5, cx - 20, y - 7, p.ink, 2, 0.6);
      p.line(cx - 12, y, cx + 40, y, p.ink, 2, 1);
    }
    if (v === "strict") { p.star(cx + 76, 56, 16, PALETTE.amber); p.glyph("A+", cx + 76, 118, 22, PALETTE.mint); }
  },
  scaleBalance(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    p.poly([[cx - 28, by], [cx + 28, by], [cx, by - 26]], c2, p.ink, 2.2, true, 0.5);
    p.line(cx, by - 26, cx, 44, p.ink, 3, 1.2);
    const tilt = (v === "level" ? 0 : (v === "disparity" ? 28 : 20)) + Math.sin(p.phase * 2.2) * 3;
    const lx = cx - 76, ly = 64 + tilt, rx = cx + 76, ry = 64 - tilt;
    p.line(lx, ly, rx, ry, p.ink, 3, 1.4);
    p.circle(cx, 64, 7, PALETTE.amber, p.ink, 2, 0.8);
    p.line(lx, ly, lx - 20, ly + 40, p.ink, 1.6); p.line(lx, ly, lx + 20, ly + 40, p.ink, 1.6);
    p.arc(lx, ly + 40, 24, 0, Math.PI, p.ink, 2.4);
    p.circle(lx, ly + 32, v === "level" ? 12 : 18, c1, p.ink, 2, 0.6);
    p.line(rx, ry, rx - 20, ry + 40, p.ink, 1.6); p.line(rx, ry, rx + 20, ry + 40, p.ink, 1.6);
    p.arc(rx, ry + 40, 24, 0, Math.PI, p.ink, 2.4);
    p.circle(rx, ry + 32, v === "level" ? 12 : 8, c2, p.ink, 2, 0.6);
    p.glyph(v === "level" ? "=" : "≠", cx, 28, 22, v === "level" ? PALETTE.mint : PALETTE.coral);
  },
  truthBadge(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.16);
    const cx = p.w / 2, cy = p.h * 0.5;
    if (v === "heart") {
      p.heart(cx, cy, 42 + Math.sin(p.phase * 3) * 2, c1);
      p.sparkle(cx - 64, cy - 28, 10, PALETTE.amber);
      p.sparkle(cx + 66, cy - 22, 10, c2);
      p.glyph("✓", cx, cy + 2, 26, p.ink);
      return;
    }
    p.poly([[cx, 26], [cx + 50, 44], [cx + 42, 114], [cx, 158], [cx - 42, 114], [cx - 50, 44]], c1, p.ink, 2.6, true, 0.4);
    p.line(cx - 18, 92, cx - 4, 108, p.ink, 4, 1);
    p.line(cx - 4, 108, cx + 22, 72, p.ink, 4, 1);
    p.sparkle(cx - 72, 56, 9, PALETTE.amber);
    p.sparkle(cx + 72, 56, 9, c2);
  },
  connectedBlocks(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "tangled") {
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2;
        p.ellipse(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 18, 42, 24, null, i % 2 ? c1 : c2, 2.4);
      }
      p.arrow(38, cy, cx - 72, cy, p.ink, 2.2);
      p.arrow(cx + 72, cy, p.w - 38, cy, p.ink, 2.2);
      p.glyph("?!", cx, cy, 24, p.ink);
      return;
    }
    if (v === "gears") {
      const drawGear = (gx: number, gy: number, r: number, col: string, dir = 1) => {
        p.circle(gx, gy, r, col, p.ink, 2.2, 0.45);
        p.circle(gx, gy, r * 0.38, p.bg, p.ink, 1.8, 1);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + p.phase * 0.7 * dir;
          p.line(gx + Math.cos(a) * r, gy + Math.sin(a) * r, gx + Math.cos(a) * (r + 8), gy + Math.sin(a) * (r + 8), p.ink, 3, 0.6);
        }
      };
      drawGear(cx - 38, cy - 8, 28, c1, 1);
      drawGear(cx + 26, cy + 16, 22, c2, -1);
      drawGear(cx + 46, cy - 28, 16, PALETTE.amber, 1);
      return;
    }
    const cols = [c1, c2, PALETTE.amber];
    [-84, 0, 84].forEach((dx, i) => {
      p.rect(cx + dx - 28, cy - 24, 56, 48, cols[i], p.ink, 2.3, 0.45);
      p.glyph(String(i + 1), cx + dx, cy, 22, p.ink);
      if (i < 2) p.arrow(cx + dx + 30, cy, cx + dx + 52, cy, p.ink, 2.4);
    });
  },
  pushForce(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.56;
    p.ground(p.h - 24);
    if (v === "fight") {
      p.person(cx - 56, cy + 2, 1, c1, "angry");
      p.person(cx + 56, cy + 2, 1, c2, "angry");
      p.sparkle(cx, cy - 24, 16, PALETTE.coral);
      p.glyph("⚡", cx, cy - 26, 26, PALETTE.amber);
      return;
    }
    p.person(cx - 54, cy + 4, 1, c1, "pointR");
    p.arrow(cx - 22, cy - 12, cx + 22, cy - 12, PALETTE.coral, 3.5);
    p.person(cx + 58, cy + 4, 1, c2, "sad");
    p.glyph("!", cx + 58, 32, 22, PALETTE.coral);
  },
  globeEverywhere(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "umbrella") {
      p.arc(cx, cy + 8, 66, Math.PI, Math.PI * 2, p.ink, 2.8);
      p.wash(cx, cy - 18, 60, 26, c1, 0.35);
      p.line(cx - 66, cy + 8, cx + 66, cy + 8, p.ink, 2.4);
      p.line(cx, cy - 58, cx, cy + 56, p.ink, 2.6);
      p.arc(cx - 10, cy + 56, 10, 0, Math.PI, p.ink, 2.6);
      p.star(cx - 32, cy + 30, 10, PALETTE.amber);
      p.heart(cx + 26, cy + 32, 10, PALETTE.coral);
      p.circle(cx + 52, cy + 28, 7, PALETTE.mint, p.ink, 1.8, 0.7);
      return;
    }
    p.circle(cx, cy, 52, c1, p.ink, 2.4, 0.25);
    p.ellipse(cx, cy, 24, 52, null, p.ink, 1.4);
    p.line(cx - 52, cy, cx + 52, cy, p.ink, 1.4);
    [[-78, -28], [78, -32], [-86, 26], [84, 24], [0, -64], [-22, -14], [24, 16]].forEach(([dx, dy], i) => p.star(cx + dx, cy + dy, 9, i % 2 ? PALETTE.amber : c2));
  },
  speechSize(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "talkative") {
      p.person(cx - 72, cy + 14, 0.95, c1, "happy");
      p.bubble(cx - 2, cy - 36, 36, 18, PALETTE.amber, cx - 32, cy - 8);
      p.bubble(cx + 68, cy - 16, 42, 22, c2, cx + 22, cy + 8);
      p.bubble(cx + 16, cy + 20, 38, 18, PALETTE.pink, cx - 24, cy + 10);
      p.glyph("...", cx - 2, cy - 36, 20, p.ink);
      p.glyph("blah!", cx + 68, cy - 16, 14, p.ink);
      p.glyph("...", cx + 16, cy + 20, 20, p.ink);
      return;
    }
    if (v === "quiet") {
      p.person(cx - 42, cy + 12, 1, c1, "neutral");
      p.bubble(cx + 38, cy - 18, 22, 16, c2, cx + 8, cy);
      p.glyph(".", cx + 38, cy - 20, 28, p.ink);
      return;
    }
    p.rect(cx - 110, cy - 36, 74, 72, PALETTE.slate, p.ink, 2, 0.22);
    for (let i = 0; i < 5; i++) p.line(cx - 98, cy - 24 + i * 12, cx - 48, cy - 24 + i * 12, p.muted, 1.8);
    p.arrow(cx - 24, cy, cx + 16, cy, c1, 3);
    p.bubble(cx + 66, cy - 4, 34, 22, c2, cx + 34, cy + 24);
    p.glyph("✓", cx + 66, cy - 4, 24, p.ink);
  },
  groupJoin(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.56;
    if (v === "bridge") {
      p.person(cx - 88, cy + 4, 0.9, c1, "happy");
      p.person(cx + 88, cy + 4, 0.9, c2, "happy");
      p.arc(cx, cy + 24, 58, Math.PI, Math.PI * 2, PALETTE.amber, 4);
      p.arc(cx, cy + 24, 50, Math.PI, Math.PI * 2, PALETTE.teal, 3);
      p.heart(cx, cy - 40, 14, PALETTE.coral);
      return;
    }
    p.person(cx - 72, cy + 6, 0.9, c1, "cheer");
    p.person(cx, cy + 6, 0.95, PALETTE.amber, "cheer");
    p.person(cx + 72, cy + 6, 0.9, c2, "cheer");
    p.star(cx, 32, 15, PALETTE.mint);
    p.sparkle(cx - 44, 36, 8, c1); p.sparkle(cx + 44, 36, 8, c2);
  },
  dominoes(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    if (v === "crack") {
      p.rect(cx - 48, 42, 96, 94, c1, p.ink, 2.5, 0.35);
      p.poly([[cx - 26, by], [cx - 8, by - 36], [cx + 8, by - 18], [cx + 24, by]], PALETTE.coral, p.ink, 2.2, false);
      p.line(cx - 4, 136, cx + 10, 96, PALETTE.coral, 2.6, 1.5);
      p.glyph("!", cx + 76, 72, 26, PALETTE.coral);
      return;
    }
    if (v === "spark") {
      p.poly([[cx - 14, 36], [cx + 14, 36], [cx + 14, 66], [cx + 48, 138], [cx - 48, 138], [cx - 14, 66]], c1, p.ink, 2.5, true, 0.35);
      p.poly([[cx - 30, 114], [cx + 30, 114], [cx + 44, 136], [cx - 44, 136]], c2, null, 0, true, 0.45);
      p.circle(cx - 10, 110 + Math.sin(p.phase * 3) * 4, 8, c2, p.ink, 1.6, 0.6);
      p.circle(cx + 14, 96 - Math.sin(p.phase * 3) * 4, 6, PALETTE.amber, p.ink, 1.6, 0.7);
      p.sparkle(cx, 24, 14, PALETTE.coral);
      p.sparkle(cx - 66, 56, 10, PALETTE.amber);
      p.sparkle(cx + 68, 56, 10, c2);
      return;
    }
    const cols = [c1, PALETTE.amber, c2, PALETTE.coral];
    for (let i = 0; i < 4; i++) {
      const x = cx - 84 + i * 48, tilt = i * 9;
      p.poly([[x + tilt, by - 72], [x + 22 + tilt, by - 68], [x + 22, by], [x, by]], cols[i], p.ink, 2.2, true, 0.5);
    }
    p.arrow(cx - 116, by - 58, cx - 88, by - 58, PALETTE.coral, 2.6);
  },
  clashingArrows(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "loop") {
      p.arc(cx - 32, cy, 34, 0, Math.PI * 2, c1, 3.2);
      p.arc(cx + 32, cy, 34, 0, Math.PI * 2, c2, 3.2);
      p.glyph("∞?", cx, cy, 24, p.ink);
      return;
    }
    if (v === "refute") {
      p.rect(cx - 56, cy - 36, 112, 72, c2, p.ink, 2.2, 0.25);
      p.line(cx - 42, cy - 28, cx + 42, cy + 28, PALETTE.coral, 4.5, 1.6);
      p.line(cx + 42, cy - 28, cx - 42, cy + 28, PALETTE.coral, 4.5, 1.6);
      return;
    }
    p.arrow(42, cy, cx - 18, cy, c1, 4);
    p.arrow(p.w - 42, cy, cx + 18, cy, c2, 4);
    p.sparkle(cx, cy, 16, PALETTE.amber);
    p.glyph("≠", cx, 32, 26, PALETTE.coral);
  },
  stoneWall(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    if (v === "debate") {
      p.person(cx - 78, by - 30, 0.9, c1, "angry");
      p.person(cx + 78, by - 30, 0.9, c2, "angry");
      p.line(cx, 32, cx - 8, 76, PALETTE.amber, 3.5);
      p.line(cx - 8, 76, cx + 10, 96, PALETTE.amber, 3.5);
      p.line(cx + 10, 96, cx - 4, 140, PALETTE.amber, 3.5);
      return;
    }
    p.ellipse(cx, by - 46, 56, 46, PALETTE.slate, p.ink, 2.6, 0.45);
    p.person(cx - 86, by - 28, 0.9, c1, "pointR");
    p.arrow(cx - 64, by - 44, cx - 54, by - 44, c1, 2.4);
    p.glyph("NO!", cx, by - 48, 22, p.ink);
  },
  keystone(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 22;
    if (v === "roots") {
      p.line(cx, 60, cx, 114, PALETTE.orange, 6, 1.5);
      p.circle(cx, 48, 28, PALETTE.mint, p.ink, 2.2, 0.5);
      p.line(34, 114, p.w - 34, 114, p.ink, 2, 1.2);
      p.line(cx, 114, cx - 46, 162, PALETTE.orange, 3, 2);
      p.line(cx, 114, cx - 14, 168, PALETTE.orange, 3, 2);
      p.line(cx, 114, cx + 20, 166, PALETTE.orange, 3, 2);
      p.line(cx, 114, cx + 52, 158, PALETTE.orange, 3, 2);
      return;
    }
    if (v === "cube") {
      p.poly([[cx - 42, 74], [cx, 52], [cx + 42, 74], [cx, 96]], PALETTE.amber, p.ink, 2.3, true, 0.55);
      p.poly([[cx - 42, 74], [cx, 96], [cx, 146], [cx - 42, 124]], c1, p.ink, 2.3, true, 0.45);
      p.poly([[cx + 42, 74], [cx, 96], [cx, 146], [cx + 42, 124]], c2, p.ink, 2.3, true, 0.45);
      p.sparkle(cx + 66, 62, 9, PALETTE.amber);
      return;
    }
    p.rect(cx - 86, 84, 34, by - 84, c2, p.ink, 2.2, 0.35);
    p.rect(cx + 52, 84, 34, by - 84, c2, p.ink, 2.2, 0.35);
    p.poly([[cx - 86, 84], [cx - 52, 84], [cx - 22, 56], [cx - 34, 36]], c2, p.ink, 2.2, true, 0.35);
    p.poly([[cx + 86, 84], [cx + 52, 84], [cx + 22, 56], [cx + 34, 36]], c2, p.ink, 2.2, true, 0.35);
    p.poly([[cx - 24, 32], [cx + 24, 32], [cx + 16, 66], [cx - 16, 66]], PALETTE.amber, p.ink, 2.8, true, 0.8);
    p.sparkle(cx, 20, 10, PALETTE.coral);
  },
  skepticEye(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    p.circle(cx, cy, 46, c1, p.ink, 2.5, 0.35);
    p.arc(cx - 16, cy - 22, 14, Math.PI + 0.3, Math.PI * 2 - 0.2, p.ink, 2.6);
    p.line(cx + 4, cy - 22, cx + 28, cy - 16, p.ink, 2.6);
    p.circle(cx - 16, cy - 6, 5, p.ink, p.ink, 1, 1); p.circle(cx + 16, cy - 6, 5, p.ink, p.ink, 1, 1);
    p.line(cx - 16, cy + 16, cx + 18, cy + 12, p.ink, 2.4, 1.5);
    p.glyph(v === "wary" ? "!" : "?", cx + 74, cy - 28, 28, c2);
    p.glyph("?", cx - 74, cy - 22, 22, c1);
  },
  wisePlan(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "owl") {
      p.ellipse(cx, cy + 8, 36, 44, c1, p.ink, 2.4, 0.45);
      p.circle(cx - 14, cy - 12, 13, "#ffffff", p.ink, 2, 0.9);
      p.circle(cx + 14, cy - 12, 13, "#ffffff", p.ink, 2, 0.9);
      p.circle(cx - 14, cy - 12, 4, p.ink, p.ink, 1, 1); p.circle(cx + 14, cy - 12, 4, p.ink, p.ink, 1, 1);
      p.poly([[cx - 6, cy - 2], [cx + 6, cy - 2], [cx, cy + 10]], PALETTE.amber, p.ink, 1.8, true, 0.9);
      p.poly([[cx - 32, cy - 34], [cx + 32, cy - 34], [cx, cy - 52]], c2, p.ink, 2.2, true, 0.65);
      return;
    }
    p.rect(cx - 72, 34, 144, 120, c1, p.ink, 2.4, 0.2);
    p.circle(cx - 32, 84, 16, c2, p.ink, 2, 0.5);
    p.arrow(cx - 12, 84, cx + 28, 84, p.ink, 2.4);
    p.star(cx + 46, 84, 16, PALETTE.amber);
    p.line(cx - 52, 128, cx + 52, 128, p.muted, 2);
  },
  calmDown(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c2, 0.15);
    const cx = p.w / 2, cy = p.h * 0.52;
    p.rect(cx - 102, cy - 42, 34, 84, PALETTE.coral, p.ink, 2.2, 0.55);
    p.arrow(cx - 52, cy, cx + 10, cy, p.ink, 2.8);
    p.rect(cx + 28, cy + 8, 34, 34, PALETTE.mint, p.ink, 2.2, 0.65);
    p.circle(cx + 94, cy - 24, 18, PALETTE.amber, p.ink, 2, 0.7);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + p.phase * 0.4;
      p.line(cx + 94 + Math.cos(a) * 22, cy - 24 + Math.sin(a) * 22, cx + 94 + Math.cos(a) * 28, cy - 24 + Math.sin(a) * 28, PALETTE.amber, 2);
    }
    if (v === "soothe") p.heart(cx - 20, 32, 13, PALETTE.mint);
  },
  mosaicMix(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.12);
    const cx = p.w / 2, cy = p.h * 0.5;
    p.circle(cx - 76, cy - 24, 22, PALETTE.coral, p.ink, 2.2, 0.55);
    p.rect(cx - 32, cy - 44, 44, 44, PALETTE.amber, p.ink, 2.2, 0.55);
    p.star(cx + 54, cy - 22, 24, PALETTE.teal);
    p.poly([[cx - 90, cy + 44], [cx - 58, cy + 4], [cx - 28, cy + 44]], PALETTE.plum, p.ink, 2.2, true, 0.55);
    p.heart(cx + 6, cy + 26, 20, PALETTE.pink);
    p.circle(cx + 76, cy + 26, 20, PALETTE.sky, p.ink, 2.2, 0.55);
  },
  crownPeak(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.15);
    const cx = p.w / 2, by = p.h - 22;
    if (v === "mountain") {
      p.poly([[cx - 108, by], [cx - 24, 58], [cx + 42, by]], c2, p.ink, 2.2, true, 0.35);
      p.poly([[cx - 58, by], [cx + 12, 34], [cx + 108, by]], c1, p.ink, 2.5, true, 0.45);
      p.star(cx + 12, 24, 15, PALETTE.amber);
      p.sparkle(cx - 56, 38, 9, PALETTE.amber);
      return;
    }
    p.poly([[cx - 54, 118], [cx - 64, 56], [cx - 26, 82], [cx, 44], [cx + 26, 82], [cx + 64, 56], [cx + 54, 118]], PALETTE.amber, p.ink, 2.6, true, 0.7);
    p.circle(cx - 64, 52, 6, PALETTE.coral, p.ink, 1.8, 0.85);
    p.circle(cx, 38, 7, PALETTE.sky, p.ink, 1.8, 0.85);
    p.circle(cx + 64, 52, 6, PALETTE.mint, p.ink, 1.8, 0.85);
    p.rect(cx - 62, 122, 124, 24, c1, p.ink, 2.2, 0.4);
  },
  eraserWipe(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "stop") {
      p.circle(cx, cy, 46, PALETTE.coral, p.ink, 2.8, 0.35);
      p.line(cx - 32, cy - 32, cx + 32, cy + 32, PALETTE.coral, 5, 1.5);
      p.glyph("NO", cx, cy, 24, p.ink);
      return;
    }
    p.line(cx - 92, cy + 12, cx - 34, cy - 18, p.muted, 2.2, 5);
    p.line(cx - 88, cy - 8, cx - 32, cy + 20, p.muted, 2.2, 5);
    p.poly([[cx - 22, cy + 16], [cx + 34, cy - 34], [cx + 76, cy - 4], [cx + 20, cy + 46]], PALETTE.pink, p.ink, 2.5, true, 0.65);
    p.poly([[cx + 12, cy - 14], [cx + 34, cy - 34], [cx + 76, cy - 4], [cx + 54, cy + 16]], PALETTE.sky, p.ink, 2.3, true, 0.65);
    p.sparkle(cx + 84, cy - 34, 10, PALETTE.mint);
  },
  highlighterDraw(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "ribbon") {
      p.person(cx - 76, cy + 12, 0.95, c2, "happy");
      for (let i = 0; i < 3; i++) {
        p.arc(cx + 14 + i * 26, cy - 10, 22, Math.PI, Math.PI * 2, i % 2 ? c1 : PALETTE.amber, 3);
        p.arc(cx + 28 + i * 26, cy - 10, 22, 0, Math.PI, c2, 3);
      }
      p.glyph("♫", cx + 68, cy - 40, 22, PALETTE.coral);
      p.sparkle(cx + 16, cy - 42, 9, PALETTE.amber);
      return;
    }
    p.rect(cx - 96, cy - 6, 150, 22, PALETTE.amber, null, 0, 0.65);
    p.line(cx - 90, cy + 5, cx + 44, cy + 5, p.ink, 3, 1.2);
    p.poly([[cx + 42, cy + 4], [cx + 88, cy - 46], [cx + 106, cy - 28], [cx + 60, cy + 20]], c1, p.ink, 2.4, true, 0.65);
    p.sparkle(cx - 56, cy - 32, 10, PALETTE.amber);
    p.sparkle(cx + 10, cy - 36, 8, c2);
  },
  plantGrow(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.mint, 0.15);
    const cx = p.w / 2, by = p.h - 22;
    p.ground(by);
    p.poly([[cx - 34, by - 40], [cx + 34, by - 40], [cx + 24, by], [cx - 24, by]], PALETTE.coral, p.ink, 2.4, true, 0.55);
    p.line(cx, by - 40, cx, 52, PALETTE.mint, 4, 1.4);
    p.ellipse(cx - 22, 92, 18, 9, PALETTE.mint, p.ink, 2, 0.6);
    p.ellipse(cx + 22, 82, 18, 9, PALETTE.mint, p.ink, 2, 0.6);
    p.circle(cx, 44, 18, c1, p.ink, 2.2, 0.7);
    p.circle(cx, 44, 7, PALETTE.amber, p.ink, 1.6, 0.9);
    if (v === "many") { p.circle(cx - 42, 62, 12, c2, p.ink, 2, 0.6); p.circle(cx + 44, 58, 12, PALETTE.pink, p.ink, 2, 0.6); }
    p.arrow(cx + 68, by - 20, cx + 68, 42, PALETTE.mint, 3);
    p.sparkle(cx - 64, 48, 9, PALETTE.amber);
  },
  fishTallTale(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "fake") {
      p.star(cx, cy - 6, 36, PALETTE.amber, p.ink);
      p.line(cx - 36, cy - 36, cx + 36, cy + 28, PALETTE.coral, 4.5);
      p.line(cx + 36, cy - 36, cx - 36, cy + 28, PALETTE.coral, 4.5);
      p.glyph("?", cx + 66, cy - 32, 24, PALETTE.coral);
      return;
    }
    if (v === "bling") {
      p.poly([[cx - 40, cy - 8], [cx - 22, cy - 34], [cx + 22, cy - 34], [cx + 40, cy - 8], [cx, cy + 40]], PALETTE.sky, p.ink, 2.5, true, 0.55);
      p.line(cx - 40, cy - 8, cx + 40, cy - 8, p.ink, 1.8);
      p.sparkle(cx - 62, cy - 30, 12, PALETTE.amber); p.sparkle(cx + 64, cy - 26, 12, PALETTE.pink); p.sparkle(cx, cy - 52, 10, PALETTE.amber);
      return;
    }
    p.ellipse(cx - 66, cy + 16, 16, 9, c2, p.ink, 2, 0.6);
    p.poly([[cx - 82, cy + 16], [cx - 94, cy + 8], [cx - 94, cy + 24]], c2, p.ink, 1.8, true, 0.6);
    p.arrow(cx - 40, cy + 14, cx - 16, cy + 14, p.ink, 2.2);
    p.ellipse(cx + 42, cy - 4, 52, 30, c1, p.ink, 2.5, 0.45);
    p.poly([[cx + 92, cy - 4], [cx + 114, cy - 26], [cx + 114, cy + 18]], c1, p.ink, 2.3, true, 0.45);
    p.circle(cx + 12, cy - 12, 4, p.ink, p.ink, 1, 1);
    p.glyph("!!!", cx + 40, 26, 20, PALETTE.coral);
  },
  greenBridge(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.mint, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    if (v === "carrot") {
      p.person(cx - 68, by - 30, 0.95, c2, "happy");
      p.arrow(cx - 32, by - 46, cx + 30, by - 46, PALETTE.amber, 3);
      p.star(cx + 66, by - 48, 26, PALETTE.amber);
      p.sparkle(cx + 94, by - 76, 9, PALETTE.coral);
      return;
    }
    p.rect(24, by - 36, 62, 36, c2, p.ink, 2.2, 0.4);
    p.rect(p.w - 86, by - 36, 62, 36, c2, p.ink, 2.2, 0.4);
    p.arc(cx, by - 36, 78, Math.PI, Math.PI * 2, PALETTE.mint, 5);
    p.line(84, by - 36, p.w - 84, by - 36, p.ink, 3);
    p.glyph("✓", cx, 42, 28, PALETTE.mint);
  },
  lightbulbIdea(p, c1, c2) {
    p.wash(p.w / 2, p.h * 0.44, 110, 62, PALETTE.amber, 0.22);
    const cx = p.w / 2, cy = p.h * 0.44;
    p.circle(cx, cy, 38, PALETTE.amber, p.ink, 2.6, 0.55);
    p.rect(cx - 16, cy + 34, 32, 22, PALETTE.slate, p.ink, 2.2, 0.5);
    p.line(cx - 14, cy + 44, cx + 14, cy + 44, p.ink, 1.8);
    p.line(cx - 10, cy + 14, cx, cy - 6, c1, 2.4);
    p.line(cx, cy - 6, cx + 10, cy + 14, c1, 2.4);
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI + (i / 7) * Math.PI;
      const r2 = 64 + Math.sin(p.phase * 4 + i) * 4;
      p.line(cx + Math.cos(a) * 48, cy + Math.sin(a) * 48, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2, i % 2 ? c1 : c2, 2.6);
    }
  },
  labFlask(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.poly([[cx - 16, 36], [cx + 16, 36], [cx + 16, 68], [cx + 52, by], [cx - 52, by], [cx - 16, 68]], c1, p.ink, 2.5, true, 0.25);
    p.poly([[cx - 34, 116], [cx + 34, 116], [cx + 48, by - 4], [cx - 48, by - 4]], c2, null, 0, true, 0.55);
    p.circle(cx - 10, 96 + Math.sin(p.phase * 3) * 4, 7, c2, p.ink, 1.6, 0.5);
    p.circle(cx + 12, 82 - Math.sin(p.phase * 3) * 4, 5, PALETTE.amber, p.ink, 1.6, 0.6);
    p.glyph(v === "works" ? "✓" : "?", cx + 76, 66, 30, v === "works" ? PALETTE.mint : c1);
  },
  footprintsClue(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "shades") {
      p.rect(cx - 78, cy - 38, 66, 76, "#5a9be6", p.ink, 2.3, 0.65);
      p.rect(cx + 12, cy - 38, 66, 76, "#4682d6", p.ink, 2.3, 0.72);
      p.glyph("≈", cx, cy, 26, p.ink);
      return;
    }
    [[-96, 20], [-56, -4], [-16, 18], [24, -6]].forEach(([dx, dy]) => p.ellipse(cx + dx, cy + dy, 12, 7, c1, p.ink, 1.8, 0.55));
    p.arrow(cx + 46, cy, cx + 68, cy, p.ink, 2.2);
    p.circle(cx + 96, cy - 4, 22, PALETTE.amber, p.ink, 2.2, 0.6);
    p.glyph("!", cx + 96, cy - 4, 22, p.ink);
  },
  hourglassClimb(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24, midY = (30 + by) / 2;
    if (v === "hourglass") {
      p.line(cx - 44, 30, cx + 44, 30, p.ink, 3.2);
      p.line(cx - 44, by, cx + 44, by, p.ink, 3.2);
      p.poly([[cx - 38, 30], [cx + 38, 30], [cx, midY]], c1, p.ink, 2.3, true, 0.35);
      p.poly([[cx - 38, by], [cx + 38, by], [cx, midY]], PALETTE.amber, p.ink, 2.3, true, 0.55);
      p.arrow(cx + 68, 52, cx + 68, by - 22, PALETTE.coral, 2.6);
      return;
    }
    p.poly([[42, by], [p.w - 42, 42], [p.w - 42, by]], c2, p.ink, 2.4, true, 0.28);
    p.person(cx - 12, by - 76, 0.9, c1, "cheer");
    p.star(p.w - 58, 30, 14, PALETTE.amber);
  },
  brickWall(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.coral, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    p.rect(cx - 28, 46, 56, by - 46, PALETTE.coral, p.ink, 2.5, 0.5);
    for (let y = 66; y < by; y += 22) p.line(cx - 28, y, cx + 28, y, p.ink, 1.8);
    p.arrow(42, by - 52, cx - 38, by - 52, c1, 3.2);
    p.glyph("✗", cx - 34, by - 72, 20, PALETTE.coral);
    p.star(p.w - 64, by - 52, 16, PALETTE.amber);
  },
  perspectivePrism(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "books") {
      p.rect(cx - 64, cy + 16, 128, 22, c1, p.ink, 2.2, 0.55);
      p.rect(cx - 56, cy - 8, 112, 22, c2, p.ink, 2.2, 0.55);
      p.rect(cx - 48, cy - 32, 96, 22, PALETTE.amber, p.ink, 2.2, 0.6);
      p.sparkle(cx, cy - 52, 11, PALETTE.amber);
      return;
    }
    if (v === "iceberg") {
      p.line(36, cy - 10, p.w - 36, cy - 10, PALETTE.sky, 2.6, 2);
      p.poly([[cx - 24, cy - 10], [cx, 32], [cx + 24, cy - 10]], "#ffffff", p.ink, 2.2, true, 0.7);
      p.poly([[cx - 24, cy - 10], [cx + 24, cy - 10], [cx + 66, p.h - 22], [cx - 66, p.h - 22]], c1, p.ink, 2.4, true, 0.45);
      return;
    }
    p.person(cx - 82, cy + 4, 0.9, c1, "pointR");
    p.person(cx + 82, cy + 4, 0.9, c2, "neutral");
    p.circle(cx, cy, 30, PALETTE.amber, p.ink, 2.2, 0.35);
    p.glyph("6/9", cx, cy, 22, p.ink);
  },
  wrenchTweak(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "dupe") {
      p.rect(cx - 76, cy - 30, 56, 60, c1, p.ink, 2.2, 0.45);
      p.rect(cx + 20, cy - 30, 56, 60, c1, p.ink, 2.2, 0.35);
      p.line(cx + 16, cy - 34, cx + 80, cy + 34, PALETTE.coral, 3.8);
      p.glyph("=", cx, cy, 22, p.muted);
      return;
    }
    if (v === "surface") {
      p.rect(cx - 78, cy - 32, 156, 16, PALETTE.amber, p.ink, 2.2, 0.7);
      p.rect(cx - 78, cy - 16, 156, 54, null, p.muted, 1.8, 0);
      p.glyph("empty", cx, cy + 12, 16, p.muted);
      return;
    }
    p.circle(cx - 32, cy, 30, c2, p.ink, 2.4, 0.4);
    p.circle(cx - 32, cy, 10, p.bg, p.ink, 1.8, 1);
    p.line(cx - 12, cy - 12, cx + 68, cy + 28, c1, 8, 1.2);
    p.line(cx - 12, cy - 12, cx + 68, cy + 28, p.ink, 2.2, 1.2);
    p.sparkle(cx - 68, cy - 34, 9, PALETTE.amber);
  },
  retroTime(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "anachronism") {
      p.poly([[cx - 96, cy + 38], [cx - 46, cy - 38], [cx + 4, cy + 38]], PALETTE.amber, p.ink, 2.3, true, 0.55);
      p.rect(cx + 50, cy - 42, 18, 84, c1, p.ink, 2, 0.5);
      p.circle(cx + 59, cy, 22, "#ffffff", p.ink, 2.4, 0.9);
      p.line(cx + 59, cy, cx + 59, cy - 12, p.ink, 2.2);
      p.line(cx + 59, cy, cx + 69, cy, p.ink, 2.2);
      p.glyph("?!", cx + 10, cy - 42, 22, PALETTE.coral);
      return;
    }
    if (v === "nostalgia") {
      p.rect(cx - 52, 32, 104, 120, "#ffffff", p.ink, 2.4, 0.85);
      p.rect(cx - 40, 44, 80, 74, c1, p.ink, 1.8, 0.45);
      p.circle(cx - 14, 66, 11, PALETTE.amber, p.ink, 1.6, 0.8);
      p.poly([[cx - 40, 118], [cx - 8, 82], [cx + 20, 118]], PALETTE.mint, p.ink, 1.6, true, 0.6);
      p.heart(cx + 68, 52, 14, PALETTE.coral);
      return;
    }
    p.rect(cx - 46, 36, 92, 108, c1, p.ink, 2.5, 0.4);
    p.rect(cx - 24, 36, 48, 34, PALETTE.slate, p.ink, 2, 0.55);
    p.rect(cx - 30, 90, 60, 44, "#ffffff", p.ink, 1.8, 0.8);
    p.line(cx + 46, 36, cx + 78, 22, p.muted, 1.5);
    p.line(cx + 46, 56, cx + 82, 46, p.muted, 1.5);
  },
  sunHeart(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.16);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "gift") {
      p.person(cx - 66, cy + 8, 0.95, c1, "happy");
      p.rect(cx - 16, cy - 8, 32, 32, PALETTE.coral, p.ink, 2.2, 0.65);
      p.line(cx, cy - 8, cx, cy + 24, PALETTE.amber, 3.2);
      p.line(cx - 16, cy + 8, cx + 16, cy + 8, PALETTE.amber, 3.2);
      p.person(cx + 66, cy + 8, 0.95, c2, "cheer");
      p.heart(cx, cy - 34, 15, PALETTE.coral);
      return;
    }
    if (v === "party") {
      p.person(cx - 66, cy + 12, 0.9, PALETTE.coral, "cheer");
      p.person(cx, cy + 8, 1, PALETTE.amber, "cheer");
      p.person(cx + 66, cy + 12, 0.9, PALETTE.teal, "cheer");
      p.sparkle(cx - 42, 34, 10, PALETTE.pink); p.sparkle(cx + 42, 34, 10, PALETTE.sky); p.star(cx, 26, 12, PALETTE.amber);
      return;
    }
    p.circle(cx, cy, 42, PALETTE.amber, p.ink, 2.5, 0.65);
    p.circle(cx - 14, cy - 8, 3.5, p.ink, p.ink, 1, 1); p.circle(cx + 14, cy - 8, 3.5, p.ink, p.ink, 1, 1);
    p.arc(cx, cy + 2, 15, 0.2, Math.PI - 0.2, p.ink, 2.4);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + p.phase * 0.35;
      p.line(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50, cx + Math.cos(a) * 68, cy + Math.sin(a) * 68, i % 2 ? PALETTE.orange : PALETTE.amber, 3);
    }
  },
  bullseye(p, c1, c2) {
    p.wash(p.w / 2, p.h / 2, 120, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    p.circle(cx, cy, 56, PALETTE.coral, p.ink, 2.3, 0.45);
    p.circle(cx, cy, 38, "#ffffff", p.ink, 2.1, 0.85);
    p.circle(cx, cy, 20, PALETTE.coral, p.ink, 2.1, 0.7);
    p.circle(cx, cy, 7, PALETTE.amber, p.ink, 1.8, 0.95);
    p.arrow(cx + 76, cy - 52, cx + 4, cy - 4, c2, 3.2);
  },
  hesitantEdge(p, c1, c2, v) {
    p.wash(p.w / 2, p.h * 0.45, 130, 56, PALETTE.sky, 0.14);
    const cx = p.w / 2, by = p.h - 22;
    p.arc(cx + 36, by - 4, 24, Math.PI, Math.PI * 2, PALETTE.sky, 2.2);
    p.arc(cx + 82, by - 4, 24, Math.PI, Math.PI * 2, PALETTE.teal, 2.2);
    p.rect(34, by - 52, 132, 18, PALETTE.orange, p.ink, 2.3, 0.55);
    p.rect(34, by - 34, 46, 34, PALETTE.slate, p.ink, 2.2, 0.4);
    p.person(cx - 66, by - 82, 1.0, c1, "sad");
    p.arc(cx - 94, by - 110, 9, 2.3, 3.9, PALETTE.coral, 2);
    p.arc(cx - 38, by - 110, 9, -0.7, 0.9, PALETTE.coral, 2);
    p.arrow(cx - 26, by - 78, cx + 22, by - 78, c2, 2.5);
    p.bubble(cx + 74, by - 96, 34, 24, PALETTE.amber, cx + 38, by - 72);
    p.glyph(v === "draft" ? "maybe?" : "?!", cx + 74, by - 96, v === "draft" ? 15 : 22, p.ink);
  },
  springBounce(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.mint, 0.15);
    const cx = p.w / 2, by = p.h - 24, bounce = Math.abs(Math.sin(p.phase * 3)) * 14;
    p.ground(by);
    p.poly([[cx - 24, by], [cx + 24, by - 16], [cx - 24, by - 32], [cx + 24, by - 48], [cx - 24, by - 64], [cx, by - 76]], null, c1, 3.2, false);
    p.circle(cx, by - 98 - bounce, 18, PALETTE.amber, p.ink, 2.4, 0.7);
    p.arrow(cx + 52, by - 26, cx + 52, 38, PALETTE.mint, 3);
    p.sparkle(cx - 52, 46, 10, PALETTE.amber);
  },
  sizeContrast(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "alarm") { p.poly([[cx, 28], [cx + 58, 146], [cx - 58, 146]], PALETTE.coral, p.ink, 2.8, true, 0.55); p.glyph("!", cx, 104, 52, p.ink); return; }
    if (v === "bland") { p.arc(cx, cy + 6, 48, 0, Math.PI, p.ink, 2.6); p.line(cx - 48, cy + 6, cx + 48, cy + 6, p.ink, 2.4); p.wash(cx, cy + 20, 40, 14, PALETTE.slate, 0.25); p.glyph("zzz...", cx, cy - 30, 22, p.muted); return; }
    p.star(cx - 54, cy, v === "small" ? 12 : 42, c1);
    p.circle(cx + 68, cy + 10, v === "small" ? 36 : 9, c2, p.ink, 2.2, 0.55);
    p.glyph(v === "small" ? "tiny" : "BIG!", cx - 54, 28, 18, c1);
  },
  fireworkLeap(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.15);
    const cx = p.w / 2, cy = p.h * 0.5;
    if (v === "leap") {
      const by = p.h - 24;
      p.rect(24, by - 44, 68, 44, c2, p.ink, 2.2, 0.4);
      p.rect(p.w - 92, by - 44, 68, 44, c2, p.ink, 2.2, 0.4);
      p.arc(cx, by - 36, 78, Math.PI + 0.2, Math.PI * 2 - 0.2, PALETTE.coral, 2.4);
      p.person(cx, 56 + Math.sin(p.phase * 3) * 4, 0.85, PALETTE.amber, "cheer");
      return;
    }
    const cols = [PALETTE.coral, PALETTE.amber, PALETTE.teal, PALETTE.pink, PALETTE.sky];
    const pulse = 54 + Math.sin(p.phase * 3) * 8;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      p.line(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, cx + Math.cos(a) * pulse, cy + Math.sin(a) * pulse, cols[i % cols.length], 3, 1.5);
      p.circle(cx + Math.cos(a) * (pulse + 8), cy + Math.sin(a) * (pulse + 8), 4.5, cols[i % cols.length], p.ink, 1.4, 0.8);
    }
    p.star(cx, cy, 16, PALETTE.amber);
  },
  yawnFlat(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.slate, 0.14);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "shrug") { p.person(cx, cy + 8, 1.05, PALETTE.slate, "shrug"); p.glyph("meh...", cx + 68, cy - 30, 18, p.muted); return; }
    p.line(42, cy + 16, p.w - 42, cy + 16, PALETTE.slate, 3.2, 0.8);
    p.circle(cx, cy - 22, 24, c1, p.ink, 2.2, 0.35);
    p.glyph("zzz", cx + 56, cy - 34, 22, p.muted);
    p.line(cx - 10, cy - 26, cx - 2, cy - 26, p.ink, 2); p.line(cx + 4, cy - 26, cx + 12, cy - 26, p.ink, 2);
    p.circle(cx + 1, cy - 12, 4, p.ink, p.ink, 1.4, 0.2);
  },
  fragileGlass(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.coral, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "tightrope") {
      p.line(28, cy + 32, p.w - 28, cy + 32, p.ink, 2.4);
      p.person(cx, cy - 2, 0.9, PALETTE.amber, "sad");
      p.line(cx - 46, cy - 12, cx + 46, cy + 2, PALETTE.coral, 3);
      p.glyph("!", cx + 68, cy - 34, 26, PALETTE.coral);
      return;
    }
    p.poly([[cx, 28], [cx + 46, 46], [cx + 38, 114], [cx, 156], [cx - 38, 114], [cx - 46, 46]], c1, p.ink, 2.5, true, 0.35);
    p.poly([[cx + 4, 34], [cx - 10, 74], [cx + 12, 96], [cx - 6, 146]], null, PALETTE.coral, 3.2, false);
    p.glyph("!", cx + 70, 68, 28, PALETTE.coral);
  },
  artEasel(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 20;
    p.line(cx - 44, by, cx, 32, PALETTE.orange, 3.5);
    p.line(cx + 44, by, cx, 32, PALETTE.orange, 3.5);
    p.rect(cx - 56, 36, 112, 86, "#ffffff", p.ink, 2.5, 0.9);
    p.wash(cx - 18, 72, 26, 20, PALETTE.coral, 0.45);
    p.wash(cx + 18, 86, 28, 18, PALETTE.teal, 0.45);
    p.star(cx + 22, 62, 12, PALETTE.amber);
    p.sparkle(cx - 78, 52, 9, PALETTE.pink); p.sparkle(cx + 78, 52, 9, PALETTE.sky);
  },
  oddOneOut(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.12);
    const cx = p.w / 2, cy = p.h * 0.52;
    [[-82, -26], [-28, -26], [28, -26], [82, -26], [-82, 28], [-28, 28], [28, 28], [82, 28]].forEach(([dx, dy], i) => {
      if (i === 5) p.star(cx + dx, cy + dy, 22, PALETTE.coral);
      else p.circle(cx + dx, cy + dy, 16, c2, p.ink, 2, 0.35);
    });
    if (v === "rebel") p.glyph("!", cx - 28, 22, 22, PALETTE.coral);
  },
  mysteryBox(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.16);
    const cx = p.w / 2, cy = p.h * 0.54;
    if (v === "fog") { p.cloud(cx - 34, cy - 16, 1.1, c1); p.cloud(cx + 34, cy + 6, 1.15, c2); p.glyph("???", cx, cy - 4, 28, p.ink); return; }
    p.rect(cx - 48, cy - 32, 96, 72, c1, p.ink, 2.6, 0.45);
    p.arc(cx, cy - 32, 22, Math.PI, Math.PI * 2, p.ink, 3);
    p.glyph("?", cx, cy + 4, 38, p.ink);
    p.sparkle(cx - 72, cy - 32, 9, c2); p.sparkle(cx + 72, cy - 26, 9, PALETTE.amber);
  },
  coinWealth(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.amber, 0.16);
    const cx = p.w / 2, cy = p.h * 0.56;
    if (v === "frugal") {
      p.ellipse(cx, cy, 52, 34, PALETTE.pink, p.ink, 2.4, 0.45);
      p.circle(cx - 46, cy - 4, 10, PALETTE.pink, p.ink, 2, 0.5);
      p.line(cx - 12, cy - 32, cx + 12, cy - 32, p.ink, 3.2);
      p.circle(cx, cy - 52, 11, PALETTE.amber, p.ink, 2, 0.8);
      p.glyph("$", cx, cy - 52, 13, p.ink);
      return;
    }
    [-58, -18, 22, 62].forEach((dx, i) => {
      const h = 32 + i * 16;
      p.rect(cx + dx - 16, p.h - 24 - h, 32, h, PALETTE.amber, p.ink, 2.2, 0.65);
      p.glyph("$", cx + dx, p.h - 24 - h / 2, 18, p.ink);
    });
    p.sparkle(cx - 64, 42, 10, PALETTE.mint); p.sparkle(cx + 78, 34, 10, PALETTE.amber);
  },
  leakyBucket(p, c1, c2) {
    p.wash(p.w / 2, p.h / 2, 125, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.5;
    p.poly([[cx - 40, cy - 24], [cx + 40, cy - 24], [cx + 30, cy + 36], [cx - 30, cy + 36]], c2, p.ink, 2.4, true, 0.4);
    p.arrow(cx, 24, cx, cy - 28, PALETTE.sky, 3);
    p.line(cx - 18, cy + 38, cx - 24, p.h - 18, PALETTE.sky, 2.5);
    p.line(cx, cy + 38, cx, p.h - 14, PALETTE.sky, 2.5);
    p.line(cx + 18, cy + 38, cx + 24, p.h - 18, PALETTE.sky, 2.5);
  },
  twoMasks(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    p.ellipse(cx - 34, cy - 6, 32, 38, PALETTE.amber, p.ink, 2.4, 0.55);
    p.arc(cx - 34, cy + 2, 12, 0.2, Math.PI - 0.2, p.ink, 2.2);
    p.circle(cx - 44, cy - 12, 3, p.ink, p.ink, 1, 1); p.circle(cx - 24, cy - 12, 3, p.ink, p.ink, 1, 1);
    p.ellipse(cx + 34, cy + 8, 32, 38, PALETTE.plum, p.ink, 2.4, 0.45);
    p.arc(cx + 34, cy + 24, 12, Math.PI + 0.3, Math.PI * 2 - 0.3, p.ink, 2.2);
    p.circle(cx + 24, cy, 3, p.ink, p.ink, 1, 1); p.circle(cx + 44, cy, 3, p.ink, p.ink, 1, 1);
  },
  nativeIsland(p) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.teal, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ellipse(cx, by - 12, 86, 22, PALETTE.amber, p.ink, 2.3, 0.45);
    p.line(cx, by - 16, cx, 64, PALETTE.mint, 4);
    p.circle(cx, 54, 24, PALETTE.mint, p.ink, 2.3, 0.55);
    p.heart(cx, 54, 10, PALETTE.coral);
  },
  waveNoise(p, c1) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.coral, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52, pts = [];
    for (let i = 0; i <= 16; i++) pts.push([36 + (i / 16) * (p.w - 72), cy + (i % 2 === 0 ? -36 : 36) * (0.6 + (i % 3) * 0.25)]);
    p.poly(pts, null, PALETTE.coral, 3, false);
    p.glyph("♫!", cx - 58, 32, 24, c1); p.glyph("⚡", cx + 58, 32, 24, PALETTE.amber);
  },
  bowRespect(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    if (v === "bare") { p.rect(cx - 72, 34, 144, by - 34, c2, p.ink, 2.2, 0.12); p.rect(cx - 16, by - 34, 32, 34, PALETTE.orange, p.ink, 2.2, 0.45); return; }
    p.person(cx - 56, by - 30, 0.95, c1, "bow");
    p.person(cx + 58, by - 34, 1.05, PALETTE.amber, "happy");
    if (v === "flatter") { p.heart(cx, 48, 12, PALETTE.pink); p.star(cx + 16, 72, 10, PALETTE.amber); p.heart(cx - 16, 74, 10, PALETTE.coral); }
    else p.star(cx + 58, 28, 14, PALETTE.amber);
  },
  sharpWords(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.coral, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "condone") { p.circle(cx, cy, 40, PALETTE.amber, p.ink, 2.4, 0.45); p.glyph("OK?", cx, cy, 24, p.ink); return; }
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 2 === 0 ? 54 : 32;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.72]);
    }
    p.poly(pts, PALETTE.coral, p.ink, 2.3, true, 0.42);
    p.glyph("#@!", cx, cy, 22, p.ink);
  },
  chalkboard(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.mint, 0.14);
    const cx = p.w / 2, cy = p.h * 0.5;
    if (v === "tilt") {
      p.line(48, 48, p.w - 48, p.h - 32, p.ink, 3);
      p.circle(cx - 12, cy - 16, 18, c1, p.ink, 2.4, 0.65);
      p.arrow(cx + 18, cy - 6, cx + 62, cy + 20, c2, 2.8);
      return;
    }
    p.rect(cx - 74, 34, 148, 96, "#1f5e4e", p.ink, 2.6, 0.9);
    p.glyph(v === "kid" ? "E=mc²" : "A B C", cx, 82, 26, "#ffffff");
    p.person(cx - 98, p.h - 42, v === "kid" ? 0.65 : 0.95, PALETTE.amber, "pointR");
  },
  windmillMule(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, by = p.h - 22;
    p.ground(by);
    if (v === "mule") {
      p.ellipse(cx + 12, by - 46, 38, 22, c2, p.ink, 2.4, 0.45);
      p.circle(cx + 52, by - 64, 15, c2, p.ink, 2.2, 0.5);
      p.line(cx + 46, by - 78, cx + 40, by - 96, p.ink, 2.4); p.line(cx + 56, by - 78, cx + 64, by - 96, p.ink, 2.4);
      p.line(cx - 12, by - 28, cx - 22, by, p.ink, 2.6); p.line(cx + 32, by - 28, cx + 42, by, p.ink, 2.6);
      p.person(cx - 72, by - 30, 0.9, c1, "angry");
      p.line(cx - 50, by - 40, cx - 24, by - 46, PALETTE.coral, 2.4);
      return;
    }
    p.poly([[cx + 16, by], [cx + 32, 62], [cx + 54, 62], [cx + 70, by]], c2, p.ink, 2.4, true, 0.4);
    const ang = p.phase * 0.6;
    for (let k = 0; k < 4; k++) {
      const a = ang + k * Math.PI / 2;
      p.line(cx + 43, 66, cx + 43 + Math.cos(a) * 44, 66 + Math.sin(a) * 44, c1, 3.2);
    }
    p.person(cx - 64, by - 30, 0.9, PALETTE.amber, "pointR");
    p.cloud(cx - 64, 38, 0.75, PALETTE.sky);
  },
  bubblesFloat(p, c1, c2) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.sky, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    const bubbles: Array<[number, number, number, string]> = [[-72, 22, 22, c1], [-22, -16, 30, c2], [36, 12, 24, PALETTE.pink], [78, -28, 16, PALETTE.amber]];
    bubbles.forEach(([dx, dy, r, col], i) => {
      const bob = Math.sin(p.phase * 2.2 + i) * 5;
      p.circle(cx + dx, cy + dy + bob, r, col, p.ink, 2, 0.28);
      p.arc(cx + dx, cy + dy + bob, r * 0.65, -2.4, -1.6, "#ffffff", 2.4);
    });
    p.sparkle(cx + 92, 32, 10, PALETTE.amber);
  },
  fluctuateWave(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.14);
    const cx = p.w / 2, cy = p.h * 0.52;
    if (v === "mismatch") {
      p.rect(cx - 88, 36, 68, 110, c1, p.ink, 2.2, 0.25);
      p.rect(cx + 20, 36, 68, 110, c2, p.ink, 2.2, 0.25);
      p.glyph("10", cx - 54, 90, 26, p.ink); p.glyph("14", cx + 54, 90, 26, PALETTE.coral); p.glyph("≠", cx, 90, 28, PALETTE.coral);
      return;
    }
    p.line(36, p.h - 26, p.w - 36, p.h - 26, p.ink, 2);
    p.line(36, 26, 36, p.h - 26, p.ink, 2);
    const pts = [];
    for (let i = 0; i <= 10; i++) pts.push([44 + (i / 10) * (p.w - 88), cy + Math.sin(i * 1.4 + p.phase * 2) * 40]);
    p.poly(pts, null, c1, 3.4, false);
    pts.forEach(([x, y], i) => { if (i % 2 === 0) p.circle(x, y, 5, PALETTE.amber, p.ink, 1.5, 0.9); });
  },
  acornOak(p, c1, c2, v) {
    p.wash(p.w / 2, p.h / 2, 130, 62, PALETTE.mint, 0.14);
    const cx = p.w / 2, by = p.h - 24;
    p.ground(by);
    if (v === "zen") {
      p.person(cx, by - 32, 1, PALETTE.mint, "happy");
      p.circle(cx - 56, 56, 8, PALETTE.amber, p.ink, 1.8, 0.8);
      p.circle(cx + 58, 62, 8, PALETTE.amber, p.ink, 1.8, 0.8);
      p.arc(cx, by - 40, 44, Math.PI, Math.PI * 2, PALETTE.teal, 2);
      return;
    }
    p.circle(cx - 72, by - 14, 12, PALETTE.orange, p.ink, 2.2, 0.7);
    p.arc(cx - 72, by - 22, 13, Math.PI, Math.PI * 2, p.ink, 3);
    p.arrow(cx - 46, by - 34, cx - 10, by - 34, c1, 2.6);
    p.rect(cx + 42, by - 58, 18, 58, PALETTE.orange, p.ink, 2.2, 0.6);
    p.circle(cx + 51, by - 82, 34, PALETTE.mint, p.ink, 2.4, 0.55);
    p.sparkle(cx + 94, 42, 9, PALETTE.amber);
  },
  firstFlag(p, c1, c2) {
    p.wash(p.w / 2, p.h / 2, 130, 62, c1, 0.15);
    const cx = p.w / 2, by = p.h - 24, flutter = Math.sin(p.phase * 3) * 4;
    p.ground(by);
    p.line(cx - 24, by, cx - 24, 30, p.ink, 3.2);
    p.poly([[cx - 22, 34], [cx + 68, 54 + flutter], [cx - 22, 82]], c1, p.ink, 2.5, true, 0.65);
    p.glyph("#1", cx + 10, 56 + flutter * 0.4, 20, p.ink);
    p.sparkle(cx + 80, 44, 10, PALETTE.amber); p.sparkle(cx - 64, 52, 9, c2);
  }
};

