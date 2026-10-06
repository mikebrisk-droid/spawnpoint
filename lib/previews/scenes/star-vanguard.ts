import { PH, PW, draw, pad, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract mode: a short Star Vanguard sortie is simulated once in setup
// (V formations, aimed bullets, the fighter weaving and shooting, power-up
// capsules) and recorded at 30 fps. draw() replays the recording, so every
// frame is a pure function of t. Backgrounds scroll at loop-safe speeds.

const FPS = 30;
const NF = 720; // 24 s recording
const MAXD = 7;
const MAXB = 40;
const MAXS = 40;

const C = {
  void: "#02040f",
  navy: "#0a1640",
  deep: "#1d3a8a",
  blue: "#4d8bff",
  sky: "#a9c6ff",
  orange: "#ff8a3d",
  yellow: "#ffe066",
  white: "#e8f0ff",
  cyan: "#7fe8ff",
  rust: "#c2452a",
  maroon: "#6a1f1a",
};

function mirror(rows: string[]): string[] {
  return rows.map((r) => r + r.slice(0, -1).split("").reverse().join(""));
}

// Same pixel maps as the game.
const SHIP = mirror([
  "........W",
  ".......nw",
  ".......lw",
  "......nlw",
  "......dkc",
  "......dkc",
  ".....ndkk",
  ".....dwlw",
  "....ndwlw",
  "...ndbwlw",
  "..ndbbwll",
  ".ndbbwwll",
  "obbbwwlld",
  "nbwwwldbd",
  "nddnnldbb",
  "....ndwbb",
  ".....ndd.",
]);
const SHIP_PAL = { W: "#ffffff", w: C.white, l: C.sky, b: C.blue, d: C.deep, n: C.navy, c: C.cyan, k: "#14408a", o: C.orange };
const DART = mirror([
  "m......",
  "mr.....",
  "mor....",
  ".mor..m",
  ".moor.m",
  "..moorr",
  "..mrsyy",
  "...mryW",
  "....mry",
  "....mro",
  ".....mo",
  "......o",
]);
const ENEMY_PAL = { m: C.maroon, r: C.rust, o: C.orange, y: C.yellow, W: "#ffffff", s: "#ffc89a" };
const LIFE = mirror(["..w", ".lw", "obb", "d.d"]);

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, py: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const y0 = ((iy % py) + py) % py;
  const y1 = (y0 + 1) % py;
  const a = hash2(ix, y0, s);
  const b = hash2(ix + 1, y0, s);
  const c = hash2(ix, y1, s);
  const d = hash2(ix + 1, y1, s);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

interface Boom {
  f: number;
  x: number;
  y: number;
  seed: number;
}

interface Sim {
  ship: Int16Array;
  darts: Int16Array;
  eb: Int16Array;
  ebN: Uint8Array;
  sh: Int16Array;
  shN: Uint8Array;
  pk: Int16Array;
  score: Int32Array;
  booms: Boom[];
  rings: Boom[];
}

interface Dart {
  x: number;
  y: number;
  ox: number;
  oy: number;
  hp: number;
  alive: boolean;
  flash: number;
  fire: number;
}

function simulate(r: Rng): Sim {
  const dt = 1 / FPS;
  const WARM = 75;
  const total = WARM + NF;
  const out: Sim = {
    ship: new Int16Array(NF * 2),
    darts: new Int16Array(NF * MAXD * 3),
    eb: new Int16Array(NF * MAXB * 2),
    ebN: new Uint8Array(NF),
    sh: new Int16Array(NF * MAXS * 2),
    shN: new Uint8Array(NF),
    pk: new Int16Array(NF * 2),
    score: new Int32Array(NF),
    booms: [],
    rings: [],
  };
  let sx = 80;
  let sy = 74;
  let svx = 0;
  let darts: Dart[] = [];
  let form = { cx: 80, t: 0, hy: 18, wait: 0 };
  let eb: { x: number; y: number; vx: number; vy: number }[] = [];
  let shots: { x: number; y: number }[] = [];
  let pick: { x: number; y: number; t: number } | null = null;
  let score = 12450;
  let fireT = 0;
  let lastX = 80;
  let lastY = 30;
  let time = 0;

  const spawnForm = () => {
    const n = r() < 0.3 ? 5 : 7;
    const half = ((n - 1) / 2) * 14;
    form = { cx: half + 12 + r() * (PW - 2 * half - 24), t: 0, hy: 30 + r() * 6, wait: 0 };
    darts = [];
    for (let i = 0; i < n; i++) {
      const k = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? -1 : 1);
      darts.push({ x: form.cx + k * 14, y: -20, ox: k * 14, oy: -Math.abs(k) * 6, hp: 5, alive: true, flash: 0, fire: 0.5 + r() * 1.8 });
    }
  };
  spawnForm();

  for (let f = 0; f < total; f++) {
    const rec = f - WARM;
    time += dt;
    form.t += dt;

    // formation
    let alive = 0;
    for (const d of darts) {
      if (!d.alive) continue;
      alive++;
      const ft = form.t;
      const e = Math.min(1, ft / 1.3);
      const ease = 1 - (1 - e) * (1 - e) * (1 - e);
      d.y = -24 + (form.hy + 24) * ease + d.oy + Math.sin(ft * 2) * 1.5;
      d.x = form.cx + Math.sin(ft * 0.9) * 10 + d.ox;
      if (d.flash > 0) d.flash -= dt;
      d.fire -= dt;
      if (d.fire <= 0 && ft > 1.3) {
        d.fire = 1.5 + r() * 1.6;
        const a = Math.atan2(sy - d.y, sx - d.x);
        if (eb.length < MAXB) eb.push({ x: d.x, y: d.y + 5, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 });
      }
    }
    if (alive === 0) {
      if (form.wait === 0) {
        form.wait = 1.1;
        pick = { x: lastX, y: lastY, t: 0 };
      }
      form.wait -= dt;
      if (form.wait <= 0.0001) spawnForm();
    }

    // ship AI: line up under the lowest fighter, grab capsules, dodge bullets
    let tx = 80;
    let low = -99;
    for (const d of darts) {
      if (d.alive && d.y > low && d.y > 0) {
        low = d.y;
        tx = d.x;
      }
    }
    let ty = 74 + Math.sin(time * 1.3) * 3;
    if (pick) {
      tx = pick.x;
      ty = Math.max(52, Math.min(76, pick.y + 4));
    }
    let push = 0;
    for (const b of eb) {
      if (b.y < sy - 26 || b.y > sy + 4) continue;
      const fx = b.x + b.vx * 0.3;
      if (Math.abs(fx - sx) < 9) push += fx < sx ? 1 : -1;
    }
    const want = Math.max(-62, Math.min(62, (tx - sx) * 3 + push * 70));
    svx += Math.max(-260 * dt, Math.min(260 * dt, want - svx));
    sx = Math.max(10, Math.min(PW - 10, sx + svx * dt));
    sy += (ty - sy) * Math.min(1, dt * 3);

    // shooting
    fireT -= dt;
    if (fireT <= 0) {
      fireT = 0.1;
      if (shots.length < MAXS - 2) {
        shots.push({ x: sx - 3, y: sy - 9 });
        shots.push({ x: sx + 3, y: sy - 9 });
      }
    }
    const keep: { x: number; y: number }[] = [];
    for (const s of shots) {
      s.y -= 170 * dt;
      if (s.y < -8) continue;
      let hit = false;
      for (const d of darts) {
        if (!d.alive || Math.abs(d.x - s.x) > 6 || Math.abs(d.y - s.y) > 6) continue;
        hit = true;
        d.hp--;
        d.flash = 0.07;
        if (d.hp <= 0) {
          d.alive = false;
          score += 100;
          lastX = d.x;
          lastY = d.y;
          out.booms.push({ f: rec, x: d.x, y: d.y, seed: Math.floor(r() * 1e6) });
        }
        break;
      }
      if (!hit) keep.push(s);
    }
    shots = keep;
    eb = eb.filter((b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      return b.y < PH + 4 && b.x > -4 && b.x < PW + 4 && b.y > -6;
    });
    if (pick) {
      pick.t += dt;
      pick.y += 16 * dt;
      pick.x += Math.sin(pick.t * 3) * 10 * dt;
      if (Math.abs(pick.x - sx) < 8 && Math.abs(pick.y - sy) < 9) {
        out.rings.push({ f: rec, x: pick.x, y: pick.y, seed: 0 });
        score += 500;
        pick = null;
      } else if (pick.y > PH + 8) pick = null;
    }

    if (rec < 0) continue;
    out.ship[rec * 2] = Math.round(sx * 4);
    out.ship[rec * 2 + 1] = Math.round(sy * 4);
    for (let i = 0; i < MAXD; i++) {
      const d = darts[i];
      const o = (rec * MAXD + i) * 3;
      if (!d || !d.alive) continue;
      out.darts[o] = Math.round(d.x);
      out.darts[o + 1] = Math.round(d.y);
      out.darts[o + 2] = d.flash > 0 ? 2 : 1;
    }
    out.ebN[rec] = Math.min(MAXB, eb.length);
    for (let i = 0; i < out.ebN[rec]; i++) {
      out.eb[(rec * MAXB + i) * 2] = Math.round(eb[i].x);
      out.eb[(rec * MAXB + i) * 2 + 1] = Math.round(eb[i].y);
    }
    out.shN[rec] = Math.min(MAXS, shots.length);
    for (let i = 0; i < out.shN[rec]; i++) {
      out.sh[(rec * MAXS + i) * 2] = Math.round(shots[i].x);
      out.sh[(rec * MAXS + i) * 2 + 1] = Math.round(shots[i].y);
    }
    out.pk[rec * 2] = pick ? Math.round(pick.x) : -999;
    out.pk[rec * 2 + 1] = pick ? Math.round(pick.y) : -999;
    out.score[rec] = score;
  }
  out.booms = out.booms.filter((b) => b.f >= 0);
  out.rings = out.rings.filter((b) => b.f >= 0);
  return out;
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

function makeNebula() {
  // Loop-safe strip: periodic in y with period PH.
  return surface(PW, PH, (ctx) => {
    const pal = ["#050b26", "#0a1640", "#12276a", "#1d3a8a", "#2c56b0"];
    for (let y = 0; y < PH; y++) {
      for (let x = 0; x < PW; x++) {
        let v = vnoise(x / 30, y / 30, 3, 21) * 0.6 + vnoise(x / 15, y / 15, 6, 22) * 0.28 + vnoise(x / 7.5, y / 7.5, 12, 23) * 0.12;
        const ridge = 1 - Math.abs(vnoise(x / 45, y / 45, 2, 24) * 2 - 1);
        v = v * 0.65 + ridge * 0.4 + (x / PW) * 0.08;
        const th = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.1;
        const l = v + th;
        const k = l < 0.48 ? 0 : l < 0.58 ? 1 : l < 0.68 ? 2 : l < 0.78 ? 3 : 4;
        ctx.fillStyle = pal[k];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function makePlanet(r: number) {
  const s = r * 2 + 20;
  return surface(s, s, (ctx) => {
    const cx = s / 2;
    const cy = s / 2;
    const gr = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r + 10);
    gr.addColorStop(0, rgba(C.blue, 0.6));
    gr.addColorStop(1, rgba(C.blue, 0));
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, s, s);
    const cols = ["#060c2e", C.navy, C.deep, "#2f5fc0", C.blue, C.sky];
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = (x + 0.5 - cx) / r;
        const dy = (y + 0.5 - cy) / r;
        const dd = dx * dx + dy * dy;
        if (dd > 1) continue;
        const nz = Math.sqrt(1 - dd);
        const lit = -0.62 * dx - 0.5 * dy + 0.6 * nz;
        const band = Math.sin(dy * 8 + Math.sin(dx * 4 + dy * 2) * 0.9) * 0.14 + (vnoise(x / 5, y / 2.5, 999, 3) - 0.5) * 0.2;
        const v = lit * 0.9 + band + 0.25;
        const th = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.22;
        let k = Math.max(0, Math.min(5, Math.floor((v + th) * 5)));
        if (dd > 0.82 && lit > 0.15) k = Math.min(5, k + 1);
        ctx.fillStyle = cols[k];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.35);
    ctx.strokeStyle = rgba(C.sky, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.6, r * 0.3, 0, Math.PI * 0.02, Math.PI * 0.98);
    ctx.stroke();
    ctx.restore();
  });
}

function boomAt(ctx: Ctx, b: Boom, age: number, s: { gOrange: CanvasImageSource; gWhite: CanvasImageSource }) {
  // age in seconds, 0..0.6
  const k = age / 0.6;
  const fr = 1 - k;
  ctx.globalCompositeOperation = "lighter";
  const r = 6 + k * 10;
  ctx.globalAlpha = fr;
  ctx.drawImage(s.gOrange, b.x - r * 1.4, b.y - r * 1.4, r * 2.8, r * 2.8);
  if (age < 0.12) ctx.drawImage(s.gWhite, b.x - 8, b.y - 8, 16, 16);
  ctx.globalAlpha = 1;
  let seed = b.seed;
  for (let i = 0; i < 12; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const a = (seed / 0x7fffffff) * Math.PI * 2;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const sp = 14 + (seed / 0x7fffffff) * 30;
    const d = sp * (1 - Math.exp(-age * 6)) / 1.2;
    const c = k < 0.2 ? "#ffffff" : k < 0.45 ? C.yellow : k < 0.7 ? C.orange : C.rust;
    const sz = i < 6 && k < 0.5 ? 2 : 1;
    rect(ctx, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, sz, sz, c);
  }
  ctx.globalCompositeOperation = "source-over";
}

function build(r: Rng) {
  const sim = simulate(r);
  const stars = Array.from({ length: 70 }, (_, i) => ({
    x: Math.floor(r() * PW),
    y: r() * PH,
    z: i < 40 ? 0 : i < 60 ? 1 : 2,
  }));
  return {
    ...sim,
    stars,
    neb: makeNebula(),
    planet: makePlanet(24),
    shipImg: sprite(SHIP, SHIP_PAL),
    dart: sprite(DART, ENEMY_PAL),
    dartW: sprite(DART, { m: "#ffffff", r: "#ffffff", o: "#ffffff", y: "#ffffff", W: "#ffffff", s: "#ffffff" }),
    life: sprite(LIFE, { w: C.white, l: C.sky, b: C.blue, d: C.deep, o: C.orange }),
    bullet: sprite([".ooo.", "oyyyo", "oyWyo", "oyyyo", ".ooo."], { o: C.orange, y: C.yellow, W: "#ffffff" }),
    capsule: sprite(
      [".rrrrrrr.", "rooooooor", "rooWWWoor", "rooWooWor", "rooWWWoor", "rooWoooor", "rooWoooor", "rooooooor", ".rrrrrrr."],
      { r: C.maroon, o: C.orange, W: "#ffffff" },
    ),
    gOrange: glowSurf(C.orange, 16, 0.65),
    gWhite: glowSurf("#ffffff", 8, 0.9),
    gCyan: glowSurf(C.cyan, 6, 0.5),
    gYellow: glowSurf(C.yellow, 5, 0.5),
    gBlue: glowSurf(C.blue, 30, 0.35),
    vignette: surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(PW / 2, PH / 2, 40, PW / 2, PH / 2, 100);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    }),
  };
}

type State = ReturnType<typeof build>;

function paint(ctx: Ctx, t: number, s: State): void {
  const f = ((Math.floor(t * FPS) % NF) + NF) % NF;
  const tl = (((t % 24) + 24) % 24);

  // background: nebula strip, planet, parallax stars (all loop every 24 s)
  const off = Math.floor((tl * 11.25) % PH);
  ctx.drawImage(s.neb, 0, off - PH);
  ctx.drawImage(s.neb, 0, off);
  ctx.drawImage(s.gBlue, 96, -20, 80, 80);
  ctx.drawImage(s.planet, 114, -10);
  for (const st of s.stars) {
    const sp = st.z === 0 ? 7.5 : st.z === 1 ? 15 : 37.5;
    const y = Math.floor((st.y + tl * sp) % PH);
    if (st.z === 0) rect(ctx, st.x, y, 1, 1, "#4a64aa");
    else if (st.z === 1) rect(ctx, st.x, y, 1, 1, C.sky);
    else rect(ctx, st.x, y, 1, 2, C.white);
  }

  // power-up capsule
  const pkx = s.pk[f * 2];
  const pky = s.pk[f * 2 + 1];
  if (pkx > -900) {
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gOrange, pkx - 10, pky - 10, 20, 20);
    ctx.globalCompositeOperation = "source-over";
    draw(ctx, s.capsule, pkx - 4, pky - 4);
  }

  // enemy fighters
  for (let i = 0; i < MAXD; i++) {
    const o = (f * MAXD + i) * 3;
    const st = s.darts[o + 2];
    if (!st) continue;
    draw(ctx, st === 2 ? s.dartW : s.dart, s.darts[o] - 6, s.darts[o + 1] - 6);
  }

  // player shots
  const sn = s.shN[f];
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < sn; i++) {
    const x = s.sh[(f * MAXS + i) * 2];
    const y = s.sh[(f * MAXS + i) * 2 + 1];
    ctx.drawImage(s.gCyan, x - 3, y - 3, 7, 10);
  }
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < sn; i++) {
    const x = s.sh[(f * MAXS + i) * 2];
    const y = s.sh[(f * MAXS + i) * 2 + 1];
    rect(ctx, x, y, 1, 5, "#ffffff");
    rect(ctx, x - 1, y + 1, 1, 3, C.cyan);
    rect(ctx, x + 1, y + 1, 1, 3, C.cyan);
  }

  // the fighter + thruster
  const sx = s.ship[f * 2] / 4;
  const sy = s.ship[f * 2 + 1] / 4;
  const fl = 3 + (Math.floor(t * 30) % 3);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.gOrange, sx - 9, sy + 1, 18, 18);
  ctx.globalCompositeOperation = "source-over";
  rect(ctx, sx - 2, sy + 9, 2, fl, C.orange);
  rect(ctx, sx + 1, sy + 9, 2, fl, C.orange);
  rect(ctx, sx - 2, sy + 9, 2, fl - 2, C.yellow);
  rect(ctx, sx + 1, sy + 9, 2, fl - 2, C.yellow);
  draw(ctx, s.shipImg, sx - 8, sy - 8);

  // explosions + pickup rings
  for (const b of s.booms) {
    const age = (((f - b.f) % NF) + NF) % NF / FPS;
    if (age < 0.6) boomAt(ctx, b, age, s);
  }
  for (const rg of s.rings) {
    const age = (((f - rg.f) % NF) + NF) % NF / FPS;
    if (age >= 0.4) continue;
    const rr = 3 + age * 40;
    ctx.globalAlpha = 1 - age / 0.4;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      rect(ctx, rg.x + Math.cos(a) * rr, rg.y + Math.sin(a) * rr, 1, 1, C.yellow);
    }
    ctx.globalAlpha = 1;
  }

  // enemy bullets on top so they always read
  const bn = s.ebN[f];
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < bn; i++) {
    ctx.drawImage(s.gYellow, s.eb[(f * MAXB + i) * 2] - 5, s.eb[(f * MAXB + i) * 2 + 1] - 5, 10, 10);
  }
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < bn; i++) draw(ctx, s.bullet, s.eb[(f * MAXB + i) * 2] - 2, s.eb[(f * MAXB + i) * 2 + 1] - 2);

  ctx.drawImage(s.vignette, 0, 0);

  // HUD
  text(ctx, "1UP", 3, 2, C.orange, 1, "left", C.void);
  text(ctx, pad(s.score[f], 6), 17, 2, C.white, 1, "left", C.void);
  for (let i = 0; i < 3; i++) draw(ctx, s.life, PW - 8 - i * 7, 2);
}

export default scene({
  setup(r) {
    const s = build(r);
    // Warm caches (surface uploads, gradients) so the first wall frame is cheap.
    paint(surface(PW, PH).getContext("2d") as Ctx, 0, s);
    return s;
  },
  draw: paint,
});
