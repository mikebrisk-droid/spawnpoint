import { PH, PW, glow, line, mix, pad, px, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract mode: setup() runs the same table + physics as the real game
// (public/games/flipper-fever/table.js, 180×270 units) with an AI on the
// flippers, records it, and draw() replays the recording at 1/3 scale.

const DEEP = "#12051a";
const PLUM = "#3a0a4a";
const VIOLET = "#7a1a8a";
const PINK = "#ff3ea5";
const CYAN = "#43e8ff";
const YELLOW = "#ffe14d";

const K = 0.355; // game units → preview px
const OX = 48; // table left edge in the preview
const OY = -3; // table top (the dome is cropped a hair)
const FPS = 60;
const SECONDS = 48;
const FRAMES = FPS * SECONDS;
const WARM = FPS * 40; // simulated before recording; we pick a lively start in here
const SUB = 10;
const G = 470;
const R = 4;

const LANES = [72, 90, 108];
const BUMPERS = [
  { x: 68, y: 80, r: 9 },
  { x: 112, y: 80, r: 9 },
  { x: 90, y: 106, r: 9 },
];
const TARGET_X = [65, 75, 85, 95];
const TARGET_Y = 150;

interface Seg {
  x1: number; y1: number; dx: number; dy: number; l2: number; nx: number; ny: number;
  e: number; rad: number; kind: string; id: number; oneWay: boolean; on: boolean;
}
interface Flip { x: number; y: number; len: number; r0: number; r1: number; rest: number; up: number; ang: number; w: number }
interface Ball { x: number; y: number; vx: number; vy: number; alive: boolean }

const hit = { impact: 0, nx: 0, ny: 0, t: 0 };

function mkSeg(x1: number, y1: number, x2: number, y2: number, o: Partial<Seg> = {}): Seg {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.hypot(dx, dy) || 1;
  return {
    x1, y1, dx, dy, l2: dx * dx + dy * dy || 1, nx: -dy / l, ny: dx / l,
    e: o.e ?? 0.45, rad: o.rad ?? 0, kind: o.kind ?? "wall", id: o.id ?? -1, oneWay: !!o.oneWay, on: true,
  };
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}

const SLINGS = [
  { a: [31, 172], b: [31, 200], c: [45, 210] },
  { a: [135, 172], b: [135, 200], c: [121, 210] },
];

function buildTable() {
  const segs: Seg[] = [];
  const polys: { pts: number[]; color: string }[] = [];
  const poly = (pts: number[], o: Partial<Seg>, color: string) => {
    polys.push({ pts, color });
    for (let i = 0; i + 3 < pts.length; i += 2) segs.push(mkSeg(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], o));
  };
  poly([6, 274, 6, 166], { e: 0.5 }, CYAN);
  poly([6, 166, 12, 152, 6, 130], { e: 0.12 }, CYAN);
  poly([6, 130, 6, 92, ...arc(90, 92, 84, Math.PI, Math.PI * 2, 30), 174, 274], { e: 0.5 }, CYAN);
  poly([160, 274, 160, 166], { e: 0.45, rad: 1 }, CYAN);
  poly([160, 166, 154, 152, 160, 130], { e: 0.12, rad: 1 }, CYAN);
  poly([160, 130, 160, 112], { e: 0.45, rad: 1 }, CYAN);
  segs.push(mkSeg(174, 100, 160, 112, { oneWay: true, e: 0.3 }));
  for (const x of [63, 81, 99, 117]) poly([x, 26, x, 40], { rad: 1.3, e: 0.5 }, YELLOW);
  poly([16, 170, 16, 204, 55.1, 233.1], { rad: 1, e: 0.4 }, PINK);
  poly([149, 170, 149, 204, 110.8, 233.15], { rad: 1, e: 0.4 }, PINK);
  SLINGS.forEach((s, i) => {
    segs.push(mkSeg(s.a[0], s.a[1], s.b[0], s.b[1], { rad: 1.5, e: 0.5 }));
    segs.push(mkSeg(s.b[0], s.b[1], s.c[0], s.c[1], { rad: 1.5, e: 0.5 }));
    segs.push(mkSeg(s.c[0], s.c[1], s.a[0], s.a[1], { rad: 1.5, e: 0.55, kind: "sling", id: i }));
  });
  const targets = TARGET_X.map((x, i) => mkSeg(x, TARGET_Y, x + 8, TARGET_Y, { rad: 1.6, e: 0.3, kind: "target", id: i }));
  segs.push(...targets);
  const flips: Flip[] = [
    { x: 53, y: 236, len: 24, r0: 4.6, r1: 2.6, rest: 0.52, up: -0.45, ang: 0.52, w: 0 },
    { x: 113, y: 236, len: 24, r0: 4.6, r1: 2.6, rest: Math.PI - 0.52, up: Math.PI + 0.45, ang: Math.PI - 0.52, w: 0 },
  ];
  return { segs, polys, targets, flips };
}

