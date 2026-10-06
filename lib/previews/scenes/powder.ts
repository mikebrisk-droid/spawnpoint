import { PH, PW, rect, scene, surface, text, type Rng } from "../engine.ts";

// Bright slope from above: the skier carves an S through alternating red and
// blue gates, throws spray at every turn and leaves twin tracks in the
// powder; snowy pines, rocks and moguls scroll past.

const NAVY = "#1d2b4a";
const BLUE = "#3a6fa8";
const ICE = "#9fd0ff";
const WHITE = "#e8f4ff";
const RED = "#ff4f6b";
const GREEN = "#2f8a5a";
const SKIER_Y = 30;
const V = 52; // downhill px/s
const STEPS = 11;
const MAX_A = 1.2;

type Img = ReturnType<typeof surface>;

// The racing line: x as a function of world y.
const pathX = (y: number) => 80 + 30 * Math.sin(y * 0.026) + 6 * Math.sin(y * 0.061 + 1);
const pathDX = (y: number) => 30 * 0.026 * Math.cos(y * 0.026) + 6 * 0.061 * Math.cos(y * 0.061 + 1);

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function line(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    rect(c, Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), 1, 1, col);
  }
}

function skier(a: number): Img {
  return surface(16, 16, (c) => {
    let dx = Math.sin(a);
    let dy = Math.cos(a) * 0.62;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const px = -dy;
    const py = dx;
    for (const s of [-1, 1]) {
      const ox = px * 1.6 * s;
      const oy = py * 1.6 * s;
      line(c, 8 + ox - dx * 6, 13 + oy - dy * 6, 8 + ox + dx * 5, 13 + oy + dy * 5, NAVY);
      rect(c, Math.round(8 + ox + dx * 6), Math.round(13 + oy + dy * 6), 1, 1, RED);
    }
    const lean = Math.abs(a) > 0.45 ? (a > 0 ? 1 : -1) : 0;
    rect(c, 7 + lean, 9, 1, 3, NAVY);
    rect(c, 9 + lean, 9, 1, 3, NAVY);
    rect(c, 6 + lean, 4, 5, 5, RED);
    rect(c, 7 + lean, 4, 3, 1, "#ff8a9a");
    rect(c, 6 + lean, 8, 5, 1, "#c02a48");
    rect(c, 7 + lean, 1, 3, 3, BLUE);
    rect(c, 7 + lean + (a > 0.2 ? 1 : a < -0.2 ? -1 : 0), 2, 2, 1, ICE);
    rect(c, 5 + lean, 5, 1, 2, RED);
    rect(c, 11 + lean, 5, 1, 2, RED);
    line(c, 5 + lean, 7, 3, 12, "#6a7a9a");
    line(c, 11 + lean, 7, 13, 12, "#6a7a9a");
  });
}

function pine(w: number, h: number, r: Rng): Img {
  return surface(w + 4, h + 3, (c) => {
    c.fillStyle = "rgba(58,111,168,0.28)";
    c.beginPath();
    c.ellipse(w / 2 + 3, h, w / 2, 2.5, 0, 0, Math.PI * 2);
    c.fill();
    rect(c, Math.floor(w / 2) - 1, h - 4, 2, 4, "#5a3a2a");
    const avail = h - 4;
    const th = avail / 3;
    for (let i = 0; i < 3; i++) {
      const top = Math.round(i * th * 0.78);
      const bot = Math.round(top + th + 3);
      const maxHalf = (w / 2 - 1) * (0.55 + 0.45 * ((i + 1) / 3));
      const cx = Math.floor(w / 2);
      for (let y = top; y <= bot; y++) {
        const half = Math.round(((y - top) / Math.max(1, bot - top)) * maxHalf);
        rect(c, cx - half, y, half * 2 + 1, 1, GREEN);
        rect(c, cx + Math.max(0, half - 1), y, 1, 1, "#1d5a3a");
        if (y < top + (bot - top) * 0.45) rect(c, cx - half, y, Math.max(1, half), 1, WHITE);
        else if (r() < 0.12) rect(c, cx - half + Math.floor(r() * half), y, 2, 1, WHITE);
      }
    }
  });
}

