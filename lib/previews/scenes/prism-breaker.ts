import { PH, PW, glow, mix, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: an AI paddle plays a real wall during setup (60 Hz). draw()
// replays the recording: ball + paddle positions per frame and the frame each
// brick broke, so shards and flashes are pure functions of t.

const FX0 = 8;
const FX1 = 152;
const FY0 = 10;
const COLS = 12;
const ROWS = 6;
const BW = 12;
const BH = 5;
const GY = 15;
const PY = 81;
const PADW = 22;
const PADH = 3;
const BS = 3;
const FPS = 60;
const N = FPS * 90;

const BG0 = "#0b0716";
const ORANGE = "#ff7a3d";
const ROW_COLORS = ["#c9d2e8", "#ff3d7f", "#ff7a3d", "#ffd23f", "#3dd6ff", "#8a5cff"];

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}

function simulate(r: Rng) {
  const NB = COLS * ROWS;
  const bx = new Float32Array(N);
  const by = new Float32Array(N);
  const px = new Float32Array(N);
  const genOf = new Uint8Array(N);
  const broken = new Uint16Array(N); // bricks broken so far (score)
  const hitAt = new Int32Array(N).fill(-999); // last paddle hit frame
  const gens: Int32Array[] = [];
  const genStart: number[] = [];

  let cur = new Int32Array(NB).fill(1 << 30);
  gens.push(cur);
  genStart.push(0);
  let alive = new Uint8Array(NB).fill(1);
  let remaining = NB;
  let total = 0;
  let paddle = (FX0 + FX1) / 2 - PADW / 2;
  let pv = 0;
  let x = paddle + PADW / 2 - 1;
  let y = PY - BS;
  let vx = 0;
  let vy = 0;
  let speed = 88;
  let stuck = 50;
  let aim = 0;
  let lastHit = -999;
  let pendingRefill = false;

  const brickAt = (x0: number, y0: number) => {
    const c0 = Math.floor((x0 - FX0) / BW);
    const c1 = Math.floor((x0 + BS - 0.01 - FX0) / BW);
    const r0 = Math.floor((y0 - GY) / BH);
    const r1 = Math.floor((y0 + BS - 0.01 - GY) / BH);
    for (let rr = Math.max(0, r0); rr <= Math.min(ROWS - 1, r1); rr++) {
      for (let q = Math.max(0, c0); q <= Math.min(COLS - 1, c1); q++) if (alive[rr * COLS + q]) return rr * COLS + q;
    }
    return -1;
  };

  for (let f = 0; f < N; f++) {
    const dt = 1 / FPS;
    // Paddle AI: meet the ball where it lands, slightly off-centre for angles.
    let target = (FX0 + FX1) / 2;
    if (stuck <= 0 && vy > 0) {
      const t = (PY - BS - y) / vy;
      const span = FX1 - BS - FX0;
      let v = (x + vx * t - FX0) % (2 * span);
      if (v < 0) v += 2 * span;
      if (v > span) v = 2 * span - v;
      target = FX0 + v + BS / 2 + aim;
    } else if (stuck <= 0) target = x + aim * 0.5;
    const want = clamp((target - (paddle + PADW / 2)) * 9, -140, 140);
    pv += clamp(want - pv, -1500 * dt, 1500 * dt);
    paddle = clamp(paddle + pv * dt, FX0, FX1 - PADW);

    if (stuck > 0) {
      stuck--;
      x = paddle + PADW / 2 - 1 + 3;
      y = PY - BS;
      if (stuck === 0) {
        const a = -0.45 + r() * 0.2;
        vx = Math.sin(a) * speed;
        vy = -Math.cos(a) * speed;
      }
    } else {
      const n = Math.max(1, Math.ceil(speed * dt));
      for (let i = 0; i < n; i++) {
        x += (vx * dt) / n;
        if (x < FX0) (x = 2 * FX0 - x), (vx = Math.abs(vx));
        else if (x + BS > FX1) (x = 2 * (FX1 - BS) - x), (vx = -Math.abs(vx));
        let hi = brickAt(x, y);
        if (hi >= 0) {
          x -= (vx * dt) / n;
          vx = -vx;
          alive[hi] = 0;
          cur[hi] = f;
          remaining--;
          total++;
        }
        y += (vy * dt) / n;
        if (y < FY0) (y = 2 * FY0 - y), (vy = Math.abs(vy));
        hi = brickAt(x, y);
        if (hi >= 0) {
          y -= (vy * dt) / n;
          vy = -vy;
          alive[hi] = 0;
          cur[hi] = f;
          remaining--;
          total++;
        }
        if (vy > 0 && y + BS >= PY && y + BS <= PY + 3 && x + BS > paddle - 1 && x < paddle + PADW + 1) {
          const off = clamp((x + BS / 2 - (paddle + PADW / 2)) / (PADW / 2 + 1), -1, 1);
          const a = off * 1.0;
          speed = Math.min(130, speed + 1.5);
          vx = Math.sin(a) * speed;
          vy = -Math.cos(a) * speed;
          if (Math.abs(vy) < speed * 0.35) vy = -speed * 0.35;
          y = PY - BS;
          lastHit = f;
          aim = (r() * 2 - 1) * (PADW / 2 - 2);
          if (remaining < NB * 0.3) pendingRefill = true;
        }
      }
      if (y > PH + 4) {
        // Never happens with this AI, but stay safe: re-serve.
        stuck = 40;
      }
    }
    // Refill the wall once the ball is heading down, low on the screen.
    if (pendingRefill && vy > 0 && y > 55) {
      pendingRefill = false;
      cur = new Int32Array(NB).fill(1 << 30);
      gens.push(cur);
      genStart.push(f);
      alive = new Uint8Array(NB).fill(1);
      remaining = NB;
      speed = 88;
    }
    bx[f] = x;
    by[f] = y;
    px[f] = paddle;
    genOf[f] = gens.length - 1;
    broken[f] = total;
    hitAt[f] = lastHit;
  }
  return { bx, by, px, genOf, gens, genStart, broken, hitAt };
}

