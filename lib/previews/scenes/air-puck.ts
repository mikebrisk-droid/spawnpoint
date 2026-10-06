import { PW, PH, disc, glow, mix, px, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Top-down neon air hockey. A scripted rally (banks off both rails, a block,
// then a slapshot into the red goal) loops; the puck path is analytic so the
// motion trail is a pure function of t.

const INK = "#04121f";
const DEEP = "#0e2f4f";
const BLUE = "#48c6ff";
const RED = "#ff4f6b";
const ICE = "#e8f6ff";
const GOLD = "#ffd23f";

const L = 9;
const R = 151;
const T = 15;
const B = 85;
const GC = 50;
const GH = 12;
const PRAD = 3.5;
const MRAD = 6.5;

// Puck waypoints [x, y, event]: h = mallet hit (blue/red), w = wall, g = goal.
type Ev = "hb" | "hr" | "w" | "g" | "s";
const PATH: [number, number, Ev][] = [
  [52, 50, "s"],
  [46, 54, "hb"],
  [96, T + PRAD, "w"],
  [128, 42, "hr"],
  [86, B - PRAD, "w"],
  [42, 44, "hb"],
  [102, T + PRAD, "w"],
  [124, 62, "hr"],
  [70, B - PRAD, "w"],
  [36, 58, "hb"],
  [100, B - PRAD, "w"],
  [R + 6, GC + 7, "g"],
];
const SPEED = [0, 260, 140, 150, 150, 170, 150, 160, 140, 160, 250, 230];

interface Seg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t0: number;
  t1: number;
  ev: Ev;
}

function buildSegs(): { segs: Seg[]; total: number } {
  const segs: Seg[] = [];
  let t = 0.5; // serve pause
  for (let i = 1; i < PATH.length; i++) {
    const [x0, y0] = PATH[i - 1];
    const [x1, y1, ev] = PATH[i];
    const d = Math.hypot(x1 - x0, y1 - y0);
    const dur = d / SPEED[i];
    segs.push({ x0, y0, x1, y1, t0: t, t1: t + dur, ev });
    t += dur;
  }
  return { segs, total: t + 1.1 };
}

const { segs: SEGS, total: LOOP } = buildSegs();

function puckAt(u: number): [number, number] {
  if (u < SEGS[0].t0) return [PATH[0][0], PATH[0][1]];
  for (const s of SEGS) {
    if (u <= s.t1) {
      const k = (u - s.t0) / (s.t1 - s.t0);
      return [s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k];
    }
  }
  const last = SEGS[SEGS.length - 1];
  return [last.x1, last.y1];
}

/** Mallet position: lunges to each of its hits, then drifts home. */
function malletAt(u: number, side: "hb" | "hr"): [number, number] {
  const home: [number, number] = side === "hb" ? [30, GC] : [134, GC];
  const hits: [number, number, number][] = [];
  for (let i = 0; i < SEGS.length; i++) {
    const s = SEGS[i];
    if (s.ev !== side) continue;
    // contact at end of segment s; mallet sits behind the puck along the outgoing direction
    const nx = SEGS[i + 1] ? SEGS[i + 1].x1 - s.x1 : 1;
    const ny = SEGS[i + 1] ? SEGS[i + 1].y1 - s.y1 : 0;
    const l = Math.hypot(nx, ny) || 1;
    hits.push([s.t1, s.x1 - (nx / l) * (PRAD + MRAD), s.y1 - (ny / l) * (PRAD + MRAD)]);
  }
  let px0 = home[0];
  let py0 = home[1];
  let tPrev = -1;
  for (const [th, hx, hy] of hits) {
    const lead = 0.45;
    if (u < th - lead) {
      return [px0 + (home[0] - px0) * Math.min(1, (u - tPrev) / 0.4), py0 + (home[1] - py0) * Math.min(1, (u - tPrev) / 0.4)];
    }
    if (u <= th + 0.06) {
      const k = Math.min(1, (u - (th - lead)) / lead);
      const e = k * k;
      const ax = home[0] + (hx - home[0]) * e;
      const ay = home[1] + (hy - home[1]) * e;
      if (u > th) {
        const f = (u - th) / 0.06;
        return [ax + (hx - home[0]) * 0.12 * f, ay + (hy - home[1]) * 0.12 * f];
      }
      return [ax, ay];
    }
    px0 = hx;
    py0 = hy;
    tPrev = th;
  }
  const k = Math.min(1, (u - tPrev) / 0.5);
  return [px0 + (home[0] - px0) * k, py0 + (home[1] - py0) * k];
}

function malletImg(col: string, dark: string) {
  return surface(15, 15, (ctx) => {
    disc(ctx, 8, 8, 6.5, "rgba(0,0,0,0.35)");
    disc(ctx, 7, 7, 6.5, dark);
    disc(ctx, 7, 7, 5.5, col);
    disc(ctx, 7, 7, 3.5, dark);
    disc(ctx, 7, 7, 2.5, mix(col, "#ffffff", 0.15));
    disc(ctx, 6, 6, 1.5, mix(col, "#ffffff", 0.6));
    px(ctx, 3, 3, "#ffffff");
  });
}

function setupScene(r: Rng) {
    const table = surface(PW, PH, (ctx) => {
      rect(ctx, 0, 0, PW, PH, INK);
      const fg = ctx.createRadialGradient(80, 50, 20, 80, 50, 110);
      fg.addColorStop(0, "rgba(72,198,255,0.12)");
      fg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, PW, PH);
      rect(ctx, L - 5, T - 5, R - L + 10, B - T + 10, "#0a2238");
      rect(ctx, L - 4, T - 4, R - L + 8, B - T + 8, "#123a5e");
      for (let y = T; y < B; y++) {
        const k = (y - T) / (B - T);
        rect(ctx, L, y, R - L, 1, mix("#b9e6ff", "#7cc9f2", Math.abs(k - 0.35) * 1.4));
      }
      const hl = ctx.createRadialGradient(64, 30, 4, 70, 36, 100);
      hl.addColorStop(0, "rgba(255,255,255,0.35)");
      hl.addColorStop(0.5, "rgba(255,255,255,0.05)");
      hl.addColorStop(1, "rgba(10,40,80,0.25)");
      ctx.fillStyle = hl;
      ctx.fillRect(L, T, R - L, B - T);
      for (let i = 0; i < 20; i++) rect(ctx, L + 22 + i, T + 2 + i * 2, 9, 1, "rgba(255,255,255,0.1)");
      for (let y = T + 3; y < B - 1; y += 5) for (let x = L + 3 + ((y / 5) & 1) * 2; x < R - 1; x += 5) px(ctx, x, y, "rgba(20,70,120,0.25)");
      for (let y = T; y < B; y += 3) rect(ctx, 79, y, 2, 2, rgba(RED, 0.5));
      for (let a = 0; a < 64; a++) {
        const an = (a / 64) * Math.PI * 2;
        px(ctx, 80 + Math.cos(an) * 12, GC + Math.sin(an) * 12, rgba(RED, 0.5));
      }
      for (let a = 0; a < 48; a++) {
        const an = -Math.PI / 2 + (a / 47) * Math.PI;
        px(ctx, L + Math.cos(an) * 19, GC + Math.sin(an) * 19, rgba("#1b6fa8", 0.7));
        px(ctx, R - Math.cos(an) * 19, GC + Math.sin(an) * 19, rgba("#a3243b", 0.7));
      }
      rect(ctx, L - 5, GC - GH, 5, GH * 2, "#02080f");
      rect(ctx, R, GC - GH, 5, GH * 2, "#02080f");
      // neon rails
      rect(ctx, L - 3, T - 3, 80 - L + 3, 1, BLUE);
      rect(ctx, L - 3, B + 2, 80 - L + 3, 1, BLUE);
      rect(ctx, L - 3, T - 3, 1, GC - GH - T + 3, BLUE);
      rect(ctx, L - 3, GC + GH, 1, B - GC - GH + 3, BLUE);
      rect(ctx, 80, T - 3, R - 80 + 3, 1, RED);
      rect(ctx, 80, B + 2, R - 80 + 3, 1, RED);
      rect(ctx, R + 2, T - 3, 1, GC - GH - T + 3, RED);
      rect(ctx, R + 2, GC + GH, 1, B - GC - GH + 3, RED);
      glow(ctx, 40, T - 3, 40, BLUE, 0.18);
      glow(ctx, 40, B + 2, 40, BLUE, 0.18);
      glow(ctx, 120, T - 3, 40, RED, 0.18);
      glow(ctx, 120, B + 2, 40, RED, 0.18);
      // HUD strip
      rect(ctx, 0, 0, PW, 9, "rgba(4,18,31,0.92)");
    });
    const state = { table, blue: malletImg(BLUE, "#1b6fa8"), red: malletImg(RED, "#a3243b") };
    // Warm the draw path once so the first wall frames render at steady-state cost.
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as CanvasRenderingContext2D;
    for (const wt of [0.4, 1.3, 2.2, 3.1]) drawScene(sctx, wt, state);
    return state;
}

