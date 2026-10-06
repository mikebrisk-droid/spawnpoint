import { PH, PW, line, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: a turret-style AI ship sits mid-screen and clears waves of
// rocks during setup (60 Hz). Rocks, bullets and explosions are stored as
// birth/death records with linear motion, so draw() is a pure function of t.

const FPS = 60;
const N = FPS * 84;
const CX = PW / 2;
const CY = PH / 2 + 2;
const ROCK_R = [0, 2.6, 5, 9];
const BULLET_V = 150;
const TAU = Math.PI * 2;

const BG = "#05030c";
const NEB1 = "#1a0f33";
const NEB2 = "#4a2a8a";
const VIOLET = "#9b6bff";
const CYAN = "#5bf0ff";
const WHITE = "#c9d4ff";

interface Rock {
  b: number;
  d: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  size: number;
  verts: number[];
}
interface Bullet {
  b: number;
  d: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface Boom {
  f: number;
  x: number;
  y: number;
  size: number;
}

const wrapX = (x: number) => ((x % PW) + PW) % PW;
const wrapY = (y: number) => ((y % PH) + PH) % PH;
const wrapD = (d: number, s: number) => (d > s / 2 ? d - s : d < -s / 2 ? d + s : d);

function makeRock(r: Rng, f: number, x: number, y: number, size: number, vx: number, vy: number): Rock {
  const rad = ROCK_R[size];
  const n = size === 3 ? 10 : size === 2 ? 8 : 6;
  const dent = Math.floor(r() * n);
  const verts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (r() - 0.5) * 0.3;
    let rr = rad * (0.82 + r() * 0.28);
    if (i === dent) rr = rad * (0.5 + r() * 0.15);
    verts.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return { b: f, d: 1 << 30, x, y, vx, vy, a: r() * TAU, va: (r() - 0.5) * (2.4 / size), size, verts };
}

function rockPos(k: Rock, f: number) {
  const t = (f - k.b) / FPS;
  return [wrapX(k.x + k.vx * t), wrapY(k.y + k.vy * t)];
}

function simulate(r: Rng) {
  const rocks: Rock[] = [];
  const bullets: Bullet[] = [];
  const booms: Boom[] = [];
  const angle = new Float32Array(N);
  const score = new Uint32Array(N);
  const waveOf = new Uint8Array(N);
  let activeRocks: Rock[] = [];
  let activeBullets: Bullet[] = [];
  let a = -Math.PI / 2;
  let cooldown = 0;
  let pts = 0;
  let wave = 2;
  let emptyFor = 0;

  const addRock = (k: Rock) => {
    rocks.push(k);
    activeRocks.push(k);
  };
  const spawnWave = (f: number) => {
    wave++;
    for (let i = 0; i < 5; i++) {
      const edge = r() < 0.5;
      const x = edge ? r() * PW : r() < 0.5 ? 0 : PW - 1;
      const y = edge ? (r() < 0.5 ? 0 : PH - 1) : r() * PH;
      const ang = r() * TAU;
      const sp = 7 + r() * 8;
      addRock(makeRock(r, f, x, y, 3, Math.cos(ang) * sp, Math.sin(ang) * sp));
    }
  };
  const kill = (k: Rock, f: number) => {
    k.d = f;
    const [x, y] = rockPos(k, f);
    booms.push({ f, x, y, size: k.size });
    pts += [0, 100, 50, 20][k.size];
    if (k.size > 1) {
      const sp = Math.hypot(k.vx, k.vy) * 1.4 + 5;
      for (let s = 0; s < 2; s++) {
        const ang = Math.atan2(k.vy, k.vx) + (s ? 1 : -1) * (0.4 + r() * 0.7);
        const v = Math.min(36, sp * (0.8 + r() * 0.4));
        addRock(makeRock(r, f, x, y, k.size - 1, Math.cos(ang) * v, Math.sin(ang) * v));
      }
    }
  };

  spawnWave(0);
  for (let f = 0; f < N; f++) {
    activeRocks = activeRocks.filter((k) => k.d > f);
    activeBullets = activeBullets.filter((b) => b.d > f);
    // Pick the nearest rock and lead it.
    let best: Rock | null = null;
    let bd = 1e9;
    let tx = 0;
    let ty = 0;
    for (const k of activeRocks.slice()) {
      if (k.d <= f) continue;
      const [x, y] = rockPos(k, f);
      const d = Math.hypot(wrapD(x - CX, PW), wrapD(y - CY, PH));
      if (d < ROCK_R[k.size] + 4) {
        kill(k, f); // point-blank: the turret never gets hit
        continue;
      }
      if (d < bd) {
        bd = d;
        best = k;
        const t = d / BULLET_V;
        tx = wrapD(x - CX, PW) + k.vx * t;
        ty = wrapD(y - CY, PH) + k.vy * t;
      }
    }
    if (best) {
      const target = Math.atan2(ty, tx);
      const diff = Math.atan2(Math.sin(target - a), Math.cos(target - a));
      a += Math.max(-4.2 / FPS, Math.min(4.2 / FPS, diff * 0.25));
      cooldown--;
      if (Math.abs(diff) < 0.08 && cooldown <= 0 && activeBullets.length < 4 && bd < 75) {
        cooldown = 15;
        const b = { b: f, d: f + Math.round(0.7 * FPS), x: CX + Math.cos(a) * 5, y: CY + Math.sin(a) * 5, vx: Math.cos(a) * BULLET_V, vy: Math.sin(a) * BULLET_V };
        bullets.push(b);
        activeBullets.push(b);
      }
      emptyFor = 0;
    } else if (++emptyFor > FPS) {
      emptyFor = 0;
      spawnWave(f);
    }
    // Bullet hits.
    for (const b of activeBullets) {
      if (b.d <= f) continue;
      const t = (f - b.b) / FPS;
      const bx = wrapX(b.x + b.vx * t);
      const by = wrapY(b.y + b.vy * t);
      for (const k of activeRocks) {
        if (k.d <= f) continue;
        const [x, y] = rockPos(k, f);
        if (Math.hypot(wrapD(x - bx, PW), wrapD(y - by, PH)) < ROCK_R[k.size] + 1) {
          kill(k, f);
          b.d = f;
          break;
        }
      }
    }
    angle[f] = a;
    score[f] = pts;
    waveOf[f] = wave;
  }
  return { rocks, bullets, booms, angle, score, waveOf };
}

function noise2(r: Rng) {
  const P = 32;
  const tab = Array.from({ length: P * P }, () => r());
  const at = (x: number, y: number) => tab[(((y % P) + P) % P) * P + (((x % P) + P) % P)];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const p = at(xi, yi);
    const q = at(xi + 1, yi);
    const s = at(xi, yi + 1);
    const w = at(xi + 1, yi + 1);
    return p + (q - p) * u + (s - p) * v + (p - q - s + w) * u * v;
  };
}

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function glowDisc(color: string, rad: number, a: number) {
  return surface(rad * 2, rad * 2, (ctx) => {
    const g = ctx.createRadialGradient(rad, rad, 0, rad, rad, rad);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(0.5, rgba(color, a * 0.35));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, rad * 2, rad * 2);
  });
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const n = noise2(r);
    const c0 = hex(BG);
    const c1 = hex(NEB1);
    const c2 = hex(NEB2);
    const c3 = hex(VIOLET);
    const cc = hex(CYAN);
    const mixc = (p: number[], q: number[], t: number) => p.map((v, i) => v + (q[i] - v) * t);
    const bg = surface(PW, PH, (ctx) => {
      // One putImageData instead of 14k fillRects (keeps the first draw cheap).
      const img = ctx.createImageData(PW, PH);
      for (let y = 0; y < PH; y++) {
        for (let x = 0; x < PW; x++) {
          const fx = x / 22;
          const fy = y / 22;
          let d = n(fx, fy) * 0.5 + n(fx * 2, fy * 2) * 0.28 + n(fx * 4, fy * 4) * 0.22;
          const band = 1 - Math.min(1, Math.abs(y / PH - 0.2 - (x / PW) * 0.6) * 2.4);
          d = Math.max(0, Math.min(1, d * 0.6 + band * 0.62 - 0.12));
          let col = d < 0.35 ? mixc(c0, c1, d / 0.35) : d < 0.7 ? mixc(c1, c2, (d - 0.35) / 0.35) : mixc(c2, c3, Math.min(1, (d - 0.7) / 0.45));
          const cy = Math.max(0, Math.min(1, (n(fx * 1.7 + 7, fy * 1.7 + 3) - 0.6) * 3)) * band;
          col = mixc(col, cc, cy * 0.16);
          const o = (y * PW + x) * 4;
          img.data[o] = col[0] | 0;
          img.data[o + 1] = col[1] | 0;
          img.data[o + 2] = col[2] | 0;
          img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      for (let i = 0; i < 70; i++) {
        const b = r();
        rect(ctx, Math.floor(r() * PW), Math.floor(r() * PH), 1, 1, b > 0.8 ? "#ffffff" : b > 0.4 ? "rgba(201,212,255,0.7)" : "rgba(155,107,255,0.7)");
      }
      const v = ctx.createRadialGradient(PW / 2, PH / 2, 25, PW / 2, PH / 2, 100);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(2,1,6,0.45)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, PW, PH);
    });
    const stars = Array.from({ length: 14 }, () => ({ x: Math.floor(r() * PW), y: Math.floor(r() * PH), p: r() * TAU, s: 1.5 + r() * 3 }));
    return {
      ...sim,
      bg,
      stars,
      glows: [null, glowDisc(VIOLET, 6, 0.3), glowDisc(VIOLET, 10, 0.32), glowDisc(VIOLET, 15, 0.34)],
      shipGlow: glowDisc(CYAN, 12, 0.45),
      boomGlow: glowDisc("#ffffff", 14, 0.6),
    };
  },

  draw(ctx, t, s) {
    const f = Math.floor(Math.max(0, t) * FPS) % N;
    ctx.drawImage(s.bg, 0, 0);
    for (const st of s.stars) {
      if (Math.sin(t * st.s + st.p) > 0.2) rect(ctx, st.x, st.y, 1, 1, "#ffffff");
    }

    // Explosions: ring + debris dots.
    for (const bm of s.booms) {
      const d = f - bm.f;
      if (d < 0 || d >= 40) continue;
      const k = d / 40;
      if (d < 12) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 1 - d / 12;
        ctx.drawImage(s.boomGlow, bm.x - 14, bm.y - 14);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        const rr = 2 + d * (0.6 + bm.size * 0.25);
        const steps = 14;
        for (let i = 0; i < steps; i++) {
          const an = (i / steps) * TAU;
          rect(ctx, bm.x + Math.cos(an) * rr, bm.y + Math.sin(an) * rr, 1, 1, rgba(VIOLET, 1 - d / 12));
        }
      }
      const cnt = 5 + bm.size * 3;
      for (let i = 0; i < cnt; i++) {
        const an = ((i * 97 + bm.f * 13) % 360) * (Math.PI / 180);
        const sp = 10 + ((i * 53 + bm.f) % 17) + bm.size * 4;
        const dist = sp * (d / FPS) * (1.6 - k * 0.6);
        rect(ctx, bm.x + Math.cos(an) * dist, bm.y + Math.sin(an) * dist, 1, 1, rgba(i % 3 === 0 ? "#ffffff" : WHITE, 1 - k));
      }
    }

    // Rocks.
    for (const k of s.rocks) {
      if (k.b > f || k.d <= f) continue;
      const tt = (f - k.b) / FPS;
      const x0 = wrapX(k.x + k.vx * tt);
      const y0 = wrapY(k.y + k.vy * tt);
      const ang = k.a + k.va * tt;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const rad = ROCK_R[k.size] + 1;
      const col = k.size === 3 ? "#c4b4ff" : k.size === 2 ? WHITE : "#eef1ff";
      const offs: number[][] = [[0, 0]];
      const ox = x0 < rad ? PW : x0 > PW - rad ? -PW : 0;
      const oy = y0 < rad ? PH : y0 > PH - rad ? -PH : 0;
      if (ox) offs.push([ox, 0]);
      if (oy) offs.push([0, oy]);
      if (ox && oy) offs.push([ox, oy]);
      for (const [dx, dy] of offs) {
        const x = x0 + dx;
        const y = y0 + dy;
        const gl = s.glows[k.size]!;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(gl, Math.round(x - gl.width / 2), Math.round(y - gl.height / 2));
        ctx.globalCompositeOperation = "source-over";
        const v = k.verts;
        const m = v.length / 2;
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m;
          line(ctx, x + v[i * 2] * c - v[i * 2 + 1] * sn, y + v[i * 2] * sn + v[i * 2 + 1] * c, x + v[j * 2] * c - v[j * 2 + 1] * sn, y + v[j * 2] * sn + v[j * 2 + 1] * c, col);
        }
      }
    }

    // Bullets: short cyan-white streaks.
    for (const b of s.bullets) {
      if (b.b > f || b.d <= f) continue;
      const tt = (f - b.b) / FPS;
      const x = wrapX(b.x + b.vx * tt);
      const y = wrapY(b.y + b.vy * tt);
      const l = Math.hypot(b.vx, b.vy);
      rect(ctx, x - (b.vx / l) * 2, y - (b.vy / l) * 2, 1, 1, CYAN);
      rect(ctx, x, y, 1, 1, "#ffffff");
    }

    // Saucer pass every 26 s.
    const sp = (t % 26) - 15;
    if (sp > 0 && sp < 7) {
      const x = -8 + sp * 25;
      const y = 18 + Math.sin(sp * 2.2) * 5;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.shipGlow, Math.round(x - 12), Math.round(y - 12));
      ctx.globalCompositeOperation = "source-over";
      line(ctx, x - 5, y, x + 5, y, CYAN);
      line(ctx, x - 5, y, x - 2, y - 2, CYAN);
      line(ctx, x + 5, y, x + 2, y - 2, CYAN);
      line(ctx, x - 2, y - 2, x + 2, y - 2, CYAN);
      line(ctx, x - 5, y, x - 3, y + 2, CYAN);
      line(ctx, x + 5, y, x + 3, y + 2, CYAN);
      line(ctx, x - 3, y + 2, x + 3, y + 2, CYAN);
      line(ctx, x - 1, y - 3, x + 1, y - 3, CYAN);
    }

    // Ship.
    const a = s.angle[f];
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const P = (lx: number, ly: number): [number, number] => [CX + lx * c - ly * sn, CY + lx * sn + ly * c];
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.shipGlow, CX - 12, CY - 12);
    ctx.globalCompositeOperation = "source-over";
    const nose = P(6.5, 0);
    const lw = P(-4.5, -4);
    const notch = P(-2.2, 0);
    const rw = P(-4.5, 4);
    line(ctx, nose[0], nose[1], lw[0], lw[1], "#ffffff");
    line(ctx, lw[0], lw[1], notch[0], notch[1], "#ffffff");
    line(ctx, notch[0], notch[1], rw[0], rw[1], "#ffffff");
    line(ctx, rw[0], rw[1], nose[0], nose[1], "#ffffff");

    // HUD.
    text(ctx, pad(s.score[f] + 4210, 6), 3, 2, WHITE);
    text(ctx, "WAVE " + s.waveOf[f], PW - 3, 2, VIOLET, 1, "right");
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 6;
      line(ctx, x + 2, 9, x, 14, WHITE);
      line(ctx, x + 2, 9, x + 4, 14, WHITE);
      line(ctx, x, 14, x + 2, 12, WHITE);
      line(ctx, x + 4, 14, x + 2, 12, WHITE);
    }
  },
});
