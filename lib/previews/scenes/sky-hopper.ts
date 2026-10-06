import { PH, PW, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// The bird flaps on a steady beat; each flap's strength is solved so the arcs
// thread a smooth path through every pillar gap and land exactly back on the
// first flap after N pillars. Pillars, parallax layers and ground all repeat
// with the same period, so the loop is seamless and draw() is pure in t.

const GROUND = 80;
const BIRD_X = 50;
const PILLAR_W = 16;
const GAP = 34;
const SPACING = 64; // px between pillars
const SPEED = 48; // px/s scroll
const N = 9; // pillars per loop
const PERIOD = SPACING / SPEED; // s between pillars
const LOOP = N * PERIOD; // 12 s
const SCROLL = N * SPACING; // px per loop (576)
const FLAPS_PER = 4;
const TF = PERIOD / FLAPS_PER;
const M = N * FLAPS_PER;
const G = 430;

const BIRD: Record<string, string> = {
  k: "#3a2410", y: "#ffd23f", Y: "#fff0a0", o: "#e89a1a", c: "#fff6d8", w: "#ffffff", b: "#1a1a2a", r: "#ff7a5a", R: "#c84a32", W: "#fffbe8", G: "#d8d0b8",
};
function inE(u: number, v: number, cx: number, cy: number, rx: number, ry: number, ang: number): boolean {
  let du = u - cx;
  let dv = v - cy;
  if (ang) {
    const c = Math.cos(-ang);
    const s = Math.sin(-ang);
    const t = du * c - dv * s;
    dv = du * s + dv * c;
    du = t;
  }
  return (du * du) / (rx * rx) + (dv * dv) / (ry * ry) <= 1;
}
// Same shape function as the game, at ~70% scale.
function birdColor(U: number, V: number, wing: number): string | null {
  const u = U / 0.85;
  const v = V / 0.85;
  const wy = [-2.4, 0.6, 2.8][wing];
  const wa = [-0.6, 0, 0.55][wing];
  if (inE(u, v, -2, wy, 4, 2.3, wa)) return inE(u, v, -2.4, wy + 0.8, 3.2, 1.3, wa) ? "G" : "W";
  if (inE(u, v, 3.9, -1.9, 1.2, 1.2, 0)) return "b";
  if (inE(u, v, 3.2, -1.9, 2.4, 2.3, 0)) return "w";
  if (u >= 4.6 && u <= 9.2) {
    const top = 0.2 + (u - 4.6) * 0.18;
    const bot = 3.2 - (u - 4.6) * 0.42;
    if (v >= top && v <= bot) return v > 1.6 ? "R" : "r";
  }
  if (u <= -5.5 && u >= -8.6 && Math.abs(v + 0.6 + (u + 5.5) * 0.25) <= 1.6) return "o";
  if (inE(u, v, 0, 0, 6.3, 5.3, 0)) {
    if (inE(u, v, 0.8, 2.6, 4.2, 2.4, 0)) return "c";
    if (u + v < -5) return "Y";
    if (v > 3.4 || u < -4.6) return "o";
    return "y";
  }
  return null;
}
function birdSprite(angDeg: number, wing: number) {
  const S = 16;
  const ang = (angDeg * Math.PI) / 180;
  const cs = Math.cos(-ang);
  const sn = Math.sin(-ang);
  const grid: (string | null)[][] = [];
  for (let py = 0; py < S; py++) {
    grid.push([]);
    for (let px = 0; px < S; px++) {
      const dx = px + 0.5 - S / 2;
      const dy = py + 0.5 - S / 2;
      grid[py].push(birdColor(dx * cs - dy * sn, dx * sn + dy * cs, wing));
    }
  }
  return surface(S, S, (ctx) => {
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      let ch = grid[py][px];
      if (!ch) {
        const near = (px > 0 && grid[py][px - 1]) || (px < S - 1 && grid[py][px + 1]) || (py > 0 && grid[py - 1][px]) || (py < S - 1 && grid[py + 1][px]);
        if (!near) continue;
        ch = "k";
      }
      ctx.fillStyle = BIRD[ch];
      ctx.fillRect(px, py, 1, 1);
    }
  });
}

