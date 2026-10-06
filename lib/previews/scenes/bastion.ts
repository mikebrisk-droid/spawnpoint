import { PH, PW, glow, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract loop: an endless line of red creeps marches along a sandy path
// through the meadow; stone towers fire glowing bolts, creeps pop into coins.
// Everything is an analytic function of t (creep i spawns at i * GAP).

const T = 10; // tile size
const TOP = 9; // HUD strip
const PATH_T: [number, number][] = [
  [-1, 2],
  [4, 2],
  [4, 6],
  [8, 6],
  [8, 1.5],
  [12, 1.5],
  [12, 5],
  [15.2, 5],
];
const GAP = 0.85; // seconds between creeps
const SPEED = 15; // px/s
const RANGE = 26;
const FLIGHT = 0.16;

const TOWERS = [
  { c: 2, r: 4, kind: "bolt", period: 0.5, phase: 0.1 },
  { c: 6, r: 4, kind: "frost", period: 0.8, phase: 0.35 },
  { c: 10, r: 3, kind: "bolt", period: 0.45, phase: 0.2 },
  { c: 10, r: 6, kind: "cannon", period: 0.9, phase: 0.5 },
  { c: 6, r: 1, kind: "bolt", period: 0.55, phase: 0.05 },
];

function hash(i: number) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function build(r: Rng) {
  const pts = PATH_T.map(([c, rr]) => ({ x: c * T + T / 2, y: TOP + rr * T + T / 2 }));
  const segs: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const L = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segs.push(L);
    total += L;
  }
  const bg = surface(PW, PH, (ctx) => {
    rect(ctx, 0, 0, PW, PH, "#2d5a1e");
    for (let y = TOP; y < PH; y += T)
      for (let x = 0; x < PW; x += T) if (((x + y) / T) % 2 === 0) rect(ctx, x, y, T, T, "#2f6020");
    for (let i = 0; i < 380; i++) {
      const x = Math.floor(r() * PW);
      const y = TOP + Math.floor(r() * (PH - TOP));
      rect(ctx, x, y, 1, 2, r() < 0.5 ? "#3c7428" : "#244a17");
    }
    for (let i = 0; i < 26; i++) rect(ctx, Math.floor(r() * PW), TOP + Math.floor(r() * (PH - TOP)), 1, 1, r() < 0.5 ? "#f2e86a" : "#f2f7ea");
    // Path (thick polyline of sand).
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const x0 = Math.min(a.x, b.x) - 5;
      const y0 = Math.min(a.y, b.y) - 5;
      const w = Math.abs(b.x - a.x) + 10;
      const h = Math.abs(b.y - a.y) + 10;
      rect(ctx, x0 - 1, y0 - 1, w + 2, h + 2, "#b07a44");
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      rect(ctx, Math.min(a.x, b.x) - 5, Math.min(a.y, b.y) - 5, Math.abs(b.x - a.x) + 10, Math.abs(b.y - a.y) + 10, "#d9a066");
    }
    for (let i = 0; i < 70; i++) {
      // Pebbles on the path.
      const k = r() * total;
      let d = k;
      let s = 0;
      while (s < segs.length - 1 && d > segs[s]) d -= segs[s++];
      const a = pts[s];
      const b = pts[s + 1];
      const f = Math.min(1, d / segs[s]);
      rect(ctx, a.x + (b.x - a.x) * f + (r() - 0.5) * 8, a.y + (b.y - a.y) * f + (r() - 0.5) * 8, 1, 1, r() < 0.5 ? "#e6b47c" : "#b88250");
    }
    // Trees & rocks.
    const tree = sprite(["..aaa..", ".abbba.", "abcbbba", "abbbcba", ".abbba.", "..ada..", "...d..."], {
      a: "#1e4a14",
      b: "#3c7a28",
      c: "#5aa03a",
      d: "#5a3a22",
    });
    for (const [x, y] of [
      [20, 70],
      [70, 12],
      [102, 76],
      [130, 14],
      [26, 52],
      [140, 76],
    ])
      ctx.drawImage(tree, x, y);
    // Bastion on the right edge.
    rect(ctx, 152, TOP + 26, 8, 40, "#4a4f48");
    rect(ctx, 153, TOP + 27, 7, 38, "#8a8f86");
    for (let y = TOP + 30; y < TOP + 64; y += 4) rect(ctx, 153, y, 7, 1, "#6b7069");
    for (let x = 152; x < 160; x += 3) rect(ctx, x, TOP + 23, 2, 3, "#8a8f86");
    rect(ctx, 152, TOP + 51, 4, 8, "#2a1e14");
    // HUD strip.
    rect(ctx, 0, 0, PW, TOP, "#0d1a0a");
    rect(ctx, 0, TOP - 1, PW, 1, "#2d5a1e");
  });
  const creep = [
    sprite(["c.....c", ".aaaaa.", "abdbdba", "abbbbba", "aabeba.", ".a...a."], {
      a: "#4a0e0e",
      b: "#ff5d5d",
      c: "#ffb0a0",
      d: "#fff2d0",
      e: "#b02a2a",
    }),
    sprite(["c.....c", ".aaaaa.", "abdbdba", "abbbbba", "aabeba.", "..a.a.."], {
      a: "#4a0e0e",
      b: "#ff5d5d",
      c: "#ffb0a0",
      d: "#fff2d0",
      e: "#b02a2a",
    }),
  ];
  const tower = sprite(
    ["a.aa.aa.a", "abbbbbbba", "acccccccd", "abbcbbbbd", "abbcbbbbd", "acccccccd", "abbbbcbbd", "abbbbcbbd", "addddddda", ".aaaaaaa."],
    { a: "#2a2e28", b: "#8a8f86", c: "#6b7069", d: "#4a4f48" },
  );
  const coin = sprite([".aaa.", "abbba", "abcba", "abbba", ".aaa."], { a: "#b88a10", b: "#ffd34d", c: "#fff2a0" });
  return { pts, segs, total, bg, creep, tower, coin };
}
type State = ReturnType<typeof build>;

