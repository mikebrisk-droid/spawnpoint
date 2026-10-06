import { PW, PH, glow, mix, px, rect, rgba, rng, scene, sprite, surface, text, type Rng } from "../engine.ts";

// Night-stadium penalty shootout. A scripted three-kick loop: top-corner
// goal, low goal past a late dive, then a flying save. Same camera as the
// game at half scale.

const NIGHT = "#05140b";
const DEEP = "#0f5a2e";
const GRASS = "#1f8a45";
const ACCENT = "#3ddc84";
const WHITE = "#f4f4f4";
const GOLD = "#ffd23f";
const RED = "#ff4f4f";

const CAM_D = 7.5;
const CAM_H = 2.2;
const FOC = 189.6;
const HOR = 22.4;
const CX = 80;
const GOAL_Z = 11;
const GW = 3.66;
const GH = 2.44;
const KG = FOC / (GOAL_Z + CAM_D);
const BOARD_Y = 33;

const CYCLE = 3.2;
const KICK = 0.95;
const FLY = 0.42;

interface Kick {
  tx: number;
  ty: number;
  dive: number; // keeper dive target x
  dy: number;
  goal: boolean;
}
const KICKS: Kick[] = [
  { tx: -3.0, ty: 2.0, dive: 2.6, dy: 1.2, goal: true },
  { tx: 3.1, ty: 0.35, dive: -1.6, dy: 0.6, goal: true },
  { tx: 2.7, ty: 1.7, dive: 2.7, dy: 1.7, goal: false },
];

function proj(x: number, y: number, z: number) {
  const k = FOC / (z + CAM_D);
  return { x: CX + x * k, y: HOR + (CAM_H - y) * k, k };
}

const KEEPER_ROWS = (
  [
    "....hhh....",
    "...hssshh..",
    "....sss....",
    ".....s.....",
    "..yykkkyy..",
    ".yyyykyyyy.",
    "y.yyykyyy.y",
    "y.yyyyyyy.y",
    "g.yyyyyyy.g",
    "g.yyyyyyy.g",
    "...ddddd...",
    "...ddddd...",
    "...ss.ss...",
    "...ss.ss...",
    "...yy.yy...",
    "...yy.yy...",
    "..bbb.bbb..",
  ]
);
const KEEPER_PAL = { h: "#3a2414", s: "#e0a77a", y: GOLD, k: NIGHT, g: WHITE, d: NIGHT, b: "#101410" };
const KEEPER_UP_ROWS = (
  [
    "gg.......gg",
    "gg.......gg",
    ".y..hhh..y.",
    ".y.hsssh.y.",
    "..y.sss.y..",
    "..yykkkyy..",
    "...yykyy...",
    "...yyyyy...",
    "...yyyyy...",
    "...ddddd...",
    "...ddddd...",
    "...ss.ss...",
    "...ss.ss...",
    "...yy.yy...",
    "..bbb.bbb..",
  ]
);

function ballImg(d: number) {
  const r = d / 2;
  return surface(d + 2, d + 2, (ctx) => {
    for (let y = -1; y <= d; y++) {
      for (let x = -1; x <= d; x++) {
        const u = x + 0.5 - r;
        const v = y + 0.5 - r;
        const dd = u * u + v * v;
        if (dd > r * r + 0.3) {
          if (dd <= (r + 1) * (r + 1) + 0.3) px(ctx, x + 1, y + 1, "rgba(4,24,12,0.75)");
          continue;
        }
        let c = u + v > r * 0.6 ? "#c9d2cc" : "#ffffff";
        if (d >= 5 && dd < r * r * 0.18) c = "#1c2a22";
        px(ctx, x + 1, y + 1, c);
      }
    }
  });
}

