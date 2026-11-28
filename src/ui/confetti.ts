interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vr: number;
  color: string;
  life: number;
  maxLife: number;
}

/** Returns true if the OS/browser has requested reduced motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Full-viewport confetti celebratory burst overlay. */
export class ConfettiOverlay {
  private particles: ConfettiParticle[] = [];
  private running = false;

  burst(count = 42): void {
    if (prefersReducedMotion()) return;
    const cv = document.getElementById("confetti-canvas") as HTMLCanvasElement | null;
    if (!cv) return;
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    const colors = ["#f26b5b", "#f4b942", "#2bb3a3", "#4a90e2", "#9b6bcc", "#52b788", "#ec6fa3"];
    const cx = cv.width / 2;
    const cy = Math.min(cv.height * 0.42, 340);
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const spd = 4 + Math.random() * 9;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 80,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2,
        size: 6 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 55 + Math.random() * 35
      });
    }
    if (!this.running) {
      this.running = true;
      this.loop();
    }
  }

  private loop(): void {
    const cv = document.getElementById("confetti-canvas") as HTMLCanvasElement | null;
    if (!cv) {
      this.running = false;
      return;
    }
    const ctx = cv.getContext("2d");
    if (!ctx) {
      this.running = false;
      return;
    }
    ctx.clearRect(0, 0, cv.width, cv.height);
    this.particles = this.particles.filter((p) => p.life < p.maxLife);
    for (const p of this.particles) {
      p.life += 1;
      p.vy += 0.26;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      ctx.restore();
    }
    if (this.particles.length > 0) {
      requestAnimationFrame(() => this.loop());
    } else {
      ctx.clearRect(0, 0, cv.width, cv.height);
      this.running = false;
    }
  }
}