function collideSeg(b: Ball, s: Seg): boolean {
  let t = ((b.x - s.x1) * s.dx + (b.y - s.y1) * s.dy) / s.l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = s.x1 + s.dx * t;
  const cy = s.y1 + s.dy * t;
  const ex = b.x - cx;
  const ey = b.y - cy;
  const rr = R + s.rad;
  const d2 = ex * ex + ey * ey;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2);
  const nx = d < 1e-6 ? s.nx : ex / d;
  const ny = d < 1e-6 ? s.ny : ey / d;
  const vn = b.vx * nx + b.vy * ny;
  if (s.oneWay && ((b.x - s.x1) * s.nx + (b.y - s.y1) * s.ny < 0 || vn > 0)) return false;
  b.x = cx + nx * rr;
  b.y = cy + ny * rr;
  hit.nx = nx;
  hit.ny = ny;
  hit.t = t;
  hit.impact = 0;
  if (vn < 0) {
    const e = -vn < 28 ? 0 : s.e;
    const tx = -ny;
    const ty = nx;
    let vt = b.vx * tx + b.vy * ty;
    if (-vn > 60) vt *= 0.97;
    b.vx = tx * vt - nx * vn * e;
    b.vy = ty * vt - ny * vn * e;
    hit.impact = -vn;
  }
  return true;
}

function collideFlip(b: Ball, f: Flip): boolean {
  const dx = Math.cos(f.ang) * f.len;
  const dy = Math.sin(f.ang) * f.len;
  let t = ((b.x - f.x) * dx + (b.y - f.y) * dy) / (f.len * f.len);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = f.x + dx * t;
  const cy = f.y + dy * t;
  const rf = f.r0 + (f.r1 - f.r0) * t;
  const ex = b.x - cx;
  const ey = b.y - cy;
  const rr = R + rf;
  const d2 = ex * ex + ey * ey;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2);
  const nx = d < 1e-6 ? 0 : ex / d;
  const ny = d < 1e-6 ? -1 : ey / d;
  b.x = cx + nx * rr;
  b.y = cy + ny * rr;
  const svx = -f.w * (cy + ny * rf - f.y);
  const svy = f.w * (cx + nx * rf - f.x);
  let rvx = b.vx - svx;
  let rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const e = -vn < 30 ? 0 : 0.32;
    rvx -= (1 + e) * vn * nx;
    rvy -= (1 + e) * vn * ny;
    b.vx = rvx + svx;
    b.vy = rvy + svy;
  }
  return true;
}

