import { PH, PW, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// The campfire clearing at night. The forest is lit once in setup (stepped
// campfire + torch light over a moonlit blue night) in three flicker states;
// draw() swaps between them and animates the flames, embers, the survivor's
// torch swing and the shadow creatures circling just outside the light.

const LOOP = 6;
const FX = 76;
const FY = 54;
const PX = 96;
const PY = 62;
const C = {
  night: "#04060a",
  deep: "#0e1a1c",
  moss: "#3a5a4a",
  fire: "#ff8c2b",
  flame: "#ffd27a",
  ice: "#9fd8ff",
  mossL: "#5a7a62",
  mossD: "#22362e",
  bark: "#3a2414",
  log: "#6a3c1a",
  logL: "#9a5a26",
  stone: "#3c4442",
  stoneL: "#5c6662",
  coat: "#6a2c1c",
  coatL: "#9a4426",
  skin: "#e8b88a",
};

function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tree(h: number) {
  const w = Math.round(h * 0.95);
  return surface(w + 2, h + 6, (ctx) => {
    const cx = (w + 2) / 2;
    rect(ctx, Math.round(cx) - 1, h + 1, 2, 4, C.bark);
    for (let t = 0; t < 3; t++) {
      const top = Math.round(t * h * 0.27);
      const bot = Math.round(top + h * 0.5);
      for (let y = top; y <= bot; y++) {
        const k = (y - top) / Math.max(1, bot - top);
        const half = Math.round(k * (w / 2) * (0.62 + t * 0.19));
        rect(ctx, Math.round(cx - half), y + 1, half * 2 + 1, 1, C.night);
        rect(ctx, Math.round(cx - half) + 1, y, Math.max(1, half * 2 - 1), 1, C.mossD);
        rect(ctx, Math.round(cx - half) + 1, y, Math.max(1, Math.round(half * 0.7)), 1, k > 0.2 ? C.moss : C.mossD);
      }
    }
  });
}

function buildDay(r: Rng) {
  return surface(PW, PH, (ctx) => {
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const d = Math.hypot(x - FX, (y - FY) * 1.3);
        const n = hash(x * 131 + y * 7919) * 0.4 + Math.sin(x * 0.11 + y * 0.07) * 0.2 + 0.5;
        let c: string;
        if (d < 22) c = n < 0.55 ? "#2a2418" : n < 0.75 ? "#342c1e" : "#3e3424";
        else c = n < 0.45 ? "#0e1a1c" : n < 0.6 ? "#16262a" : n < 0.78 ? "#1e3230" : "#26403a";
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    for (let i = 0; i < 80; i++) {
      const x = Math.floor(r() * PW);
      const y = Math.floor(r() * PH);
      if (Math.hypot(x - FX, y - FY) < 14) continue;
      if (i % 3) {
        rect(ctx, x, y, 1, 2, C.moss);
        rect(ctx, x + 1, y - 1, 1, 3, C.mossL);
      } else rect(ctx, x, y, 2, 1, C.stone);
    }
    // stone ring + pit
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2;
      const sx = Math.round(FX + Math.cos(a) * 9);
      const sy = Math.round(FY + 2 + Math.sin(a) * 5);
      rect(ctx, sx - 1, sy - 1, 3, 2, C.stone);
      rect(ctx, sx - 1, sy - 1, 2, 1, C.stoneL);
    }
    rect(ctx, FX - 6, FY - 1, 12, 4, "#141010");
    rect(ctx, FX - 6, FY, 12, 2, C.log);
    rect(ctx, FX - 6, FY, 12, 1, C.logL);
    // spare firewood
    rect(ctx, 56, 66, 8, 2, C.log);
    rect(ctx, 56, 66, 8, 1, C.logL);
    rect(ctx, 58, 68, 7, 2, C.log);
    // pine trees, y-sorted
    const trees: number[][] = [];
    let guard = 0;
    while (trees.length < 34 && guard++ < 3000) {
      const x = r() * (PW + 16) - 8;
      const y = r() * (PH + 8);
      if (Math.hypot(x - FX, (y - FY) * 1.25) < 40) continue;
      if (trees.some((t) => Math.hypot(t[0] - x, t[1] - y) < 13)) continue;
      trees.push([x, y, 10 + Math.floor(r() * 3) * 4]);
    }
    trees.sort((a, b) => a[1] - b[1]);
    const sprites = [tree(10), tree(14), tree(18)];
    for (const [x, y, h] of trees) {
      const img = sprites[(h - 10) / 4];
      ctx.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height + 2));
    }
  });
}