function flag(col: string, dark: string): Img {
  return surface(8, 13, (c) => {
    rect(c, 1, 1, 1, 12, NAVY);
    rect(c, 2, 1, 5, 2, col);
    rect(c, 2, 3, 4, 2, col);
    rect(c, 2, 5, 2, 1, col);
    rect(c, 2, 4, 4, 1, dark);
  });
}

export default scene({
  setup(r) {
    const snow = surface(PW, 64 * 3, (c) => {
      rect(c, 0, 0, PW, 64 * 3, WHITE);
      for (let i = 0; i < 40; i++) {
        const x0 = r() * PW;
        const y0 = r() * 64;
        const len = 14 + r() * 30;
        for (let k = 0; k < len; k++) {
          for (let rep = 0; rep < 3; rep++) {
            const px = (x0 + k) % PW;
            const py = ((y0 + k * 0.35) % 64) + rep * 64;
            rect(c, px, py, 1, 1, "#d6eaff");
          }
        }
      }
      for (let i = 0; i < 300; i++) {
        const x = Math.floor(r() * PW);
        const y = Math.floor(r() * 64);
        const col = r() < 0.5 ? "#ffffff" : "#bcdcff";
        for (let rep = 0; rep < 3; rep++) rect(c, x, y + rep * 64, 1, 1, col);
      }
    });
    const skiers = Array.from({ length: STEPS }, (_, i) => skier(-MAX_A + (2 * MAX_A * i) / (STEPS - 1)));
    const pines = [pine(11, 17, r), pine(15, 23, r), pine(13, 20, r)];
    const flags = [flag(RED, "#c02a48"), flag(BLUE, "#24507e")];
    const mogul = surface(12, 6, (c) => {
      rect(c, 2, 3, 9, 3, "#c8dcf2");
      rect(c, 1, 2, 9, 3, "#f4faff");
      rect(c, 3, 1, 5, 1, "#ffffff");
      rect(c, 8, 4, 3, 2, "#b0cceb");
    });
    const rock = surface(10, 8, (c) => {
      rect(c, 1, 2, 8, 5, "#6a7a9a");
      rect(c, 6, 3, 3, 4, "#4a5a7a");
      rect(c, 1, 6, 8, 1, "#3a4a6a");
      rect(c, 2, 1, 5, 2, WHITE);
    });
    const state = { snow, skiers, pines, flags, mogul, rock };
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 0.7, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = { snow: Img; skiers: Img[]; pines: Img[]; flags: Img[]; mogul: Img; rock: Img };

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  const wy = t * V; // skier world y
  const camY = wy - SKIER_Y;
  ctx.drawImage(s.snow, 0, -(((camY % 64) + 64) % 64));

  // tracks above the skier
  ctx.fillStyle = "rgba(159,208,255,0.85)";
  for (let y = wy - SKIER_Y - 2; y < wy; y += 2) {
    const x = pathX(y);
    const sy = Math.round(y - camY) + 3;
    const off = 2 * Math.cos(Math.atan(pathDX(y)));
    ctx.fillRect(Math.round(x - off), sy, 1, 2);
    ctx.fillRect(Math.round(x + off), sy, 1, 2);
  }

  // world objects in 12px rows, deterministic per row
  type Obj = { y: number; draw: () => void };
  const objs: Obj[] = [];
  const r0 = Math.floor(camY / 12) - 2;
  for (let row = r0; row < r0 + 12; row++) {
    const y = row * 12;
    const sy = y - camY;
    const h1 = hash(row);
    const h2 = hash(row * 1.7 + 3);
    const h3 = hash(row * 2.3 + 7);
    // edge forest
    const lx = 2 + h1 * 12;
    const rx = 146 + h2 * 12;
    const m3 = ((row % 3) + 3) % 3;
    const pl = s.pines[m3];
    const pr = s.pines[(m3 + 1) % 3];
    objs.push({ y, draw: () => ctx.drawImage(pl, Math.round(lx - pl.width / 2), Math.round(sy - pl.height + 3)) });
    objs.push({ y: y + 5, draw: () => ctx.drawImage(pr, Math.round(rx - pr.width / 2), Math.round(sy + 5 - pr.height + 3)) });
    // something in the middle, kept off the racing line
    if (h3 < 0.35) {
      const x = 24 + hash(row * 3.9) * 112;
      if (Math.abs(x - pathX(y)) > 24) {
        const kind = hash(row * 5.1);
        if (kind < 0.55) {
          const p = s.pines[m3];
          objs.push({ y, draw: () => ctx.drawImage(p, Math.round(x - p.width / 2), Math.round(sy - p.height + 3)) });
        } else if (kind < 0.75) objs.push({ y, draw: () => ctx.drawImage(s.rock, Math.round(x) - 5, Math.round(sy) - 5) });
        else objs.push({ y: y - 50, draw: () => {
          ctx.drawImage(s.mogul, Math.round(x) - 6, Math.round(sy) - 3);
          ctx.drawImage(s.mogul, Math.round(x) + 6, Math.round(sy) + 5);
        } });
      }
    }
    // gates every 5 rows, centred on the line, alternating colours
    if (((row % 5) + 5) % 5 === 0) {
      const gx = pathX(y);
      const f = s.flags[(row / 5) & 1];
      objs.push({ y, draw: () => {
        ctx.drawImage(f, Math.round(gx - 15) - 1, Math.round(sy) - 11);
        ctx.drawImage(f, Math.round(gx + 15) - 1, Math.round(sy) - 11);
        if (y > wy) {
          ctx.fillStyle = (row / 5) & 1 ? "rgba(58,111,168,0.3)" : "rgba(255,79,107,0.3)";
          for (let x = Math.round(gx - 12); x < gx + 13; x += 4) ctx.fillRect(x, Math.round(sy), 2, 1);
        }
      } });
    }
  }
  // the skier joins the depth sort
  const sx = pathX(wy);
  const a = Math.max(-MAX_A, Math.min(MAX_A, Math.atan(pathDX(wy)) * 1.5));
  objs.push({ y: wy, draw: () => {
    ctx.fillStyle = "rgba(29,43,74,0.18)";
    ctx.fillRect(Math.round(sx) - 4, SKIER_Y + 5, 9, 2);
    const idx = Math.round(((a + MAX_A) / (2 * MAX_A)) * (STEPS - 1));
    ctx.drawImage(s.skiers[idx], Math.round(sx) - 8, SKIER_Y - 10);
  } });
  objs.sort((p, q) => p.y - q.y).forEach((o) => o.draw());

  // spray from recent hard carving (direction changes)
  for (let k = 1; k < 12; k++) {
    const age = k * 0.045;
    const y = wy - age * V;
    const curv = -30 * 0.026 * 0.026 * Math.sin(y * 0.026);
    if (Math.abs(curv) < 0.008) continue;
    const side = curv > 0 ? -1 : 1;
    const x = pathX(y);
    const sy = y - camY + 4;
    for (let j = 0; j < 4; j++) {
      const hx = hash(Math.floor(y) * 3.1 + j);
      const px = x + side * (3 + age * (25 + hx * 30));
      const py = sy - age * 18 + (hash(j + Math.floor(y)) - 0.5) * 6;
      ctx.globalAlpha = Math.max(0, 1 - age / 0.5);
      rect(ctx, px, py, hx < 0.6 ? 2 : 1, hx < 0.6 ? 2 : 1, hx < 0.35 ? "#7ab4ec" : hx < 0.7 ? ICE : "#ffffff");
    }
  }
  ctx.globalAlpha = 1;

  // HUD
  rect(ctx, 0, 0, PW, 8, "rgba(29,43,74,0.78)");
  text(ctx, Math.floor(400 + t * 6.5) + " M", 3, 2, WHITE, 1, "left");
  text(ctx, "@@@", 58, 2, RED, 1, "left");
  text(ctx, "GATES " + (12 + Math.floor(wy / 60)), PW - 3, 2, ICE, 1, "right");
}
