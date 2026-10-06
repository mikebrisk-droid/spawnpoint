import { PH, PW, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Sunset dunes scrolling past; every few seconds the rider hits a kicker,
// throws a full backflip against the sun and lands in a burst of sand.

const SKY = ["#2a1022", "#3d1428", "#521a2e", "#6c2232", "#882c36", "#a43838", "#c4463a", "#e0563e", "#ff6b4f", "#ff8250", "#ff9a52", "#ffb468", "#ffcc84", "#ffe0a0"];
const INK = "#1a0814";
const SAND = "#ffe0a0";
const ORANGE = "#ffa24c";
const CORAL = "#ff6b4f";
const CYAN = "#4fd1ff";
const V = 62; // scroll speed px/s
const P = 3.4; // seconds per jump cycle
const LIP_T = 0.42 * P;
const AIR = 1.25;
const BX = 58; // bike screen x
const WB = 14; // wheelbase
const WR = 3; // wheel radius

type Img = ReturnType<typeof surface>;

function ease(u: number) {
  return (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;
}
function lipX(c: number) {
  return (c * P + LIP_T) * V + BX;
}
/** Ground height (screen-ish y) at world x, kicker included. */
function ground(x: number): number {
  let y = 66 - Math.sin(x * 0.02) * 4 - Math.sin(x * 0.047 + 1.3) * 2;
  const c = Math.floor((x - BX) / (V * P));
  for (const k of [c - 1, c, c + 1]) {
    const lx = lipX(k);
    const d = x - lx;
    if (d > -60 && d <= 0) y -= 16 * Math.pow((d + 60) / 60, 1.7) - 6 * ease((d + 60) / 60);
    else if (d > 0 && d <= 80) y -= 10 - 26 * ease(d / 80);
    else if (d > 80 && d <= 150) y -= -16 + 16 * ease((d - 80) / 70);
  }
  return y;
}
const slope = (x: number) => (ground(x + 1) - ground(x - 1)) / 2;

function bikeSprite(): Img {
  // 22x17, axles at (4, 13) and (18, 13) -> midpoint (11, 13)
  return surface(22, 17, (c) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => rect(c, x, y, w, h, col);
    R(4, 12, 2, 1, "#3a2a3a");
    R(6, 11, 2, 1, "#3a2a3a");
    R(8, 9, 4, 3, "#2a1022");
    R(8, 9, 4, 1, "#6b3a2a");
    R(2, 10, 6, 1, "#c8c0b8");
    R(1, 9, 1, 2, "#2a1022");
    R(10, 7, 5, 2, CORAL);
    R(10, 7, 4, 1, "#ffd0a0");
    R(5, 7, 5, 1, "#2a1022");
    R(1, 6, 5, 1, CORAL);
    R(14, 6, 1, 2, "#d8d0c8");
    R(15, 8, 1, 2, "#d8d0c8");
    R(16, 10, 1, 2, "#d8d0c8");
    R(17, 12, 1, 1, "#d8d0c8");
    R(16, 8, 4, 1, CORAL);
    R(15, 4, 2, 3, SAND);
    // rider
    R(10, 10, 3, 1, "#2a1022");
    R(11, 8, 2, 2, "#4a2a4a");
    R(9, 6, 3, 2, "#4a2a4a");
    R(8, 2, 3, 4, "#fff6e8");
    R(9, 3, 1, 3, CORAL);
    R(11, 3, 3, 1, "#fff6e8");
    R(14, 4, 1, 1, "#2a1022");
    R(9, 0, 3, 3, ORANGE);
    R(11, 1, 2, 1, CYAN);
  });
}

function wheel(phase: number): Img {
  return surface(7, 7, (c) => {
    rect(c, 1, 0, 5, 7, "#2a1022");
    rect(c, 0, 1, 7, 5, "#2a1022");
    rect(c, 2, 2, 3, 3, "#6b3a2a");
    rect(c, 3, 3, 1, 1, SAND);
    if (phase) {
      rect(c, 1, 1, 1, 1, "#c8c0b8");
      rect(c, 5, 5, 1, 1, "#c8c0b8");
    } else {
      rect(c, 5, 1, 1, 1, "#c8c0b8");
      rect(c, 1, 5, 1, 1, "#c8c0b8");
    }
  });
}

function layer(w: number, h: number, f: (x: number) => number, fill: string, top: string, r: Rng, deco?: (c: CanvasRenderingContext2D) => void) {
  return surface(w, h, (c) => {
    for (let x = 0; x < w; x++) {
      const y = Math.round(f(x));
      rect(c, x, y, 1, h - y, fill);
      rect(c, x, y, 1, 1, top);
    }
    if (deco) deco(c);
    void r;
  });
}

/** Where the bike is at time t: position of the axle midpoint, angle, airborne? */
function bikeAt(t: number) {
  const c = Math.floor(t / P);
  const tau = t - c * P;
  const camX = t * V;
  const x = camX + BX;
  if (tau >= LIP_T && tau < LIP_T + AIR) {
    const lx = lipX(c);
    const ly = ground(lx) - WR;
    const landX = lx + V * AIR;
    const landY = ground(landX) - WR;
    const g = 150;
    const vy = (ly - landY + 0.5 * g * AIR * AIR) / AIR;
    const s = tau - LIP_T;
    const y = ly - vy * s + 0.5 * g * s * s;
    const a0 = Math.atan(slope(lx - 2));
    const a1 = Math.atan(slope(landX));
    const k = ease(s / AIR);
    return { x, y, a: a0 + (a1 - Math.PI * 2 - a0) * k, air: true, sinceLand: -1, cyc: c, rot: k };
  }
  const since = tau >= LIP_T + AIR ? tau - LIP_T - AIR : tau + P - LIP_T - AIR;
  return { x, y: ground(x) - WR, a: Math.atan(slope(x)), air: false, sinceLand: since, cyc: c, rot: 0 };
}

export default scene({
  setup(r) {
    const sky = surface(PW, PH, (c) => {
      const n = SKY.length;
      const bh = 66 / n;
      for (let i = 0; i < n; i++) {
        const y0 = Math.round(i * bh);
        const y1 = Math.round((i + 1) * bh);
        rect(c, 0, y0, PW, y1 - y0, SKY[i]);
        if (i > 0) for (let x = i & 1; x < PW; x += 2) rect(c, x, y0, 1, 1, SKY[i - 1]);
      }
      rect(c, 0, 66, PW, PH - 66, SKY[n - 1]);
    });
    const sun = surface(31, 31, (c) => {
      for (let y = 0; y < 31; y++) {
        const dy = y - 15;
        const span = Math.floor(Math.sqrt(Math.max(0, 225 - dy * dy)));
        rect(c, 15 - span, y, span * 2 + 1, 1, y < 10 ? "#fff6d8" : y < 19 ? "#fff0c0" : SAND);
      }
    });
    const glow = surface(90, 90, (c) => {
      const g = c.createRadialGradient(45, 45, 0, 45, 45, 45);
      g.addColorStop(0, rgba("#ffd090", 0.55));
      g.addColorStop(0.5, rgba("#ffd090", 0.2));
      g.addColorStop(1, rgba("#ffd090", 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 90, 90);
    });
    const per = (w: number, terms: number[][]) => (x: number) =>
      terms.reduce((v, t) => v + t[1] * Math.sin((Math.PI * 2 * t[0] * x) / w + t[2]), 0);
    const fFar = per(320, [[3, 0.6, 0], [7, 0.3, 1.2]]);
    const far = layer(320, 40, (x) => 24 - fFar(x) * 7, "#6a2434", "#8a3440", r, (c) => {
      for (const [cx, hh, half] of [[40, 16, 12], [150, 11, 8], [235, 19, 15]]) {
        rect(c, cx - half, 40 - hh - 6, half * 2, hh + 6, "#5a1e30");
        rect(c, cx - half, 40 - hh - 6, half * 2, 1, "#8a3440");
      }
    });
    const fMid = per(320, [[2, 0.6, 0.4], [5, 0.35, 2.2]]);
    const mid = layer(320, 40, (x) => 22 - fMid(x) * 8, "#8a3530", "#b04a3a", r, (c) => {
      for (let i = 0; i < 5; i++) {
        const cx = 25 + i * 64;
        const y = Math.round(22 - fMid(cx) * 8);
        rect(c, cx, y - 7, 1, 7, "#5a2228");
        rect(c, cx - 2, y - 5, 2, 1, "#5a2228");
        rect(c, cx - 2, y - 7, 1, 2, "#5a2228");
        rect(c, cx + 1, y - 4, 2, 1, "#5a2228");
        rect(c, cx + 2, y - 6, 1, 2, "#5a2228");
      }
    });
    const fNear = per(320, [[3, 0.55, 1.1], [4, 0.35, 0.2]]);
    const near = layer(320, 40, (x) => 20 - fNear(x) * 8, "#b5502f", "#e07444", r);
    const puff = surface(10, 10, (c) => {
      const g = c.createRadialGradient(5, 5, 0, 5, 5, 5);
      g.addColorStop(0, "rgba(255,214,150,0.95)");
      g.addColorStop(0.6, "rgba(240,170,110,0.6)");
      g.addColorStop(1, "rgba(232,160,96,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 10, 10);
    });
    const can = surface(5, 6, (c) => {
      rect(c, 0, 1, 5, 5, "#7a1a14");
      rect(c, 1, 2, 3, 3, CORAL);
      rect(c, 1, 0, 2, 1, "#7a1a14");
    });
    const state = { sky, sun, glow, far, mid, near, puff, bike: bikeSprite(), wheels: [wheel(0), wheel(1)], can };
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 1.7, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = {
  sky: Img; sun: Img; glow: Img; far: Img; mid: Img; near: Img; puff: Img; bike: Img; wheels: Img[]; can: Img;
};

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  const camX = t * V;
  const wrap = (img: Img, off: number, y: number) => {
    const w = img.width;
    const o = ((Math.round(off) % w) + w) % w;
    ctx.drawImage(img, -o, y);
    if (w - o < PW) ctx.drawImage(img, w - o, y);
  };
  ctx.drawImage(s.sky, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.glow, 112 - 45, 44 - 45);
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(s.sun, 112 - 15, 44 - 15);
  wrap(s.far, camX * 0.1, 30);
  wrap(s.mid, camX * 0.25 + 60, 40);
  wrap(s.near, camX * 0.45 + 140, 48);

  // terrain columns
  const xs: number[] = [];
  for (let x = 0; x <= PW; x++) xs.push(Math.round(ground(camX + x)));
  // sand body: one polygon with a depth gradient (the crest band hides its edge)
  const grad = ctx.createLinearGradient(0, 40, 0, PH);
  grad.addColorStop(0, "#e07838");
  grad.addColorStop(0.5, "#c05a30");
  grad.addColorStop(1, "#7a3428");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, PH);
  for (let x = 0; x <= PW; x += 2) ctx.lineTo(x, xs[x] + 3);
  ctx.lineTo(PW, PH);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#f08a40";
  for (let x = 0; x < PW; x++) ctx.fillRect(x, xs[x] + 1, 1, 2);
  ctx.fillStyle = SAND;
  for (let x = 0; x < PW; x++) ctx.fillRect(x, xs[x], 1, 1);
  // lip flags
  const c0 = Math.floor((camX - 40) / (V * P));
  for (let k = c0; k <= c0 + 2; k++) {
    const sx = Math.round(lipX(k) - camX);
    if (sx < -5 || sx > PW + 5) continue;
    const gy = Math.round(ground(lipX(k)));
    rect(ctx, sx, gy, 2, 5, "#6b3a2a");
    rect(ctx, sx - 1, gy - 1, 3, 1, CYAN);
    rect(ctx, sx + 2, gy - 8, 1, 8, INK);
    rect(ctx, sx + 3, gy - 8, 3, 2, CORAL);
  }
  // a fuel can floating over the landing zone
  const canX = Math.round(lipX(Math.floor(t / P) + 1) + 40 - camX);
  if (canX > -6 && canX < PW + 6) {
    const cy = Math.round(ground(lipX(Math.floor(t / P) + 1) + 40) - 12 + Math.sin(t * 3) * 1.5);
    ctx.drawImage(s.can, canX - 2, cy);
  }

  // dust trail from the recent past (only while grounded)
  for (let k = 14; k >= 1; k--) {
    const age = k * 0.05;
    const b = bikeAt(t - age);
    if (b.air) continue;
    const wx = b.x - Math.cos(b.a) * (WB / 2) - camX - age * 30;
    const wy = b.y + 2 - age * 14;
    const r = 1.5 + age * 6;
    ctx.globalAlpha = 0.55 * (1 - age / 0.75);
    ctx.drawImage(s.puff, wx - r, wy - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;

  const b = bikeAt(t);
  // landing burst
  if (!b.air && b.sinceLand < 0.55) {
    const k = b.sinceLand / 0.55;
    for (let i = 0; i < 9; i++) {
      const ang = Math.PI + (i / 8) * Math.PI;
      const r = 3 + k * 16;
      const px = b.x - camX + Math.cos(ang) * r * 1.4;
      const py = b.y + 3 + Math.sin(ang) * r * 0.7;
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.drawImage(s.puff, px - 3 - k * 3, py - 3 - k * 3, 6 + k * 6, 6 + k * 6);
    }
    ctx.globalAlpha = 1;
  }

  // the bike
  const sx = b.x - camX;
  const ca = Math.cos(b.a);
  const sa = Math.sin(b.a);
  const spin = Math.floor(t * 14) % 2;
  ctx.drawImage(s.wheels[spin], Math.round(sx - ca * (WB / 2)) - 3, Math.round(b.y - sa * (WB / 2)) - 3);
  ctx.drawImage(s.wheels[spin], Math.round(sx + ca * (WB / 2)) - 3, Math.round(b.y + sa * (WB / 2)) - 3);
  ctx.save();
  ctx.translate(sx, b.y);
  ctx.rotate(b.a);
  ctx.drawImage(s.bike, -11, -13);
  ctx.restore();
  if (!b.air) {
    const gy = Math.round(ground(b.x));
    rect(ctx, sx - 6, gy, 12, 1, "rgba(42,16,34,0.3)");
  }

  // HUD
  const dist = Math.floor(1200 + t * 6.2);
  text(ctx, dist + " M", 4, 3, "#ffffff", 1, "left", INK);
  const score = 8000 + b.cyc * 547 + dist;
  text(ctx, String(score).padStart(6, "0"), PW - 4, 3, SAND, 1, "right", INK);
  rect(ctx, 63, 3, 34, 5, INK);
  rect(ctx, 64, 4, Math.round(32 * (0.85 - ((t * 0.05) % 0.5))), 3, "#7ce06a");
  if (b.air && b.rot > 0.25 && b.rot < 0.95) text(ctx, Math.round(b.rot * 360) + "", PW / 2, 74, "#ffffff", 1, "center", INK);
  if (!b.air && b.sinceLand < 0.9) {
    text(ctx, "BACKFLIP!", PW / 2, 14, SAND, 2, "center", INK);
    text(ctx, "+547", PW / 2, 27, CYAN, 1, "center", INK);
  }
}