function pointAt(s: State, d: number) {
  let k = d;
  for (let i = 0; i < s.segs.length; i++) {
    if (k <= s.segs[i]) {
      const a = s.pts[i];
      const b = s.pts[i + 1];
      const f = k / s.segs[i];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    k -= s.segs[i];
  }
  const e = s.pts[s.pts.length - 1];
  return { x: e.x, y: e.y };
}

// Creep i: spawns at i*GAP, dies at distance D(i) along the path.
const deathD = (i: number) => 40 + hash(i) * 120;

function creepsAt(s: State, t: number) {
  const out: { i: number; d: number }[] = [];
  const iMax = Math.floor(t / GAP);
  const iMin = Math.floor((t - 170 / SPEED) / GAP);
  for (let i = iMin; i <= iMax; i++) {
    const d = (t - i * GAP) * SPEED;
    if (d < 0 || d >= deathD(i) || d >= s.total) continue;
    out.push({ i, d });
  }
  return out;
}

function paint(ctx: Ctx, t: number, s: State) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.bg, 0, 0);
  const tc = (tw: (typeof TOWERS)[number]) => ({ x: tw.c * T + T / 2, y: TOP + tw.r * T + 2 });

  // Towers (drawn under creeps in the upper rows, fine at this scale).
  for (const tw of TOWERS) {
    const { x, y } = tc(tw);
    rect(ctx, x - 4, y + 8, 9, 2, "rgba(0,0,0,0.3)");
    ctx.drawImage(s.tower, x - 4, y - 1);
    const col = tw.kind === "bolt" ? "#7bd64a" : tw.kind === "frost" ? "#5ab9ff" : "#d9a066";
    rect(ctx, x - 3, y, 7, 1, col);
    if (tw.kind === "cannon") rect(ctx, x - 1, y - 3, 3, 3, "#2e2e2e");
    else {
      glow(ctx, x, y - 3, 7, col, 0.5);
      rect(ctx, x - 1, y - 5, 2, 4, col);
      rect(ctx, x, y - 5, 1, 2, "#ffffff");
    }
  }

  // Creeps.
  const live = creepsAt(s, t);
  live.sort((a, b) => pointAt(s, a.d).y - pointAt(s, b.d).y);
  for (const c of live) {
    const p = pointAt(s, c.d);
    const f = s.creep[(((Math.floor(t * 6) + c.i) % 2) + 2) % 2];
    rect(ctx, p.x - 3, p.y + 3, 6, 1, "rgba(0,0,0,0.3)");
    ctx.drawImage(f, Math.round(p.x - 3), Math.round(p.y - 4));
  }

  // Bolts: each tower fires on a fixed schedule at the lead creep in range.
  for (const tw of TOWERS) {
    const p0 = tc(tw);
    const k = Math.floor((t - tw.phase) / tw.period);
    for (const kk of [k, k - 1]) {
      const f = kk * tw.period + tw.phase;
      const age = t - f;
      if (age < 0 || age > FLIGHT + 0.12) continue;
      let target: { i: number; d: number } | null = null;
      for (const c of creepsAt(s, f)) {
        const p = pointAt(s, c.d);
        if (Math.hypot(p.x - p0.x, p.y - p0.y) > RANGE) continue;
        if (!target || c.d > target.d) target = c;
      }
      if (!target) continue;
      const hitD = Math.min(deathD(target.i), target.d + SPEED * Math.min(age, FLIGHT));
      const tp = pointAt(s, hitD);
      const col = tw.kind === "bolt" ? "#7bd64a" : tw.kind === "frost" ? "#5ab9ff" : "#ffd34d";
      if (age < FLIGHT) {
        const e = age / FLIGHT;
        const bx = p0.x + (tp.x - p0.x) * e;
        const by = p0.y - 4 + (tp.y - 1 - (p0.y - 4)) * e - (tw.kind === "cannon" ? Math.sin(e * Math.PI) * 6 : 0);
        glow(ctx, bx, by, 6, col, 0.7);
        rect(ctx, bx - 1, by - 1, 2, 2, tw.kind === "cannon" ? "#1a1a1a" : "#ffffff");
      } else {
        const a = 1 - (age - FLIGHT) / 0.12;
        glow(ctx, tp.x, tp.y - 1, 8, col, 0.6 * a);
        rect(ctx, tp.x - 2, tp.y - 1, 4, 1, rgba("#ffffff", a));
        rect(ctx, tp.x, tp.y - 3, 1, 4, rgba("#ffffff", a));
      }
    }
  }

  // Deaths: burst + coin popping up.
  const iMax = Math.floor(t / GAP);
  let gold = 0;
  for (let i = iMax - 14; i <= iMax; i++) {
    const tDie = i * GAP + deathD(i) / SPEED;
    const age = t - tDie;
    if (age < 0 || age > 0.9) continue;
    const p = pointAt(s, deathD(i));
    if (age < 0.3) {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + i;
        rect(ctx, p.x + Math.cos(ang) * age * 30, p.y + Math.sin(ang) * age * 24, 1, 1, k % 2 ? "#ff5d5d" : "#ffb0a0");
      }
    }
    const cy = p.y - 6 - age * 16;
    ctx.drawImage(s.coin, Math.round(p.x - 2), Math.round(cy));
    text(ctx, "+5", p.x + 4, cy, rgba("#ffd34d", Math.min(1, (0.9 - age) * 3)));
    gold++;
  }
  void gold;

  // HUD.
  const kills = Math.max(0, Math.floor((t - 9) / GAP));
  ctx.drawImage(s.coin, 3, 2);
  text(ctx, String(150 + ((kills * 5) % 850)), 10, 2, "#ffd34d");
  rect(ctx, 34, 3, 2, 3, "#ff5d5d");
  rect(ctx, 36, 3, 2, 3, "#ff5d5d");
  rect(ctx, 35, 5, 2, 2, "#ff5d5d");
  text(ctx, "20", 40, 2, "#f2f7ea");
  text(ctx, "WAVE " + (7 + (Math.floor(t / 20) % 13)), PW - 3, 2, "#7bd64a", 1, "right");
  // Flag on the bastion.
  rect(ctx, 156, TOP + 15, 1, 8, "#3a2a1a");
  for (let i = 0; i < 4; i++) rect(ctx, 157 + i, TOP + 15 + Math.round(Math.sin(t * 6 + i) * 0.6), 1, 3, "#7bd64a");
}

export default scene({
  setup(r) {
    const s = build(r);
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0.5, 3.1, 7.9]) paint(sctx, tt, s);
    return s;
  },
  draw: (ctx, t, s) => paint(ctx, t + 40, s),
});
