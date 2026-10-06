import { PH, PW, rect, rgba, scene, surface, type Rng } from "../engine.ts";

// Attract mode: two CPU paddles play a real match during setup (60 Hz);
// draw() replays the recording, so every frame is a pure function of t.

const TOP = 5; // inner court bounds
const BOT = 86;
const PADW = 3;
const PADH = 16;
const LX = 5;
const RX = PW - 5 - PADW;
const B = 4; // ball size
const FPS = 60;
const N = FPS * 72; // 72 s loop
const MID = (TOP + BOT) / 2;

const NIGHT = "#040b1e";
const LINE = "#1f3f8a";
const CYAN = "#4fe3ff";
const MAG = "#ff4fd8";
const WHITE = "#f5f7ff";

const SEGS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}

function fold(y: number) {
  const span = BOT - B - TOP;
  let v = (y - TOP) % (2 * span);
  if (v < 0) v += 2 * span;
  if (v > span) v = 2 * span - v;
  return TOP + v;
}

function simulate(r: Rng) {
  const bx = new Float32Array(N);
  const by = new Float32Array(N);
  const ly = new Float32Array(N);
  const ry = new Float32Array(N);
  const who = new Uint8Array(N); // last hitter: 0 none, 1 left, 2 right
  const live = new Uint8Array(N);
  const sL = new Uint8Array(N);
  const sR = new Uint8Array(N);
  const hitAt = new Int32Array(N).fill(-9999); // frame of the latest paddle hit
  const hitX = new Float32Array(N);
  const hitY = new Float32Array(N);
  const ptAt = new Int32Array(N).fill(-9999); // frame of the latest point
  const ptSide = new Uint8Array(N);

  const dt = 1 / FPS;
  let x = PW / 2 - B / 2;
  let y = MID - B / 2;
  let vx = 0;
  let vy = 0;
  let speed = 0;
  let pl = { y: MID - PADH / 2, v: 0, err: 0, aim: 0, react: 0 };
  let pr = { y: MID - PADH / 2, v: 0, err: 0, aim: 0, react: 0 };
  let scoreL = 0;
  let scoreR = 0;
  let last = 0;
  let phase = 0; // 0 serve, 1 live, 2 point
  let phaseT = 0.5;
  let serveDir = 1;
  let lastHit = -9999;
  let lhx = 0;
  let lhy = 0;
  let lastPt = -9999;
  let lastSide = 0;
  let resetAfter = false;

  const plan = (p: typeof pl) => {
    const miss = r() < 0.2;
    p.err = miss ? (r() < 0.5 ? -1 : 1) * (11 + r() * 5) : (r() * 2 - 1) * 4;
    p.react = 0.08 + r() * 0.1;
    p.aim = (r() * 2 - 1) * 0.8;
  };

  const ai = (p: typeof pl, right: boolean) => {
    const toward = phase === 1 && (right ? vx > 0 : vx < 0);
    let target: number;
    let maxV = 40;
    if (toward && p.react > 0) p.react -= dt;
    if (toward && p.react <= 0) {
      const face = right ? RX - B : LX + PADW;
      const t = Math.max(0, (right ? face - x : x - face) / Math.abs(vx));
      target = fold(y + vy * t) + B / 2 - PADH / 2 - p.aim * (PADH / 2) + p.err;
      maxV = 150;
    } else {
      target = toward ? p.y : MID - PADH / 2;
    }
    target = clamp(target, TOP, BOT - PADH);
    const want = clamp((target - p.y) * 10, -maxV, maxV);
    p.v += clamp(want - p.v, -1200 * dt, 1200 * dt);
    p.y += p.v * dt;
    if (p.y < TOP) (p.y = TOP), (p.v = 0);
    if (p.y > BOT - PADH) (p.y = BOT - PADH), (p.v = 0);
  };

  const hit = (p: typeof pl, dir: number, f: number) => {
    const off = clamp((y + B / 2 - (p.y + PADH / 2)) / (PADH / 2 + 1), -1, 1);
    speed = Math.min(220, speed * 1.07 + 3);
    const ang = off * 0.95;
    vx = Math.cos(ang) * speed * dir;
    vy = Math.sin(ang) * speed;
    if (Math.abs(vx) < speed * 0.55) {
      vx = dir * speed * 0.55;
      vy = (vy < 0 ? -1 : 1) * Math.sqrt(speed * speed - vx * vx);
    }
    x = dir > 0 ? LX + PADW : RX - B;
    last = dir > 0 ? 1 : 2;
    lastHit = f;
    lhx = dir > 0 ? LX + PADW : RX;
    lhy = y + B / 2;
    plan(dir > 0 ? pr : pl);
  };

  for (let f = 0; f < N; f++) {
    ai(pl, false);
    ai(pr, true);
    if (phase === 0) {
      phaseT -= dt;
      if (phaseT <= 0) {
        speed = 78;
        const a = (r() - 0.5) * 0.9;
        vx = Math.cos(a) * speed * serveDir;
        vy = Math.sin(a) * speed;
        phase = 1;
        plan(serveDir > 0 ? pr : pl);
      }
    } else if (phase === 1) {
      const n = Math.max(1, Math.ceil((speed * dt) / 1));
      for (let i = 0; i < n && phase === 1; i++) {
        x += (vx * dt) / n;
        y += (vy * dt) / n;
        if (y < TOP) (y = 2 * TOP - y), (vy = Math.abs(vy));
        else if (y + B > BOT) (y = 2 * (BOT - B) - y), (vy = -Math.abs(vy));
        if (vx < 0 && x <= LX + PADW && x >= LX - B + 1 && y + B > pl.y && y < pl.y + PADH) hit(pl, 1, f);
        else if (vx > 0 && x + B >= RX && x + B <= RX + PADW + B - 1 && y + B > pr.y && y < pr.y + PADH) hit(pr, -1, f);
        if (x < -B - 3 || x > PW + 3) {
          const leftScored = x > PW;
          if (leftScored) scoreL++;
          else scoreR++;
          lastPt = f;
          lastSide = leftScored ? 1 : 2;
          serveDir = leftScored ? 1 : -1;
          phase = 2;
          phaseT = 0.9;
          resetAfter = scoreL >= 7 || scoreR >= 7;
        }
      }
    } else {
      phaseT -= dt;
      if (phaseT <= 0) {
        if (resetAfter) (scoreL = 0), (scoreR = 0), (resetAfter = false);
        phase = 0;
        phaseT = 0.6;
        x = PW / 2 - B / 2;
        y = MID - B / 2;
        vx = vy = 0;
        last = 0;
      }
    }
    bx[f] = x;
    by[f] = y;
    ly[f] = pl.y;
    ry[f] = pr.y;
    who[f] = last;
    live[f] = phase;
    sL[f] = scoreL;
    sR[f] = scoreR;
    hitAt[f] = lastHit;
    hitX[f] = lhx;
    hitY[f] = lhy;
    ptAt[f] = lastPt;
    ptSide[f] = lastSide;
  }
  return { bx, by, ly, ry, who, live, sL, sR, hitAt, hitX, hitY, ptAt, ptSide };
}

