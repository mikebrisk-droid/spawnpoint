import { PW, PH, glow, mix, pad, px, rect, rgba, rng, scene, surface, text, type Rng } from "../engine.ts";

// Rooftop shootout at dusk: a looping three-shot attract sequence (swish,
// rim-in, fire swish) with the score ticking up and the clock running down.

const NIGHT = "#140a1e";
const PLUM = "#3b1d3f";
const ROSE = "#7a3550";
const ORANGE = "#ff9f1c";
const CREAM = "#ffd6a0";
const SKY = "#5ad1ff";
const INK = "#0b0610";

const TICKER = "SWISH!  *  BUCKETS  *  HEAT CHECK  *  ";
const GROUND = 80;
const RIM_F = 113;
const RIM_B = 133;
const RIM_CX = 123;
const RIM_Y = 40;
const BB_X = 136;
const POLE_X = 151;
const SHOOTER_X = 27;
const CYCLE = 2.6; // seconds per shot
const RELEASE = 0.62;
const FLIGHT = 1.0;
const HAND_X = SHOOTER_X + 4;
const HAND_Y = GROUND - 33;

interface Shot {
  pts: number;
  rim: boolean;
  fire: boolean;
}
const SHOTS: Shot[] = [
  { pts: 3, rim: false, fire: false },
  { pts: 2, rim: true, fire: false },
  { pts: 6, rim: false, fire: true },
];

function ballFrames(base: string, seam: string, dark: string, hi: string) {
  const out = [];
  for (let f = 0; f < 4; f++) {
    out.push(
      surface(9, 9, (ctx) => {
        const a = (f / 4) * (Math.PI / 2);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        for (let y = 0; y < 9; y++) {
          for (let x = 0; x < 9; x++) {
            const u = x - 4;
            const v = y - 4;
            if (u * u + v * v > 20) continue;
            const ru = u * ca - v * sa;
            const rv = u * sa + v * ca;
            let c = u + v > 2.5 ? dark : base;
            const curve =
              Math.abs(Math.hypot(ru - 6.2, rv) - 4.2) < 0.55 || Math.abs(Math.hypot(ru + 6.2, rv) - 4.2) < 0.55;
            if (Math.abs(ru) < 0.5 || Math.abs(rv) < 0.5 || curve) c = seam;
            ctx.fillStyle = c;
            ctx.fillRect(x, y, 1, 1);
          }
        }
        ctx.fillStyle = hi;
        ctx.fillRect(2, 2, 2, 1);
        ctx.fillRect(2, 3, 1, 1);
      }),
    );
  }
  return out;
}

function ballPos(shot: Shot, s: number): [number, number] {
  // s: 0..1 flight progress. Rim shots land long, pop up, then drop in.
  const x1 = shot.rim ? RIM_B - 3 : RIM_CX;
  const x = HAND_X + (x1 - HAND_X) * s;
  const y = HAND_Y + (RIM_Y - 5 - HAND_Y) * s - 4 * 27 * s * (1 - s);
  return [x, y];
}

function line2(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, c: string) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) rect(ctx, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 2, 2, c);
}

