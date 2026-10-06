import { PH, PW, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Synthwave rooftop run. Everything scrolls at loop-safe speeds over an
// 8-second cycle: the rooftop course repeats every LOOP * SPEED pixels and the
// runner's jumps/slides over it are simulated once in setup (two laps, the
// second one is recorded so the loop is seamless).

const LOOP = 8;
const SPEED = 120;
const COURSE = LOOP * SPEED; // 960 px
const FPS = 60;
const NF = LOOP * FPS;
const HZ = 50; // horizon
const RX = 40; // runner screen x
const GRAV = 780;
const JUMP = 210;
const C = {
  ink: "#0a0420",
  plum: "#2a0b52",
  violet: "#7a2cff",
  pink: "#ff4fd8",
  cyan: "#4ff0ff",
  gold: "#ffe066",
  roof: "#120630",
  roofL: "#1c0a44",
};

interface Bld {
  x: number;
  w: number;
  y: number;
  c: number;
}
interface Ob {
  x: number;
  kind: number; // 0 barrier (jump), 1 beam (slide)
}

const BLDS: Bld[] = [
  { x: 0, w: 210, y: 70, c: 0 },
  { x: 236, w: 150, y: 62, c: 1 },
  { x: 414, w: 190, y: 72, c: 2 },
  { x: 632, w: 120, y: 64, c: 0 },
  { x: 780, w: 156, y: 68, c: 1 },
];
const OBS: Ob[] = [
  { x: 120, kind: 0 },
  { x: 320, kind: 1 },
  { x: 520, kind: 0 },
  { x: 860, kind: 1 },
];

function buildingAt(wx: number): Bld | null {
  const x = ((wx % COURSE) + COURSE) % COURSE;
  for (const b of BLDS) if (x >= b.x && x <= b.x + b.w) return b;
  return null;
}
function nextObstacle(wx: number): { d: number; kind: number } | null {
  const x = ((wx % COURSE) + COURSE) % COURSE;
  let best: { d: number; kind: number } | null = null;
  for (const o of OBS) {
    for (const off of [0, COURSE]) {
      const d = o.x + off - x;
      if (d >= -2 && (!best || d < best.d)) best = { d, kind: o.kind };
    }
  }
  return best;
}

// Run the course twice with a simple pilot; record lap two.
function simulate() {
  const ys = new Float32Array(NF);
  const st = new Uint8Array(NF); // 0 run, 1 air, 2 slide
  let y = 70;
  let vy = 0;
  let ground = true;
  let slide = 0;
  let jumps = 0;
  const dt = 1 / FPS;
  for (let f = 0; f < NF * 2; f++) {
    const wx = (f * SPEED) / FPS + RX;
    const b = buildingAt(wx);
    const ob = nextObstacle(wx);
    // decisions
    if (ground) {
      const edge = b ? b.x + b.w - (((wx % COURSE) + COURSE) % COURSE) : 0;
      if ((b && edge < 14) || (ob && ob.kind === 0 && ob.d < 26 && ob.d > 4)) {
        vy = -JUMP;
        ground = false;
        jumps = 1;
      } else if (ob && ob.kind === 1 && ob.d < 22) slide = 0.3;
    } else if (!b && vy > 30 && jumps < 2) {
      const ahead = buildingAt(wx + 26);
      if (!ahead || ahead.y < y) {
        vy = -JUMP * 0.85;
        jumps = 2;
      }
    }
    if (slide > 0) slide -= dt;
    const prev = y;
    vy += GRAV * dt;
    y += vy * dt;
    if (b && vy >= 0 && prev <= b.y + 1 && y >= b.y) {
      y = b.y;
      vy = 0;
      ground = true;
      jumps = 0;
    } else ground = false;
    if (f >= NF) {
      ys[f - NF] = y;
      st[f - NF] = slide > 0 && ground ? 2 : ground ? 0 : 1;
    }
  }
  return { ys, st };
}

function capsule(ctx: Ctx, ax: number, ay: number, bx: number, by: number, r: number, col: string): void {
  const minx = Math.floor(Math.min(ax, bx) - r);
  const maxx = Math.ceil(Math.max(ax, bx) + r);
  const miny = Math.floor(Math.min(ay, by) - r);
  const maxy = Math.ceil(Math.max(ay, by) + r);
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  ctx.fillStyle = col;
  for (let py = miny; py <= maxy; py++) {
    let run = -1;
    for (let px = minx; px <= maxx + 1; px++) {
      let inside = false;
      if (px <= maxx) {
        let t = ((px + 0.5 - ax) * dx + (py + 0.5 - ay) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + dx * t - px - 0.5;
        const qy = ay + dy * t - py - 0.5;
        inside = qx * qx + qy * qy <= r * r;
      }
      if (inside && run < 0) run = px;
      else if (!inside && run >= 0) {
        ctx.fillRect(run, py, px - run, 1);
        run = -1;
      }
    }
  }
}

function glowSurf(color: string, r: number, a: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function build(r: Rng) {
  const sim = simulate();
  const sky = surface(PW, HZ + 1, (ctx) => {
    const bands = ["#0a0420", "#120530", "#1c0740", "#2a0b52", "#3c0f6c", "#521688", "#7a2cff"];
    const bh = (HZ + 1) / bands.length;
    for (let i = 0; i < bands.length; i++) {
      const y0 = Math.round(i * bh);
      rect(ctx, 0, y0, PW, HZ + 1 - y0, bands[i]);
      if (i > 0) for (let x = i & 1; x < PW; x += 2) rect(ctx, x, y0 - 1, 1, 1, bands[i]);
    }
    for (let i = 0; i < 30; i++) rect(ctx, Math.floor(r() * PW), Math.floor(r() * (HZ - 16)), 1, 1, r() < 0.5 ? "#ffffff" : "#9a7ac8");
    const g = ctx.createLinearGradient(0, HZ - 14, 0, HZ + 1);
    g.addColorStop(0, rgba(C.pink, 0));
    g.addColorStop(1, rgba(C.pink, 0.5));
    ctx.fillStyle = g;
    ctx.fillRect(0, HZ - 14, PW, 15);
  });
  const sun = surface(52, 28, (ctx) => {
    const r0 = 25;
    for (let y = 0; y < 27; y++) {
      const dy = y - 26;
      const span = Math.floor(Math.sqrt(Math.max(0, r0 * r0 - dy * dy)));
      const k = y / 26;
      const c = k < 0.25 ? "#fff3a0" : k < 0.45 ? C.gold : k < 0.65 ? "#ffb060" : k < 0.82 ? "#ff7aa0" : C.pink;
      rect(ctx, 26 - span, y, span * 2, 1, c);
    }
  });
  // skyline strip that tiles every 160 px
  const city = surface(PW, 24, (ctx) => {
    let x = 0;
    let k = 7;
    while (x < PW) {
      k = (k * 1103515245 + 12345) & 0x7fffffff;
      const w = 6 + (k % 12);
      const h = 6 + ((k >> 7) % 17);
      const bw = Math.min(w, PW - x);
      rect(ctx, x, 24 - h, bw, h, "#1e0840");
      for (let wy = 24 - h + 2; wy < 22; wy += 3)
        for (let wx = x + 1; wx < x + bw - 1; wx += 2) if (((wx * 7 + wy * 13 + k) & 15) === 0) rect(ctx, wx, wy, 1, 1, (wx + wy) % 3 ? C.pink : C.cyan);
      if ((k >> 9) % 3 === 0) rect(ctx, x, 24 - h, bw, 1, (k >> 11) % 2 ? C.pink : C.cyan);
      x += w + ((k >> 13) % 3);
    }
  });
  // the rooftop course, pre-rendered once (two copies for wrap-around)
  const course = surface(COURSE + PW, PH, (ctx) => {
    for (const off of [0, COURSE]) {
      for (const b of BLDS) {
        const x = b.x + off;
        rect(ctx, x, b.y, b.w, PH - b.y, C.roof);
        for (let wy = b.y + 6; wy < PH; wy += 5)
          for (let wx = 4; wx < b.w - 4; wx += 6) {
            const h = Math.abs(Math.sin(wx * 12.9898 + wy * 78.233 + b.x) * 43758.5453) % 1;
            if (h < 0.18) rect(ctx, x + wx, wy, 3, 2, h < 0.05 ? C.cyan : h < 0.1 ? C.pink : "#3a1470");
          }
        rect(ctx, x, b.y, b.w, 2, C.roofL);
        const nc = [C.pink, C.cyan, C.violet][b.c];
        rect(ctx, x, b.y, b.w, 1, nc);
        rect(ctx, x, b.y, 1, PH - b.y, nc);
        rect(ctx, x + b.w - 1, b.y, 1, PH - b.y, nc);
      }
      for (const o of OBS) {
        const b = BLDS.find((q) => o.x >= q.x && o.x <= q.x + q.w) as Bld;
        const x = o.x + off;
        if (o.kind === 0) {
          rect(ctx, x, b.y - 9, 8, 9, C.ink);
          for (let s = 0; s < 9; s += 3) rect(ctx, x + 1, b.y - 9 + s + 1, 6, 1, C.gold);
          rect(ctx, x, b.y - 9, 8, 1, C.gold);
          rect(ctx, x, b.y - 9, 1, 9, C.gold);
          rect(ctx, x + 7, b.y - 9, 1, 9, C.gold);
        } else {
          rect(ctx, x - 2, b.y - 40, 2, 40, C.ink);
          rect(ctx, x + 7, b.y - 40, 2, 40, C.ink);
          rect(ctx, x - 2, b.y - 40, 1, 40, C.violet);
          rect(ctx, x + 8, b.y - 40, 1, 40, C.violet);
        }
      }
    }
  });
  const orbs: number[][] = [];
  for (const o of OBS) {
    const b = BLDS.find((q) => o.x >= q.x && o.x <= q.x + q.w) as Bld;
    if (o.kind === 0) for (let i = 0; i < 3; i++) orbs.push([o.x - 8 + i * 10, b.y - 24 - Math.sin(((i + 0.5) / 3) * Math.PI) * 6]);
  }
  for (let i = 0; i < 4; i++) orbs.push([212 + i * 7, 52 - Math.sin(((i + 0.5) / 4) * Math.PI) * 10]);
  return {
    ...sim,
    sky,
    sun,
    city,
    course,
    orbs,
    gPink: glowSurf(C.pink, 12, 0.6),
    gCyan: glowSurf(C.cyan, 10, 0.6),
    gSun: glowSurf("#ff6ad0", 40, 0.5),
  };
}

type State = ReturnType<typeof build>;

function runnerPose(state: number, t: number, vyUp: boolean): number[] {
  if (state === 2) return [-150, 160, 120, 190, 150, 2, 4, 20, 30];
  if (state === 1) return vyUp ? [-80, -30, -80, 150, 170, 20, 110, 80, 150] : [-84, 20, -40, 170, 140, 45, 100, 110, 120];
  const ph = t * SPEED * 0.09;
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  return [-76, 90 - s * 55, 30 - s * 50, 90 + s * 55, 30 + s * 50, 90 - s * 42, 90 - s * 42 + 35 + Math.max(0, c) * 60, 90 + s * 42, 90 + s * 42 + 35 + Math.max(0, -c) * 60];
}

function drawRunner(ctx: Ctx, x: number, y: number, pose: number[], slide: boolean): void {
  const fx = (a: number) => Math.cos((a * Math.PI) / 180);
  const fy = (a: number) => Math.sin((a * Math.PI) / 180);
  const T = 6;
  const TH = 4.6;
  const SH = 4.6;
  const UA = 3.6;
  const FA = 3.4;
  const hipX = x;
  const hipY = y - (slide ? 3 : 9);
  const nx = hipX + fx(pose[0]) * T;
  const ny = hipY + fy(pose[0]) * T;
  const hx = hipX + fx(pose[0]) * (T + 3);
  const hy = hipY + fy(pose[0]) * (T + 3);
  const sx = hipX + fx(pose[0]) * (T - 1);
  const sy = hipY + fy(pose[0]) * (T - 1);
  const limb = (ax: number, ay: number, a1: number, a2: number, l1: number, l2: number, rim: string) => {
    const ex = ax + fx(a1) * l1;
    const ey = ay + fy(a1) * l1;
    const wx = ex + fx(a2) * l2;
    const wy = ey + fy(a2) * l2;
    capsule(ctx, ax, ay, ex, ey, 1.9, rim);
    capsule(ctx, ex, ey, wx, wy, 1.7, rim);
    capsule(ctx, ax, ay, ex, ey, 0.9, C.ink);
    capsule(ctx, ex, ey, wx, wy, 0.7, C.ink);
  };
  limb(sx, sy, pose[3], pose[4], UA, FA, "#2a8aa0");
  limb(hipX, hipY, pose[7], pose[8], TH, SH, "#2a8aa0");
  capsule(ctx, hipX, hipY, nx, ny, 2.4, C.cyan);
  capsule(ctx, hipX, hipY, nx, ny, 1.4, C.ink);
  limb(hipX, hipY, pose[5], pose[6], TH, SH, C.cyan);
  capsule(ctx, hx, hy, hx, hy, 2.9, C.cyan);
  capsule(ctx, hx, hy, hx, hy, 1.9, C.ink);
  rect(ctx, hx, hy - 1, 2, 1, C.pink);
  limb(sx, sy, pose[1], pose[2], UA, FA, C.cyan);
}

function paint(ctx: Ctx, t: number, s: State): void {
  const tl = ((t % LOOP) + LOOP) % LOOP;
  const f = Math.min(NF - 1, Math.floor(tl * FPS));
  // sky, sun with descending stripe cuts, skyline
  ctx.drawImage(s.sky, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gSun, 58, 6, 80, 80);
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(s.sun, 72, HZ - 27);
  const so = (tl * 1.5) % 4;
  for (let k = 0; k < 4; k++) rect(ctx, 72, HZ - 13 + k * 4 + so * 0.5 * (k + 1) * 0.5, 52, 1 + (k >> 1), "#521688");
  const co = Math.floor((tl * (PW / LOOP)) % PW);
  ctx.drawImage(s.city, -co, HZ - 23);
  ctx.drawImage(s.city, PW - co, HZ - 23);
  // grid floor
  rect(ctx, 0, HZ + 1, PW, PH - HZ, C.ink);
  rect(ctx, 0, HZ, PW, 1, C.pink);
  const ph = (tl * 2) % 1; // 16 cycles per loop
  for (let i = 0; i < 9; i++) {
    const z = i + 1 - ph;
    const y = Math.round(HZ + 42 / z - 4);
    if (y <= HZ || y >= PH) continue;
    ctx.globalAlpha = Math.max(0.2, Math.min(1, 1.1 - z / 8));
    rect(ctx, 0, y, PW, 1, C.pink);
  }
  ctx.globalAlpha = 0.6;
  const xo = (tl * 24) % 24; // 8 cycles per loop
  for (let c = -8; c <= 8; c++) {
    const xb = PW / 2 + c * 24 - xo;
    for (let q = 0; q < 14; q++) {
      const k = q / 14;
      rect(ctx, PW / 2 + (xb - PW / 2) * (0.05 + k * 0.95), HZ + 1 + k * k * (PH - HZ), 1, 2, C.pink);
    }
  }
  ctx.globalAlpha = 1;

  // rooftop course
  const cx = Math.floor(tl * SPEED);
  ctx.drawImage(s.course, -cx, 0);
  // neon glow along visible roof edges + lasers
  ctx.globalCompositeOperation = "lighter";
  for (const off of [0, COURSE]) {
    for (const o of OBS) {
      if (o.kind !== 1) continue;
      const b = BLDS.find((q) => o.x >= q.x && o.x <= q.x + q.w) as Bld;
      const x = o.x + off - cx;
      if (x < -20 || x > PW + 20) continue;
      ctx.globalAlpha = 0.6 + Math.sin(t * 20) * 0.3;
      ctx.drawImage(s.gPink, x - 6, b.y - 46, 20, 40);
      ctx.globalAlpha = 1;
    }
  }
  ctx.globalCompositeOperation = "source-over";
  for (const off of [0, COURSE]) {
    for (const o of OBS) {
      if (o.kind !== 1) continue;
      const b = BLDS.find((q) => o.x >= q.x && o.x <= q.x + q.w) as Bld;
      const x = o.x + off - cx;
      if (x < -20 || x > PW + 20) continue;
      for (let ly = b.y - 38; ly < b.y - 11; ly += 2) rect(ctx, x, ly, 7, 1, (ly + Math.floor(t * 30)) % 4 < 2 ? C.pink : "#ff9ae8");
      rect(ctx, x, b.y - 11, 7, 1, "#ffffff");
    }
  }
  // energy orbs (collected once the runner passes them)
  for (const off of [0, COURSE]) {
    for (const [ox, oy] of s.orbs) {
      const x = ox + off - cx;
      if (x < RX + 2 || x > PW + 6) continue;
      const y = oy + Math.sin(t * 4 + ox) * 1.2;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.gCyan, x - 6, y - 6, 12, 12);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, x - 1, y - 1, 3, 3, C.cyan);
      rect(ctx, x, y, 1, 1, "#ffffff");
    }
  }

  // light trail from the recorded path
  for (let k = 16; k >= 1; k--) {
    const fk = (f - k * 2 + NF) % NF;
    const tx = RX - (k * 2 * SPEED) / FPS;
    const ty = s.ys[fk] - (s.st[fk] === 2 ? 4 : 10);
    const a = 1 - k / 17;
    ctx.globalAlpha = a * 0.9;
    rect(ctx, tx - 2, ty - Math.max(1, a * 2), 4, Math.max(1, Math.round(a * 3)), a < 0.45 ? C.violet : a < 0.75 ? C.pink : C.cyan);
  }
  ctx.globalAlpha = 1;
  const y = s.ys[f];
  const st = s.st[f];
  const vyUp = s.ys[(f + 1) % NF] < y;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gCyan, RX - 10, y - 20, 20, 20);
  ctx.globalCompositeOperation = "source-over";
  drawRunner(ctx, RX, y, runnerPose(st, t, vyUp), st === 2);

  // HUD
  text(ctx, String(2400 + Math.floor(tl * 34)) + " M", 3, 3, "#ffffff", 1, "left", C.pink);
  for (let i = 0; i < 5; i++) rect(ctx, PW - 32 + i * 6, 3, 5, 3, i < 3 ? C.cyan : "#2a0b52");
}

export default scene({
  setup(r) {
    const s = build(r);
    paint(surface(PW, PH).getContext("2d") as Ctx, 0, s);
    return s;
  },
  draw: paint,
});