function crowd(variant: number) {
  return surface(PW, BOARD_Y, (ctx) => {
    rect(ctx, 0, 0, PW, BOARD_Y, NIGHT);
    rect(ctx, 0, 0, PW, 5, "#081c10");
    const r = rng(4242);
    for (let y = 8; y < BOARD_Y - 1; y += 3) {
      if (y === 17) continue;
      const shade = (y - 6) / 26;
      for (let x = (y % 2) * 1.5; x < PW; x += 2.5) {
        const q = r();
        const pick = r();
        const bob = r();
        if (q < 0.06) continue;
        let c = pick < 0.45 ? RED : pick < 0.66 ? WHITE : pick < 0.8 ? GOLD : pick < 0.9 ? ACCENT : "#3d6fd9";
        c = mix(c, NIGHT, q > 0.93 ? 0.2 : 0.62 - shade * 0.3);
        const yy = y - (variant === 1 && bob < 0.6 ? 1 : 0);
        rect(ctx, x, yy, 2, 2, c);
        px(ctx, x, yy - 1, mix("#c98a5e", NIGHT, 0.55 - shade * 0.3));
        if (variant === 1 && bob < 0.35) {
          px(ctx, x - 1, yy - 2, c);
          px(ctx, x + 2, yy - 2, c);
        }
      }
    }
    rect(ctx, 0, 17, PW, 1, "#03100a");
    rect(ctx, 0, 18, PW, 1, "#123824");
    // floodlight banks
    for (const lx of [52, 96]) {
      rect(ctx, lx - 1, 0, 14, 6, "#0e2216");
      for (let i = 0; i < 4; i++) rect(ctx, lx + i * 3, 1, 2, 2, "#fffbe3");
      for (let i = 0; i < 4; i++) rect(ctx, lx + i * 3 + 1, 3, 2, 2, "#e8f4ff");
    }
  });
}

function setupScene(r: Rng) {
    const crowds = [crowd(0), crowd(1)];
    const field = surface(PW, PH, (ctx) => {
      // boards
      rect(ctx, 0, BOARD_Y, PW, 9, "#020a05");
      rect(ctx, 0, BOARD_Y, PW, 1, "#0b2a17");
      rect(ctx, 0, BOARD_Y + 8, PW, 1, "#0b2a17");
      // pitch stripes by depth
      for (let y = BOARD_Y + 9; y < PH; y++) {
        const z = (CAM_H * FOC) / (y + 0.5 - HOR) - CAM_D;
        const stripe = Math.floor((z + 30) / 1.6) % 2;
        const dark = (y - 42) / 48;
        rect(ctx, 0, y, PW, 1, mix(stripe ? GRASS : "#1a7a3c", DEEP, 0.12 + dark * 0.2));
      }
      const pool = ctx.createRadialGradient(80, 52, 4, 80, 58, 95);
      pool.addColorStop(0, "rgba(220,255,200,0.18)");
      pool.addColorStop(1, "rgba(0,0,0,0.3)");
      ctx.fillStyle = pool;
      ctx.fillRect(0, BOARD_Y + 9, PW, PH);
      // lines
      const gl = proj(0, 0, GOAL_Z).y;
      rect(ctx, 0, gl, PW, 1, "rgba(244,244,244,0.85)");
      rect(ctx, 0, proj(0, 0, GOAL_Z - 5.5).y, PW, 1, "rgba(244,244,244,0.7)");
      const sp = proj(0, 0, 0);
      rect(ctx, sp.x - 2, sp.y, 5, 1, "rgba(244,244,244,0.9)");
    });
    const net = surface(PW, PH, (ctx) => {
      ctx.fillStyle = "rgba(230,240,232,0.32)";
      const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
        for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(a.x + ((b.x - a.x) * i) / n), Math.round(a.y + ((b.y - a.y) * i) / n), 1, 1);
      };
      for (let i = 0; i <= 14; i++) {
        const wx = -GW + (i / 14) * GW * 2;
        line(proj(wx, GH, GOAL_Z), proj(wx, 2.2, GOAL_Z + 1));
        line(proj(wx, 2.2, GOAL_Z + 1), proj(wx, 0, GOAL_Z + 2.2));
      }
      for (let j = 0; j <= 6; j++) {
        const u = j / 6;
        line(proj(-GW, 2.2 * (1 - u), GOAL_Z + 1 + 1.2 * u), proj(GW, 2.2 * (1 - u), GOAL_Z + 1 + 1.2 * u));
      }
      for (const s of [-1, 1]) {
        for (let k = 0; k <= 5; k++) {
          const yy = (k / 5) * GH;
          line(proj(s * GW, yy, GOAL_Z), proj(s * GW, Math.min(yy, 2.2), GOAL_Z + 1 + 1.2 * (1 - Math.min(yy, 2.2) / 2.2)));
        }
      }
    });
    const frame = surface(PW, PH, (ctx) => {
      const l = proj(-GW, 0, GOAL_Z);
      const r2 = proj(GW, 0, GOAL_Z);
      const t = proj(0, GH, GOAL_Z);
      rect(ctx, l.x - 1, t.y, 2, l.y - t.y + 1, WHITE);
      rect(ctx, r2.x - 1, t.y, 2, l.y - t.y + 1, WHITE);
      rect(ctx, l.x - 1, t.y - 1, r2.x - l.x + 2, 2, WHITE);
      rect(ctx, l.x, t.y + 1, 1, l.y - t.y, "#c4ccc7");
      rect(ctx, r2.x, t.y + 1, 1, l.y - t.y, "#c4ccc7");
    });
    const balls = [3, 4, 5, 6].map(ballImg);
    const keeper = sprite(KEEPER_ROWS, KEEPER_PAL);
    const keeperUp = sprite(KEEPER_UP_ROWS, KEEPER_PAL);
    const state = { crowds, field, net, frame, balls, keeper, keeperUp };
    // Warm the draw path once so the first wall frames render at steady-state cost.
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as CanvasRenderingContext2D;
    for (const wt of [0.4, 1.3, 2.2, 3.1]) drawScene(sctx, wt, state);
    return state;
}