function simulate(r: Rng) {
  const T = buildTable();
  const N = WARM + FRAMES;
  const bx = new Float32Array(N);
  const by = new Float32Array(N);
  const fa = new Float32Array(N * 2);
  const plunge = new Float32Array(N);
  const bumpHit = new Int32Array(N * 3).fill(-999);
  const slingHit = new Int32Array(N * 2).fill(-999);
  const targetsUp = new Uint8Array(N);
  const lanes = new Uint8Array(N);
  const score = new Int32Array(N);
  const mult = new Uint8Array(N);
  const flash = new Int32Array(N).fill(-999);

  const lastBump = [-999, -999, -999];
  const lastSling = [-999, -999];
  const bumpCool = [0, 0, 0];
  const hold = [0, 0];
  const cool = [0, 0];
  let lit = 0;
  let pts = 0;
  let m = 1;
  let bankT = 0;
  let lastFlash = -999;
  let laneZone = -1;
  let ball: Ball = { x: 167, y: 249.5, vx: 0, vy: 0, alive: true };
  let wait = 0;
  let power = 0.8;
  let pull = 0;
  let still = 0;

  const serve = () => {
    ball = { x: 167, y: 249.5, vx: 0, vy: 0, alive: true };
    wait = 0;
    power = 0.45 + r() * 0.55;
  };
  const speed = (p: number) => (p < 0.35 ? 420 + (p / 0.35) * 72 : p < 0.65 ? 492 + ((p - 0.35) / 0.3) * 20 : 512 + ((p - 0.65) / 0.35) * 318);

  for (let f = 0; f < N; f++) {
    const dt = 1 / FPS;
    // AI flippers.
    for (let k = 0; k < 2; k++) {
      const fl = T.flips[k];
      const c = Math.cos(fl.rest);
      const s = Math.sin(fl.rest);
      const rx = ball.x - fl.x;
      const ry = ball.y - fl.y;
      const lx = rx * c + ry * s;
      const ly = -rx * s + ry * c;
      const up = k === 0 ? ly : -ly;
      const want = ball.alive && lx > fl.len * 0.25 && lx < fl.len + 4 && up > -16 && up < 2 && ball.vy > -30;
      if (hold[k] > 0) hold[k] -= dt;
      else if (cool[k] > 0) cool[k] -= dt;
      else if (want && r() < 0.8) {
        hold[k] = 0.2;
        cool[k] = 0.24;
      }
    }
    // Plunger.
    if (ball.alive && ball.x > 160 && ball.y > 240 && Math.abs(ball.vy) < 5) {
      wait += dt;
      pull = Math.min(power, wait / 0.8);
      if (wait > 1.1) {
        ball.vy = -speed(power);
        pull = 0;
      }
    } else pull = 0;

    for (let k = 0; k < 3; k++) if (bumpCool[k] > 0) bumpCool[k] -= dt;
    if (bankT > 0) {
      bankT -= dt;
      if (bankT <= 0) for (const tg of T.targets) tg.on = true;
    }

    const h = dt / SUB;
    for (let s = 0; s < SUB; s++) {
      for (let k = 0; k < 2; k++) {
        const fl = T.flips[k];
        const target = hold[k] > 0 ? fl.up : fl.rest;
        const prev = fl.ang;
        const sp = (hold[k] > 0 ? 25 : 13) * h;
        fl.ang = fl.ang < target ? Math.min(target, fl.ang + sp) : Math.max(target, fl.ang - sp);
        fl.w = (fl.ang - prev) / h;
      }
      if (!ball.alive) continue;
      const b = ball;
      b.vy += G * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      for (const sg of T.segs) {
        if (!sg.on || !collideSeg(b, sg)) continue;
        if (sg.kind === "sling" && hit.impact > 25 && hit.t > 0.08 && hit.t < 0.92) {
          b.vx += hit.nx * 240;
          b.vy += hit.ny * 240;
          lastSling[sg.id] = f;
          pts += 10 * m;
        } else if (sg.kind === "target" && hit.impact > 0) {
          sg.on = false;
          pts += 500 * m;
          if (T.targets.every((tg) => !tg.on)) {
            bankT = 1.4;
            pts += 5000 * m;
            lastFlash = f;
          }
        }
      }
      if (b.x > 158 && b.y > 245) {
        // plunger tip
        const py = 254 + pull * 12;
        if (b.y > py - R) {
          b.y = py - R;
          if (b.vy > 0) b.vy = 0;
        }
      }
      BUMPERS.forEach((bm, k) => {
        const ex = b.x - bm.x;
        const ey = b.y - bm.y;
        const rr = R + bm.r;
        const d2 = ex * ex + ey * ey;
        if (d2 >= rr * rr) return;
        const d = Math.sqrt(d2) || 1e-4;
        const nx = ex / d;
        const ny = ey / d;
        b.x = bm.x + nx * rr;
        b.y = bm.y + ny * rr;
        let vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.5 * vn * nx;
          b.vy -= 1.5 * vn * ny;
        }
        if (bumpCool[k] <= 0) {
          vn = b.vx * nx + b.vy * ny;
          if (vn < 320) {
            b.vx += nx * (320 - vn);
            b.vy += ny * (320 - vn);
          }
          bumpCool[k] = 0.06;
          lastBump[k] = f;
          pts += 100 * m;
        }
      });
      for (const fl of T.flips) if (b.y > fl.y - 30) collideFlip(b, fl);
      // Top lanes.
      let z = -1;
      if (b.y > 26 && b.y < 42) for (let i = 0; i < 3; i++) if (Math.abs(b.x - LANES[i]) < 7) z = i;
      if (z !== laneZone) {
        if (z >= 0 && b.vy > -20) {
          lit |= 1 << z;
          pts += 1000 * m;
          if (lit === 7) {
            lit = 0;
            m = Math.min(5, m + 1);
            lastFlash = f;
          }
        }
        laneZone = z;
      }
      const v2 = b.vx * b.vx + b.vy * b.vy;
      if (v2 > 1050 * 1050) {
        const q = 1050 / Math.sqrt(v2);
        b.vx *= q;
        b.vy *= q;
      }
    }
    if (ball.alive && Math.hypot(ball.vx, ball.vy) < 6 && !(ball.x > 160)) {
      still += dt;
      if (still > 2) {
        ball.vy = -260;
        ball.vx = (r() - 0.5) * 200;
        still = 0;
      }
    } else still = 0;
    if (ball.alive && ball.y > 278) {
      ball.alive = false;
      wait = 0;
    }
    if (!ball.alive) {
      wait += dt;
      if (wait > 0.8) {
        serve();
        m = 1;
      }
    }

    bx[f] = ball.alive ? ball.x : -100;
    by[f] = ball.y;
    fa[f * 2] = T.flips[0].ang;
    fa[f * 2 + 1] = T.flips[1].ang;
    plunge[f] = pull;
    for (let k = 0; k < 3; k++) bumpHit[f * 3 + k] = lastBump[k];
    for (let k = 0; k < 2; k++) slingHit[f * 2 + k] = lastSling[k];
    let up = 0;
    T.targets.forEach((tg, i) => {
      if (tg.on) up |= 1 << i;
    });
    targetsUp[f] = up;
    lanes[f] = lit;
    score[f] = pts;
    mult[f] = m;
    flash[f] = lastFlash;
  }
  // Choose a start where the ball is busy in the bumpers around t≈1.3 s
  // (the wall's still frame) and in play at t=0.
  let best = 0;
  let bestScore = -1e9;
  for (let o = FPS * 8; o < WARM; o += 7) {
    const a = o + Math.round(1.3 * FPS);
    let sc = 0;
    if (bx[o] < -50 || bx[o] > 158) sc -= 50;
    if (bx[a] < -50 || bx[a] > 158) sc -= 50;
    sc -= Math.abs(by[a] - 95) * 0.3;
    for (let k = 0; k < 3; k++) {
      const since = a - bumpHit[a * 3 + k];
      if (since >= 0 && since < 12) sc += 30;
    }
    if (by[o] > 200) sc -= 20;
    if (sc > bestScore) {
      bestScore = sc;
      best = o;
    }
  }
  const cut = <T extends Float32Array | Int32Array | Uint8Array>(arr: T, per = 1): T => arr.slice(best * per, (best + FRAMES) * per) as T;
  const rebase = (arr: Int32Array, per: number) => {
    const out = cut(arr, per);
    for (let i = 0; i < out.length; i++) out[i] -= best;
    return out;
  };
  return {
    bx: cut(bx), by: cut(by), fa: cut(fa, 2), plunge: cut(plunge), bumpHit: rebase(bumpHit, 3), slingHit: rebase(slingHit, 2),
    targetsUp: cut(targetsUp), lanes: cut(lanes), score: cut(score), mult: cut(mult), flash: rebase(flash, 1), polys: T.polys,
  };
}

