import { PW, PH, glow, mix, px, rect, rgba, rng, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// The windmill hole: putt one threads the turning blades through the tunnel,
// putt two drops for a birdie. Same turf, bricks and windmill as the game.

const NIGHT = "#0a1a10";
const DEEP = "#1f5a33";
const TURF = "#52d273";
const TURF_B = "#49c468";
const SAND = "#e8d5a3";
const WATER = "#5ab9ff";
const RED = "#ff6b6b";
const BRICK = "#c8564d";

const L = 30;
const R = 130;
const T = 6;
const B = 84;
const HUB_X = 80;
const HUB_Y = 35;
const BLADE = 16;
const CUP_X = 109;
const CUP_Y = 17;
const TEE: [number, number] = [80, 74];
const REST: [number, number] = [76, 13];
const LOOP = 6.4;
// Blades: 4-fold symmetric, so one quarter turn per loop keeps the loop seamless.
const OMEGA = ((Math.PI / 2) * 3) / LOOP;
const PHASE = 1.28;

const POLY: [number, number][] = [
  [L + 6, T],
  [R - 6, T],
  [R, T + 6],
  [R, B - 6],
  [R - 6, B],
  [L + 6, B],
  [L, B - 6],
  [L, T + 6],
];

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

function inPoly(x: number, y: number, pts: [number, number][]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function discFill(ctx: Ctx, cx: number, cy: number, r: number, c: string) {
  ctx.fillStyle = c;
  for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
    const s = r * r - dy * dy;
    if (s < 0) continue;
    const hw = Math.floor(Math.sqrt(s));
    ctx.fillRect(Math.round(cx - hw), Math.round(cy + dy), hw * 2 + 1, 1);
  }
}

function tree(ctx: Ctx, x: number, y: number) {
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 3, 9, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [dx, dy, r] of [
    [0, 0, 7],
    [-5, 2, 5],
    [5, 2, 5],
    [-2, -4, 5],
  ]) discFill(ctx, x + dx, y + dy, r, DEEP);
  for (const [dx, dy, r] of [
    [-1, -1, 5],
    [-6, 1, 3],
    [4, 1, 3],
    [-3, -5, 3],
  ]) discFill(ctx, x + dx, y + dy, r, "#2b7a44");
  discFill(ctx, x - 3, y - 4, 2, "#3f9a58");
}

/** Ball position for time u within the loop (null = in the cup). */
function ballAt(u: number): [number, number] | null {
  const ease = (k: number) => 1 - (1 - k) * (1 - k);
  if (u < 1.1) return TEE;
  if (u < 2.9) {
    const k = ease((u - 1.1) / 1.8);
    return [TEE[0] + (REST[0] - TEE[0]) * k, TEE[1] + (REST[1] - TEE[1]) * k];
  }
  if (u < 3.9) return REST;
  if (u < 4.55) {
    const k = (u - 3.9) / 0.65;
    const e = k < 0.8 ? ease(k / 0.8) * 0.97 : 0.97 + (k - 0.8) * 0.15;
    return [REST[0] + (CUP_X - REST[0]) * e, REST[1] + (CUP_Y - REST[1]) * e];
  }
  return null;
}

