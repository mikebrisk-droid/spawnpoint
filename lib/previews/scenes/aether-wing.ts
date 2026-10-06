import { PH, PW, draw, pad, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract mode: a short Aether Wing flight is simulated in setup (skiff
// squadrons, an airship gunboat, the winged ship weaving and firing pink
// bolts with periodic charge bursts) and recorded at 30 fps. draw() replays
// the recording; sky layers scroll at loop-safe speeds (24 s cycle).

const FPS = 30;
const NF = 720;
const LOOP = NF / FPS;
const MAXE = 10;
const MAXB = 30;
const MAXS = 30;

const C = {
  ink: "#0e0a2a",
  indigo: "#3a2a7a",
  violet: "#7a5ac8",
  lilac: "#b98cff",
  pink: "#ffd2f0",
  amber: "#ffb347",
  cyan: "#5ad1ff",
  rose: "#ff9ad8",
};

// Same pixel maps as the game.
const SHIP_TOP = [
  "...oooo.......................",
  "....olPPo.....................",
  ".....oolPPwo..................",
  "......olPPPwwo................",
  ".......oolPPPwwo..............",
  "........ollPPPwwwo............",
  ".........oollPPwwwwo..........",
  "..ovo.....ollPPPwwwwoooo......",
  "..oocwwwwwwwwwwwwwwwwwwwwwoo..",
  ".occcwpwwwwwwwwwwwwkKkwwwwwWoo",
];
const SHIP = SHIP_TOP.concat(SHIP_TOP.slice(0, 9).reverse());
const SHIP_PAL = { W: "#ffffff", w: "#f4e8ff", P: C.pink, p: C.rose, l: C.lilac, v: C.violet, o: C.ink, c: C.cyan, k: "#2f6fa8", K: "#c9f3ff" };
const SKIFF = [
  "......aa......",
  ".....aya......",
  "....aaa.......",
  "..oiiiiiio....",
  ".oivvvvvviio..",
  "ocWcvvvvvvvvio",
  ".oiiiiiiiiio..",
  "...oo..aa.....",
  "........a.....",
];
const SKIFF_PAL = { o: C.ink, i: C.indigo, v: C.violet, a: C.amber, y: "#ffe2a8", c: C.cyan, W: "#ffffff" };
const SKY = ["#1c1448", "#3a2a7a", "#5a3f9e", "#7a5ac8", "#9d76de", "#b98cff", "#d6a8f0", "#ffd2f0", "#ffc49a"];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, col: string): void {
  ctx.fillStyle = col;
  const rr = r * r;
  for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
    if (rr - dy * dy < 0) continue;
    const span = Math.floor(Math.sqrt(rr - dy * dy));
    ctx.fillRect(Math.round(cx) - span, Math.round(cy) + dy, span * 2 + 1, 1);
  }
}

function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, col: string): void {
  ctx.fillStyle = col;
  for (let yy = -ry; yy <= ry; yy++) {
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (yy * yy) / (ry * ry))));
    if (span > 0) ctx.fillRect(Math.round(cx - span), Math.round(cy + yy), span * 2, 1);
  }
}