function glowSurface(color: string, r: number, a: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(0.45, rgba(color, a * 0.35));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function capsule(color: string, len: number, r: number, a: number) {
  return surface(r * 2, len + r * 2, (ctx) => {
    for (let y = 0; y < len + r * 2; y++) {
      for (let x = 0; x < r * 2; x++) {
        const dx = x + 0.5 - r;
        const sy = clamp(y + 0.5, r, r + len);
        const d = Math.hypot(dx, y + 0.5 - sy) / r;
        if (d >= 1) continue;
        ctx.fillStyle = rgba(color, a * (1 - d) * (1 - d));
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function digit(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, color: string, pop: number) {
  const w = 10;
  const h = 17;
  const t = 2;
  const mid = y + Math.floor((h - t) / 2);
  const lit = SEGS[n % 10];
  const rs: Record<string, number[]> = {
    a: [x + t, y, w - 2 * t, t],
    b: [x + w - t, y + t, t, mid - y - t],
    c: [x + w - t, mid + t, t, y + h - t - mid - t],
    d: [x + t, y + h - t, w - 2 * t, t],
    e: [x, mid + t, t, y + h - t - mid - t],
    f: [x, y + t, t, mid - y - t],
    g: [x + t, mid, w - 2 * t, t],
  };
  for (const k in rs) {
    const [rx, ry, rw, rh] = rs[k];
    const on = lit.includes(k);
    rect(ctx, rx, ry, rw, rh, on ? (pop > 0.5 ? WHITE : color) : "rgba(79,120,230,0.12)");
  }
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const bg = surface(PW, PH, (ctx) => {
      rect(ctx, 0, 0, PW, PH, NIGHT);
      const g = ctx.createLinearGradient(0, TOP, 0, BOT);
      g.addColorStop(0, "#0f2560");
      g.addColorStop(0.5, "#14306f");
      g.addColorStop(1, "#0d1f52");
      ctx.fillStyle = g;
      ctx.fillRect(0, TOP, PW, BOT - TOP);
      const lg = ctx.createLinearGradient(0, 0, 40, 0);
      lg.addColorStop(0, rgba(CYAN, 0.16));
      lg.addColorStop(1, rgba(CYAN, 0));
      ctx.fillStyle = lg;
      ctx.fillRect(0, TOP, 40, BOT - TOP);
      const rg = ctx.createLinearGradient(PW, 0, PW - 40, 0);
      rg.addColorStop(0, rgba(MAG, 0.16));
      rg.addColorStop(1, rgba(MAG, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(PW - 40, TOP, 40, BOT - TOP);
      for (let x = 0; x <= PW; x += 10) rect(ctx, x, TOP, 1, BOT - TOP, "rgba(95,140,255,0.09)");
      for (let y = TOP + 5; y < BOT; y += 10) rect(ctx, 0, y, PW, 1, "rgba(95,140,255,0.09)");
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        rect(ctx, Math.round(PW / 2 + Math.cos(a) * 13), Math.round(MID + Math.sin(a) * 13), 1, 1, "rgba(79,120,230,0.45)");
      }
      for (let y = TOP + 2; y < BOT - 1; y += 5) rect(ctx, PW / 2 - 1, y, 2, 3, LINE);
      rect(ctx, 0, TOP - 3, PW, 3, LINE);
      rect(ctx, 0, BOT, PW, 3, LINE);
      rect(ctx, 0, TOP - 1, PW, 1, rgba(CYAN, 0.6));
      rect(ctx, 0, BOT, PW, 1, rgba(CYAN, 0.6));
      rect(ctx, 0, TOP - 3, PW, 1, "rgba(245,247,255,0.3)");
      rect(ctx, 0, BOT + 2, PW, 1, "rgba(245,247,255,0.3)");
      const hl = ctx.createRadialGradient(PW / 2, MID, 0, PW / 2, MID, 70);
      hl.addColorStop(0, "rgba(60,110,230,0.28)");
      hl.addColorStop(1, "rgba(60,110,230,0)");
      ctx.fillStyle = hl;
      ctx.fillRect(0, TOP, PW, BOT - TOP);
      const v = ctx.createRadialGradient(PW / 2, MID, 30, PW / 2, MID, 110);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,10,0.4)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, PW, PH);
    });
    return {
      ...sim,
      bg,
      glowW: glowSurface("#dff6ff", 11, 0.7),
      glowC: glowSurface(CYAN, 12, 0.8),
      glowM: glowSurface(MAG, 12, 0.8),
      digC: glowSurface(CYAN, 16, 0.4),
      digM: glowSurface(MAG, 16, 0.4),
      capC: capsule(CYAN, PADH, 8, 0.7),
      capM: capsule(MAG, PADH, 8, 0.7),
    };
  },

  draw(ctx, t, s) {
    const f = Math.floor(Math.max(0, t) * FPS) % N;
    ctx.drawImage(s.bg, 0, 0);

    // Scores (pop white right after a point).
    const sincePt = f - s.ptAt[f];
    const popL = s.ptSide[f] === 1 && sincePt >= 0 && sincePt < 30 ? 1 : 0;
    const popR = s.ptSide[f] === 2 && sincePt >= 0 && sincePt < 30 ? 1 : 0;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.digC, 59 + 5 - 16, 9 + 8 - 16);
    ctx.drawImage(s.digM, 91 + 5 - 16, 9 + 8 - 16);
    ctx.globalCompositeOperation = "source-over";
    digit(ctx, s.sL[f], 59, 9, CYAN, popL);
    digit(ctx, s.sR[f], 91, 9, MAG, popR);

    // Ball + trail.
    const phase = s.live[f];
    const col = s.who[f] === 1 ? CYAN : s.who[f] === 2 ? MAG : WHITE;
    if (phase === 1) {
      for (let k = 7; k >= 1; k--) {
        const j = f - k * 2;
        if (j < 0 || s.live[j] !== 1) continue;
        const a = (1 - k / 8) * 0.7;
        const sz = k > 4 ? 2 : 3;
        rect(ctx, s.bx[j] + (B - sz) / 2, s.by[j] + (B - sz) / 2, sz, sz, rgba(col, a));
      }
    }
    if (phase === 1 || (phase === 0 && Math.floor(t * 8) % 2 === 0)) {
      const x = Math.round(s.bx[f]);
      const y = Math.round(s.by[f]);
      const gl = s.who[f] === 1 ? s.glowC : s.who[f] === 2 ? s.glowM : s.glowW;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(gl, x + 2 - gl.width / 2, y + 2 - gl.height / 2);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, x + 1, y, 2, 4, WHITE);
      rect(ctx, x, y + 1, 4, 2, WHITE);
    }

    // Hit sparks.
    const sinceHit = f - s.hitAt[f];
    if (sinceHit >= 0 && sinceHit < 16) {
      const hx = s.hitX[f];
      const hy = s.hitY[f];
      const dir = hx < PW / 2 ? 1 : -1;
      const c = dir > 0 ? CYAN : MAG;
      const k = sinceHit / 16;
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.4 + (dir > 0 ? 0 : Math.PI);
        const d = 2 + k * (10 + (i % 3) * 5);
        rect(ctx, hx + Math.cos(a) * d, hy + Math.sin(a) * d, 1, 1, rgba(i % 2 ? WHITE : c, 1 - k));
      }
    }

    // Paddles.
    const paddle = (x: number, y: number, c: string, cap: typeof s.capC, flash: boolean) => {
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(cap, x + PADW / 2 - cap.width / 2, Math.round(y) + PADH / 2 - cap.height / 2);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, x, y + 1, PADW, PADH - 2, c);
      rect(ctx, x + 1, y, 1, PADH, c);
      rect(ctx, x + 1, y + 2, 1, PADH - 4, flash ? "#ffffff" : mixWhite(c));
      if (flash) rect(ctx, x, y + 1, PADW, PADH - 2, "rgba(255,255,255,0.7)");
    };
    const flashL = sinceHit >= 0 && sinceHit < 5 && s.hitX[f] < PW / 2;
    const flashR = sinceHit >= 0 && sinceHit < 5 && s.hitX[f] > PW / 2;
    paddle(LX, s.ly[f], CYAN, s.capC, flashL);
    paddle(RX, s.ry[f], MAG, s.capM, flashR);

    // Goal flash.
    if (sincePt >= 0 && sincePt < 20) {
      ctx.fillStyle = rgba(s.ptSide[f] === 1 ? CYAN : MAG, 0.16 * (1 - sincePt / 20));
      ctx.fillRect(0, 0, PW, PH);
    }
  },
});

function mixWhite(c: string) {
  return c === CYAN ? "#c9f6ff" : "#ffd0f4";
}