/** Same pixel shooter as the game (feet at x, base). pose: 0 hold, 1 release, 2 rest. */
function shooter(ctx: CanvasRenderingContext2D, x: number, base: number, c: number, pose: number) {
  const skin = "#9a5a34";
  const skinD = "#6e3d22";
  const legTop = base - 9 + c;
  rect(ctx, x - 2, legTop, 2, base - 2 - legTop, skinD);
  rect(ctx, x + 1, legTop, 2, base - 2 - legTop, skin);
  rect(ctx, x - 2, base - 4, 2, 2, "#fff4e6");
  rect(ctx, x + 1, base - 4, 2, 2, "#fff4e6");
  rect(ctx, x - 3, base - 2, 4, 2, "#fff4e6");
  rect(ctx, x + 1, base - 2, 4, 2, "#fff4e6");
  rect(ctx, x + 2, base - 2, 2, 1, ORANGE);
  rect(ctx, x - 3, base - 1, 4, 1, "#1a0d20");
  rect(ctx, x + 1, base - 1, 4, 1, "#1a0d20");
  rect(ctx, x - 3, legTop - 4, 7, 5, "#2a1238");
  rect(ctx, x + 3, legTop - 4, 1, 5, ORANGE);
  rect(ctx, x - 3, legTop - 12, 7, 8, SKY);
  rect(ctx, x - 3, legTop - 11, 1, 7, "#2c8cbf");
  rect(ctx, x, legTop - 10, 2, 1, "#fff4e6");
  rect(ctx, x + 1, legTop - 9, 1, 3, "#fff4e6");
  rect(ctx, x - 3, legTop - 12, 7, 1, "#1d5f82");
  rect(ctx, x - 2, legTop - 18, 5, 6, skin);
  rect(ctx, x + 3, legTop - 16, 1, 2, skin);
  rect(ctx, x - 2, legTop - 19, 5, 2, NIGHT);
  rect(ctx, x - 3, legTop - 18, 1, 3, NIGHT);
  px(ctx, x + 2, legTop - 15, NIGHT);
  rect(ctx, x - 2, legTop - 17, 5, 1, ORANGE);
  const sy = legTop - 11;
  if (pose === 0) {
    line2(ctx, x - 1, sy, x + 1, sy - 5, skinD);
    line2(ctx, x + 1, sy - 5, x + 2, sy - 10, skinD);
    line2(ctx, x + 1, sy, x + 4, sy - 5, skin);
    line2(ctx, x + 4, sy - 5, x + 5, sy - 10, skin);
  } else if (pose === 1) {
    line2(ctx, x - 1, sy, x + 2, sy - 7, skinD);
    line2(ctx, x + 1, sy, x + 4, sy - 8, skin);
    line2(ctx, x + 4, sy - 8, x + 6, sy - 13, skin);
    rect(ctx, x + 7, sy - 13, 1, 2, skin);
  } else {
    line2(ctx, x + 1, sy, x + 2, sy + 6, skin);
  }
}