// Puffy cloud strip, tileable horizontally (width PW).
function cloudStrip(h: number, cols: string[], seed: number, top: number, rmin: number, rmax: number) {
  const w = PW;
  return surface(w, h, (ctx) => {
    const n = Math.round(w / (rmax * 1.05));
    const puffs: number[][] = [];
    for (let i = 0; i < n; i++) {
      const pr = rmin + hash2(i, seed, 9) * (rmax - rmin);
      puffs.push([(i / n) * w + (hash2(i, seed, 7) - 0.5) * 10, top + pr * 0.4 + hash2(i, seed, 11) * h * 0.25, pr]);
    }
    const each = (fn: (x: number, y: number, r: number) => void) => {
      for (const p of puffs) {
        fn(p[0], p[1], p[2]);
        fn(p[0] - w, p[1], p[2]);
        fn(p[0] + w, p[1], p[2]);
      }
    };
    each((x, y, r) => disc(ctx, x, y, r, cols[2]));
    ctx.fillStyle = cols[2];
    ctx.fillRect(0, top + h * 0.3, w, h);
    ctx.globalCompositeOperation = "source-atop";
    each((x, y, r) => disc(ctx, x - r * 0.15, y - r * 0.22, r * 0.82, cols[0]));
    each((x, y, r) => disc(ctx, x - r * 0.32, y - r * 0.42, r * 0.42, cols[1]));
    const sy = top + h * 0.55;
    ctx.fillStyle = cols[2];
    for (let yy = Math.floor(sy); yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        if ((yy - sy) / 8 > BAYER[(yy & 3) * 4 + (xx & 3)] / 16) ctx.fillRect(xx, yy, 1, 1);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  });
}

function island() {
  const w = 40;
  const h = 40;
  return surface(w, h, (ctx) => {
    const cx = w / 2;
    const top = 9;
    for (let yy = top; yy < h; yy++) {
      const k = (yy - top) / (h - top);
      const half = (1 - Math.pow(k, 0.8)) * 18 * (0.85 + hash2(yy, 4, 5) * 0.15);
      if (half < 1) continue;
      ctx.fillStyle = k < 0.15 ? "#5a3f9e" : k < 0.5 ? C.indigo : "#2c1e5e";
      ctx.fillRect(Math.round(cx - half), yy, Math.round(half * 2), 1);
      ctx.fillStyle = k < 0.5 ? C.violet : C.indigo;
      ctx.fillRect(Math.round(cx - half), yy, 2, 1);
    }
    ellipse(ctx, cx, top, 19, 4, C.violet);
    ellipse(ctx, cx - 2, top - 1, 15, 3, C.pink);
    ctx.fillStyle = "#2c1e5e";
    ctx.fillRect(cx + 5, top - 9, 2, 8);
    disc(ctx, cx + 6, top - 10, 4, C.violet);
    disc(ctx, cx + 5, top - 11, 2, C.lilac);
    ctx.fillStyle = C.cyan;
    ctx.fillRect(cx - 9, top - 5, 2, 5);
  });
}

function gunboat() {
  return surface(46, 30, (ctx) => {
    ellipse(ctx, 24, 9, 21, 9, C.ink);
    ellipse(ctx, 24, 9, 20, 8, C.violet);
    ellipse(ctx, 23, 7, 16, 5, C.lilac);
    ellipse(ctx, 24, 13, 18, 3, C.indigo);
    rect(ctx, 8, 8, 32, 1, C.indigo);
    rect(ctx, 42, 3, 3, 13, C.ink);
    rect(ctx, 43, 4, 2, 11, C.violet);
    rect(ctx, 10, 18, 2, 4, C.ink);
    rect(ctx, 34, 18, 2, 4, C.ink);
    rect(ctx, 8, 21, 30, 7, C.ink);
    rect(ctx, 9, 22, 28, 5, C.indigo);
    rect(ctx, 9, 22, 28, 1, C.violet);
    rect(ctx, 4, 23, 6, 3, C.ink);
    rect(ctx, 0, 24, 5, 1, C.ink);
    for (let i = 0; i < 4; i++) rect(ctx, 12 + i * 6, 24, 3, 2, C.amber);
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

interface Ev {
  f: number;
  x: number;
  y: number;
  seed: number;
}

interface Foe {
  kind: number; // 0 skiff, 1 gunboat
  x: number;
  y: number;
  y0: number;
  t: number;
  hp: number;
  flash: number;
  fire: number;
}

function simulate(r: Rng) {
  const dt = 1 / FPS;
  const WARM = 60;
  const ship = new Int16Array(NF * 2);
  const foes = new Int16Array(NF * MAXE * 3);
  const eb = new Int16Array(NF * MAXB * 2);
  const ebN = new Uint8Array(NF);
  const sh = new Int16Array(NF * MAXS * 2);
  const shN = new Uint8Array(NF);
  const charge = new Uint8Array(NF);
  const score = new Int32Array(NF);
  const booms: Ev[] = [];
  const bursts: Ev[] = [];

  let sx = 34;
  let sy = 45;
  let vy = 0;
  let list: Foe[] = [];
  let bul: { x: number; y: number; vx: number; vy: number }[] = [];
  let shots: { x: number; y: number }[] = [];
  let live: { f: number; x: number; y: number }[] = [];
  let fireT = 0;
  let ch = 0;
  let sc = 48210;
  let nextWave = 0.3;
  let nextBoat = 5;

  for (let f = 0; f < WARM + NF; f++) {
    const rec = f - WARM;
    // spawns
    nextWave -= dt;
    if (nextWave <= 0) {
      nextWave = 2.0 + r() * 1.0;
      const y0 = 16 + r() * 40;
      for (let i = 0; i < 4; i++) list.push({ kind: 0, x: PW + 10 + i * 14, y: y0, y0, t: -i * 0.1, hp: 5, flash: 0, fire: 1 + r() * 2 });
    }
    nextBoat -= dt;
    if (nextBoat <= 0 && !list.some((e) => e.kind === 1)) {
      nextBoat = 7 + r() * 2;
      list.push({ kind: 1, x: PW + 26, y: 24 + r() * 26, y0: 0, t: 0, hp: 26, flash: 0, fire: 1.4 });
    }
    // enemies
    for (const e of list) {
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.kind === 0) {
        e.x -= 30 * dt;
        e.y = e.y0 + Math.sin(e.t * 2.6) * 10;
      } else {
        e.x = e.t < 2 ? PW + 26 - (PW + 26 - 128) * (1 - Math.pow(1 - e.t / 2, 3)) : e.t < 8 ? 128 + Math.sin(e.t) * 3 : e.x - 30 * dt;
        e.y += Math.max(-8 * dt, Math.min(8 * dt, sy - e.y));
      }
      e.fire -= dt;
      if (e.fire <= 0 && e.x < PW - 4 && e.x > sx + 30) {
        e.fire = e.kind === 1 ? 1.6 : 2.5 + r() * 2;
        if (e.kind === 1 || r() < 0.5) {
          const a = Math.atan2(sy - e.y, sx - e.x);
          const n = e.kind === 1 ? 3 : 1;
          for (let k = 0; k < n; k++) {
            const aa = a + (k - (n - 1) / 2) * 0.22;
            if (bul.length < MAXB) bul.push({ x: e.x - (e.kind ? 20 : 6), y: e.y + (e.kind ? 9 : 0), vx: Math.cos(aa) * 42, vy: Math.sin(aa) * 42 });
          }
        }
      }
    }
    // ship AI
    let ty = 45;
    let best = 1e9;
    for (const e of list) {
      if (e.x < sx + 20 || e.x > PW) continue;
      const d = e.x - sx + Math.abs(e.y - sy) * 0.5;
      if (d < best) {
        best = d;
        ty = e.y;
      }
    }
    let push = 0;
    for (const b of bul) {
      const fx = b.x + b.vx * 0.35;
      const fy = b.y + b.vy * 0.35;
      if (Math.abs(fx - sx) < 16 && Math.abs(fy - sy) < 9) push += fy < sy ? 1 : -1;
    }
    const want = Math.max(-34, Math.min(34, (ty + Math.sin(f * dt * 1.7) * 6 - sy) * 2 + push * 50));
    vy += Math.max(-180 * dt, Math.min(180 * dt, want - vy));
    sy = Math.max(12, Math.min(PH - 10, sy + vy * dt));
    sx = 34 + Math.sin(f * dt * 0.7) * 6;
    // fire + charge rhythm
    fireT -= dt;
    if (fireT <= 0) {
      fireT = 0.13;
      if (shots.length < MAXS - 2) {
        shots.push({ x: sx + 14, y: sy - 2 });
        shots.push({ x: sx + 14, y: sy + 2 });
      }
    }
    ch += dt / 1.6;
    if (ch >= 1.25) {
      ch = 0;
      live.push({ f: rec, x: sx + 16, y: sy });
      if (rec >= 0) bursts.push({ f: rec, x: sx + 16, y: sy, seed: 0 });
    }
    const kill = (e: Foe) => {
      e.hp = 0;
      sc += e.kind ? 1000 : 100;
      if (rec >= 0) booms.push({ f: rec, x: e.x, y: e.y, seed: Math.floor(r() * 1e6) + (e.kind ? 1 : 0) * 0 });
      if (e.kind === 1 && rec >= 0) {
        booms.push({ f: rec + 3, x: e.x - 10, y: e.y + 6, seed: Math.floor(r() * 1e6) });
        booms.push({ f: rec + 6, x: e.x + 9, y: e.y - 4, seed: Math.floor(r() * 1e6) });
      }
    };
    // bolts
    const keep: { x: number; y: number }[] = [];
    for (const s of shots) {
      s.x += 140 * dt;
      if (s.x > PW + 6) continue;
      let hit = false;
      for (const e of list) {
        if (e.hp <= 0) continue;
        const hw = e.kind ? 20 : 7;
        const hh = e.kind ? 13 : 5;
        if (Math.abs(e.x - s.x) < hw && Math.abs(e.y - s.y) < hh) {
          hit = true;
          e.hp--;
          e.flash = 0.06;
          if (e.hp <= 0) kill(e);
          break;
        }
      }
      if (!hit) keep.push(s);
    }
    shots = keep;
    // bursts sweep through everything
    live = live.filter((b) => {
      const bx = b.x + (f - WARM - b.f) * dt * 150;
      for (const e of list) {
        if (e.hp > 0 && Math.abs(e.x - bx) < (e.kind ? 22 : 8) && Math.abs(e.y - b.y) < (e.kind ? 16 : 12)) {
          e.hp -= e.kind ? 6 : 9;
          e.flash = 0.06;
          if (e.hp <= 0) kill(e);
        }
      }
      bul = bul.filter((q) => !(Math.abs(q.x - bx) < 6 && Math.abs(q.y - b.y) < 12));
      return bx < PW + 20;
    });
    list = list.filter((e) => e.hp > 0 && e.x > -30);
    bul = bul.filter((b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      return b.x > -6 && b.x < PW + 6 && b.y > -6 && b.y < PH + 6;
    });

    if (rec < 0) continue;
    ship[rec * 2] = Math.round(sx * 4);
    ship[rec * 2 + 1] = Math.round(sy * 4);
    for (let i = 0; i < Math.min(MAXE, list.length); i++) {
      const e = list[i];
      const o = (rec * MAXE + i) * 3;
      foes[o] = Math.round(e.x);
      foes[o + 1] = Math.round(e.y);
      foes[o + 2] = 1 + e.kind * 2 + (e.flash > 0 ? 1 : 0);
    }
    ebN[rec] = Math.min(MAXB, bul.length);
    for (let i = 0; i < ebN[rec]; i++) {
      eb[(rec * MAXB + i) * 2] = Math.round(bul[i].x);
      eb[(rec * MAXB + i) * 2 + 1] = Math.round(bul[i].y);
    }
    shN[rec] = Math.min(MAXS, shots.length);
    for (let i = 0; i < shN[rec]; i++) {
      sh[(rec * MAXS + i) * 2] = Math.round(shots[i].x);
      sh[(rec * MAXS + i) * 2 + 1] = Math.round(shots[i].y);
    }
    charge[rec] = Math.round(Math.min(1, ch) * 255);
    score[rec] = sc;
  }
  return { ship, foes, eb, ebN, sh, shN, charge, score, booms, bursts };
}

function build(r: Rng) {
  const sim = simulate(r);
  return {
    ...sim,
    sky: surface(PW, PH, (ctx) => {
      const n = SKY.length;
      const bh = 64 / n;
      for (let i = 0; i < n; i++) {
        const y0 = Math.round(i * bh);
        rect(ctx, 0, y0, PW, PH - y0, SKY[i]);
        if (i > 0) for (let x = i & 1; x < PW; x += 2) rect(ctx, x, y0 - 1, 1, 1, SKY[i]);
      }
    }),
    far: cloudStrip(30, ["#9d76de", "#b98cff", "#7a5ac8"], 11, 5, 4, 8),
    mid: cloudStrip(30, ["#d6a8f0", "#ffd2f0", "#9d76de"], 23, 5, 5, 9),
    near: cloudStrip(26, ["#ffe6f7", "#ffffff", "#c99be8"], 37, 4, 5, 10),
    isle: island(),
    shipImg: sprite(SHIP, SHIP_PAL),
    skiff: sprite(SKIFF, SKIFF_PAL),
    skiffW: sprite(SKIFF, { o: "#ffffff", i: "#ffffff", v: "#ffffff", a: "#ffffff", y: "#ffffff", c: "#ffffff", W: "#ffffff" }),
    boat: gunboat(),
    bullet: sprite([".ooo.", "oaaao", "oaWao", "oaaao", ".ooo."], { o: C.ink, a: C.amber, W: "#ffffff" }),
    life: sprite(["..l....", "...l...", "cwwwwkw", "...l...", "..l...."], { l: C.lilac, c: C.cyan, w: "#f4e8ff", k: C.cyan }),
    gSun: glowSurf("#ffe2a8", 40, 0.6),
    gPink: glowSurf(C.rose, 8, 0.6),
    gCyan: glowSurf(C.cyan, 8, 0.6),
    gAmber: glowSurf(C.amber, 12, 0.7),
    gWhite: glowSurf("#ffffff", 10, 0.9),
  };
}

type State = ReturnType<typeof build>;

function layer(ctx: Ctx, img: CanvasImageSource & { width: number }, off: number, y: number): void {
  const o = Math.floor(((off % PW) + PW) % PW);
  ctx.drawImage(img, -o, y);
  ctx.drawImage(img, PW - o, y);
}

function paint(ctx: Ctx, t: number, s: State): void {
  const f = ((Math.floor(t * FPS) % NF) + NF) % NF;
  const tl = ((t % LOOP) + LOOP) % LOOP;

  // dawn sky, sun and drifting cloud layers (speeds loop every 24 s)
  ctx.drawImage(s.sky, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gSun, 92, 18, 80, 80);
  ctx.globalCompositeOperation = "source-over";
  disc(ctx, 132, 57, 9, "#ffe2a8");
  disc(ctx, 131, 56, 7, "#fff3d6");
  layer(ctx, s.far, tl * (PW / LOOP), 56);
  for (let k = 0; k < 2; k++) {
    const ix = PW + 30 - ((tl * ((PW + 60) / LOOP) * 2 + k * (PW + 60) * 0.5) % (PW + 60));
    const iy = k ? 30 : 20;
    ctx.drawImage(s.isle, Math.round(ix), iy);
    for (let yy = 0; yy < 30; yy++) {
      const ph = Math.floor(t * 30 + yy) % 4;
      ctx.globalAlpha = 1 - yy / 30;
      rect(ctx, Math.round(ix) + 28, iy + 10 + yy, 2, 1, ph === 0 ? "#ffffff" : ph === 2 ? "#c9f3ff" : C.cyan);
    }
    ctx.globalAlpha = 1;
  }
  layer(ctx, s.mid, tl * ((PW * 2) / LOOP), 66);
  layer(ctx, s.near, tl * ((PW * 5) / LOOP), 76);

  // enemies
  for (let i = 0; i < MAXE; i++) {
    const o = (f * MAXE + i) * 3;
    const st = s.foes[o + 2];
    if (!st) continue;
    const x = s.foes[o];
    const y = s.foes[o + 1];
    if (st >= 3) {
      const pp = Math.floor(t * 30) % 2;
      rect(ctx, x + 22, y + 4 - (pp ? 4 : 1), 2, pp ? 9 : 3, C.ink);
      draw(ctx, s.boat, x - 23, y - 15);
      if (st === 4) {
        ctx.globalAlpha = 0.5;
        ctx.globalCompositeOperation = "lighter";
        draw(ctx, s.boat, x - 23, y - 15);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
    } else draw(ctx, st === 2 ? s.skiffW : s.skiff, x - 7, y - 4);
  }

  // pink bolts
  const sn = s.shN[f];
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < sn; i++) ctx.drawImage(s.gPink, s.sh[(f * MAXS + i) * 2] - 7, s.sh[(f * MAXS + i) * 2 + 1] - 4, 14, 8);
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < sn; i++) {
    const x = s.sh[(f * MAXS + i) * 2];
    const y = s.sh[(f * MAXS + i) * 2 + 1];
    rect(ctx, x - 5, y - 1, 8, 2, C.rose);
    rect(ctx, x - 3, y, 6, 1, "#ffffff");
  }

  // charge bursts (crescents)
  for (const b of s.bursts) {
    const age = ((((f - b.f) % NF) + NF) % NF) / FPS;
    const bx = b.x + age * 150;
    if (bx > PW + 20) continue;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gWhite, bx - 16, b.y - 16, 32, 32);
    ctx.globalCompositeOperation = "source-over";
    for (let rr = -11; rr <= 11; rr++) {
      const k = Math.abs(rr) / 11;
      const cx = Math.round(bx + (1 - k * k) * 4);
      rect(ctx, cx - 5, b.y + rr, 2, 1, k > 0.8 ? C.rose : C.pink);
      rect(ctx, cx - 3, b.y + rr, 3, 1, "#ffffff");
    }
  }

  // the wing
  const sx = s.ship[f * 2] / 4;
  const sy = s.ship[f * 2 + 1] / 4;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gCyan, sx - 22, sy - 7, 14, 14);
  ctx.globalCompositeOperation = "source-over";
  draw(ctx, s.shipImg, sx - 15, sy - 9);
  const ch = s.charge[f] / 255;
  if (ch > 0.15) {
    const cr = 1 + ch * 4;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(ch >= 1 ? s.gWhite : s.gPink, sx + 17 - cr * 2, sy - cr * 2, cr * 4, cr * 4);
    ctx.globalCompositeOperation = "source-over";
  }

  // explosions
  for (const b of s.booms) {
    const age = ((((f - b.f) % NF) + NF) % NF) / FPS;
    if (age >= 0.55) continue;
    const k = age / 0.55;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 1 - k;
    const rr = 6 + k * 10;
    ctx.drawImage(s.gAmber, b.x - rr * 1.3, b.y - rr * 1.3, rr * 2.6, rr * 2.6);
    if (age < 0.1) ctx.drawImage(s.gWhite, b.x - 8, b.y - 8, 16, 16);
    ctx.globalAlpha = 1;
    let seed = b.seed;
    for (let i = 0; i < 10; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const a = (seed / 0x7fffffff) * Math.PI * 2;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const d = (12 + (seed / 0x7fffffff) * 22) * (1 - Math.exp(-age * 6));
      rect(ctx, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 1, 1, k < 0.3 ? "#ffffff" : k < 0.6 ? "#ffe2a8" : C.amber);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // enemy shot
  const bn = s.ebN[f];
  for (let i = 0; i < bn; i++) draw(ctx, s.bullet, s.eb[(f * MAXB + i) * 2] - 2, s.eb[(f * MAXB + i) * 2 + 1] - 2);

  // HUD
  rect(ctx, 0, 0, PW, 8, rgba(C.ink, 0.45));
  text(ctx, pad(s.score[f], 7), 3, 2, "#ffffff", 1, "left", C.ink);
  for (let i = 0; i < 3; i++) draw(ctx, s.life, PW - 9 - i * 9, 2);
  rect(ctx, 3, PH - 5, 26, 3, C.ink);
  rect(ctx, 4, PH - 4, Math.round(24 * Math.min(1, ch)), 1, ch >= 1 ? "#ffffff" : C.rose);
}

export default scene({
  setup(r) {
    const s = build(r);
    paint(surface(PW, PH).getContext("2d") as Ctx, 0, s);
    return s;
  },
  draw: paint,
});
