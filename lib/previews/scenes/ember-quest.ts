import { PH, PW, glow, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// A scripted, seamless 6.4 s loop in Ember Village (same tiles and sprites
// as public/games/ember-quest): the hero fends off a blue slime (and takes a
// bump), grabs the coin, then turns to beat an amber slime and wins back the
// lost half heart.

const LOOP = 6.4;
const TS = 16;
const TOP = 10; // HUD strip

const OUT = "#0f1a0f";
const GR = { base: "#4f9a3e", dark: "#2f5d2a", mid: "#3f8034", light: "#7fbf4d" };
const PATH = { base: "#c4955c", dark: "#8a5a3c", light: "#dcb07a" };
const TREE = { dark: "#1f4a22", mid: "#2f6a2c", light: "#4f8f3a", hi: "#7fbf4d" };
const WOOD = { dark: "#5a3a24", mid: "#8a5a3c", light: "#b07a4c" };
const AMBER = "#f5b13d";
const SKY = "#5ab9ff";

// 10×5 tiles of 16 px under a 10 px HUD strip.
const MAP = [
  "rrr..TT.TT",
  'HdH.".."bT',
  ".:......o.",
  ".:::::::::",
  'TT.".:.T"T',
];

const HERO_PAL = { o: OUT, h: "#8a5a3c", H: "#b98250", s: "#f2c79a", e: OUT, t: AMBER, T: "#c47f1e", b: "#5a3a24", l: "#4a3020" };
const HERO_SIDE0 = [
  "................",
  ".....ooooo......",
  "....ohhhhho.....",
  "....ohHHhhho....",
  "....ohhhssso....",
  "....ohhsseso....",
  "....ohssssso....",
  ".....otttto.....",
  "....otttttto....",
  "....otTbbsso....",
  "....otttttto....",
  "....oTTTTTTo....",
  "....oll..llo....",
  "....oll..llo....",
  ".....oo..oo.....",
  "................",
];
const HERO_SIDE1 = [
  ...HERO_SIDE0.slice(0, 12),
  "...oll...llo....",
  "...oo....oll....",
  ".........oo.....",
  "................",
];
const SLIME_A = [
  "......oooo......",
  "....oobbbboo....",
  "...obbwwbbbbo...",
  "..obbwbbbbbbbo..",
  "..obbbebbbebbo..",
  "..obbbbbbbbbbo..",
  "..oBbbbbbbbbBo..",
  "...oBBBBBBBBo...",
  "....oooooooo....",
];
const SLIME_B = [
  ".....oooooo.....",
  "...oobbwwbbboo..",
  "..obbwbbbbbbbbo.",
  ".obbbbebbbebbbbo",
  ".oBbbbbbbbbbbbBo",
  "..oBBBBBBBBBBBo.",
  "...ooooooooooo..",
];
const BLUE = { o: "#10304f", b: SKY, B: "#2f7fc4", w: "#e8f6ff", e: OUT };
const AMB = { o: "#4a2a08", b: AMBER, B: "#c47f1e", w: "#fff1c8", e: OUT };
const WHITE = { o: "#ffffff", b: "#ffffff", B: "#ffffff", w: "#ffffff", e: "#ffffff" };
const ITEM_PAL = { o: OUT, y: AMBER, Y: "#c47f1e", w: "#fff6d8", r: "#e8443a", g: "#3a4a3a" };
const COIN = ["..oooo..", ".oyyyyo.", "oyywyyyo", "oywyyyyo", "oyyyyyYo", "oyyyyYYo", ".oYYYYo.", "..oooo.."];
const HEART = [".oo.oo..", "orrorro.", "orwrrrro", "orrrrrro", ".orrrro.", "..orro..", "...oo...", "........"];
const H_FULL = [".oo.oo.", "orrorro", "orwrrro", "orrrrro", ".orrro.", "..oro..", "...o..."];
const H_HALF = [".oo.oo.", "orroggo", "orwrggo", "orrrggo", ".orrgo.", "..oro..", "...o..."];

function hash(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function R(x: Ctx, a: number, b: number, w: number, h: number, c: string) {
  x.fillStyle = c;
  x.fillRect(a, b, w, h);
}
function pdisc(x: Ctx, cx: number, cy: number, r: number, c: string) {
  x.fillStyle = c;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    const dy = y + 0.5 - cy;
    const s = r * r - dy * dy;
    if (s < 0) continue;
    const hw = Math.sqrt(s);
    const a = Math.round(cx - hw);
    const b = Math.round(cx + hw);
    if (b > a) x.fillRect(a, y, b - a, 1);
  }
}
const at = (tx: number, ty: number) => MAP[Math.max(0, Math.min(4, ty))][Math.max(0, Math.min(9, tx))];

function grass(x: Ctx, px: number, py: number, tx: number, ty: number) {
  R(x, px, py, TS, TS, GR.base);
  for (let i = 0; i < 4; i++) {
    const gx = px + 1 + Math.floor(hash(tx, ty, 10 + i) * 13);
    const gy = py + 2 + Math.floor(hash(tx, ty, 20 + i) * 12);
    const k = hash(tx, ty, 30 + i);
    if (k < 0.45) {
      R(x, gx, gy, 1, 2, GR.mid);
      R(x, gx + 2, gy, 1, 2, GR.mid);
      R(x, gx + 1, gy + 1, 1, 2, GR.dark);
    } else if (k < 0.75) R(x, gx, gy, 1, 1, GR.light);
    else R(x, gx, gy, 1, 1, GR.dark);
  }
}
function flowers(x: Ctx, px: number, py: number, tx: number, ty: number) {
  grass(x, px, py, tx, ty);
  const cols = ["#ffffff", AMBER, SKY];
  for (let i = 0; i < 3; i++) {
    const fx = px + 2 + Math.floor(hash(tx, ty, 40 + i) * 11);
    const fy = py + 2 + Math.floor(hash(tx, ty, 50 + i) * 11);
    R(x, fx, fy + 2, 1, 2, GR.dark);
    R(x, fx - 1, fy, 3, 1, cols[i]);
    R(x, fx, fy - 1, 1, 3, cols[i]);
  }
}
function path(x: Ctx, px: number, py: number, tx: number, ty: number) {
  R(x, px, py, TS, TS, PATH.base);
  for (let i = 0; i < 5; i++) {
    R(x, px + Math.floor(hash(tx, ty, 70 + i) * 15), py + Math.floor(hash(tx, ty, 80 + i) * 15), i < 2 ? 2 : 1, 1, i % 2 ? PATH.light : PATH.dark);
  }
  const isP = (c: string) => c === ":";
  for (let j = 0; j < TS; j++) {
    const jag = hash(tx * 7 + j, ty, 90) < 0.5 ? 1 : 2;
    if (!isP(at(tx, ty - 1)) && ty > 0) R(x, px + j, py, 1, jag, GR.base);
    if (!isP(at(tx, ty + 1)) && ty < 4) R(x, px + j, py + TS - jag, 1, jag, GR.base);
    if (!isP(at(tx - 1, ty)) && tx > 0) R(x, px, py + j, jag, 1, GR.base);
    if (!isP(at(tx + 1, ty)) && tx < 9) R(x, px + TS - jag, py + j, jag, 1, GR.base);
  }
}
function tree(x: Ctx, px: number, py: number, tx: number, ty: number) {
  const cx = px + 8;
  const cy = py + 6.5;
  R(x, px + 2, py + 13, 12, 3, "rgba(15,26,15,0.35)");
  R(x, px + 6, py + 11, 4, 5, OUT);
  R(x, px + 7, py + 11, 2, 4, WOOD.mid);
  pdisc(x, cx, cy + 0.5, 7.8, OUT);
  pdisc(x, cx, cy, 7, TREE.dark);
  pdisc(x, cx - 0.6, cy - 0.8, 5.8, TREE.mid);
  pdisc(x, cx - 1.6, cy - 2, 3.6, TREE.light);
  R(x, cx - 4 + Math.round(hash(tx, ty, 5) * 2), cy - 4, 2, 1, TREE.hi);
  R(x, cx + 2, cy + 2, 2, 1, TREE.dark);
}
function roof(x: Ctx, px: number, py: number, tx: number) {
  R(x, px, py, TS, TS, "#a83228");
  for (let r = 0; r < 4; r++) {
    const yy = py + r * 4;
    R(x, px, yy + 3, TS, 1, "#7a2018");
    for (let k = (r % 2) * 3; k < TS; k += 6) R(x, px + k, yy, 1, 3, "#8e2a20");
    R(x, px, yy, TS, 1, "#c94a3a");
  }
  R(x, px, py, TS, 1, "#e0604a");
  if (at(tx + 1, 0) !== "r") R(x, px + 15, py, 1, TS, OUT);
  R(x, px, py + 14, TS, 2, "#5e1810");
}
function wall(x: Ctx, px: number, py: number, tx: number, door: boolean) {
  R(x, px, py, TS, TS, "#ead6a6");
  R(x, px, py, TS, 2, "rgba(0,0,0,0.25)");
  R(x, px, py + 14, TS, 2, WOOD.dark);
  if (at(tx + 1, 1) !== "H" && at(tx + 1, 1) !== "d") R(x, px + 14, py, 2, TS, WOOD.dark);
  if (door) {
    R(x, px + 4, py + 3, 8, 13, OUT);
    R(x, px + 5, py + 4, 6, 12, "#6a4228");
    R(x, px + 7, py + 4, 1, 12, "#5a3420");
    R(x, px + 9, py + 10, 1, 1, AMBER);
  } else {
    R(x, px + 4, py + 4, 8, 7, WOOD.dark);
    R(x, px + 5, py + 5, 6, 5, SKY);
    R(x, px + 5, py + 5, 2, 2, "#c8ecff");
    R(x, px + 7, py + 5, 1, 5, WOOD.dark);
    R(x, px + 5, py + 7, 6, 1, WOOD.dark);
  }
}
function bush(x: Ctx, px: number, py: number, tx: number, ty: number) {
  grass(x, px, py, tx, ty);
  R(x, px + 2, py + 12, 12, 3, "rgba(15,26,15,0.35)");
  pdisc(x, px + 8, py + 9, 6.6, OUT);
  pdisc(x, px + 8, py + 8.6, 5.8, "#3a7a30");
  pdisc(x, px + 7, py + 7.6, 3.8, "#5aa043");
  R(x, px + 5, py + 5, 2, 1, GR.light);
}
function rock(x: Ctx, px: number, py: number, tx: number, ty: number) {
  grass(x, px, py, tx, ty);
  pdisc(x, px + 8, py + 9, 6.6, OUT);
  pdisc(x, px + 8, py + 8.6, 5.8, "#7d7a68");
  pdisc(x, px + 7, py + 7.6, 4, "#a3a08a");
  R(x, px + 5, py + 5, 2, 1, "#d4d1b8");
}

// ------------------------------------------------------------------ timeline
function seg(t: number, a: number, b: number): number {
  return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a);
}
function ease(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
function heroX(t: number): number {
  if (t < 0.8) return 60;
  if (t < 1.4) return 60 + 10 * seg(t, 0.8, 1.4);
  if (t < 2.7) return 70;
  if (t < 3.1) return 70 + 26 * seg(t, 2.7, 3.1);
  if (t < 3.3) return 96;
  if (t < 3.9) return 96 - 24 * seg(t, 3.3, 3.9);
  if (t < 5.9) return 72;
  if (t < 6.2) return 72 - 20 * seg(t, 5.9, 6.2);
  return 52 + 8 * seg(t, 6.2, LOOP);
}
const heroMoving = (t: number) => (t > 0.8 && t < 1.4) || (t > 2.7 && t < 3.1) || (t > 3.3 && t < 3.9) || t > 5.9;
const heroLeft = (t: number) => t >= 3.3 && t < 6.2;
const SWINGS = [1.6, 2.4, 4.85, 5.6];

interface Hop { x: number; z: number; squash: boolean; flash: boolean; alive: boolean }
// Slime x along hops: list of [start, end, fromX, toX].
function hopper(t: number, hops: number[][], kb: number[][], pop: number): Hop {
  if (t >= pop) return { x: 0, z: 0, squash: false, flash: false, alive: false };
  let x = hops[0][2];
  let z = 0;
  let squash = false;
  for (const h of hops) {
    if (t >= h[1]) x = h[3];
    else if (t >= h[0]) {
      const k = seg(t, h[0], h[1]);
      x = h[2] + (h[3] - h[2]) * k;
      z = Math.sin(k * Math.PI) * 5;
    } else if (t > h[0] - 0.12 && t < h[0]) squash = true;
  }
  let flash = false;
  for (const k of kb) {
    if (t >= k[0] && t < k[1]) {
      x = k[2] + (k[3] - k[2]) * ease(seg(t, k[0], k[1]));
      flash = Math.floor(t * 30) % 2 === 0;
      squash = false;
      z = 0;
    } else if (t >= k[1] && t < k[1] + 0.12) x = k[3];
  }
  return { x, z, squash, flash, alive: true };
}
function blue(t: number): Hop {
  if (t >= 3.2) return { x: 0, z: 0, squash: false, flash: false, alive: false };
  return hopper(
    t,
    [
      [0.1, 0.4, 168, 148],
      [0.5, 0.8, 148, 128],
      [0.9, 1.2, 128, 108],
      [1.25, 1.55, 108, 90],
      [1.95, 2.25, 104, 82],
    ],
    [[1.65, 1.85, 90, 104]],
    2.45,
  );
}
function amber(t: number): Hop {
  if (t < 3.3) return { x: 0, z: 0, squash: false, flash: false, alive: false };
  return hopper(
    t,
    [
      [3.4, 3.7, -18, 0],
      [3.8, 4.1, 0, 18],
      [4.2, 4.5, 18, 36],
      [4.55, 4.82, 36, 50],
      [5.25, 5.55, 36, 50],
    ],
    [[4.9, 5.1, 50, 36]],
    5.65,
  );
}

function drawSword(ctx: Ctx, x: number, y: number, left: boolean, p: number) {
  const base = left ? Math.PI : 0;
  const sweep = left ? -1 : 1;
  const a = base + sweep * (-1.25 + Math.min(1, p * 1.6) * 2.5);
  const px = x + (left ? 5 : 11);
  const py = y + 10;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  for (let k = 1; k <= 4; k++) {
    const ta = a - sweep * k * 0.28;
    for (let r = 6; r <= 14; r += 2) R(ctx, Math.round(px + Math.cos(ta) * r), Math.round(py + Math.sin(ta) * r), 1, 1, rgba("#ffffff", 0.5 - k * 0.1));
  }
  for (let r = 4; r <= 15; r++) R(ctx, Math.round(px + ca * r), Math.round(py + sa * r), 1, 1, r === 15 ? "#ffffff" : "#dfe8f2");
  for (let r = -3; r <= 3; r++) R(ctx, Math.round(px + ca * 3 - sa * r), Math.round(py + sa * 3 + ca * r), 1, 1, AMBER);
}

export default scene({
  setup(r: Rng) {
    const base = surface(PW, PH, (x) => {
      R(x, 0, 0, PW, PH, OUT);
      for (let ty = 0; ty < 5; ty++) {
        for (let tx = 0; tx < 10; tx++) {
          const ch = MAP[ty][tx];
          const px = tx * TS;
          const py = TOP + ty * TS;
          if (ch === ":") path(x, px, py, tx, ty);
          else if (ch === '"') flowers(x, px, py, tx, ty);
          else if (ch === "r") roof(x, px, py, tx);
          else if (ch === "H") wall(x, px, py, tx, false);
          else if (ch === "d") wall(x, px, py, tx, true);
          else if (ch === "b") bush(x, px, py, tx, ty);
          else if (ch === "o") rock(x, px, py, tx, ty);
          else grass(x, px, py, tx, ty);
        }
      }
      for (let ty = 0; ty < 5; ty++) for (let tx = 0; tx < 10; tx++) if (MAP[ty][tx] === "T") tree(x, tx * TS, TOP + ty * TS, tx, ty);
      R(x, 0, TOP + 2 * TS, 3 * TS, 3, "rgba(15,26,15,0.28)");
      // HUD strip.
      R(x, 0, 0, PW, TOP, OUT);
      R(x, 0, TOP - 1, PW, 1, AMBER);
      text(x, "LV2", 34, 2, AMBER);
      R(x, 48, 4, 16, 2, "#2a3a2a");
      R(x, 48, 4, 11, 2, GR.light);
      text(x, "EMBER QUEST", PW - 3, 2, "#c9b98f", 1, "right");
    });
    const sp = {
      hero0: sprite(HERO_SIDE0, HERO_PAL),
      hero1: sprite(HERO_SIDE1, HERO_PAL),
      blueA: sprite(SLIME_A, BLUE),
      blueB: sprite(SLIME_B, BLUE),
      ambA: sprite(SLIME_A, AMB),
      ambB: sprite(SLIME_B, AMB),
      whiteA: sprite(SLIME_A, WHITE),
      coin: sprite(COIN, ITEM_PAL),
      heart: sprite(HEART, ITEM_PAL),
      hFull: sprite(H_FULL, ITEM_PAL),
      hHalf: sprite(H_HALF, ITEM_PAL),
    };
    const flipped = surface(16, 16, (x) => {
      x.translate(16, 0);
      x.scale(-1, 1);
      x.drawImage(sp.hero0, 0, 0);
    });
    const flipped1 = surface(16, 16, (x) => {
      x.translate(16, 0);
      x.scale(-1, 1);
      x.drawImage(sp.hero1, 0, 0);
    });
    const parts = Array.from({ length: 18 }, () => {
      const a = r() * Math.PI * 2;
      const s = 30 + r() * 60;
      return { vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, c: r() };
    });
    const state = { base, sp, flipped, flipped1, parts };
    const warm = surface(PW, PH);
    for (const wt of [1.7, 2.5, 5.7]) paint(warm.getContext("2d") as Ctx, wt, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type Img = ReturnType<typeof surface>;
interface State {
  base: Img;
  sp: Record<string, Img>;
  flipped: Img;
  flipped1: Img;
  parts: { vx: number; vy: number; c: number }[];
}

function paint(ctx: Ctx, time: number, s: State) {
  {
    const t = ((time % LOOP) + LOOP) % LOOP;
    ctx.drawImage(s.base, 0, 0);
    const gy = TOP + 2 * TS + 4; // ground line for the actors (top of 16×16 sprites)

    // Slimes.
    const drawSlime = (h: Hop, amberKind: boolean) => {
      if (!h.alive) return;
      const x = Math.round(h.x);
      R(ctx, x + 4, gy + 13, 8, 2, "rgba(15,26,15,0.35)");
      if (h.squash) ctx.drawImage(amberKind ? s.sp.ambB : s.sp.blueB, x, gy + 7);
      else ctx.drawImage(h.flash ? s.sp.whiteA : amberKind ? s.sp.ambA : s.sp.blueA, x, Math.round(gy + 5 - h.z));
    };
    drawSlime(blue(t), false);
    drawSlime(amber(t), true);

    // Pop particles.
    const pops: [number, number, string[]][] = [
      [2.45, 90, [SKY, "#2f7fc4", "#e8f6ff"]],
      [5.65, 56, [AMBER, "#c47f1e", "#fff1c8"]],
    ];
    for (const [pt, px0, cols] of pops) {
      const k = t - pt;
      if (k < 0 || k > 0.5) continue;
      for (let i = 0; i < s.parts.length; i++) {
        const p = s.parts[i];
        const d = (1 - Math.exp(-k * 5)) / 5;
        R(ctx, Math.round(px0 + p.vx * d), Math.round(gy + 10 + p.vy * d + 40 * k * k), 1, 1, cols[Math.floor(p.c * cols.length)]);
      }
      if (k < 0.12) glow(ctx, px0, gy + 10, 14, "#ffffff", 0.6);
    }

    // Coin (phase A) and heart (phase B) drops.
    const drop = (t0: number, t1: number, tc: number, x0: number, x1: number, img: CanvasImageSource) => {
      if (t < t0 || t >= tc) return;
      const k = seg(t, t0, t1);
      const x = x0 + (x1 - x0) * k;
      const z = Math.sin(k * Math.PI) * 14;
      R(ctx, Math.round(x) + 1, gy + 14, 6, 1, "rgba(15,26,15,0.4)");
      ctx.drawImage(img, Math.round(x), Math.round(gy + 7 - z));
    };
    drop(2.45, 2.8, 3.05, 86, 98, s.sp.coin);
    drop(5.65, 5.95, 6.15, 58, 52, s.sp.heart);
    for (const [ct, cx, col] of [[3.05, 102, AMBER], [6.15, 56, "#ff8f8f"]] as [number, number, string][]) {
      const k = t - ct;
      if (k >= 0 && k < 0.35) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          R(ctx, Math.round(cx + Math.cos(a) * (3 + k * 30)), Math.round(gy + 6 + Math.sin(a) * (3 + k * 30)), 1, 1, col);
        }
      }
    }

    // Hero.
    const hx = Math.round(heroX(t));
    const left = heroLeft(t);
    const hurt = t > 2.25 && t < 2.7 && Math.floor(t * 20) % 2 === 0;
    R(ctx, hx + 3, gy + 14, 10, 2, "rgba(15,26,15,0.35)");
    let swing = -1;
    for (const st of SWINGS) if (t >= st && t < st + 0.25) swing = (t - st) / 0.25;
    if (!hurt) {
      const walk = heroMoving(t) && Math.floor(t * 8) % 2 === 1;
      const img = left ? (walk ? s.flipped1 : s.flipped) : walk ? s.sp.hero1 : s.sp.hero0;
      ctx.drawImage(img, hx, gy);
    }
    if (swing >= 0) drawSword(ctx, hx, gy, left, swing);

    // HUD hearts + coins.
    const halfHeart = t > 2.25 && t < 6.15;
    ctx.drawImage(s.sp.hFull, 3, 1);
    ctx.drawImage(s.sp.hFull, 11, 1);
    ctx.drawImage(halfHeart ? s.sp.hHalf : s.sp.hFull, 19, 1);
    ctx.drawImage(s.sp.coin, 70, 1);
    text(ctx, t >= 3.05 ? "13" : "12", 80, 2, "#fff6c8");
  }
}