function setupScene(r: Rng) {
    const base = surface(PW, PH, (ctx) => {
      for (let y = 0; y < PH; y++) rect(ctx, 0, y, PW, 1, mix("#1d5a32", "#164a29", Math.abs(y - 45) / 45));
      const rr = rng(11);
      for (let i = 0; i < 380; i++) px(ctx, rr() * PW, rr() * PH, rr() < 0.5 ? "#226a3a" : "#174a2a");
      tree(ctx, 13, 40);
      tree(ctx, 148, 62);
      tree(ctx, 146, 30);
      for (const [fx, fy] of [
        [10, 70],
        [16, 80],
        [150, 82],
        [8, 58],
      ]) {
        const cols = [RED, SAND, WATER, "#ffffff"];
        for (let k = 0; k < 4; k++) {
          const x = fx + (rr() - 0.5) * 8;
          const y = fy + (rr() - 0.5) * 6;
          px(ctx, x, y, cols[k]);
          px(ctx, x, y + 1, "#1c4a2b");
        }
      }
      // bricks (offset ring) + shadow
      const outer: [number, number][] = [
        [L + 5, T - 3],
        [R - 5, T - 3],
        [R + 3, T + 5],
        [R + 3, B - 5],
        [R - 5, B + 3],
        [L + 5, B + 3],
        [L - 3, B - 5],
        [L - 3, T + 5],
      ];
      ctx.globalAlpha = 0.4;
      fillPoly(ctx, outer.map(([x, y]) => [x + 2, y + 2] as [number, number]), "#000000");
      ctx.globalAlpha = 1;
      fillPoly(ctx, outer, BRICK);
      for (let y = T - 3; y < B + 3; y++) {
        for (let x = L - 3; x < R + 3; x++) {
          if (y % 3 === 2) px(ctx, x, y, rgba(SAND, 0.35));
          else if ((x + (Math.floor(y / 3) % 2) * 3) % 6 === 0) px(ctx, x, y, rgba(SAND, 0.3));
        }
      }
      // turf with diagonal mowing
      fillPoly(ctx, POLY, TURF);
      for (let y = T; y < B; y++) {
        for (let x = L; x < R; x++) if (((x + y) >> 3) & 1 && inPoly(x + 0.5, y + 0.5, POLY)) px(ctx, x, y, TURF_B);
      }
      // inner wall shadow (top + left)
      rect(ctx, L + 6, T, R - L - 12, 2, "rgba(0,40,10,0.25)");
      rect(ctx, L, T + 6, 2, B - T - 12, "rgba(0,40,10,0.25)");
      // hedges
      for (const [hx, hw] of [
        [L, 38],
        [92, 38],
      ]) {
        rect(ctx, hx + 2, 41, hw, 14, "rgba(0,0,0,0.35)");
        rect(ctx, hx, 38, hw, 14, "#17482a");
        for (let i = 0; i < hw * 1.6; i++) discFill(ctx, hx + r() * hw, 39 + r() * 12, 1 + r() * 1.6, r() < 0.5 ? "#2b7a44" : "#215f36");
        rect(ctx, hx, 38, hw, 1, "#3f9a58");
      }
      // tunnel door interior
      rect(ctx, 76, 38, 8, 15, "#08130c");
      // tee mat + cup
      rect(ctx, TEE[0] - 5, TEE[1] - 3, 11, 7, "#2f9a4c");
      rect(ctx, TEE[0] - 5, TEE[1] - 3, 11, 1, "#62e083");
      discFill(ctx, CUP_X, CUP_Y, 4, "#3fae5c");
      discFill(ctx, CUP_X, CUP_Y, 3, "#06100a");
      // HUD in the margins
      text(ctx, "HOLE", 3, 3, SAND);
      text(ctx, "9", 9, 10, "#ffffff", 2, "left", NIGHT);
      text(ctx, "PAR", 143, 3, TURF);
      text(ctx, "3", 147, 10, "#ffffff", 2, "left", NIGHT);
    });
    const state = { base };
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
    ctx.drawImage(s.base, 0, 0);

    // Flag (lifts as the ball approaches).
    const ball = ballAt(u);
    const near = ball && u > 3.9 ? 3 : 0;
    const fx = CUP_X;
    const fy = CUP_Y - near;
    rect(ctx, fx, fy - 14, 1, 14, "#d8d8d8");
    for (let c = 0; c < 7; c++) {
      const off = Math.round(Math.sin(t * 6 - c * 0.7));
      rect(ctx, fx + 1 + c, fy - 14 + off + Math.floor(c * 0.3), 1, Math.max(2, 5 - Math.floor(c * 0.5)), c % 3 === 0 ? "#e04f50" : RED);
    }

    // Ball + shadow (drawn before the windmill so it hides under the roof).
    if (ball) {
      const [bx, by] = ball;
      rect(ctx, bx - 1, by + 1, 3, 1, "rgba(0,30,10,0.45)");
      rect(ctx, bx - 1, by - 1, 3, 3, "#ffffff");
      px(ctx, bx + 1, by + 1, "#c9d3cc");
    }

    // Windmill: front wall, roof, turning blades.
    rect(ctx, 68, 45, 8, 8, "#d9c08f");
    rect(ctx, 84, 45, 8, 8, "#d9c08f");
    rect(ctx, 76, 45, 8, 3, "#d9c08f");
    rect(ctx, 68, 45, 24, 1, SAND);
    rect(ctx, 70, 48, 3, 3, "#6fa8d8");
    rect(ctx, 87, 48, 3, 3, "#6fa8d8");
    rect(ctx, 75, 47, 1, 6, "#7a5233");
    rect(ctx, 84, 47, 1, 6, "#7a5233");
    fillPoly(
      ctx,
      [
        [65, 46],
        [95, 46],
        [84, 27],
        [76, 27],
      ],
      "#c84a48",
    );
    for (let ry = 30; ry < 46; ry += 3) {
      const k = (ry - 27) / 19;
      rect(ctx, 77 - 11 * k, ry, 6 + 22 * k, 1, "#e86a62");
    }
    rect(ctx, 65, 45, 30, 1, "#8a2e30");
    const a0 = t * OMEGA + PHASE;
    for (let b = 0; b < 4; b++) {
      const an = a0 + (b * Math.PI) / 2;
      const ux = Math.cos(an);
      const uy = Math.sin(an);
      const pxn = -uy;
      const pyn = ux;
      const sail: [number, number][] = [
        [HUB_X + ux * 5, HUB_Y + uy * 5],
        [HUB_X + ux * BLADE, HUB_Y + uy * BLADE],
        [HUB_X + ux * BLADE + pxn * 4, HUB_Y + uy * BLADE + pyn * 4],
        [HUB_X + ux * 5 + pxn * 3.5, HUB_Y + uy * 5 + pyn * 3.5],
      ];
      ctx.globalAlpha = 0.3;
      fillPoly(
        ctx,
        sail.map(([x, y]) => [x + 1, y + 2] as [number, number]),
        "#000000",
      );
      ctx.globalAlpha = 1;
      fillPoly(ctx, sail, "#f2e6c9");
      for (let k = 0; k <= BLADE; k++) rect(ctx, HUB_X + ux * k - 0.5, HUB_Y + uy * k - 0.5, 1, 1, "#6b4a2c");
    }
    discFill(ctx, HUB_X, HUB_Y, 2, "#3a2a1a");
    px(ctx, HUB_X, HUB_Y, SAND);

    // Aim line + power gauge while lining up a putt.
    const aiming1 = u > 0.15 && u < 1.1;
    const aiming2 = u > 3.0 && u < 3.9;
    if (aiming1 || aiming2) {
      const [ox, oy] = aiming1 ? TEE : REST;
      const target = aiming1 ? [REST[0], REST[1]] : [CUP_X, CUP_Y];
      const wob = Math.sin(u * 3) * 0.05;
      const ang = Math.atan2(target[1] - oy, target[0] - ox) + wob;
      const pw = aiming1 ? Math.min(1, (u - 0.15) / 0.9) : Math.min(1, (u - 3.0) / 0.9) * 0.45;
      const len = 8 + pw * 22;
      const off = (t * 20) % 4;
      for (let d = 4 + off; d < len; d += 4) {
        const x = ox + Math.cos(ang) * d;
        const y = oy + Math.sin(ang) * d;
        px(ctx, x + 1, y + 1, "rgba(0,30,10,0.4)");
        px(ctx, x, y, d > len - 4 ? "#ffffff" : "rgba(255,255,255,0.8)");
      }
      rect(ctx, ox - 7, oy + 4, 15, 3, "rgba(10,26,16,0.85)");
      rect(ctx, ox - 6, oy + 5, Math.round(13 * pw), 1, pw > 0.8 ? "#ffd23f" : TURF);
    }

    // Birdie celebration.
    if (u > 4.55) {
      const k = u - 4.55;
      if (k < 0.2) glow(ctx, CUP_X, CUP_Y, 30, "#ffffff", 0.5 * (1 - k / 0.2));
      for (let i = 0; i < 16; i++) {
        const an = (i / 16) * Math.PI * 2 + n;
        const sp = 16 + (i % 4) * 7;
        px(ctx, CUP_X + Math.cos(an) * sp * k, CUP_Y + Math.sin(an) * sp * k + 14 * k * k, [SAND, "#ffffff", WATER, RED][i % 4]);
      }
      const blink = Math.floor(k * 6) % 2 === 0 || k > 0.6;
      if (blink && u < LOOP - 0.15) {
        rect(ctx, 30, 58, 100, 13, "rgba(10,26,16,0.6)");
        text(ctx, "BIRDIE!", 80, 60, WATER, 2, "center", NIGHT);
      }
    }
}