type State = ReturnType<typeof setupScene>;

export default scene({ setup: setupScene, draw: drawScene });

function drawScene(ctx: CanvasRenderingContext2D, t: number, s: State): void {
    const n = Math.floor(t / LOOP);
    const u = t - n * LOOP;
    const goalT = SEGS[SEGS.length - 1].t1;
    const scored = u > goalT;
    ctx.drawImage(s.table, 0, 0);

    // Rail flashes at bounces, sparks at hits.
    for (const sg of SEGS) {
      const dt = u - sg.t1;
      if (dt < 0 || dt > 0.35) continue;
      const a = 1 - dt / 0.35;
      if (sg.ev === "w") glow(ctx, sg.x1, sg.y1 < 50 ? T - 2 : B + 2, 12, sg.x1 < 80 ? BLUE : RED, 0.7 * a);
      if (sg.ev === "hb" || sg.ev === "hr") {
        for (let i = 0; i < 6; i++) {
          const an = i * 1.05 + sg.t1;
          px(ctx, sg.x1 + Math.cos(an) * dt * 40, sg.y1 + Math.sin(an) * dt * 40, i % 2 ? ICE : sg.ev === "hb" ? BLUE : RED);
        }
      }
    }

    // Goal: red goal mouth flashes.
    if (scored) {
      const k = u - goalT;
      const on = Math.floor(k * 10) % 2 === 0;
      glow(ctx, R + 3, GC, 26, BLUE, on ? 0.8 : 0.3);
      rect(ctx, R + 3, GC - GH, 1, GH * 2, on ? "#ffffff" : BLUE);
      if (k < 0.15) glow(ctx, 80, 50, 90, BLUE, 0.25);
    } else {
      glow(ctx, R + 3, GC, 14, RED, 0.35);
      glow(ctx, L - 3, GC, 14, BLUE, 0.35);
    }

    // Puck + trail.
    const [pxp, pyp] = puckAt(u);
    const moving = u > SEGS[0].t0 && !scored;
    if (moving) {
      for (let i = 9; i >= 1; i--) {
        const [tx, ty] = puckAt(u - i * 0.02);
        const a = (1 - i / 10) * 0.75;
        disc(ctx, tx, ty, Math.max(1, PRAD - i * 0.28), rgba(i < 4 ? "#ffe57a" : GOLD, a));
      }
    }
    if (!scored || u - goalT < 0.1) {
      glow(ctx, pxp, pyp, 10, GOLD, 0.5);
      disc(ctx, pxp + 0.5, pyp + 0.5, PRAD, "rgba(0,0,0,0.3)");
      disc(ctx, pxp, pyp, PRAD, "#b88a12");
      disc(ctx, pxp, pyp, PRAD - 1, GOLD);
      px(ctx, pxp - 1, pyp - 1, "#fff6c8");
    }

    // Mallets.
    const [bx, by] = malletAt(u, "hb");
    const [rx, ry] = scored ? [134 + Math.sin(t * 3) * 2, GC + Math.sin(t * 5) * 4] : malletAt(u, "hr");
    glow(ctx, bx, by, 14, BLUE, 0.35);
    glow(ctx, rx, ry, 14, RED, 0.35);
    ctx.drawImage(s.blue, Math.round(bx - 7), Math.round(by - 7));
    ctx.drawImage(s.red, Math.round(rx - 7), Math.round(ry - 7));

    // HUD.
    const youBase = 2 + (n % 5);
    const you = youBase + (scored ? 1 : 0);
    text(ctx, String(you), 70, 2, BLUE, 1, "center");
    text(ctx, "-", 80, 2, ICE, 1, "center");
    text(ctx, String(3), 90, 2, RED, 1, "center");
    text(ctx, "YOU", 62, 2, rgba(BLUE, 0.8), 1, "right");
    text(ctx, "CPU", 98, 2, rgba(RED, 0.8));
    for (let i = 0; i < 7; i++) {
      rect(ctx, 3 + i * 4, 3, 3, 2, i < you ? BLUE : "#123a5e");
      rect(ctx, PW - 6 - i * 4, 3, 3, 2, i < 3 ? RED : "#3a1626");
    }
    if (scored) {
      const k = u - goalT;
      glow(ctx, 80, 46, 34, BLUE, 0.3 + 0.15 * Math.sin(k * 20));
      text(ctx, "GOAL!", 80, 41 - (k < 0.1 ? 1 : 0), Math.floor(k * 8) % 2 ? "#ffffff" : BLUE, 2, "center", INK);
      for (let i = 0; i < 14; i++) {
        const an = Math.PI + (i / 13 - 0.5) * 2.4;
        const sp = 30 + ((i * 7) % 5) * 12;
        px(ctx, R + Math.cos(an) * sp * k, GC + Math.sin(an) * sp * k + 20 * k * k, i % 3 ? BLUE : GOLD);
      }
    }
    if (u < SEGS[0].t0) text(ctx, "READY", 80, 30, DEEP, 1, "center");
}