function hills(w: number, base: number, amp: number, f1: number, f2: number, col: string, light: string, seed: number, trees: boolean) {
  return surface(w, PH, (ctx) => {
    for (let x = 0; x < w; x++) {
      const a = (x / w) * Math.PI * 2;
      const top = Math.round(GROUND - (base + Math.sin(a * f1 + seed) * amp + Math.sin(a * f2 + seed * 2) * amp * 0.45));
      ctx.fillStyle = col;
      ctx.fillRect(x, top, 1, GROUND - top);
      ctx.fillStyle = light;
      ctx.fillRect(x, top, 1, 1);
    }
    if (trees) {
      for (let i = 0; i < 9; i++) {
        const tx = Math.round((i + 0.5) * (w / 9));
        const a = (tx / w) * Math.PI * 2;
        const ty = Math.round(GROUND - (base + Math.sin(a * f1 + seed) * amp + Math.sin(a * f2 + seed * 2) * amp * 0.45)) + 1;
        ctx.fillStyle = "#2a8a4a";
        ctx.fillRect(tx - 2, ty - 4, 5, 4);
        ctx.fillRect(tx - 1, ty - 5, 3, 1);
        ctx.fillStyle = "#4fc26a";
        ctx.fillRect(tx - 1, ty - 4, 2, 1);
      }
    }
  });
}

function cloud(w: number, h: number, seed: number) {
  return surface(w, h, (ctx: Ctx) => {
    const puffs = [[0.25, 0.62, 0.22], [0.47, 0.42, 0.3], [0.7, 0.56, 0.23], [0.86, 0.7, 0.13], [0.12, 0.74, 0.12]];
    const pass = (c: string, dy: number, shrink: number) => {
      ctx.fillStyle = c;
      puffs.forEach((p, i) => {
        const r = p[2] * w * (1 + ((seed + i) % 3) * 0.08) - shrink;
        for (let py = -Math.floor(r); py <= r; py++) {
          const span = Math.floor(Math.sqrt(Math.max(0, r * r - py * py)));
          ctx.fillRect(Math.round(p[0] * w - span), Math.round(p[1] * h + py + dy), span * 2 + 1, 1);
        }
      });
    };
    pass("#a8dcf4", 1, 0);
    pass("#ffffff", 0, 1);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(170,220,248,0.55)";
    ctx.fillRect(0, Math.round(h * 0.72), w, h);
  });
}