const tX = (x: number) => OX + x * K;
const tY = (y: number) => OY + y * K;

function stroke(ctx: Ctx, pts: number[], color: string, width: number, alpha = 1) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(tX(pts[0]), tY(pts[1]));
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(tX(pts[i]), tY(pts[i + 1]));
  ctx.stroke();
}

function panel(ctx: Ctx, x: number, w: number, edge: "l" | "r") {
  for (let y = 0; y < PH; y++) rect(ctx, x, y, w, 1, mix("#2c0a3a", DEEP, y / PH));
  for (let k = -PH; k < w; k += 5) line(ctx, x + k, 0, x + k + PH, PH, rgba(VIOLET, 0.16));
  rect(ctx, edge === "r" ? x + w - 1 : x, 0, 1, PH, rgba(edge === "r" ? PINK : CYAN, 0.75));
}

function glowSprite(c: string, r: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(c, 0.8));
    g.addColorStop(0.4, rgba(c, 0.3));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function bumperSprite(c: string, lit: boolean) {
  return surface(11, 11, (ctx) => {
    ctx.fillStyle = lit ? "#ffffff" : c;
    ctx.beginPath();
    ctx.arc(5.5, 5.5, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = lit ? c : mix(c, "#ffffff", 0.55);
    ctx.beginPath();
    ctx.arc(5.5, 5.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(4, 3, 2, 2);
  });
}

type Img = ReturnType<typeof surface>;
function blitGlow(ctx: Ctx, img: Img, x: number, y: number, r: number, a: number) {
  if (a <= 0.01) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const base = surface(PW, PH, (ctx) => {
      ctx.fillStyle = DEEP;
      ctx.fillRect(0, 0, PW, PH);
      panel(ctx, 0, 47, "r");
      panel(ctx, 113, 47, "l");
      rect(ctx, 47, 0, 66, PH, "#0b0210");
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(tX(6), PH);
      ctx.lineTo(tX(6), tY(92));
      ctx.arc(tX(90), tY(92), 84 * K, Math.PI, Math.PI * 2);
      ctx.lineTo(tX(174), PH);
      ctx.closePath();
      ctx.clip();
      for (let y = 0; y < PH; y++) rect(ctx, 47, y, 66, 1, mix("#5c1272", "#1a0524", Math.min(1, y / 84)));
      const cx = tX(90);
      const cy = tY(96);
      for (let i = 0; i < 24; i++) {
        const a0 = (i / 24) * Math.PI * 2;
        const a1 = ((i + 0.5) / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * 120, cy + Math.sin(a0) * 120);
        ctx.lineTo(cx + Math.cos(a1) * 120, cy + Math.sin(a1) * 120);
        ctx.closePath();
        ctx.fillStyle = i % 2 ? "rgba(67,232,255,0.05)" : "rgba(255,62,165,0.09)";
        ctx.fill();
      }
      glow(ctx, cx, tY(92), 28, PINK, 0.35);
      for (let y = 2; y < PH; y += 4) for (let x = 49; x < 112; x += 4) px(ctx, x, y, rgba(VIOLET, 0.35));
      rect(ctx, tX(160), tY(100), 14 * K, PH, "rgba(5,1,10,0.55)");
      ctx.restore();
      // Neon walls.
      for (const p of sim.polys) stroke(ctx, p.pts, p.color, 2.4, 0.22);
      for (const p of sim.polys) stroke(ctx, p.pts, p.color, 1, 1);
      for (const sl of SLINGS) {
        ctx.fillStyle = "#5a1470";
        ctx.beginPath();
        ctx.moveTo(tX(sl.a[0]), tY(sl.a[1]));
        ctx.lineTo(tX(sl.b[0]), tY(sl.b[1]));
        ctx.lineTo(tX(sl.c[0]), tY(sl.c[1]));
        ctx.closePath();
        ctx.fill();
        stroke(ctx, [sl.a[0], sl.a[1], sl.b[0], sl.b[1], sl.c[0], sl.c[1], sl.a[0], sl.a[1]], PINK, 1);
      }
      ctx.fillStyle = "#06010a";
      ctx.beginPath();
      ctx.arc(tX(24), tY(124), 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(YELLOW, 0.7);
      ctx.lineWidth = 0.7;
      ctx.stroke();
      // Multiplier inserts (unlit) and the FEVER lettering.
      for (let i = 0; i < 4; i++) rect(ctx, tX([60, 75, 91, 106][i]) - 2, tY([191, 186, 186, 191][i]) - 1, 4, 3, "#2a0a33");
      // Left panel: logo + labels.
      text(ctx, "FLIPPER", 23, 4, CYAN, 1, "center", "#0d3a44");
      text(ctx, "FEVER", 23, 11, "#ffd2ea", 2, "center", PINK);
      rect(ctx, 5, 23, 36, 1, rgba(PINK, 0.6));
      text(ctx, "FEVER", 4, 52, rgba(PINK, 0.85));
      // Right panel labels.
      text(ctx, "HI", 117, 34, rgba(CYAN, 0.9));
      text(ctx, "48250", 156, 34, "#ffffff", 1, "right");
      text(ctx, "SKILL", 117, 45, rgba(YELLOW, 0.75));
    });
    const ball = sprite(["..aa..", ".abbc.", "abbbcd", "abbccd", ".bccd.", "..dd.."], { a: "#ffffff", b: "#e1e4f2", c: "#9195b0", d: "#3e3556" });
    const dmdMesh = surface(42, 20, (ctx) => {
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      for (let y = 1; y < 20; y += 2) ctx.fillRect(0, y, 42, 1);
    });
    const glows = { pink: glowSprite(PINK, 16), cyan: glowSprite(CYAN, 16), yellow: glowSprite(YELLOW, 16), white: glowSprite("#ffffff", 16) };
    const bump = {
      pink: bumperSprite(PINK, false), pinkLit: bumperSprite(PINK, true),
      cyan: bumperSprite(CYAN, false), cyanLit: bumperSprite(CYAN, true),
    };
    const star = sprite(
      [
        "......a......",
        ".....aba.....",
        ".....aba.....",
        "aaaaabbbaaaaa",
        ".abbbbbbbbba.",
        "..abbbbbbba..",
        "...abbbbba...",
        "..abbbabbba..",
        "..abba.abba..",
        ".aba.....aba.",
        ".a.........a.",
      ],
      { a: PINK, b: "#ffd2ea" },
    );
    const state = { ...sim, base, ball, dmdMesh, glows, bump, star };
    // Warm the paint path once so the first visible frame is as cheap as the rest.
    const warm = surface(PW, PH);
    paint(warm.getContext("2d") as Ctx, 0, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = ReturnType<typeof simulate> & {
  base: Img;
  ball: Img;
  dmdMesh: Img;
  glows: { pink: Img; cyan: Img; yellow: Img; white: Img };
  bump: { pink: Img; pinkLit: Img; cyan: Img; cyanLit: Img };
  star: Img;
};

function paint(ctx: Ctx, t: number, s: State) {
  {
    const f = Math.floor(t * FPS) % FRAMES;
    const G2 = s.glows;
    ctx.drawImage(s.base, 0, 0);

    // Lane lamps.
    const lanes = s.lanes[f];
    for (let i = 0; i < 3; i++) {
      const x = Math.round(tX(LANES[i]));
      const y = Math.round(tY(33));
      const on = (lanes >> i) & 1;
      if (on) blitGlow(ctx, G2.cyan, x, y, 6, 0.9);
      rect(ctx, x - 1, y - 1, 2, 2, on ? "#d8fdff" : "#2c0a36");
    }
    // Drop targets.
    const up = s.targetsUp[f];
    for (let i = 0; i < 4; i++) {
      const x = Math.round(tX(TARGET_X[i]));
      const y = Math.round(tY(TARGET_Y));
      if ((up >> i) & 1) {
        rect(ctx, x, y - 1, 3, 2, YELLOW);
        px(ctx, x, y - 1, "#fffbe0");
      } else rect(ctx, x, y, 3, 1, "#0a0210");
    }
    blitGlow(ctx, G2.yellow, tX(84), tY(TARGET_Y), 10, 0.35);
    // Multiplier inserts.
    const m = s.mult[f];
    for (let i = 1; i < m && i < 5; i++) {
      const x = tX([60, 75, 91, 106][i - 1]);
      const y = tY([191, 186, 186, 191][i - 1]);
      rect(ctx, x - 2, y - 1, 4, 3, YELLOW);
      blitGlow(ctx, G2.yellow, x, y, 5, 0.6);
    }

    // Bumpers.
    for (let k = 0; k < 3; k++) {
      const bm = BUMPERS[k];
      const since = f - s.bumpHit[f * 3 + k];
      const fl = since >= 0 && since < 10 ? 1 - since / 10 : 0;
      const x = tX(bm.x);
      const y = tY(bm.y);
      const cyan = k === 2;
      blitGlow(ctx, cyan ? G2.cyan : G2.pink, x, y, 10 + fl * 6, 0.5 + fl * 0.5);
      ctx.drawImage(fl > 0.35 ? (cyan ? s.bump.cyanLit : s.bump.pinkLit) : cyan ? s.bump.cyan : s.bump.pink, Math.round(x - 5.5), Math.round(y - 5.5));
      if (fl > 0) {
        ctx.strokeStyle = rgba(cyan ? CYAN : PINK, fl);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(x, y, 5 + (1 - fl) * 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Sling flashes.
    for (let k = 0; k < 2; k++) {
      const since = f - s.slingHit[f * 2 + k];
      if (since >= 0 && since < 8) {
        const sl = SLINGS[k];
        blitGlow(ctx, G2.pink, tX((sl.a[0] + sl.c[0]) / 2), tY((sl.a[1] + sl.c[1]) / 2), 9, 1 - since / 8);
      }
    }

    // Plunger.
    const py = Math.round(tY(254 + s.plunge[f] * 12));
    rect(ctx, Math.round(tX(163)), py, 3, 1, PINK);
    rect(ctx, Math.round(tX(167)), py + 1, 1, PH - py, "#9aa0b8");

    // Ball with a short trail.
    const bx = s.bx[f];
    if (bx > -50) {
      const X = tX(bx);
      const Y = tY(s.by[f]);
      for (let k = 5; k >= 1; k--) {
        const pf = f - k * 2;
        if (pf < 0 || s.bx[pf] < -50) continue;
        const dx = s.bx[pf] - bx;
        const dy = s.by[pf] - s.by[f];
        const d2 = dx * dx + dy * dy;
        if (d2 > 50 * 50 || d2 < 16) continue;
        px(ctx, tX(s.bx[pf]), tY(s.by[pf]), rgba(CYAN, 0.6 - k * 0.09));
      }
      blitGlow(ctx, G2.white, X, Y, 8, 0.45);
      ctx.drawImage(s.ball, Math.round(X - 3), Math.round(Y - 3));
    }

    // Flippers.
    ctx.lineCap = "round";
    for (let k = 0; k < 2; k++) {
      const a = s.fa[f * 2 + k];
      const x0 = tX(k ? 113 : 53);
      const y0 = tY(236);
      const x1 = x0 + Math.cos(a) * 24 * K;
      const y1 = y0 + Math.sin(a) * 24 * K;
      ctx.strokeStyle = PINK;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = "#fff4fb";
      ctx.lineWidth = 2.1;
      ctx.stroke();
    }

    // Left panel: balls, multiplier lamps, fever meter.
    for (let i = 0; i < 3; i++) ctx.drawImage(s.ball, 9 + i * 10, 28);
    for (let i = 0; i < 5; i++) {
      const on = m >= i + 1;
      rect(ctx, 4 + i * 8, 39, 7, 7, on ? YELLOW : "#2a0a33");
      text(ctx, String(i + 1), 6 + i * 8, 40, on ? PLUM : rgba(YELLOW, 0.45));
    }
    const fever = Math.min(10, Math.floor((s.score[f] % 30000) / 3000) + 2);
    for (let i = 0; i < 10; i++) rect(ctx, 4 + i * 4, 59, 3, 5, i < fever ? (i < 4 ? CYAN : i < 8 ? PINK : YELLOW) : "#2a0a33");
    const chase = Math.floor(t * 10);
    for (let i = 0; i < 11; i++) {
      const on = (i + chase) % 4 === 0;
      rect(ctx, 3 + i * 4, 82, 2, 2, on ? (i % 2 ? YELLOW : PINK) : "#3a0f44");
      rect(ctx, 116 + i * 4, 82, 2, 2, on ? (i % 2 ? CYAN : PINK) : "#3a0f44");
    }

    // Right panel: dot-matrix score display.
    rect(ctx, 115, 4, 44, 24, "#050103");
    rect(ctx, 116, 5, 42, 22, "#2b0c16");
    const flashAge = f - s.flash[f];
    const dmd = "#ffc93c";
    if (flashAge >= 0 && flashAge < 70) {
      if (Math.floor(flashAge / 6) % 2 === 0) {
        text(ctx, "JACKPOT", 137, 8, dmd, 1, "center");
        text(ctx, "5000", 137, 15, dmd, 2, "center");
      }
    } else {
      text(ctx, "BALL 1", 118, 7, rgba(dmd, 0.85));
      text(ctx, m + "x", 156, 7, rgba(dmd, 0.85), 1, "right");
      text(ctx, pad(s.score[f] + 12340, 6), 137, 16, dmd, 1, "center");
    }
    ctx.drawImage(s.dmdMesh, 116, 6);
    blitGlow(ctx, G2.yellow, 137, 16, 22, 0.22);
    // Launch meter.
    for (let i = 0; i < 9; i++) rect(ctx, 117 + i * 4, 52, 3, 4, i * 0.11 < s.plunge[f] ? (i > 3 && i < 7 ? YELLOW : CYAN) : i > 3 && i < 7 ? "#4a3a10" : "#2a0a33");
    // Pulsing neon star sign.
    const pulse = 0.55 + 0.45 * Math.sin(t * 4);
    blitGlow(ctx, G2.pink, 137, 69, 14, 0.35 + pulse * 0.35);
    ctx.drawImage(s.star, 130, 62);
  }
}