function setupScene(r: Rng) {
    const stars = Array.from({ length: 16 }, () => ({ x: Math.floor(r() * PW), y: 9 + Math.floor(r() * 22), p: r() * 6 }));
    const flick: { x: number; y: number }[] = [];
    const bg = surface(PW, PH, (ctx) => {
      const sky = ["#140a1e", "#1e0f29", "#2b1535", "#3b1d3f", "#52254a", "#6a2d4f", "#7a3550", "#9a4250", "#bf5745", "#e0763a", "#ff9f1c"];
      const top = 9;
      const bot = 70;
      for (let i = 0; i < sky.length; i++) {
        const y0 = Math.round(top + (bot - top) * Math.pow(i / sky.length, 0.75));
        const y1 = Math.round(top + (bot - top) * Math.pow((i + 1) / sky.length, 0.75));
        rect(ctx, 0, y0, PW, y1 - y0, sky[i]);
        if (i > 0) for (let x = (y0 & 1); x < PW; x += 2) px(ctx, x, y0 - 1, sky[i]);
      }
      // Sun with slats.
      const sx = 84;
      const sy = 62;
      const sr = 15;
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 44);
      g.addColorStop(0, "rgba(255,170,60,0.5)");
      g.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = g;
      ctx.fillRect(sx - 44, sy - 44, 88, 88);
      for (let dy = -sr; dy <= sr; dy++) {
        if (dy > 0 && dy % 4 < 1 + dy / 6) continue;
        const hw = Math.floor(Math.sqrt(sr * sr - dy * dy));
        const k = (dy + sr) / (2 * sr);
        rect(ctx, sx - hw, sy + dy, hw * 2 + 1, 1, k < 0.5 ? mix("#fff1c4", CREAM, k * 2) : mix(CREAM, ORANGE, (k - 0.5) * 2));
      }
      // Far skyline.
      const r2 = rng(77);
      let bx = -2;
      while (bx < PW) {
        const bw = 5 + Math.floor(r2() * 10);
        let bh = 10 + Math.floor(r2() * 24);
        if (bx > 70 && bx < 100) bh = Math.min(bh, 8 + Math.floor(r2() * 5));
        rect(ctx, bx, 70 - bh, bw, bh, mix(PLUM, ROSE, 0.45));
        for (let wy = 70 - bh + 2; wy < 68; wy += 3) {
          for (let wx = bx + 1; wx < bx + bw - 1; wx += 2) if (r2() < 0.2) px(ctx, wx, wy, rgba(CREAM, 0.35));
        }
        bx += bw + 1;
      }
      // Near skyline framing both sides.
      const near = "#22102b";
      const blds = [
        [0, 17, 50],
        [17, 12, 40],
        [29, 13, 30],
        [42, 9, 24],
        [104, 10, 22],
        [114, 14, 34],
        [128, 12, 44],
        [140, 20, 54],
      ];
      for (const [l, w, h] of blds) {
        rect(ctx, l, 70 - h, w, h, near);
        rect(ctx, l + w - 1, 70 - h, 1, h, "#4a2147");
        for (let wy = 70 - h + 3; wy < 67; wy += 3) {
          for (let wx = l + 2; wx < l + w - 2; wx += 3) {
            const q = r2();
            if (q < 0.4) {
              rect(ctx, wx, wy, 1, 2, q < 0.24 ? CREAM : q < 0.32 ? ORANGE : SKY);
              if (q < 0.03) flick.push({ x: wx, y: wy });
            } else rect(ctx, wx, wy, 1, 2, "#1a0b22");
          }
        }
      }
      // Water tower.
      rect(ctx, 31, 30, 1, 10, near);
      rect(ctx, 38, 30, 1, 10, near);
      rect(ctx, 30, 22, 10, 8, near);
      rect(ctx, 31, 20, 8, 2, near);
      rect(ctx, 33, 19, 4, 1, near);
      // Parapet.
      rect(ctx, 0, 62, PW, 2, "#6a2f55");
      rect(ctx, 0, 64, PW, 7, "#311638");
      for (let x = 0; x < PW; x += 6) rect(ctx, x, 65, 1, 2, "#26112d");
      for (let x = 3; x < PW; x += 6) rect(ctx, x, 68, 1, 2, "#26112d");
      rect(ctx, 0, 67, PW, 1, "#26112d");
      // Court floor.
      for (let y = 71; y < 85; y++) rect(ctx, 0, y, PW, 1, y === 71 ? "#a24a63" : mix("#8a3d5a", "#57233f", (y - 71) / 14));
      for (let y = 72; y < 85; y++) {
        const o = Math.round((y - 71) * 0.35);
        rect(ctx, 100 - o, y, 60, 1, rgba(ORANGE, 0.22));
        px(ctx, 100 - o, y, rgba(CREAM, 0.55));
        rect(ctx, 62 - o, y, 1, 1, rgba(CREAM, 0.7));
      }
      rect(ctx, 0, 72, PW, 1, rgba(CREAM, 0.45));
      // LED ticker board.
      rect(ctx, 0, 84, PW, 6, INK);
      rect(ctx, 0, 84, PW, 1, "#2a1430");
      // Pole.
      rect(ctx, POLE_X, 12, 3, GROUND - 11, "#2b2236");
      rect(ctx, POLE_X, 12, 1, GROUND - 11, "#4b3d5c");
      rect(ctx, POLE_X - 3, GROUND - 1, 9, 2, "#1a1220");
      rect(ctx, BB_X + 3, 16, POLE_X - BB_X - 3, 3, "#2b2236");
      rect(ctx, BB_X + 3, 16, POLE_X - BB_X - 3, 1, "#4b3d5c");
      rect(ctx, BB_X + 9, 19, 2, 9, "#2b2236");
      // String-light wire.
      for (let x = 0; x < PW; x++) px(ctx, x, Math.round(14 + 0.0011 * (x - 80) * (x - 80) * -1 + 7), "#120818");
    });
    const bulbs = surface(PW, PH, (ctx) => {
      const cols = [CREAM, ORANGE, SKY, "#ff6fa8"];
      for (let x = 3, i = 0; x < PW; x += 8, i++) {
        const y = Math.round(14 + 0.0011 * (x - 80) * (x - 80) * -1 + 7) + 1;
        glow(ctx, x, y, 4, cols[i % 4], 0.5);
        rect(ctx, x, y, 1, 1, cols[i % 4]);
      }
    });
    const vignette = surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(PW / 2, PH / 2, 40, PW / 2, PH / 2, 100);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(10,4,14,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    });
    const ticker = surface(TICKER.length * 4 * 3, 6, (c) => text(c, TICKER + TICKER + TICKER, 0, 0, ORANGE));
    const state = {
      ticker,
      bg,
      bulbs,
      vignette,
      stars,
      flick,
      ball: ballFrames(ORANGE, "#5a1f12", "#c96a12", "#ffe2b8"),
      fire: ballFrames("#ffd36b", "#ff5a2e", ORANGE, "#ffffff"),
    };
    // Warm the draw path once so the first wall frames render at steady-state cost.
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as CanvasRenderingContext2D;
    for (const wt of [0.4, 1.3, 2.2, 3.1]) drawScene(sctx, wt, state);
    return state;
}