type State = ReturnType<typeof setupScene>;

export default scene({ setup: setupScene, draw: drawScene });

function drawScene(ctx: CanvasRenderingContext2D, t: number, s: State): void {
    const n = Math.floor(t / CYCLE);
    const u = t - n * CYCLE;
    const kick = KICKS[n % 3];
    const since = u - (KICK + FLY);
    const celebrate = since > 0 && kick.goal;

    // Crowd (bounces on goals) + LED boards.
    ctx.drawImage(s.crowds[celebrate ? Math.floor(t * 9) % 2 : Math.floor(t * 1.5) % 4 === 0 ? 1 : 0], 0, 0);
    ctx.drawImage(s.field, 0, 0);
    const msg = "GOLAZO  *  NIGHT CUP  *  ";
    const off = Math.floor((t * 18) % (msg.length * 4));
    const first = Math.floor(off / 4);
    const boardCol = celebrate && Math.floor(t * 8) % 2 ? GOLD : ACCENT;
    text(ctx, (msg + msg + msg).slice(first, first + 42), -(off % 4), BOARD_Y + 2, rgba(boardCol, 0.8));

    // Floodlight flares.
    const fl = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3);
    for (const lx of [58, 102]) {
      glow(ctx, lx, 3, 22, "#fffbe3", 0.55 * fl);
      rect(ctx, lx - 22, 3, 44, 1, rgba("#fffbe3", 0.18 * fl));
      rect(ctx, lx, 0, 1, 10, rgba("#fffbe3", 0.18 * fl));
    }
    // Camera flashes when the crowd celebrates.
    if (celebrate) {
      for (let i = 0; i < 4; i++) {
        const k = Math.floor(t * 10) * 13 + i * 71;
        const fx = (k * 37) % PW;
        const fy = 7 + ((k * 11) % 24);
        px(ctx, fx, fy, "#ffffff");
        glow(ctx, fx, fy, 3, "#ffffff", 0.6);
      }
    }

    ctx.drawImage(s.net, 0, 0);

    // Ball position.
    const sp = proj(0, 0.11, 0);
    let bx = sp.x;
    let by = sp.y;
    let bd = 6;
    let inNet = false;
    const fs = (u - KICK) / FLY;
    if (fs >= 0 && fs < 1) {
      const z = GOAL_Z * fs;
      const p = proj(kick.tx * fs, 0.11 + (kick.ty - 0.11) * fs + 0.5 * 4 * fs * (1 - fs), z);
      bx = p.x;
      by = p.y;
      bd = Math.max(3, Math.round(0.22 * p.k));
    } else if (fs >= 1) {
      const tt = u - KICK - FLY;
      if (kick.goal) {
        const p = proj(kick.tx, Math.max(0.11, kick.ty - tt * tt * 6), GOAL_Z + 1.4);
        bx = p.x;
        by = p.y;
        bd = 3;
        inNet = true;
      } else {
        // parried wide
        const p = proj(kick.tx + tt * 3, Math.max(0.11, kick.ty + tt * 2 - tt * tt * 6), GOAL_Z - tt * 1.5);
        bx = p.x;
        by = p.y;
        bd = Math.max(3, Math.round(0.22 * p.k));
      }
    }
    if (u > CYCLE - 0.25) {
      bx = sp.x;
      by = sp.y;
      bd = 6;
      inNet = false;
    }

    // Net bulge.
    if (inNet) {
      const tt = u - KICK - FLY;
      const wob = Math.max(0, 1 - tt / 1.2);
      const p = proj(kick.tx, kick.ty, GOAL_Z + 1.4);
      const sc = 1 + 0.5 * wob;
      ctx.drawImage(s.net, p.x - 7, p.y - 6, 14, 12, p.x - 7 * sc, p.y - 6 * sc, 14 * sc, 12 * sc);
      ctx.drawImage(s.net, p.x - 7, p.y - 6, 14, 12, p.x - 7 * sc, p.y - 6 * sc, 14 * sc, 12 * sc);
      glow(ctx, p.x, p.y, 6, "#ffffff", 0.5 * wob);
    }
    const bimg = s.balls[Math.min(3, Math.max(0, bd - 3))];
    if (inNet) ctx.drawImage(bimg, Math.round(bx - bimg.width / 2), Math.round(by - bimg.height / 2));
    ctx.drawImage(s.frame, 0, 0);

    // Keeper: sways, then dives.
    const dt = u - KICK - 0.06;
    if (dt < 0 || u > CYCLE - 0.25) {
      const sway = Math.sin(t * 2.3) * 0.25;
      const p = proj(sway, 0, GOAL_Z);
      rect(ctx, p.x - 4, p.y - 1, 9, 1, "rgba(0,20,8,0.35)");
      ctx.drawImage(s.keeper, Math.round(p.x - 5.5), Math.round(p.y - 17));
    } else {
      const q = Math.min(1, dt / 0.42);
      const e = 1 - Math.pow(1 - q, 2.2);
      const ang1 = Math.atan2(kick.dive, Math.max(0.1, kick.dy - 0.4)) * 0.95;
      let ang = ang1 * e;
      const cx = kick.dive * 0.62 * e;
      let cy = 0.95 + (Math.max(0.45, kick.dy * 0.7) - 0.95) * e + Math.sin(q * Math.PI) * 0.25;
      if (dt > 0.5) {
        const f = Math.min(1, (dt - 0.5) / 0.3);
        cy += (0.32 - cy) * f * f;
        ang += ((ang1 > 0 ? 1.5 : -1.5) - ang) * f;
      }
      const p = proj(cx, cy, GOAL_Z);
      const shp = proj(cx, 0, GOAL_Z);
      rect(ctx, shp.x - 7, shp.y - 1, 14, 1, "rgba(0,20,8,0.35)");
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(ang);
      ctx.drawImage(s.keeperUp, -5, -8);
      ctx.restore();
    }

    // Ball in flight (in front of the goal frame).
    if (!inNet) {
      if (fs >= 0 && fs < 1) {
        for (let i = 1; i <= 3; i++) {
          const q = Math.max(0, fs - i * 0.06);
          const p = proj(kick.tx * q, 0.11 + (kick.ty - 0.11) * q + 2 * q * (1 - q), GOAL_Z * q);
          rect(ctx, p.x - 1, p.y - 1, 2, 2, rgba("#ffffff", 0.4 - i * 0.1));
        }
      }
      ctx.drawImage(bimg, Math.round(bx - bimg.width / 2), Math.round(by - bimg.height / 2));
    }

    // Striker in red (back view): run-up, kick, celebrate.
    const run = u < KICK;
    const k = Math.min(1, u / KICK);
    const sx = Math.round(56 + 14 * k);
    const hop = celebrate ? Math.round(Math.abs(Math.sin(since * 7)) * 2) : 0;
    const sy = Math.round(97 - 6 * k) - hop;
    const ph = run ? Math.sin(u * 16) : 0;
    const la = Math.round(ph * 2);
    rect(ctx, sx - 6, Math.round(97 - 6 * k) - 1, 13, 2, "rgba(0,20,8,0.4)");
    const kicking = u >= KICK && u < KICK + 0.35;
    rect(ctx, sx - 4, sy - 9 - Math.max(0, la), 3, 5, "#8e5a38");
    rect(ctx, sx - 4, sy - 4 - Math.max(0, la), 3, 3, RED);
    rect(ctx, sx - 4, sy - 1 - Math.max(0, la), 3, 1, "#101410");
    if (kicking) {
      rect(ctx, sx + 1, sy - 10, 3, 3, "#c98a5e");
      rect(ctx, sx + 4, sy - 12, 3, 3, RED);
      rect(ctx, sx + 7, sy - 13, 3, 2, "#101410");
    } else {
      rect(ctx, sx + 1, sy - 9 - Math.max(0, -la), 3, 5, "#c98a5e");
      rect(ctx, sx + 1, sy - 4 - Math.max(0, -la), 3, 3, RED);
      rect(ctx, sx + 1, sy - 1 - Math.max(0, -la), 3, 1, "#101410");
    }
    rect(ctx, sx - 5, sy - 13, 10, 5, WHITE);
    rect(ctx, sx - 5, sy - 23, 10, 11, RED);
    rect(ctx, sx - 5, sy - 23, 1, 11, "#c43a3a");
    rect(ctx, sx - 2, sy - 21, 1, 5, WHITE);
    rect(ctx, sx, sy - 21, 3, 5, WHITE);
    rect(ctx, sx + 1, sy - 20, 1, 3, RED);
    if (celebrate) {
      rect(ctx, sx - 7, sy - 29, 2, 7, "#c98a5e");
      rect(ctx, sx + 5, sy - 29, 2, 7, "#c98a5e");
    } else {
      rect(ctx, sx - 7, sy - 22 + la, 2, 7, "#c98a5e");
      rect(ctx, sx + 5, sy - 22 - la, 2, 7, "#c98a5e");
    }
    rect(ctx, sx - 3, sy - 29, 6, 6, "#2a1a10");

    // Result flash.
    if (since > 0 && since < 1.6 && u < CYCLE - 0.25) {
      const pop = since < 0.12 ? 1 : 0;
      const label = kick.goal ? "GOAL!" : "SAVED!";
      const col = kick.goal ? (Math.floor(t * 8) % 2 ? GOLD : ACCENT) : RED;
      rect(ctx, 0, 47, PW, 14, "rgba(2,10,5,0.6)");
      rect(ctx, 0, 47, PW, 1, col);
      rect(ctx, 0, 60, PW, 1, col);
      text(ctx, label, CX, 50 - pop, col, 2, "center", NIGHT);
      if (since < 0.15) glow(ctx, CX, 57, 60, kick.goal ? ACCENT : RED, 0.35);
      // confetti
      if (kick.goal) {
        for (let i = 0; i < 18; i++) {
          const fx = (i * 53 + n * 17) % PW;
          const fy = since * 40 + ((i * 29) % 30) - 8;
          px(ctx, fx + Math.sin(since * 6 + i) * 2, fy, [RED, WHITE, GOLD, ACCENT][i % 4]);
        }
      }
    }

    // Tiny scoreboard.
    const done = n % 3;
    const youGoals = [0, 1, 2][done] + (since > 0 && kick.goal ? 1 : 0);
    rect(ctx, 1, 1, 40, 13, "rgba(2,10,5,0.85)");
    rect(ctx, 1, 1, 40, 1, ACCENT);
    rect(ctx, 3, 3, 3, 4, RED);
    rect(ctx, 3, 8, 3, 4, WHITE);
    for (let i = 0; i < 5; i++) {
      rect(ctx, 8 + i * 4, 4, 3, 3, i < youGoals ? ACCENT : "#1d3a28");
      rect(ctx, 8 + i * 4, 9, 3, 3, i < done ? (i === 1 ? RED : ACCENT) : "#1d3a28");
    }
    text(ctx, String(youGoals), 33, 3, GOLD);
    text(ctx, String(Math.max(0, done - (done > 1 ? 1 : 0))), 33, 8, WHITE);
}
