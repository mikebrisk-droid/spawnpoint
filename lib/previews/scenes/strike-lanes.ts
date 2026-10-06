import { PW, PH, glow, mix, px, rect, rgba, rng, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Retro lane in perspective: a cyan ball hooks into the pocket, the rack
// explodes (scripted, deterministic scatter), STRIKE flashes, pins reset.

const INK = "#120a06";
const AMBER = "#ffb36b";
const CREAM = "#f4ead5";
const RED = "#ff4f4f";
const CYAN = "#4fd1ff";

const F = 969;
const D = 14;
const CAM_H = 2.67;
const HOR = -51;
const CX = 80;
const LANE_HW = 0.533;
const GUT = 0.235;
const BR = 0.109;
const HEAD_Z = 18.29;
const ROW = 0.2635;
const SPC = 0.1524;
const LOOP = 4.2;
const ROLL0 = 0.2;
const HIT = 2.35; // time the ball reaches the pins
const PIN_LAYOUT = [
  [0, 0],
  [-1, 1],
  [1, 1],
  [-2, 2],
  [0, 2],
  [2, 2],
  [-3, 3],
  [-1, 3],
  [1, 3],
  [3, 3],
];

const k = (z: number) => F / (z + D);
const sx = (x: number, z: number) => CX + x * k(z);
const sy = (z: number, h = 0) => HOR + (CAM_H - h) * k(z);

// Ball path: starts right, hooks left into the 1-3 pocket.
function ballX(z: number) {
  const hz = Math.max(0, (z - 8) / (HEAD_Z - 8));
  return 0.32 - 0.25 * hz * hz;
}
function ballZ(u: number) {
  return 4.4 + (u - ROLL0) * 6.45;
}

function setupScene(r: Rng) {
    const tone = Array.from({ length: 39 }, () => r());
    const lane = surface(PW, PH, (ctx) => {
      rect(ctx, 0, 0, PW, PH, INK);
      const top = Math.floor(sy(19.9));
      for (let y = top; y < PH; y++) {
        const kk = (y + 0.5 - HOR) / CAM_H;
        const z = F / kk - D;
        for (let x = 0; x < PW; x++) {
          const wx = (x + 0.5 - CX) / kk;
          const ax = Math.abs(wx);
          let c: string;
          if (ax < LANE_HW) {
            const b = Math.floor(((wx + LANE_HW) / (2 * LANE_HW)) * 39);
            c = z > HEAD_Z - 0.35 ? "#e3b57c" : mix("#b9793f", "#d69a5a", tone[b] * 0.6);
            if (z > 19.35) c = "#2a1a0e";
            const refl = Math.exp(-Math.pow((wx - 0.12) / 0.05, 2)) * 0.25 + Math.exp(-Math.pow((wx + 0.2) / 0.04, 2)) * 0.18;
            c = mix(c, "#fff2dc", Math.min(0.6, refl + Math.exp(-(HEAD_Z - z) / 3) * 0.35));
          } else if (ax < LANE_HW + GUT) {
            c = mix("#3a2614", "#140c06", Math.sin(((ax - LANE_HW) / GUT) * Math.PI) * 0.9);
          } else if (ax < LANE_HW + GUT + 0.16) {
            c = ax - LANE_HW - GUT < 0.03 ? "#7a5634" : "#4a301a";
          } else {
            const nx = ax - (LANE_HW + GUT + 0.16);
            c = nx < GUT ? "#1a1009" : mix("#5a3c20", "#6e4a28", tone[Math.floor(nx * 40) % 39] * 0.5);
            if (z > HEAD_Z - 0.35 && nx >= GUT) c = "#7a5a38";
            if (z > 19.35) c = "#120a06";
          }
          ctx.fillStyle = c;
          ctx.fillRect(x, y, 1, 1);
        }
      }
      // targeting arrows at 15 ft
      for (let i = 1; i <= 7; i++) {
        const bx = -LANE_HW + (i * 5 - 0.5) * ((2 * LANE_HW) / 39);
        const off = Math.abs(i - 4) * 0.25;
        const tz = 4.92 - off;
        const bz = 4.42 - off;
        ctx.fillStyle = "#5a2d16";
        ctx.beginPath();
        ctx.moveTo(sx(bx, tz), sy(tz));
        ctx.lineTo(sx(bx + 0.03, bz), sy(bz));
        ctx.lineTo(sx(bx - 0.03, bz), sy(bz));
        ctx.closePath();
        ctx.fill();
      }
      // pit shadow + deck lip
      rect(ctx, 0, top, PW, sy(19.35) - top, "rgba(0,0,0,0.5)");
      rect(ctx, sx(-LANE_HW, 19.35), sy(19.35), 2 * LANE_HW * k(19.35), 1, "#f6d8a8");
      // neighbour racks
      for (const s of [-1, 1]) {
        const lc = s * (2 * LANE_HW + 2 * GUT + 0.16);
        for (const [c, rw] of PIN_LAYOUT) {
          const z = HEAD_Z + rw * ROW;
          rect(ctx, sx(lc + c * SPC, z) - 1, sy(z) - 9, 3, 9, "#8f877a");
          rect(ctx, sx(lc + c * SPC, z) - 1, sy(z) - 6, 3, 1, "#7a2a2a");
        }
      }
      // masking unit
      rect(ctx, 0, 0, PW, 12, "#0e0805");
      rect(ctx, 0, 11, PW, 1, "#2c1d10");
      const v = ctx.createRadialGradient(80, 60, 30, 80, 60, 115);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.5)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 12, PW, PH);
    });
    const pin = sprite(
      [".ccs.", "cccss", ".ccs.", "..c..", ".rrr.", ".ccs.", ".rrr.", "cccss", "cccss", "cccss", ".ccs.", ".ccs."],
      { c: CREAM, s: "#cbbd9f", r: RED },
    );
    const balls = [3, 4, 5, 6].map((rad) =>
      surface(rad * 2 + 1, rad * 2 + 1, (ctx: Ctx) => {
        for (let y = 0; y <= rad * 2; y++) {
          for (let x = 0; x <= rad * 2; x++) {
            const u = (x - rad) / rad;
            const vv = (y - rad) / rad;
            if ((x - rad) * (x - rad) + (y - rad) * (y - rad) > rad * rad + rad * 0.6) continue;
            const sw = Math.sin(u * 5 + vv * 3) + Math.sin(vv * 6 + u * 2);
            let c = sw > 0.6 ? "#7fe2ff" : sw < -0.8 ? "#1a6f96" : CYAN;
            if (u + vv > 0.5) c = mix(c, "#08283a", 0.4);
            px(ctx, x, y, c);
          }
        }
        px(ctx, Math.round(rad * 0.6), Math.round(rad * 0.5), "#ffffff");
        px(ctx, rad - 1, rad - 1, "#04121a");
        px(ctx, rad + 1, rad - 1, "#04121a");
      }),
    );
    // Deterministic scatter for each pin.
    const rr = rng(77);
    const scatter = PIN_LAYOUT.map(([c, rw]) => {
      const x = c * SPC;
      const z = HEAD_Z + rw * ROW;
      const dx = x - 0.05;
      const dz = z - (HEAD_Z - 0.15);
      const d = Math.hypot(dx, dz);
      const sp = 2.2 + rr() * 1.8;
      return { x, z, vx: (dx / d) * sp + (rr() - 0.5) * 0.8, vz: (dz / d) * sp, vh: 0.8 + rr() * 1.6, spin: (rr() - 0.5) * 18, delay: d * 0.16 };
    });
    const state = { lane, pin, balls, scatter };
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
    ctx.drawImage(s.lane, 0, 0);

    // Neon: pins + title, flashing on the strike.
    const strikeT = u - HIT;
    const flashing = strikeT > 0.15 && strikeT < 1.6;
    const on = flashing ? Math.floor(t * 12) % 2 === 0 : true;
    const titleCol = flashing && on ? AMBER : CYAN;
    text(ctx, "STRIKE LANES", 80, 3, titleCol, 1, "center");
    glow(ctx, 80, 6, 26, titleCol, flashing ? 0.5 : 0.3);
    // mini scorecard: one X per strike so far this game
    const frameNo = (n % 9) + 1;
    const marks = frameNo - 1 + (strikeT > 0.3 ? 1 : 0);
    for (let i = 0; i < Math.min(5, marks); i++) text(ctx, "X", 4 + i * 6, 3, i === marks - 1 && strikeT > 0.3 ? (on ? AMBER : CREAM) : rgba(AMBER, 0.75));
    text(ctx, "F" + frameNo, 156, 3, rgba(CREAM, 0.6), 1, "right");

    // Ball (depth-sorted against the pins).
    const bz = u < ROLL0 ? 4.4 : ballZ(u);
    const ballVisible = bz < 19.6 && u < LOOP - 0.5;
    const drawBall = () => {
      if (!ballVisible) return;
      const bxw = bz > HEAD_Z - 0.2 ? ballX(HEAD_Z - 0.2) - 0.02 * (bz - HEAD_Z + 0.2) : ballX(bz);
      const rad = Math.max(3, Math.min(6, Math.round(BR * k(bz))));
      const X = sx(bxw, bz);
      const Y = sy(bz, BR);
      rect(ctx, X - rad, sy(bz) - 1, rad * 2, 1, "rgba(0,0,0,0.35)");
      glow(ctx, X, Y, rad * 3, CYAN, 0.3);
      ctx.drawImage(s.balls[rad - 3], Math.round(X - rad), Math.round(Y - rad));
    };

    // Pins: standing, scattering, or dropping back in.
    const reset = u > LOOP - 0.5;
    const drop = reset ? Math.round(Math.pow((LOOP - u) / 0.5, 2) * 18) : 0;
    const order = s.scatter.map((p, i) => ({ p, i })).sort((a, b) => b.p.z - a.p.z);
    let ballDrawn = false;
    for (const { p } of order) {
      const tt = strikeT - p.delay;
      let x = p.x;
      let z = p.z;
      let h = 0;
      let ang = 0;
      let down = false;
      if (!reset && tt > 0) {
        const fr = (1 - Math.exp(-2.2 * tt)) / 2.2;
        x += p.vx * fr;
        z += p.vz * fr;
        h = Math.max(0, p.vh * tt - 4.9 * tt * tt);
        ang = (p.vx > 0 ? 1 : -1) * Math.min(1.57, tt * 7) + (h > 0 ? p.spin * h : 0);
        down = true;
      }
      if (!ballDrawn && bz > z) {
        drawBall();
        ballDrawn = true;
      }
      if (z > 19.55 || Math.abs(x) > LANE_HW + 0.25) continue;
      const X = sx(x, z);
      const Y = sy(z);
      rect(ctx, X - 2, Y - 1, 5, 1, "rgba(0,0,0,0.3)");
      if (down) {
        ctx.save();
        ctx.translate(Math.round(X), Math.round(Y - 6 - h * k(z)));
        ctx.rotate(ang);
        ctx.drawImage(s.pin, -2, -6);
        ctx.restore();
      } else ctx.drawImage(s.pin, Math.round(X - 2), Math.round(Y - 12 - drop));
    }
    if (!ballDrawn) drawBall();
    // masking front edge hides pins flying high
    rect(ctx, 0, 11, PW, 1, "#2c1d10");


    // Impact burst + banner.
    if (strikeT > 0 && strikeT < 0.25) glow(ctx, sx(0.05, HEAD_Z), sy(HEAD_Z) - 4, 30, "#fff2dc", 0.6 * (1 - strikeT / 0.25));
    if (strikeT > 0.3 && u < LOOP - 0.4) {
      const k2 = strikeT - 0.3;
      rect(ctx, 0, 40, PW, 17, "rgba(18,10,6,0.6)");
      text(ctx, "STRIKE!", 80, 43 - (k2 < 0.1 ? 1 : 0), on ? AMBER : CREAM, 2, "center", INK);
      for (let i = 0; i < 16; i++) {
        const fx = (i * 41 + n * 13) % PW;
        const fy = 12 + k2 * 34 + ((i * 17) % 20);
        px(ctx, fx + Math.sin(k2 * 5 + i) * 2, fy, [AMBER, RED, CYAN, CREAM][i % 4]);
      }
    }
}
