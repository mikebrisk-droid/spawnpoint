import { PW, PH, glow, mix, px, rect, rgba, rng, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Blue hard court from behind the near baseline. A scripted rally: four
// shots trade cross-court and down the line, then a winner past the CPU.

const NIGHT = "#06121f";
const NAVY = "#1f4f8a";
const BLUE = "#3fa9ff";
const WHITE = "#e8f6ff";
const BALL = "#d7ff3f";
const CORAL = "#ff7a5a";
const COURT = "#2c76c2";

const F = 281;
const D = 21.6;
const CAM_H = 9.7;
const HOR = -38;
const CX = 80;
const LEN = 23.77;
const NET_Y = 11.885;
const SGL = 4.115;
const DBL = 5.485;
const SVC = 6.4;

const kAt = (Y: number) => F / (Y + D);
const PX = (X: number, Y: number) => CX + X * kAt(Y);
const PY = (Y: number, Z = 0) => HOR + (CAM_H - Z) * kAt(Y);

interface Shot {
  // hitter position (X, Y), bounce point, receiver contact point
  hx: number;
  hy: number;
  bx: number;
  by: number;
  rx: number;
  ry: number;
  t1: number;
  t2: number;
}
// near player Y ≈ -0.8, far player Y ≈ 24.6
const SHOTS: Shot[] = [
  { hx: 1.2, hy: -0.8, bx: -2.8, by: 20.5, rx: -3.4, ry: 24.6, t1: 1.0, t2: 0.42 },
  { hx: -3.4, hy: 24.6, bx: -2.6, by: 3.4, rx: -2.9, ry: -0.8, t1: 1.0, t2: 0.42 },
  { hx: -2.9, hy: -0.8, bx: 2.9, by: 20.8, rx: 3.3, ry: 24.6, t1: 1.0, t2: 0.4 },
  { hx: 3.3, hy: 24.6, bx: 0.4, by: 4.0, rx: 0.9, ry: -0.8, t1: 1.0, t2: 0.42 },
  { hx: 0.9, hy: -0.8, bx: -3.6, by: 19.8, rx: -6.2, ry: 27.5, t1: 0.85, t2: 0.6 },
];
const ENDS: number[] = [];
let acc = 0.3;
for (const s of SHOTS) {
  ENDS.push(acc);
  acc += s.t1 + s.t2;
}
const RALLY_END = acc;
const LOOP = RALLY_END + 1.6;

function fillPoly(ctx: Ctx, pts: [number, number][], color: string) {
  let minY = 1e9;
  let maxY = -1e9;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  ctx.fillStyle = color;
  for (let y = Math.floor(minY); y < Math.ceil(maxY); y++) {
    const sy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) xs.push(a[0] + ((sy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.ceil(xs[k] - 0.5);
      const x1 = Math.floor(xs[k + 1] - 0.5);
      if (x1 >= x0) ctx.fillRect(x0, y, x1 - x0 + 1, 1);
    }
  }
}
function quad(ctx: Ctx, X0: number, Y0: number, X1: number, Y1: number, c: string) {
  fillPoly(
    ctx,
    [
      [PX(X0, Y0), PY(Y0)],
      [PX(X1, Y0), PY(Y0)],
      [PX(X1, Y1), PY(Y1)],
      [PX(X0, Y1), PY(Y1)],
    ],
    c,
  );
}
function wline(ctx: Ctx, X0: number, Y0: number, X1: number, Y1: number) {
  const n = Math.ceil(Math.max(Math.abs(PX(X1, Y1) - PX(X0, Y0)), Math.abs(PY(Y1) - PY(Y0))));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const Y = Y0 + (Y1 - Y0) * t;
    px(ctx, PX(X0 + (X1 - X0) * t, Y), PY(Y), WHITE);
  }
}

/** Ball state at time u within the loop. */
function ballAt(u: number): { X: number; Y: number; Z: number; shot: number; phase: number } | null {
  for (let i = 0; i < SHOTS.length; i++) {
    const s = SHOTS[i];
    const t0 = ENDS[i];
    if (u >= t0 && u < t0 + s.t1 + s.t2) {
      const tt = u - t0;
      if (tt < s.t1) {
        const q = tt / s.t1;
        const X = s.hx + (s.bx - s.hx) * q;
        const Y = s.hy + (s.by - s.hy) * q;
        const Z = 1.0 * (1 - q) + 4 * 2.2 * q * (1 - q);
        return { X, Y, Z, shot: i, phase: q };
      }
      const q = (tt - s.t1) / s.t2;
      const X = s.bx + (s.rx - s.bx) * q;
      const Y = s.by + (s.ry - s.by) * q;
      const Z = 1.0 * q + 4 * 0.75 * q * (1 - q);
      return { X, Y, Z, shot: i, phase: 1 + q };
    }
  }
  return null;
}

function drawPlayer(ctx: Ctx, X: number, Y: number, near: boolean, swing: number, side: number, cele: boolean) {
  const k = kAt(Y);
  const fx = PX(X, Y);
  const fy = PY(Y);
  const u = (1.82 * k) / 44;
  const R = (x: number, y: number, w: number, h: number, c: string) =>
    rect(ctx, fx + x * u, fy - y * u, Math.max(1, w * u), Math.max(1, h * u), c);
  const shirt = near ? CORAL : WHITE;
  const shirtD = near ? "#c95a40" : "#b9cde0";
  const shorts = near ? WHITE : NAVY;
  const skin = near ? "#c98a5e" : "#e0a77a";
  rect(ctx, fx - 9 * u, fy - 1, 18 * u, Math.max(1, 3 * u), "rgba(4,14,30,0.45)");
  R(-5, 20, 4, 18, skin);
  R(1, 20, 4, 18, mix(skin, "#000000", 0.15));
  R(-6, 3, 5, 3, "#ffffff");
  R(1, 3, 5, 3, "#ffffff");
  R(-6, 25, 12, 7, shorts);
  R(-7, 39, 14, 15, shirt);
  R(-7, 39, 3, 15, shirtD);
  R(-3, 46, 7, 7, skin);
  R(-3, 47, 7, 3, near ? "#2a1a10" : "#d9b26a");
  if (near) {
    R(-3, 46, 7, 7, "#2a1a10");
    R(-3, 44, 7, 1, WHITE);
  }
  // racket arm sweeping through contact
  const ang = cele ? -1.4 : swing < 0 ? 0.9 : 1.6 - swing * 3.4;
  const shX = side * 7;
  const shY = 36;
  const ax = shX + side * Math.cos(ang) * 9;
  const ay = shY - Math.sin(ang) * 5.4 - 4;
  for (let i = 0; i <= 5; i++) R(shX + (ax - shX) * (i / 5) - 1, shY + (ay - shY) * (i / 5), 3, 3, skin);
  const rx = ax + side * Math.cos(ang) * 8;
  const ry = ay - Math.sin(ang) * 4.8;
  for (let i = 0; i <= 4; i++) R(ax + (rx - ax) * (i / 4), ay + (ry - ay) * (i / 4), 2, 2, "#2a2a2a");
  R(rx - 3, ry + 3, 7, 8, "#1c1c22");
  R(rx - 2, ry + 2, 5, 6, near ? "rgba(255,200,180,0.75)" : "rgba(220,235,255,0.75)");
  R(-side * 9, 37, 3, 11, skin);
}

function setupScene(r: Rng) {
    const court = surface(PW, PH, (ctx) => {
      rect(ctx, 0, 0, PW, PH, NIGHT);
      const rr = rng(9);
      for (let y = 0; y < 9; y += 2) {
        for (let x = (y % 4) / 2; x < PW; x += 2 + Math.floor(rr() * 2)) {
          const c = [WHITE, CORAL, BLUE, "#ffd23f", "#9fb7d0"][Math.floor(rr() * 5)];
          rect(ctx, x, y, 1, 1, mix(c, NIGHT, 0.3 + rr() * 0.3));
        }
      }
      const wt = Math.round(PY(28, 1.05));
      const wb = Math.round(PY(28, 0));
      rect(ctx, 0, wt, PW, wb - wt, "#0b2340");
      for (let x = 2, i = 0; x < PW; x += 32, i++) rect(ctx, x, wt + 1, 26, wb - wt - 2, i % 2 ? "#123a66" : "#164476");
      fillPoly(
        ctx,
        [
          [PX(-30, 28), PY(28)],
          [PX(30, 28), PY(28)],
          [PX(30, -4), PY(-4)],
          [PX(-30, -4), PY(-4)],
        ],
        NAVY,
      );
      quad(ctx, -DBL, 0, DBL, LEN, COURT);
      for (let i = 0; i < 500; i++) {
        const X = (r() * 2 - 1) * 8;
        const Y = -2 + r() * 30;
        px(ctx, PX(X, Y), PY(Y), r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,20,60,0.08)");
      }
      wline(ctx, -DBL, 0, DBL, 0);
      wline(ctx, -DBL, LEN, DBL, LEN);
      wline(ctx, -DBL, 0, -DBL, LEN);
      wline(ctx, DBL, 0, DBL, LEN);
      wline(ctx, -SGL, 0, -SGL, LEN);
      wline(ctx, SGL, 0, SGL, LEN);
      wline(ctx, -SGL, NET_Y - SVC, SGL, NET_Y - SVC);
      wline(ctx, -SGL, NET_Y + SVC, SGL, NET_Y + SVC);
      wline(ctx, 0, NET_Y - SVC, 0, NET_Y + SVC);
      // second pixel row for the near baseline
      wline(ctx, -DBL, 0.08, DBL, 0.08);
      const v = ctx.createRadialGradient(80, 50, 40, 80, 50, 120);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.4)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, PW, PH);
    });
    const net = surface(PW, PH, (ctx) => {
      const L = -DBL - 0.9;
      const Rr = DBL + 0.9;
      const k = kAt(NET_Y);
      const gy = PY(NET_Y);
      for (let x = Math.round(PX(L, NET_Y)); x <= Math.round(PX(Rr, NET_Y)); x++) {
        const X = (x - CX) / k;
        const h = 0.914 + 0.156 * Math.pow(Math.abs(X) / Rr, 2);
        const top = Math.round(gy - h * k);
        rect(ctx, x, top + 1, 1, Math.round(gy) - top - 1, "rgba(6,18,31,0.55)");
        for (let y = top + 2 + (x & 1); y < gy; y += 2) px(ctx, x, y, "rgba(170,200,230,0.25)");
        px(ctx, x, top, WHITE);
      }
      rect(ctx, PX(L, NET_Y) - 1, gy - 1.07 * k, 2, 1.07 * k, "#0e2a48");
      rect(ctx, PX(Rr, NET_Y) - 1, gy - 1.07 * k, 2, 1.07 * k, "#0e2a48");
    });
    const state = { court, net };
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
    ctx.drawImage(s.court, 0, 0);

    const b = ballAt(u);
    // Player positions: glide toward their next contact point.
    let nearX = SHOTS[0].hx;
    let farX = SHOTS[1].hx;
    let nearSwing = -1;
    let farSwing = -1;
    for (let i = 0; i < SHOTS.length; i++) {
      const sh = SHOTS[i];
      const t0 = ENDS[i];
      const t1 = t0 + sh.t1 + sh.t2;
      const nearHits = sh.hy < 5;
      if (u >= t0 - 0.9 && u < t1 + 0.2) {
        // receiver moves to rx during this shot
        const q = Math.min(1, Math.max(0, (u - t0) / (sh.t1 + sh.t2 * 0.6)));
        const e = q * q * (3 - 2 * q);
        if (nearHits) farX = SHOTS[i - 1] ? SHOTS[i - 1].hx + (sh.rx - SHOTS[i - 1].hx) * e : sh.rx * e;
        else nearX = SHOTS[i - 1].hx + (sh.rx - SHOTS[i - 1].hx) * e;
      }
      if (u >= t0 - 0.12 && u < t0 + 0.22) {
        const sw = (u - (t0 - 0.12)) / 0.34;
        if (nearHits) {
          nearSwing = sw;
          nearX = sh.hx;
        } else {
          farSwing = sw;
          farX = sh.hx;
        }
      }
    }
    if (u >= RALLY_END - 0.6) farX = SHOTS[SHOTS.length - 1].rx * 0.55;
    const won = u > ENDS[4] + SHOTS[4].t1 + 0.1;
    const farY = 24.6;
    const nearY = -0.8;

    // far side (behind the net): far player, ball + shadow if beyond the net
    drawPlayer(ctx, farX, farY, false, farSwing, farX > 0 ? -1 : 1, false);
    const drawBall = (behind: boolean) => {
      if (!b || u > RALLY_END) return;
      if (b.Y > NET_Y !== behind) return;
      const k = kAt(b.Y);
      const sxp = PX(b.X, b.Y);
      const syp = PY(b.Y);
      const by = PY(b.Y, b.Z);
      const sz = k > 9 ? 3 : 2;
      rect(ctx, sxp - 1, syp, sz, 1, "rgba(4,14,30,0.55)");
      for (let i = 1; i <= 3; i++) {
        const pb = ballAt(u - i * 0.03);
        if (pb) rect(ctx, PX(pb.X, pb.Y) - 1, PY(pb.Y, pb.Z) - 1, 2, 2, rgba(BALL, 0.35 - i * 0.09));
      }
      glow(ctx, sxp, by, 7, BALL, 0.6);
      rect(ctx, sxp - sz / 2 - 1, by - sz / 2, sz + 2, sz, "#6b8a10");
      rect(ctx, sxp - sz / 2, by - sz / 2 - 1, sz, sz + 2, "#6b8a10");
      rect(ctx, sxp - sz / 2, by - sz / 2, sz, sz, BALL);
    };
    drawBall(true);
    ctx.drawImage(s.net, 0, 0);
    drawBall(false);
    // bounce puffs
    for (let i = 0; i < SHOTS.length; i++) {
      const tb = u - (ENDS[i] + SHOTS[i].t1);
      if (tb > 0 && tb < 0.3) {
        const sh = SHOTS[i];
        const bx = PX(sh.bx, sh.by);
        const by = PY(sh.by);
        for (let j = 0; j < 5; j++) px(ctx, bx + (j - 2) * (1 + tb * 10), by - tb * 8 * (1 - Math.abs(j - 2) / 3), "rgba(220,240,255,0.8)");
      }
    }
    drawPlayer(ctx, nearX, nearY, true, nearSwing, 1, won && u > RALLY_END - 0.4);

    // Scoreboard.
    const pts = ["15", "30", "40"][n % 3];
    rect(ctx, 1, 1, 40, 14, "rgba(6,18,31,0.88)");
    rect(ctx, 1, 1, 40, 1, BLUE);
    rect(ctx, 3, 4, 2, 2, BALL);
    text(ctx, "YOU", 7, 3, CORAL);
    text(ctx, "CPU", 7, 9, WHITE);
    text(ctx, won ? (pts === "40" ? "GM" : ["30", "40", "GM"][n % 3]) : pts, 38, 3, BALL, 1, "right");
    text(ctx, "15", 38, 9, BALL, 1, "right");
    if (won && u < LOOP - 0.2) {
      const k2 = u - (ENDS[4] + SHOTS[4].t1 + 0.1);
      rect(ctx, 0, 47, PW, 14, "rgba(6,18,31,0.6)");
      text(ctx, "WINNER!", 80, 50 - (k2 < 0.1 ? 1 : 0), Math.floor(k2 * 8) % 2 ? WHITE : BALL, 2, "center", NIGHT);
      if (k2 < 0.2) glow(ctx, 80, 54, 50, BALL, 0.3);
    }
}