type State = ReturnType<typeof setupScene>;

export default scene({ setup: setupScene, draw: drawScene });

function drawScene(ctx: CanvasRenderingContext2D, t: number, s: State): void {
    const game = t % 60;
    const n = Math.floor(game / CYCLE);
    const u = game - n * CYCLE;
    const shot = SHOTS[n % 3];
    let score = 0;
    for (let k = 0; k < n; k++) score += SHOTS[k % 3].pts;

    ctx.drawImage(s.bg, 0, 0);
    // Twinkles, flickering windows, antenna light.
    for (const st of s.stars) if (Math.sin(t * 2 + st.p) > -0.3) px(ctx, st.x, st.y, rgba(CREAM, 0.55));
    for (let i = 0; i < s.flick.length; i++) if (Math.sin(t * 1.3 + i * 2.1) > 0.7) rect(ctx, s.flick[i].x, s.flick[i].y, 1, 2, "#1a0b22");
    if (t % 1.6 < 0.5) {
      px(ctx, 148, 15, "#ff4f4f");
      glow(ctx, 148.5, 15.5, 4, "#ff4f4f", 0.6);
    }
    ctx.drawImage(s.bulbs, 0, 0);

    // Spectators by the parapet: cheer after makes.
    const since = u - (RELEASE + FLIGHT);
    const cheering = since > 0 && since < 0.9;
    const fans = ["#2b6f8f", "#a33a4f", "#c97a1a"];
    for (let i = 0; i < 3; i++) {
      const fx = 50 + i * 8;
      const hop = cheering ? Math.round(Math.abs(Math.sin((since + i * 0.12) * 9)) * 2) : 0;
      const by = 74 - hop;
      rect(ctx, fx, by - 10, 5, 7, fans[i]);
      rect(ctx, fx + 4, by - 10, 1, 7, rgba(ORANGE, 0.7));
      rect(ctx, fx, by - 3, 2, 3, "#1a0d20");
      rect(ctx, fx + 3, by - 3, 2, 3, "#1a0d20");
      rect(ctx, fx + 1, by - 14, 3, 4, "#6b4030");
      rect(ctx, fx + 1, by - 14, 3, 1, "#1a0d20");
      if (cheering) {
        rect(ctx, fx - 1, by - 15, 1, 5, "#6b4030");
        rect(ctx, fx + 5, by - 15, 1, 5, "#6b4030");
      }
    }

    // Backboard + rim back.
    rect(ctx, BB_X - 4, RIM_Y - 32, 4, 38, "rgba(200,232,255,0.3)");
    rect(ctx, BB_X, RIM_Y - 32, 3, 38, "#e9f4ff");
    rect(ctx, BB_X + 2, RIM_Y - 32, 1, 38, "#9db2c8");
    rect(ctx, BB_X, RIM_Y - 18, 3, 1, ORANGE);
    rect(ctx, BB_X, RIM_Y - 32, 3, 1, ORANGE);
    rect(ctx, RIM_F + 2, RIM_Y - 2, RIM_B - RIM_F - 2, 1, "#b85f12");
    rect(ctx, RIM_B, RIM_Y - 1, BB_X - RIM_B, 2, "#7d7a88");

    // Shooter.
    const charging = u < RELEASE;
    const crouch = charging ? Math.min(3, Math.floor(u * 7)) : 0;
    const air = !charging && u < RELEASE + 0.42 ? Math.round(Math.sin(((u - RELEASE) / 0.42) * Math.PI) * 8) : 0;
    rect(ctx, SHOOTER_X - 6 + Math.floor(air / 2), GROUND, 13 - air, 2, "rgba(20,6,24,0.45)");
    shooter(ctx, SHOOTER_X, GROUND - air, crouch, charging ? 0 : u < RELEASE + 0.7 ? 1 : 2);
    const fire = shot.fire;
    const frames = fire ? s.fire : s.ball;
    if (charging) {
      const hx = HAND_X;
      const hy = HAND_Y + 0.5 + crouch;
      if (fire) glow(ctx, hx, hy, 12, ORANGE, 0.6);
      ctx.drawImage(frames[0], Math.round(hx - 4.5), Math.round(hy - 4.5));
      // Power meter with its sweet zone.
      const m = Math.min(1, u / RELEASE) * 0.62;
      const mx = SHOOTER_X - 15;
      const top = GROUND - 48;
      rect(ctx, mx - 1, top - 1, 7, 38, INK);
      rect(ctx, mx, top, 5, 36, "#2a1430");
      rect(ctx, mx, top + 11, 5, 5, SKY);
      for (let i = 0; i < Math.round(m * 36); i++) rect(ctx, mx + 1, top + 35 - i, 3, 1, mix(ORANGE, "#fff1c4", i / 36));
      rect(ctx, mx - 2, top + 35 - Math.round(m * 36), 9, 1, "#ffffff");
    }

    // Ball flight.
    const fs = (u - RELEASE) / FLIGHT;
    let bxp = -99;
    let byp = -99;
    let behindNet = false;
    if (fs >= 0 && fs < 1) {
      [bxp, byp] = ballPos(shot, fs);
      if (fire) {
        for (let k = 1; k <= 8; k++) {
          const q = fs - k * 0.03;
          if (q < 0) break;
          const [tx, ty] = ballPos(shot, q);
          const fl = Math.sin(t * 40 + k * 1.7);
          const sz = k < 3 ? 4 : k < 6 ? 3 : 2;
          rect(ctx, tx - sz / 2 + fl, ty - sz / 2 - k * 0.7, sz, sz, k < 3 ? "#fff1c4" : k < 5 ? ORANGE : "#ff5a2e");
        }
      }
    } else if (fs >= 1) {
      const tt = u - RELEASE - FLIGHT;
      if (shot.rim && tt < 0.32) {
        // Pop off the back rim, then drop in.
        const q = tt / 0.32;
        bxp = RIM_B - 3 - q * 7;
        byp = RIM_Y - 5 - Math.sin(q * Math.PI) * 9;
      } else {
        const td = shot.rim ? tt - 0.32 : tt;
        bxp = RIM_CX;
        if (td < 0.2) {
          byp = RIM_Y - 5 + (td / 0.2) * 16;
          behindNet = true;
        } else {
          const q = td - 0.2;
          byp = RIM_Y + 11 + 120 * q * q;
          bxp = RIM_CX - q * 16;
          const floorY = GROUND - 4;
          if (byp > floorY) {
            const over = q - Math.sqrt((floorY - RIM_Y - 11) / 120);
            byp = floorY - Math.abs(Math.sin(over * 7)) * 10 * Math.exp(-over * 3);
          }
        }
      }
    }
    const scoredAt = RELEASE + FLIGHT + (shot.rim ? 0.3 : 0);
    const ts = u - scoredAt;
    if (bxp > -50) {
      if (fire && fs < 1) glow(ctx, bxp, byp, 14, ORANGE, 0.75);
      const fi = Math.floor(t * 14) % 4;
      rect(ctx, bxp - 3, GROUND, 7, 2, "rgba(20,6,24,0.35)");
      ctx.drawImage(frames[fi], Math.round(bxp - 4.5), Math.round(byp - 4.5));
    }

    // Net + front rim (over the ball when it drops through).
    const wave = ts > 0 && ts < 0.6 ? 1 - ts / 0.6 : 0;
    for (let k = 0; k <= 6; k++) {
      const x0 = RIM_F + 1 + (k / 6) * (RIM_B - RIM_F - 2);
      const x1 = RIM_CX + (k / 6 - 0.5) * 10;
      for (let d = 1; d <= 15; d++) {
        const q = d / 15;
        const sway = Math.sin(d * 0.9 + t * 30) * wave * 1.5 * q;
        if ((d + k) % 2 === 0) px(ctx, x0 + (x1 - x0) * q + sway, RIM_Y + d, behindNet ? "rgba(255,244,230,0.95)" : "rgba(255,244,230,0.8)");
      }
    }
    const heat = fire ? 1 : wave;
    for (let r = 3; r < 15; r += 4) {
      const q = r / 15;
      const hw = ((RIM_B - RIM_F - 2) / 2) * (1 - q) + 5 * q;
      for (let xx = -hw; xx <= hw; xx += 2) px(ctx, RIM_CX + xx, RIM_Y + r, "rgba(255,244,230,0.55)");
    }
    glow(ctx, RIM_CX, RIM_Y, 22, ORANGE, 0.45 + heat * 0.35);
    rect(ctx, RIM_F, RIM_Y - 1, RIM_B - RIM_F, 2, heat > 0.5 ? "#ffc65a" : ORANGE);
    rect(ctx, RIM_F + 2, RIM_Y - 1, RIM_B - RIM_F - 5, 1, "#fff1c4");

    // Score burst + popup.
    if (ts > 0 && ts < 0.7) {
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4 + n;
        const sp = 18 + ((i * 7) % 13);
        const pxp = RIM_CX + Math.cos(a) * sp * ts;
        const pyp = RIM_Y + 12 + Math.sin(a) * sp * ts + 40 * ts * ts;
        px(ctx, pxp, pyp, i % 3 === 0 ? SKY : i % 3 === 1 ? CREAM : ORANGE);
      }
      const label = "+" + shot.pts;
      text(ctx, label, RIM_CX - 20, RIM_Y - 16 - ts * 10, fire ? ORANGE : CREAM, 2, "center", PLUM);
      score += shot.pts;
    } else if (ts >= 0.7) score += shot.pts;

    // HUD.
    rect(ctx, 0, 0, PW, 9, "rgba(11,6,16,0.85)");
    rect(ctx, 0, 9, PW, 1, ROSE);
    text(ctx, pad(score, 3), 3, 2, CREAM);
    text(ctx, "PTS", 17, 2, rgba(CREAM, 0.55));
    const secs = Math.max(0, Math.ceil(60 - game));
    rect(ctx, PW / 2 - 12, 1, 24, 7, "#21101f");
    text(ctx, "0:" + pad(secs, 2), PW / 2, 2, secs <= 10 ? "#ff4f4f" : ORANGE, 1, "center");
    if (fire && Math.floor(t * 6) % 2 === 0) text(ctx, "ON FIRE", PW - 3, 2, ORANGE, 1, "right");
    else if (!fire) text(ctx, "HI 140", PW - 3, 2, rgba(CREAM, 0.55), 1, "right");

    // Ticker.
    const off = Math.floor((t * 22) % (TICKER.length * 4));
    ctx.drawImage(s.ticker, off, 0, PW, 6, 0, 85, PW, 6);

    ctx.drawImage(s.vignette, 0, 0);
}