function build(r: Rng) {
    // Gap centres: gentle random walk that also closes the loop.
    const cy: number[] = [];
    let c = 40;
    for (let i = 0; i < N; i++) {
      c = Math.max(26, Math.min(50, c + (r() * 2 - 1) * 16));
      cy.push(Math.round(c));
    }
    cy[N - 1] = Math.round((cy[N - 2] + cy[0]) / 2);
    // Pillar k passes the bird (centre aligned) at t = k * PERIOD + PERIOD / 2.
    const target = (t: number) => {
      const u = ((t / PERIOD - 0.5) % N + N) % N;
      const k = Math.floor(u);
      const f = u - k;
      const a = cy[k];
      const b = cy[(k + 1) % N];
      // hold through the pillar, ease between pillars
      const hold = 0.28;
      const e = f < hold ? 0 : f > 1 - hold ? 1 : (f - hold) / (1 - 2 * hold);
      const s = e * e * (3 - 2 * e);
      return a + (b - a) * s;
    };
    const bob = (G * TF * TF) / 8;
    const fy: number[] = [];
    for (let j = 0; j < M; j++) fy.push(target(j * TF) + bob / 2 + 1);
    const fs: number[] = fy.map((y, j) => (y - fy[(j + 1) % M]) / TF + 0.5 * G * TF);

    const clouds = surface(144, 46, (ctx) => {
      ctx.drawImage(cloud(40, 18, 1), 4, 4);
      ctx.drawImage(cloud(30, 14, 4), 64, 20);
      ctx.drawImage(cloud(34, 15, 7), 104, 2);
    });
    const sky = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, GROUND);
      g.addColorStop(0, "#2a7ac0");
      g.addColorStop(0.55, "#5cc0f2");
      g.addColorStop(1, "#c4f2ff");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      const sg = ctx.createRadialGradient(126, 18, 0, 126, 18, 30);
      sg.addColorStop(0, "rgba(255,250,210,0.95)");
      sg.addColorStop(0.3, "rgba(255,240,170,0.5)");
      sg.addColorStop(1, "rgba(255,240,170,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(90, 0, 70, 50);
      ctx.fillStyle = "#fff8d0";
      ctx.beginPath();
      ctx.arc(126, 18, 6, 0, Math.PI * 2);
      ctx.fill();
    });
    const ground = surface(16, PH - GROUND, (ctx) => {
      ctx.fillStyle = "#2f7a3a";
      ctx.fillRect(0, 0, 16, PH - GROUND);
      ctx.fillStyle = "#5ad15a";
      ctx.fillRect(0, 0, 16, 3);
      ctx.fillStyle = "#a8f080";
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillStyle = "#4fbf4a";
      ctx.fillRect(2, 3, 4, 1);
      ctx.fillRect(10, 3, 4, 1);
      ctx.fillStyle = "#28683a";
      ctx.fillRect(5, 6, 3, 1);
      ctx.fillRect(12, 8, 2, 1);
      ctx.fillStyle = "#ffd23f";
      ctx.fillRect(7, 1, 1, 1);
      ctx.fillStyle = "#ff8ad8";
      ctx.fillRect(14, 2, 1, 1);
    });
    const column = surface(PILLAR_W, 96, (ctx) => {
      for (let by = 0; by < 96; by += 6) {
        const off = (by / 6) % 2 ? 5 : 0;
        for (let bx = -off; bx < PILLAR_W; bx += 10) {
          ctx.fillStyle = "#f0d8a8";
          ctx.fillRect(bx, by, 10, 6);
          ctx.fillStyle = "#fff0cc";
          ctx.fillRect(bx, by, 10, 1);
          ctx.fillStyle = "#c49a64";
          ctx.fillRect(bx, by + 5, 10, 1);
          ctx.fillRect(bx + 9, by, 1, 6);
        }
      }
      ctx.fillStyle = "#b8895a";
      ctx.fillRect(PILLAR_W - 4, 0, 4, 96);
      ctx.fillStyle = "#fff6dc";
      ctx.fillRect(1, 0, 1, 96);
      ctx.fillStyle = "#6a4a2e";
      ctx.fillRect(0, 0, 1, 96);
      ctx.fillRect(PILLAR_W - 1, 0, 1, 96);
      ctx.fillStyle = "#7ac25a";
      ctx.fillRect(4, 30, 1, 5);
      ctx.fillRect(9, 62, 1, 4);
    });
    const cap = (top: boolean) =>
      surface(PILLAR_W + 4, 9, (ctx) => {
        const y0 = top ? 1 : 1;
        ctx.fillStyle = "#6a4a2e";
        ctx.fillRect(0, y0, PILLAR_W + 4, 7);
        ctx.fillStyle = "#e8c890";
        ctx.fillRect(1, y0 + 1, PILLAR_W + 2, 5);
        ctx.fillStyle = "#fff0cc";
        ctx.fillRect(1, y0 + 1, PILLAR_W + 2, 1);
        ctx.fillStyle = "#b8895a";
        ctx.fillRect(PILLAR_W - 1, y0 + 1, 3, 5);
        ctx.fillStyle = "#5ad15a";
        ctx.fillRect(0, top ? y0 + 5 : y0, PILLAR_W + 4, 2);
        ctx.fillStyle = "#3f9a3a";
        for (let v = 1; v < PILLAR_W + 3; v += 3) if (top) ctx.fillRect(v, y0 + 7, 1, 1 + (v % 2));
      });
    const birds: (CanvasImageSource & { width: number })[][] = [];
    for (let a = 0; a < 9; a++) birds.push([0, 1, 2].map((w) => birdSprite(a * 15 - 30, w)));
    const glowSun = surface(1, 1);
    return {
      cy, fy, fs, sky, clouds, ground, column, capTop: cap(true), capBot: cap(false), birds, glowSun,
      far: hills(144, 20, 7, 3, 7, "#4fa8b8", "#7fd0d8", 1.1, false),
      near: hills(144, 12, 5, 2, 5, "#3fae5a", "#7ae07a", 2.3, true),
    };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const cycle = Math.floor(t / LOOP);
    const sc = lt * SPEED; // scroll within the loop
    ctx.drawImage(s.sky, 0, 0);
    const layer = (img: CanvasImageSource & { width: number }, par: number, y: number) => {
      const w = img.width;
      const x = -(Math.round(sc * par) % w);
      for (let k = x; k < PW; k += w) ctx.drawImage(img, k, y);
    };
    layer(s.clouds, 0.25, 6);
    layer(s.far, 0.25, 0);
    layer(s.near, 0.5, 0);

    // pillars: pillar k's centre reaches the bird at t = k * PERIOD + PERIOD / 2
    for (let k = -1; k <= N + 3; k++) {
      const kk = ((k % N) + N) % N;
      const x = Math.round(BIRD_X + (k * PERIOD + PERIOD / 2 - lt) * SPEED - PILLAR_W / 2);
      if (x < -PILLAR_W - 4 || x > PW + 4) continue;
      const c = s.cy[kk];
      const top = Math.round(c - GAP / 2);
      const bot = Math.round(c + GAP / 2);
      ctx.drawImage(s.column, x, top - 4 - 96);
      ctx.drawImage(s.capTop, x - 2, top - 8);
      ctx.drawImage(s.column, x, bot + 4);
      ctx.drawImage(s.capBot, x - 2, bot);
      ctx.fillStyle = "#6a4a2e";
      const bobR = Math.round(Math.sin(t * 2 + kk) * 1.5);
      ctx.fillRect(x + 3 + (kk % 3) * 3, bot + 13 + bobR, 3, 3);
      ctx.fillStyle = "#e8c890";
      ctx.fillRect(x + 4 + (kk % 3) * 3, bot + 13 + bobR, 1, 1);
    }

    // ground
    const gx = -(Math.round(sc) % 16);
    for (let x = gx; x < PW; x += 16) ctx.drawImage(s.ground, x, GROUND);

    // bird: piecewise arcs between flaps
    const j = Math.floor(lt / TF) % M;
    const dt = lt - j * TF;
    const y = s.fy[j] - s.fs[j] * dt + 0.5 * G * dt * dt;
    const vy = -s.fs[j] + G * dt;
    const wing = dt < 0.05 ? 2 : dt < 0.1 ? 0 : vy < 0 ? (Math.floor(dt * 30) % 2 ? 1 : 0) : 1;
    const ai = vy < -30 ? 1 : vy < 40 ? 2 : vy < 110 ? 3 : 4;
    const spr = s.birds[ai][wing];
    // feathers puff on each flap
    if (dt < 0.25) {
      ctx.fillStyle = rgba("#ffffff", 1 - dt / 0.25);
      ctx.fillRect(Math.round(BIRD_X - 6 - dt * 40), Math.round(y + 1 + dt * 8), 2, 1);
      ctx.fillStyle = rgba("#ffe680", 1 - dt / 0.25);
      ctx.fillRect(Math.round(BIRD_X - 5 - dt * 30), Math.round(y - 2 + dt * 14), 1, 1);
    }
    ctx.drawImage(spr, Math.round(BIRD_X - 8), Math.round(y - 8));

    // score (counts pillars passed)
    const passed = Math.floor((lt - PERIOD / 2 - (PILLAR_W / 2) / SPEED) / PERIOD) + 1;
    const score = 17 + cycle * N + Math.max(0, passed);
    text(ctx, String(score), PW / 2, 5, "#0a2a4a", 2, "center");
    text(ctx, String(score), PW / 2 - 1, 4, "#ffffff", 2, "center");
}

export default scene({
  setup(r: Rng) {
    const s = build(r);
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 1.3, s));
    return s;
  },
  draw: render,
});