function brickSprite(color: string) {
  return surface(BW, BH, (ctx) => {
    rect(ctx, 0, 0, BW - 1, BH - 1, color);
    rect(ctx, 0, 0, BW - 1, 1, mix(color, "#ffffff", 0.55));
    rect(ctx, 1, 1, BW - 3, 1, mix(color, "#ffffff", 0.22));
    rect(ctx, 0, BH - 2, BW - 1, 1, mix(color, "#000000", 0.45));
    rect(ctx, BW - 2, 0, 1, BH - 1, mix(color, "#000000", 0.3));
    rect(ctx, 1, 0, 2, 1, "#ffffff");
  });
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const bg = surface(PW, PH, (ctx) => {
      rect(ctx, 0, 0, PW, PH, BG0);
      const g = ctx.createLinearGradient(0, FY0, 0, PH);
      g.addColorStop(0, "#2a1a52");
      g.addColorStop(0.55, "#211543");
      g.addColorStop(1, "#160e2e");
      ctx.fillStyle = g;
      ctx.fillRect(FX0, FY0, FX1 - FX0, PH - FY0);
      const beams: [number, string][] = [
        [20, "#ff3d7f"],
        [58, "#ffd23f"],
        [92, "#3dd6ff"],
        [128, "#8a5cff"],
      ];
      ctx.save();
      ctx.beginPath();
      ctx.rect(FX0, FY0, FX1 - FX0, PH - FY0);
      ctx.clip();
      beams.forEach(([bx0, c], i) => {
        ctx.save();
        ctx.translate(bx0, FY0);
        ctx.rotate(0.38 - i * 0.05);
        const lg = ctx.createLinearGradient(-9, 0, 9, 0);
        lg.addColorStop(0, rgba(c, 0));
        lg.addColorStop(0.5, rgba(c, 0.12));
        lg.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = lg;
        ctx.fillRect(-9, -10, 18, 140);
        ctx.restore();
      });
      ctx.restore();
      for (let y = FY0 + 3; y < PH; y += 8) {
        for (let x = FX0 + ((y >> 3) % 2 ? 4 : 0); x < FX1; x += 8) rect(ctx, x, y, 1, 1, "rgba(138,92,255,0.18)");
      }
      // Chrome frame.
      const pipe = (x0: number) => {
        const pg = ctx.createLinearGradient(x0, 0, x0 + 3, 0);
        pg.addColorStop(0, "#3a3f55");
        pg.addColorStop(0.4, "#e6ebf7");
        pg.addColorStop(1, "#4a5068");
        ctx.fillStyle = pg;
        ctx.fillRect(x0, FY0 - 3, 3, PH - FY0 + 3);
      };
      pipe(FX0 - 3);
      pipe(FX1);
      const tg = ctx.createLinearGradient(0, FY0 - 3, 0, FY0);
      tg.addColorStop(0, "#4a5068");
      tg.addColorStop(0.45, "#e6ebf7");
      tg.addColorStop(1, "#3a3f55");
      ctx.fillStyle = tg;
      ctx.fillRect(FX0 - 3, FY0 - 3, FX1 - FX0 + 6, 3);
      for (const jx of [FX0 - 4, FX1 - 1]) {
        rect(ctx, jx, FY0 - 4, 5, 5, ORANGE);
        rect(ctx, jx + 1, FY0 - 3, 2, 1, "#ffc09a");
        for (let jy = 30; jy < PH; jy += 22) {
          rect(ctx, jx, jy, 5, 3, ORANGE);
          rect(ctx, jx, jy, 5, 1, "#ffc09a");
        }
      }
    });
    const sprites = ROW_COLORS.map(brickSprite);
    const halo = surface(24, 24, (ctx) => {
      const g = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
      g.addColorStop(0, "rgba(207,232,255,0.6)");
      g.addColorStop(0.4, "rgba(207,232,255,0.22)");
      g.addColorStop(1, "rgba(207,232,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 24, 24);
    });
    const padGlow = surface(48, 20, (ctx) => {
      const g = ctx.createRadialGradient(24, 10, 0, 24, 10, 22);
      g.addColorStop(0, rgba(ORANGE, 0.35));
      g.addColorStop(1, rgba(ORANGE, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 48, 20);
    });
    return { ...sim, bg, sprites, halo, padGlow };
  },

  draw(ctx, t, s) {
    const f = Math.floor(Math.max(0, t) * FPS) % N;
    ctx.drawImage(s.bg, 0, 0);
    const gen = s.genOf[f];
    const breaks = s.gens[gen];
    const since = f - s.genStart[gen];

    // Bricks (with a drop-in when a fresh wall arrives).
    for (let i = 0; i < COLS * ROWS; i++) {
      const row = (i / COLS) | 0;
      const q = i % COLS;
      const x = FX0 + q * BW;
      let y = GY + row * BH;
      if (gen > 0 && since < 60) {
        const k = clamp((since - (ROWS - 1 - row) * 6) / 14, 0, 1);
        if (k <= 0) continue;
        y -= Math.round((1 - k) * (1 - k) * 12);
      }
      const fb = breaks[i];
      if (fb > f) {
        ctx.drawImage(s.sprites[row], x, y);
        continue;
      }
      const d = f - fb;
      const col = ROW_COLORS[row];
      if (d < 7) rect(ctx, x - (d >> 1), y, BW - 1 + d, BH - 1, d < 3 ? "#ffffff" : rgba(col, 1 - d / 7));
      if (d < 40) {
        const tt = d / FPS;
        for (let k = 0; k < 7; k++) {
          const a = ((i * 37 + k * 53) % 100) / 100;
          const vx = (a - 0.5) * 90;
          const vy = -20 - ((k * 29 + i * 11) % 40);
          const sx = x + BW / 2 + vx * tt;
          const sy = y + 2 + vy * tt + 0.5 * 240 * tt * tt;
          if (sy < PH) rect(ctx, sx, sy, k % 3 === 0 ? 2 : 1, k % 3 === 0 ? 2 : 1, k % 2 ? col : mix(col, "#ffffff", 0.5));
        }
      }
    }

    // Paddle.
    const pxx = Math.round(s.px[f]);
    const sinceHit = f - s.hitAt[f];
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.padGlow, pxx + PADW / 2 - 24, PY + 1 - 10);
    ctx.globalCompositeOperation = "source-over";
    rect(ctx, pxx + 3, PY, PADW - 6, 1, "#ffffff");
    rect(ctx, pxx + 3, PY + 1, PADW - 6, 1, "#b8c1d6");
    rect(ctx, pxx + 3, PY + 2, PADW - 6, 1, "#6c7590");
    rect(ctx, pxx, PY, 3, 3, ORANGE);
    rect(ctx, pxx + PADW - 3, PY, 3, 3, ORANGE);
    rect(ctx, pxx, PY, 3, 1, "#ffc09a");
    rect(ctx, pxx + PADW - 3, PY, 3, 1, "#ffc09a");
    rect(ctx, pxx + PADW / 2 - 1, PY + 1, 2, 1, "#3dd6ff");
    if (sinceHit >= 0 && sinceHit < 6) rect(ctx, pxx, PY, PADW, PADH, rgba("#ffffff", 0.7 * (1 - sinceHit / 6)));

    // Ball with spark trail.
    for (let k = 6; k >= 1; k--) {
      const j = f - k * 2;
      if (j < 0) continue;
      const a = (1 - k / 7) * 0.8;
      rect(ctx, s.bx[j] + 1, s.by[j] + 1, 1, 1, rgba(k < 3 ? "#ffffff" : k % 2 ? ORANGE : "#ffd23f", a));
    }
    const bxx = Math.round(s.bx[f]);
    const byy = Math.round(s.by[f]);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.halo, bxx + 1.5 - 12, byy + 1.5 - 12);
    ctx.globalCompositeOperation = "source-over";
    rect(ctx, bxx, byy, 3, 3, "#c9d2e8");
    rect(ctx, bxx, byy, 2, 2, "#ffffff");
    rect(ctx, bxx + 2, byy + 2, 1, 1, "#7a84a0");
    if (sinceHit >= 0 && sinceHit < 10) glow(ctx, bxx + 1, PY, 10, ORANGE, 0.3 * (1 - sinceHit / 10));

    // HUD.
    rect(ctx, 0, 0, PW, 6, "rgba(11,7,22,0.9)");
    text(ctx, "SCORE " + pad(s.broken[f] * 70 + 1200, 6), 4, 1, "#ffe3cf");
    text(ctx, "LV 3", PW / 2, 1, ORANGE, 1, "center");
    for (let i = 0; i < 3; i++) {
      const lx = PW - 10 - i * 8;
      rect(ctx, lx, 2, 6, 3, "#d8deeb");
      rect(ctx, lx, 2, 1, 3, ORANGE);
      rect(ctx, lx + 5, 2, 1, 3, ORANGE);
    }
  },
});