// Bake the lighting: moonlit night everywhere, warm stepped bands around the
// fire and the survivor's torch.
function bake(day: CanvasImageSource & { getContext(t: "2d"): unknown }, fr: number) {
  const src = (day.getContext("2d") as Ctx).getImageData(0, 0, PW, PH).data;
  return surface(PW, PH, (ctx) => {
    const img = ctx.createImageData(PW, PH);
    const d = img.data;
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const o = (y * PW + x) * 4;
        const df = Math.hypot(x - FX, (y - FY + 3) * 1.15) / fr;
        const dt = Math.hypot(x - (PX + 4), y - (PY - 14)) / 22;
        const band = (q: number) => (q < 0.55 ? 1 : q < 0.7 ? 0.78 : q < 0.84 ? 0.52 : q < 0.95 ? 0.26 : 0);
        const L = Math.max(band(df), band(dt) * 0.85);
        const r0 = src[o];
        const g0 = src[o + 1];
        const b0 = src[o + 2];
        const nr = r0 * 0.5 + 6;
        const ng = g0 * 0.62 + 12;
        const nb = b0 * 0.8 + 26;
        const lr = r0 * 1.7 + 70 * L;
        const lg = g0 * 1.25 + 34 * L;
        const lb = b0 * 0.7 + 4;
        d[o] = Math.min(255, nr + (lr - nr) * L);
        d[o + 1] = Math.min(255, ng + (lg - ng) * L);
        d[o + 2] = Math.min(255, nb + (lb - nb) * L);
        d[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  });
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
  const day = buildDay(r);
  const embers = Array.from({ length: 16 }, () => ({ ph: r() * 10, sp: 8 + r() * 10, dx: (r() - 0.5) * 8, w: r() * 6 }));
  // creatures circling the edge of the light: angle, radius, drift speed
  const foes = Array.from({ length: 5 }, (_, i) => ({ a: -2.6 + i * 1.05 + r() * 0.3, rad: 50 + r() * 14, sp: (r() - 0.5) * 0.3, big: i === 3 }));
  return {
    lit: [bake(day, 41), bake(day, 43), bake(day, 45)],
    embers,
    foes,
    gFire: glowSurf(C.fire, 40, 0.35),
    gFlame: glowSurf(C.flame, 10, 0.6),
    gIce: glowSurf(C.ice, 5, 0.8),
    vignette: surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(FX, FY, 40, FX, FY, 110);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(2,4,10,0.5)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    }),
  };
}

type State = ReturnType<typeof build>;

function body(ctx: Ctx, x: number, y: number, t: number, big: boolean, a: number): void {
  ctx.globalAlpha = a;
  const hgt = big ? 16 : 10;
  const wid = big ? 9 : 6;
  for (let r = 0; r < hgt; r++) {
    const k = r / hgt;
    const half = Math.round((wid / 2) * (0.5 + Math.sin(k * Math.PI) * 0.6) + Math.sin(t * 6 + r * 0.7));
    rect(ctx, x - half, y - r, half * 2 + 1, 1, "#000000");
  }
  for (let i = 0; i < 3; i++) rect(ctx, x - 2 + i * 2 + Math.sin(t * 5 + i), y, 1, 2 + ((i + Math.floor(t * 6)) % 2), "#000000");
  ctx.globalAlpha = 1;
}

