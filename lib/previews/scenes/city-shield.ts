import { PH, PW, disc, draw, line, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: missile salvos rain down while an AI leads them with
// interceptors. Simulated in setup at 60 Hz and stored as events with linear
// motion; the recording ends on a wave boundary, so the loop is seamless.

const FPS = 60;
const GROUND = 81;
const BATT = [12, 80, 148];
const CITY = [29, 43, 57, 103, 117, 131];
const BLAST_COLS = ["#ffffff", "#ffd23f", "#ff9b3d", "#ffffff", "#4fd1ff", "#ffd23f"];

const RED = "#ff4d4d";
const YELLOW = "#ffd23f";
const CYAN = "#4fd1ff";

interface Missile {
  f0: number;
  f1: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  tx: number;
  covered: boolean;
}
interface Shot {
  f0: number;
  f1: number;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
}
interface Blast {
  f0: number;
  x: number;
  y: number;
  r: number;
  ground: boolean;
}

const BLAST_LEN = 50; // frames: grow 18, hold 12, shrink 20
function blastR(b: Blast, f: number) {
  const d = f - b.f0;
  if (d < 0 || d >= BLAST_LEN) return -1;
  if (d < 18) return b.r * Math.sin(((d / 18) * Math.PI) / 2);
  if (d < 30) return b.r;
  return b.r * (1 - (d - 30) / 20);
}

function simulate(r: Rng) {
  const missiles: Missile[] = [];
  const shots: Shot[] = [];
  const blasts: Blast[] = [];
  const cityDown: { f: number; i: number; up: number }[] = [];
  const scoreAt: number[] = [];
  const waveAt: number[] = [];
  const cityAlive = [1, 1, 1, 1, 1, 1];
  const live: Missile[] = [];
  let pendingBlasts: Blast[] = [];
  const addBlast = (b: Blast) => {
    blasts.push(b);
    pendingBlasts.push(b);
  };
  let wave = 4;
  let toLaunch = 0;
  let launchT = 0;
  let aiT = 0;
  let pts = 0;
  let letThrough = 1;
  let f = 0;
  let wavesDone = 0;

  const startWave = () => {
    wave++;
    toLaunch = 16;
    launchT = 40;
    letThrough = r() < 0.7 ? 1 : 0;
    for (const c of cityDown) if (c.up > f) c.up = f;
    cityAlive.fill(1);
  };
  startWave();
  for (; f < FPS * 200; f++) {
    // Launch salvos.
    if (toLaunch > 0 && --launchT <= 0) {
      const n = Math.min(toLaunch, 2 + Math.floor(r() * 3));
      for (let i = 0; i < n; i++) {
        const x0 = 8 + r() * (PW - 16);
        const tx = r() < 0.75 ? CITY[Math.floor(r() * 6)] : BATT[Math.floor(r() * 3)];
        const ty = GROUND - 2;
        const len = Math.hypot(tx - x0, ty);
        const sp = 13 + r() * 5;
        const m = { f0: f, f1: 1 << 30, x0, y0: 0, vx: ((tx - x0) / len) * sp, vy: (ty / len) * sp, tx, covered: false };
        missiles.push(m);
        live.push(m);
      }
      toLaunch -= n;
      launchT = 55 + Math.floor(r() * 50);
    }
    // AI: lead the lowest uncovered missile.
    if (--aiT <= 0) {
      let best: Missile | null = null;
      let by = -1;
      for (const m of live) {
        const y = m.y0 + (m.vy * (f - m.f0)) / FPS;
        if (!m.covered && y > 32 && y > by) (by = y), (best = m);
      }
      if (best) {
        best.covered = true;
        if (letThrough > 0 && by > 30 && r() < 0.25) {
          letThrough--;
          aiT = 10;
        } else {
          const lead = 0.8;
          const t = (f - best.f0) / FPS + lead;
          const tx = best.x0 + best.vx * t;
          const ty = Math.min(GROUND - 16, best.y0 + best.vy * t);
          let bi = 0;
          for (let i = 1; i < 3; i++) if (Math.abs(BATT[i] - tx) < Math.abs(BATT[bi] - tx)) bi = i;
          const dist = Math.hypot(tx - BATT[bi], ty - (GROUND - 6));
          const fly = Math.max(6, Math.round((dist / 130) * FPS));
          shots.push({ f0: f, f1: f + fly, x0: BATT[bi], y0: GROUND - 6, tx, ty });
          addBlast({ f0: f + fly, x: tx, y: ty, r: 8, ground: false });
          aiT = 22 + Math.floor(r() * 18);
        }
      }
    }
    // Resolve missiles against live blasts and the ground.
    pendingBlasts = pendingBlasts.filter((b) => f - b.f0 < BLAST_LEN);
    for (let k = live.length - 1; k >= 0; k--) {
      const m = live[k];
      const x = m.x0 + (m.vx * (f - m.f0)) / FPS;
      const y = m.y0 + (m.vy * (f - m.f0)) / FPS;
      let dead = false;
      for (const b of pendingBlasts) {
        if (b.ground) continue;
        const br = blastR(b, f);
        if (br > 0 && (x - b.x) ** 2 + (y - b.y) ** 2 <= br * br) {
          dead = true;
          pts += 25 * 3;
          addBlast({ f0: f, x, y, r: 5, ground: false });
          break;
        }
      }
      if (!dead && y >= GROUND - 2) {
        dead = true;
        addBlast({ f0: f, x, y: GROUND - 3, r: 8, ground: true });
        const ci = CITY.indexOf(m.tx);
        if (ci >= 0 && cityAlive[ci]) {
          cityAlive[ci] = 0;
          cityDown.push({ f, i: ci, up: 1 << 30 });
        }
      }
      if (dead) {
        m.f1 = f;
        live.splice(k, 1);
      }
    }
    scoreAt.push(pts);
    waveAt.push(wave);
    // Wave over: all launched and resolved and blasts done.
    if (toLaunch <= 0 && !live.length && !pendingBlasts.length) {
      wavesDone++;
      pts += 600 * 3;
      if (wavesDone >= 3) {
        f++;
        break;
      }
      startWave();
    }
  }
  for (const c of cityDown) if (c.up > f) c.up = f;
  return { missiles, shots, blasts, cityDown, score: Uint32Array.from(scoreAt), waves: Uint8Array.from(waveAt), N: f };
}

function citySprite(r: Rng) {
  return surface(12, 9, (ctx) => {
    const cols = ["#5b3a9e", "#6a46b4", "#4a2f86"];
    let x = 0;
    let k = 0;
    while (x < 12) {
      const w = 3 + Math.floor(r() * 2);
      const h = k === 1 ? 9 : 4 + Math.floor(r() * 4);
      rect(ctx, x, 9 - h, w, h, cols[k % 3]);
      rect(ctx, x, 9 - h, w, 1, "#b79cff");
      for (let y = 9 - h + 2; y < 8; y += 2) for (let wx = x + 1; wx < x + w - 1; wx++) if (r() < 0.6) rect(ctx, wx, y, 1, 1, r() < 0.7 ? YELLOW : CYAN);
      x += w;
      k++;
    }
  });
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const ground = (x: number) => {
      let h = GROUND + Math.sin(x * 0.09) * 1;
      for (const b of BATT) {
        const d = Math.abs(x - b);
        if (d < 13) h = Math.min(h, GROUND - 5 + (d / 13) ** 2 * 5);
      }
      return Math.round(h);
    };
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#130c30");
      g.addColorStop(0.45, "#251448");
      g.addColorStop(0.8, "#3a1a5a");
      g.addColorStop(1, "#4a2070");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      const hg = ctx.createRadialGradient(PW / 2, PH + 20, 10, PW / 2, PH + 20, 110);
      hg.addColorStop(0, "rgba(255,77,77,0.3)");
      hg.addColorStop(0.5, "rgba(160,60,150,0.14)");
      hg.addColorStop(1, "rgba(58,26,90,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 60; i++) rect(ctx, Math.floor(r() * PW), Math.floor(8 + Math.pow(r(), 1.5) * 55), 1, 1, r() < 0.2 ? "#ffffff" : "rgba(210,200,255,0.55)");
      disc(ctx, 131, 16, 5, "#ffe9e9");
      disc(ctx, 133, 14, 4.5, "#110a22");
      let x = 0;
      while (x < PW) {
        const w = 3 + Math.floor(r() * 5);
        const h = 2 + Math.floor(r() * 7);
        rect(ctx, x, GROUND - 3 - h, w, h + 4, "#1d1036");
        x += w + Math.floor(r() * 2);
      }
      for (let gx = 0; gx < PW; gx++) {
        const gh = ground(gx);
        rect(ctx, gx, gh, 1, PH - gh, "#140b26");
        rect(ctx, gx, gh, 1, 1, "#6b3aa0");
      }
    });
    const glowOf = (c: string, rad: number, a: number) =>
      surface(rad * 2, rad * 2, (ctx) => {
        const g = ctx.createRadialGradient(rad, rad, 0, rad, rad, rad);
        g.addColorStop(0, rgba(c, a));
        g.addColorStop(0.45, rgba(c, a * 0.35));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, rad * 2, rad * 2);
      });
    return {
      ...sim,
      bg,
      cities: CITY.map(() => citySprite(r)),
      rubble: surface(12, 9, (ctx) => {
        for (let x = 0; x < 12; x++) rect(ctx, x, 9 - (1 + ((x * 7) % 3)), 1, 3, x % 3 ? "#2e1a52" : "#45286e");
        rect(ctx, 4, 7, 1, 1, "#ff7a3d");
        rect(ctx, 8, 6, 1, 1, "#ff7a3d");
      }),
      glowW: glowOf("#ffffff", 20, 0.55),
      glowY: glowOf("#ffb03d", 20, 0.55),
      glowR: glowOf(RED, 4, 0.9),
      glowC: glowOf(CYAN, 4, 0.9),
      cityGlow: glowOf(YELLOW, 12, 0.22),
    };
  },

  draw(ctx, t, s) {
    const f = Math.floor(Math.max(0, t) * FPS) % s.N;
    ctx.drawImage(s.bg, 0, 0);

    // Cities, batteries.
    for (let i = 0; i < CITY.length; i++) {
      let down = false;
      for (const c of s.cityDown) if (c.i === i && f >= c.f && f < c.up) down = true;
      const x = CITY[i] - 6;
      if (down) draw(ctx, s.rubble, x, GROUND - 9);
      else {
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(s.cityGlow, CITY[i] - 12, GROUND - 16);
        ctx.globalCompositeOperation = "source-over";
        draw(ctx, s.cities[i], x, GROUND - 9);
      }
    }
    for (const b of BATT) {
      rect(ctx, b - 5, GROUND - 6, 10, 3, "#4b2a78");
      rect(ctx, b - 5, GROUND - 6, 10, 1, "#7a52b8");
      rect(ctx, b - 2, GROUND - 8, 4, 2, CYAN);
      rect(ctx, b, GROUND - 11, 1, 3, "#e6f7ff");
    }

    // Missiles: smoke trail, bright tip.
    for (const m of s.missiles) {
      if (m.f0 > f || m.f1 <= f) continue;
      const tt = (f - m.f0) / FPS;
      const x = m.x0 + m.vx * tt;
      const y = m.y0 + m.vy * tt;
      line(ctx, m.x0, m.y0, x, y, "rgba(255,77,77,0.35)");
      const k = Math.max(0, tt - 1.2);
      line(ctx, m.x0 + m.vx * k, m.y0 + m.vy * k, x, y, RED);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowR, Math.round(x) - 4, Math.round(y) - 4);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, x, y, 1, 1, "#ffffff");
    }
    // Interceptors.
    for (const sh of s.shots) {
      if (sh.f0 > f || sh.f1 <= f) continue;
      const k = (f - sh.f0) / (sh.f1 - sh.f0);
      const x = sh.x0 + (sh.tx - sh.x0) * k;
      const y = sh.y0 + (sh.ty - sh.y0) * k;
      line(ctx, sh.x0, sh.y0, x, y, "rgba(79,209,255,0.55)");
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowC, Math.round(x) - 4, Math.round(y) - 4);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, x, y, 1, 1, "#ffffff");
      rect(ctx, sh.tx - 1, sh.ty, 3, 1, CYAN);
      rect(ctx, sh.tx, sh.ty - 1, 1, 3, CYAN);
    }
    // Blasts.
    for (let i = 0; i < s.blasts.length; i++) {
      const b = s.blasts[i];
      const br = blastR(b, f);
      if (br <= 0.5) continue;
      const gl = b.ground ? s.glowY : s.glowW;
      const sc = (br * 2.4) / 20;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(gl, b.x - 20 * sc, b.y - 20 * sc, 40 * sc, 40 * sc);
      ctx.globalCompositeOperation = "source-over";
      const col = b.ground ? ((f >> 2) % 2 ? "#ff9b3d" : RED) : BLAST_COLS[((f >> 1) + i) % BLAST_COLS.length];
      disc(ctx, b.x, b.y, br, col);
      if (br > 3) disc(ctx, b.x - br * 0.3, b.y - br * 0.3, br * 0.35, "rgba(255,255,255,0.65)");
    }

    // HUD.
    text(ctx, "SCORE " + pad(s.score[f] + 18450, 6), 3, 2, "#ffe9e9");
    text(ctx, "WAVE " + s.waves[f], PW - 3, 2, RED, 1, "right");
    text(ctx, "3x", 72, 2, YELLOW);
  },
});
