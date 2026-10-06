import { PH, PW, glow, mix, pad, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

type Img = ReturnType<typeof surface>;
const GLOWS: Record<string, Img> = {};
function glowSprite(c: string): Img {
  if (!GLOWS[c]) {
    GLOWS[c] = surface(64, 64, (x) => {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, rgba(c, 1));
      g.addColorStop(1, rgba(c, 0));
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
    });
  }
  return GLOWS[c];
}
function fastGlow(ctx: Ctx, x: number, y: number, r: number, c: string, a: number) {
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(glowSprite(c), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

// Seamless 6 s loop: word-meteors fall through an amber storm toward the
// city; each gets typed letter by letter (green), then the turret zaps it.

const LOOP = 6;
const BG = "#0f0a04";
const DEEP = "#2b1a08";
const BROWN = "#5a3a10";
const AMBER = "#ffb347";
const GREEN = "#7dff8a";
const RED = "#ff5d5d";
const CREAM = "#f2e6d0";
const STREET = 79;
const TURRET = { x: 80, y: 78 };
const LETTER = 0.17; // seconds per typed letter

interface Track { word: string; phase: number; x0: number; x1: number; speed: number; typeAt: number; col: string }
const TRACKS: Track[] = [
  { word: "STORM", phase: 0, x0: 34, x1: 42, speed: 21, typeAt: 1.9, col: AMBER },
  { word: "LASER", phase: 1.5, x0: 118, x1: 108, speed: 22, typeAt: 1.9, col: AMBER },
  { word: "COMET", phase: 3.0, x0: 70, x1: 62, speed: 24, typeAt: 1.8, col: RED },
  { word: "VOLT", phase: 4.5, x0: 132, x1: 124, speed: 21, typeAt: 2.0, col: AMBER },
];

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface WordState { x: number; y: number; typed: number; alive: boolean; zap: number }
function trackState(tr: Track, t: number): WordState {
  const local = (((t - tr.phase) % LOOP) + LOOP) % LOOP;
  const zapAt = tr.typeAt + tr.word.length * LETTER;
  const k = Math.min(local, zapAt) / zapAt;
  const x = tr.x0 + (tr.x1 - tr.x0) * k;
  const y = -8 + tr.speed * Math.min(local, zapAt);
  const typed = local < tr.typeAt ? 0 : Math.min(tr.word.length, Math.floor((local - tr.typeAt) / LETTER) + 1);
  return { x, y, typed, alive: local < zapAt, zap: local - zapAt };
}

const BUILDINGS = [
  { x: 2, w: 15, h: 13 },
  { x: 19, w: 13, h: 20 },
  { x: 34, w: 17, h: 11 },
  { x: 53, w: 14, h: 22 },
  { x: 93, w: 15, h: 21 },
  { x: 110, w: 17, h: 12 },
  { x: 129, w: 13, h: 18 },
  { x: 144, w: 15, h: 14 },
];

export default scene({
  setup(r: Rng) {
    const base = surface(PW, PH, (x) => {
      const sky = x.createLinearGradient(0, 0, 0, PH);
      sky.addColorStop(0, "#2a170a");
      sky.addColorStop(0.4, "#46280f");
      sky.addColorStop(0.72, "#8a5216");
      sky.addColorStop(0.87, "#b0681c");
      sky.addColorStop(1, DEEP);
      x.fillStyle = sky;
      x.fillRect(0, 0, PW, PH);
      glow(x, PW / 2, STREET, 90, AMBER, 0.3);
      for (let i = 0; i < 40; i++) {
        rect(x, Math.floor(hash(i, 1) * PW), 14 + Math.floor(hash(i, 2) * 36), 1, 1, rgba(CREAM, 0.2 + hash(i, 3) * 0.4));
      }
      // Distant skyline.
      let bx = 0;
      let k = 0;
      while (bx < PW) {
        const bw = 4 + Math.floor(hash(k, 7) * 7);
        const bh = 8 + Math.floor(hash(k, 8) * 18);
        rect(x, bx, STREET - 10 - bh, bw, bh + 12, "#2a1808");
        rect(x, bx, STREET - 10 - bh, bw, 1, rgba(AMBER, 0.2));
        for (let wy = STREET - 8 - bh; wy < STREET - 9; wy += 3) {
          for (let wx = bx + 1; wx < bx + bw - 1; wx += 2) if (hash(wx * 3 + k, wy) < 0.2) rect(x, wx, wy, 1, 1, rgba(AMBER, 0.4));
        }
        bx += bw + 1;
        k++;
      }
      // Storm clouds.
      for (let layer = 0; layer < 3; layer++) {
        const col = ["#3a2210", "#4c2e14", "#62401a"][layer];
        for (let i = 0; i < 18; i++) {
          const cx = hash(i, 10 + layer) * PW;
          const cy = 3 + layer * 4 + hash(i, 20 + layer) * 7;
          const rr = 5 + hash(i, 30 + layer) * 8;
          x.fillStyle = col;
          x.beginPath();
          x.arc(cx, cy, rr, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = rgba("#c07a30", 0.16);
          x.beginPath();
          x.arc(cx + rr * 0.1, cy + rr * 0.45, rr * 0.55, 0, Math.PI * 2);
          x.fill();
        }
      }
      // City blocks.
      for (let i = 0; i < BUILDINGS.length; i++) {
        const b = BUILDINGS[i];
        const top = STREET - b.h;
        rect(x, b.x, top, b.w, b.h, "#170e05");
        rect(x, b.x, top, b.w, 1, AMBER);
        rect(x, b.x, top, 1, b.h, rgba(AMBER, 0.8));
        rect(x, b.x + b.w - 1, top, 1, b.h, rgba(AMBER, 0.8));
        for (let wy = top + 3; wy < STREET - 2; wy += 3) {
          for (let wx = b.x + 2; wx < b.x + b.w - 2; wx += 3) {
            if (hash(wx * 7 + i, wy) < 0.55) rect(x, wx, wy, 1, 1, hash(wx, wy) < 0.12 ? CREAM : AMBER);
          }
        }
      }
      // Street + terminal strip.
      rect(x, 0, STREET, PW, PH - STREET, "#140c04");
      rect(x, 0, STREET, PW, 1, rgba(AMBER, 0.7));
      rect(x, 0, 81, PW, 9, "#080502");
      rect(x, 0, 81, PW, 1, rgba(AMBER, 0.5));
      text(x, ">", 2, 83, AMBER);
    });
    const scan = surface(PW, PH, (x) => {
      x.fillStyle = "rgba(0,0,0,0.13)";
      for (let y = 1; y < PH; y += 2) x.fillRect(0, y, PW, 1);
      const v = x.createRadialGradient(PW / 2, PH / 2, 30, PW / 2, PH / 2, 95);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.45)");
      x.fillStyle = v;
      x.fillRect(0, 0, PW, PH);
    });
    const sparks = Array.from({ length: 16 }, () => {
      const a = r() * Math.PI * 2;
      return { dx: Math.cos(a), dy: Math.sin(a), s: 14 + r() * 22, c: r() };
    });
    const flick: { x: number; y: number }[] = [];
    for (let i = 0; i < 14; i++) {
      const b = BUILDINGS[Math.floor(r() * BUILDINGS.length)];
      flick.push({ x: b.x + 2 + 3 * Math.floor(r() * Math.max(1, (b.w - 4) / 3)), y: STREET - b.h + 3 + 3 * Math.floor(r() * Math.max(1, (b.h - 5) / 3)) });
    }
    const state = { base, scan, sparks, flick };
    const warm = surface(PW, PH);
    for (const wt of [0.8, 1.25, 2.8, 4.3]) paint(warm.getContext("2d") as Ctx, wt, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

interface State {
  base: Img;
  scan: Img;
  sparks: { dx: number; dy: number; s: number; c: number }[];
  flick: { x: number; y: number }[];
}

function drawMeteor(ctx: Ctx, w: WordState, tr: Track, locked: boolean, t: number) {
  const tw = tr.word.length * 4 - 1;
  const pw = tw + 5;
  const x = Math.round(w.x);
  const y = Math.round(w.y);
  // Flame trail streaming up and back.
  const dirx = tr.x0 > tr.x1 ? 1 : -1;
  const flick = Math.sin(t * 23 + tr.phase * 5) * 2;
  const layers: [number, string, number, number][] = [
    [26, RED, 0.26, 1],
    [18, tr.col, 0.42, 0.8],
    [10, CREAM, 0.55, 0.45],
  ];
  for (const [len, col, a, wf] of layers) {
    ctx.globalAlpha = a;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x - (pw / 2) * wf, y);
    ctx.lineTo(x + (pw / 2) * wf, y);
    ctx.lineTo(x + dirx * 5, y - len - flick);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  fastGlow(ctx, x, y, 12 + tw / 4, tr.col === RED ? RED : AMBER, 0.45);
  // Plate.
  rect(ctx, x - pw / 2, y - 4, pw, 9, locked ? "#0a1e0c" : "#140c04");
  const edge = locked ? GREEN : tr.col;
  rect(ctx, x - pw / 2, y - 4, pw, 1, edge);
  rect(ctx, x - pw / 2, y + 4, pw, 1, edge);
  rect(ctx, x - pw / 2, y - 4, 1, 9, edge);
  rect(ctx, x + pw / 2 - 1, y - 4, 1, 9, edge);
  const typed = tr.word.slice(0, w.typed);
  const rest = tr.word.slice(w.typed);
  const tx0 = x - tw / 2;
  if (typed) text(ctx, typed, tx0, y - 2, GREEN);
  text(ctx, rest, tx0 + typed.length * 4, y - 2, tr.col === RED ? "#ffb0a0" : CREAM);
  if (locked && Math.floor(t * 8) % 2 === 0) {
    rect(ctx, x - pw / 2 - 2, y - 6, 3, 1, GREEN);
    rect(ctx, x + pw / 2 - 1, y - 6, 3, 1, GREEN);
    rect(ctx, x - pw / 2 - 2, y + 6, 3, 1, GREEN);
    rect(ctx, x + pw / 2 - 1, y + 6, 3, 1, GREEN);
  }
}

function paint(ctx: Ctx, time: number, s: State) {
  const t = ((time % LOOP) + LOOP) % LOOP;
  ctx.drawImage(s.base, 0, 0);

  // Lightning (twice per loop).
  for (const lt of [0.7, 3.9]) {
    const k = t - lt;
    if (k < 0 || k > 0.28 || Math.floor(k * 30) % 3 === 2) continue;
    ctx.globalAlpha = 0.18 * (1 - k / 0.28);
    rect(ctx, 0, 0, PW, STREET, CREAM);
    ctx.globalAlpha = 1;
    let bx = lt < 2 ? 22 : 140;
    let by = 8;
    ctx.fillStyle = CREAM;
    for (let i = 0; i < 9; i++) {
      const nx = bx + (hash(i, lt * 10) - 0.5) * 9;
      const ny = by + 5 + hash(i + 3, lt * 10) * 3;
      const steps = Math.ceil(Math.max(Math.abs(nx - bx), ny - by));
      for (let j = 0; j <= steps; j++) ctx.fillRect(Math.round(bx + ((nx - bx) * j) / steps), Math.round(by + ((ny - by) * j) / steps), 1, 1);
      bx = nx;
      by = ny;
    }
  }

  // City (baked into the base); a few windows flicker.
  const tq = Math.floor(t * 3);
  for (let i = 0; i < s.flick.length; i++) {
    const f = s.flick[i];
    rect(ctx, f.x, f.y, 1, 1, hash(i, tq) < 0.5 ? CREAM : "#170e05");
  }
  // Words.
  let lockedTrack = -1;
  const states = TRACKS.map((tr, i) => {
    const w = trackState(tr, t);
    if (w.alive && w.typed > 0) lockedTrack = i;
    return w;
  });
  TRACKS.forEach((tr, i) => {
    const w = states[i];
    if (w.alive && w.y > -6) drawMeteor(ctx, w, tr, i === lockedTrack, t);
  });

  // Turret aims at the locked word.
  const aim = lockedTrack >= 0 ? states[lockedTrack] : null;
  let a = -Math.PI / 2;
  if (aim) a = Math.atan2(aim.y - TURRET.y, aim.x - TURRET.x);
  rect(ctx, TURRET.x - 7, TURRET.y - 1, 14, 3, "#2b1a08");
  rect(ctx, TURRET.x - 7, TURRET.y - 1, 14, 1, AMBER);
  for (let k = 2; k <= 7; k++) rect(ctx, Math.round(TURRET.x + Math.cos(a) * k), Math.round(TURRET.y - 3 + Math.sin(a) * k), 1, 1, CREAM);
  rect(ctx, TURRET.x - 3, TURRET.y - 4, 7, 3, BROWN);
  rect(ctx, TURRET.x - 1, TURRET.y - 4, 2, 1, aim ? GREEN : AMBER);
  fastGlow(ctx, TURRET.x, TURRET.y - 3, 8, aim ? GREEN : AMBER, 0.5);

  // Tracer bolts toward the locked word.
  if (aim) {
    const tr = TRACKS[lockedTrack];
    const local = (((t - tr.phase) % LOOP) + LOOP) % LOOP;
    const since = (local - tr.typeAt) % LETTER;
    const k = Math.min(1, since / 0.1);
    if (k < 1) {
      const bx = TURRET.x + (aim.x - TURRET.x) * k;
      const by = TURRET.y - 3 + (aim.y - TURRET.y + 3) * k;
      rect(ctx, Math.round(bx), Math.round(by), 2, 2, GREEN);
    }
  }

  // Laser zaps + explosions.
  let score = 4210;
  TRACKS.forEach((tr, i) => {
    const w = states[i];
    const zapT = (tr.phase + tr.typeAt + tr.word.length * LETTER) % LOOP;
    if (t >= zapT) score += tr.word.length * 40;
    if (w.zap >= 0 && w.zap < 0.45) {
      const k = w.zap / 0.45;
      if (w.zap < 0.13) {
        ctx.strokeStyle = rgba(GREEN, 0.4);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(TURRET.x, TURRET.y - 3);
        ctx.lineTo(w.x, w.y);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.stroke();
        fastGlow(ctx, w.x, w.y, 20, GREEN, 0.8);
      }
      ctx.strokeStyle = rgba(AMBER, 1 - k);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w.x, w.y, 3 + k * 14, 0, Math.PI * 2);
      ctx.stroke();
      for (const p of s.sparks) {
        const d = p.s * (1 - (1 - k) * (1 - k));
        rect(ctx, Math.round(w.x + p.dx * d), Math.round(w.y + p.dy * d + k * k * 6), 1, 1, p.c < 0.4 ? GREEN : p.c < 0.75 ? AMBER : CREAM);
      }
      text(ctx, "+" + tr.word.length * 40, w.x, w.y - 10 - k * 8, mix(GREEN, BG, k), 1, "center");
    }
  });

  // Terminal line: what's being typed.
  if (aim) {
    const tr = TRACKS[lockedTrack];
    text(ctx, tr.word.slice(0, aim.typed), 7, 83, GREEN);
    if (Math.floor(t * 4) % 2 === 0) rect(ctx, 7 + aim.typed * 4, 88, 3, 1, GREEN);
  } else if (Math.floor(t * 3) % 2 === 0) rect(ctx, 7, 88, 3, 1, AMBER);
  text(ctx, "72 WPM", PW - 2, 83, rgba(AMBER, 0.75), 1, "right");

  // HUD.
  rect(ctx, 0, 0, PW, 7, "rgba(10,6,2,0.82)");
  rect(ctx, 0, 7, PW, 1, rgba(AMBER, 0.5));
  text(ctx, "SCORE " + pad(score, 5), 2, 1, AMBER);
  text(ctx, "WAVE 4", PW - 2, 1, CREAM, 1, "right");
  text(ctx, "x4", 92, 1, GREEN);

  ctx.drawImage(s.scan, 0, 0);
}