function eyes(ctx: Ctx, s: State, x: number, y: number, t: number, seed: number, wide: boolean): void {
  if ((t * 0.7 + seed) % 3 > 2.85) return; // blink
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gIce, x - 5, y - 4, 11, 8);
  ctx.globalCompositeOperation = "source-over";
  rect(ctx, x - 2, y, 2, wide ? 2 : 1, wide ? "#ffffff" : C.ice);
  rect(ctx, x + 1, y, 2, wide ? 2 : 1, wide ? "#ffffff" : C.ice);
}

function paint(ctx: Ctx, t: number, s: State): void {
  const tl = ((t % LOOP) + LOOP) % LOOP;
  const fi = Math.floor(hash(Math.floor(t * 9)) * 3);
  ctx.drawImage(s.lit[fi], 0, 0);

  // circling shadows
  s.foes.forEach((f, i) => {
    const a = f.a + Math.sin(t * 0.5 + i) * 0.25 + t * f.sp;
    const rad = f.rad + Math.sin(t * 1.3 + i * 2) * 3;
    const x = FX + Math.cos(a) * rad * 1.15;
    const y = FY + Math.sin(a) * rad * 0.62 + 4;
    body(ctx, x, y, t + i, f.big, 0.85);
    eyes(ctx, s, x + Math.cos(a + Math.PI) * 1.5, y - (f.big ? 13 : 8), t, i * 1.7, false);
  });

  // the lunger: creeps in from the right, gets torched at 3.3 s, returns at 5 s
  const LX0 = 150;
  let lx = LX0;
  let la = 1;
  let show = true;
  if (tl < 2.4) lx = LX0 - tl * 8;
  else if (tl < 3.3) lx = LX0 - 19 - (tl - 2.4) * 42;
  else if (tl < 5) show = false;
  else {
    lx = LX0 + 10 - (tl - 5) * 10;
    la = (tl - 5) / 1;
  }
  const ly = PY + 2;
  if (show) {
    body(ctx, lx, ly, t, false, 0.9 * la);
    ctx.globalAlpha = la;
    eyes(ctx, s, lx - 1, ly - 8, t, 9, tl > 2.4 && tl < 3.3);
    ctx.globalAlpha = 1;
  }
  if (tl >= 3.3 && tl < 3.9) {
    const k = (tl - 3.3) / 0.6;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const d = 3 + k * (10 + (i % 4) * 3);
      rect(ctx, 113 + Math.cos(a) * d, ly - 5 + Math.sin(a) * d - k * 6, 2, 2, i % 3 ? "#000000" : C.deep);
    }
    ctx.globalAlpha = 1 - k;
    const rr = 4 + k * 12;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      rect(ctx, 113 + Math.cos(a) * rr, ly - 5 + Math.sin(a) * rr * 0.7, 1, 1, C.ice);
    }
    ctx.globalAlpha = 1;
  }

  // campfire flames + warm wash
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gFire, FX - 40, FY - 46, 80, 80);
  ctx.drawImage(s.gFlame, FX - 10, FY - 14, 20, 20);
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < 6; i++) {
    const fx = FX - 5 + i * 2;
    const h = Math.max(2, Math.round(5 + Math.sin(t * 13 + i * 2.1) * 2 + (2.5 - Math.abs(i - 2.5)) * 2.2));
    rect(ctx, fx - 1, FY - h, 3, h, C.fire);
    rect(ctx, fx, FY - h * 0.7, 1, h * 0.7, C.flame);
  }
  rect(ctx, FX - 1, FY - 4, 2, 3, "#ffffff");

  // survivor with a torch
  const swing = tl > 3.1 && tl < 3.45 ? (tl - 3.1) / 0.35 : -1;
  const bob = Math.round(Math.abs(Math.sin(t * 2.4)) * 0.6);
  const x = PX;
  const y = PY;
  rect(ctx, x - 4, y - 1, 9, 2, "rgba(0,0,0,0.45)");
  rect(ctx, x - 3, y - 5, 2, 5, "#1c1410");
  rect(ctx, x + 1, y - 5, 2, 5, "#1c1410");
  rect(ctx, x - 4, y - 13 - bob, 9, 9, C.night);
  rect(ctx, x - 3, y - 12 - bob, 7, 8, C.coat);
  rect(ctx, x + 1, y - 12 - bob, 3, 7, C.coatL);
  rect(ctx, x - 6, y - 15 - bob, 8, 2, C.log);
  rect(ctx, x - 6, y - 15 - bob, 8, 1, C.logL);
  rect(ctx, x - 3, y - 19 - bob, 7, 7, C.night);
  rect(ctx, x - 2, y - 18 - bob, 5, 5, "#3a1a12");
  rect(ctx, x, y - 16 - bob, 3, 3, C.skin);
  rect(ctx, x + 2, y - 15 - bob, 1, 1, C.night);
  const ta = swing >= 0 ? -1.2 + swing * 2.4 : -0.6 + Math.sin(t * 2) * 0.1;
  const hx = x + Math.cos(ta) * 6;
  const hy = y - 10 - bob + Math.sin(ta) * 4;
  rect(ctx, hx - 1, hy - 1, 2, 5, "#5a3a1e");
  const fl = Math.floor(t * 20) % 3;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gFlame, hx - 9, hy - 13, 18, 18);
  ctx.globalCompositeOperation = "source-over";
  rect(ctx, hx - 1, hy - 5 - fl, 3, 3 + fl, C.fire);
  rect(ctx, hx, hy - 4 - fl, 1, 2 + fl, C.flame);
  if (swing >= 0) {
    for (let k = 0; k < 6; k++) {
      const a = -1.2 + swing * 2.4 - k * 0.2;
      ctx.globalAlpha = 1 - k / 7;
      rect(ctx, x + Math.cos(a) * 15 - 1, y - 8 + Math.sin(a) * 11 - 1, 3, 3, k < 2 ? "#ffffff" : k < 4 ? C.flame : C.fire);
    }
    ctx.globalAlpha = 1;
  }

  // embers
  ctx.globalCompositeOperation = "lighter";
  for (const e of s.embers) {
    const k = ((t * e.sp) / 40 + e.ph) % 1;
    const ex = FX + e.dx + Math.sin(t * 2 + e.w) * 3 * k;
    const ey = FY - 6 - k * 44;
    rect(ctx, ex, ey, 1, 1, k < 0.4 ? C.flame : k < 0.75 ? C.fire : "#8a3a12");
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(s.vignette, 0, 0);

  // HUD
  for (let i = 0; i < 3; i++) {
    const hx2 = 4 + i * 7;
    rect(ctx, hx2, 4, 2, 2, "#e0402a");
    rect(ctx, hx2 + 3, 4, 2, 2, "#e0402a");
    rect(ctx, hx2, 5, 5, 2, "#e0402a");
    rect(ctx, hx2 + 1, 7, 3, 1, "#e0402a");
    rect(ctx, hx2 + 2, 8, 1, 1, "#e0402a");
    rect(ctx, hx2 + 1, 4, 1, 1, "#ffb08a");
  }
  text(ctx, "NIGHT 3", PW / 2, 3, C.ice, 1, "center", C.night);
  rect(ctx, PW - 36, 3, 32, 5, C.night);
  rect(ctx, PW - 35, 4, Math.round(22 + Math.sin(t * 0.5) * 2), 3, C.fire);
  rect(ctx, PW - 35, 4, Math.round(22 + Math.sin(t * 0.5) * 2), 1, C.flame);
}

export default scene({
  setup(r) {
    const s = build(r);
    paint(surface(PW, PH).getContext("2d") as Ctx, 0, s);
    return s;
  },
  draw: paint,
});
