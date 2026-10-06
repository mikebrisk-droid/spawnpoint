import { PH, PW, glow, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract loop: a simulated reversi game on green felt. Each move pops a disc
// down, then the captured line flips in a wave, edges showing mid-turn.

const CELL = 10;
const BX = 40;
const BY = 5;
const MOVE_T = 1.15;
const PLACE_T = 0.16;
const FLIP_T = 0.32;
const STEP_T = 0.08; // flip delay per distance
const OFFSET = 10.4 * MOVE_T; // wall frame lands mid-game

const DC = [-1, 0, 1, -1, 1, -1, 0, 1];
const DR = [-1, -1, -1, 0, 0, 1, 1, 1];

interface Move {
  cell: number;
  p: number;
  flips: number[];
  dist: number[];
  before: number[]; // board before the move
  valid: number[]; // valid cells for the mover (shown as dots before placing)
}

function flipsOf(b: number[], cell: number, p: number): number[] {
  if (b[cell]) return [];
  const out: number[] = [];
  const o = 3 - p;
  for (let d = 0; d < 8; d++) {
    const run: number[] = [];
    let c = (cell & 7) + DC[d];
    let r = (cell >> 3) + DR[d];
    while (c >= 0 && c < 8 && r >= 0 && r < 8 && b[r * 8 + c] === o) {
      run.push(r * 8 + c);
      c += DC[d];
      r += DR[d];
    }
    if (run.length && c >= 0 && c < 8 && r >= 0 && r < 8 && b[r * 8 + c] === p) out.push(...run);
  }
  return out;
}

const W8 = [
  9, 1, 5, 4, 4, 5, 1, 9, 1, 0, 2, 2, 2, 2, 0, 1, 5, 2, 4, 3, 3, 4, 2, 5, 4, 2, 3, 3, 3, 3, 2, 4, 4, 2, 3, 3, 3, 3, 2, 4, 5, 2,
  4, 3, 3, 4, 2, 5, 1, 0, 2, 2, 2, 2, 0, 1, 9, 1, 5, 4, 4, 5, 1, 9,
];

function simulate(r: Rng): { moves: Move[]; final: number[] } {
  const b = new Array<number>(64).fill(0);
  b[27] = 2;
  b[28] = 1;
  b[35] = 1;
  b[36] = 2;
  const moves: Move[] = [];
  let p = 1;
  for (let n = 0; n < 40; n++) {
    const valid: number[] = [];
    for (let i = 0; i < 64; i++) if (flipsOf(b, i, p).length) valid.push(i);
    if (!valid.length) {
      p = 3 - p;
      continue;
    }
    let best = valid[0];
    let bs = -1e9;
    for (const v of valid) {
      const s = W8[v] * 3 + flipsOf(b, v, p).length + r() * 6;
      if (s > bs) {
        bs = s;
        best = v;
      }
    }
    const fl = flipsOf(b, best, p);
    const dist = fl.map((f) => Math.max(Math.abs((f & 7) - (best & 7)), Math.abs((f >> 3) - (best >> 3))));
    moves.push({ cell: best, p, flips: fl, dist, before: b.slice(), valid });
    b[best] = p;
    for (const f of fl) b[f] = p;
    p = 3 - p;
  }
  return { moves, final: b.slice() };
}

const PAL = {
  1: { base: "#1b1b1b", light: "#444444", dark: "#0a0a0a", rim: "#000000", spec: "#8a8a8a" },
  2: { base: "#f4f4f4", light: "#ffffff", dark: "#c3c9c4", rim: "#7f8a83", spec: "#ffffff" },
};

function discSprite(p: 1 | 2, rad: number) {
  const pal = PAL[p];
  const d = rad * 2 + 1;
  return surface(d, d, (ctx) => {
    for (let j = 0; j < d; j++)
      for (let i = 0; i < d; i++) {
        const dx = i - rad;
        const dy = j - rad;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > rad + 0.4) continue;
        const lit = (dx + dy) / (2 * rad);
        ctx.fillStyle = dist > rad - 0.6 ? pal.rim : lit < -0.25 ? pal.light : lit > 0.3 ? pal.dark : pal.base;
        ctx.fillRect(i, j, 1, 1);
      }
    ctx.fillStyle = pal.spec;
    ctx.fillRect(rad - Math.ceil(rad * 0.5), rad - Math.ceil(rad * 0.5), rad > 5 ? 2 : 1, 1);
  });
}

function drawFlip(ctx: Ctx, from: number, to: number, k: number, x: number, y: number) {
  const th = Math.PI * Math.max(0, Math.min(1, k));
  const s = Math.cos(th);
  const face = s >= 0 ? from : to;
  const pal = PAL[face as 1 | 2];
  const a = Math.abs(s);
  const lift = Math.round(Math.sin(th) * 3);
  const thick = Math.max(1, Math.round(Math.sin(th) * 2));
  const dir = s >= 0 ? 1 : -1;
  rect(ctx, x - 3, y + 4, 7, 1, "rgba(0,0,0,0.3)");
  for (let dy = -4; dy <= 4; dy++) {
    const hw = Math.sqrt(Math.max(0, 16 - dy * dy));
    const w = Math.max(0.5, hw * a);
    ctx.fillStyle = dy < -2 ? "#a6aea8" : dy > 1 ? "#4a504c" : "#737a76";
    ctx.fillRect(Math.round(x - w + dir * thick), y - lift + dy, Math.max(1, Math.round(w * 2)), 1);
    ctx.fillStyle = Math.abs(dy) === 4 ? pal.rim : dy < -1 ? pal.light : dy > 2 ? pal.dark : pal.base;
    ctx.fillRect(Math.round(x - w), y - lift + dy, Math.max(1, Math.round(w * 2)), 1);
  }
}

function build(r: Rng) {
  const sim = simulate(r);
  const total = sim.moves.length * MOVE_T + 2.5;
  const disc = { 1: discSprite(1, 4), 2: discSprite(2, 4) };
  const big = { 1: discSprite(1, 7), 2: discSprite(2, 7) };
  const bg = surface(PW, PH, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, PH);
    g.addColorStop(0, "#0a2a17");
    g.addColorStop(1, "#04140a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, PW, PH);
    for (let y = 0; y < PH; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < PW; x += 4) rect(ctx, x, y, 1, 1, "rgba(46,204,113,0.07)");
    // Cards.
    rect(ctx, 3, 14, 33, 62, "rgba(4,20,10,0.8)");
    rect(ctx, 124, 14, 33, 62, "rgba(4,20,10,0.8)");
    rect(ctx, 3, 14, 33, 1, "#2ecc71");
    rect(ctx, 124, 14, 33, 1, "#2ecc71");
    // Board frame + felt.
    rect(ctx, BX - 3, BY - 3, CELL * 8 + 6, CELL * 8 + 6, "#06190d");
    rect(ctx, BX - 2, BY - 2, CELL * 8 + 4, 1, "rgba(255,210,63,0.6)");
    rect(ctx, BX - 2, BY + CELL * 8 + 1, CELL * 8 + 4, 1, "rgba(255,210,63,0.6)");
    rect(ctx, BX - 2, BY - 2, 1, CELL * 8 + 4, "rgba(255,210,63,0.6)");
    rect(ctx, BX + CELL * 8 + 1, BY - 2, 1, CELL * 8 + 4, "rgba(255,210,63,0.6)");
    const fg = ctx.createRadialGradient(BX + 40, BY + 36, 4, BX + 40, BY + 40, 64);
    fg.addColorStop(0, "#22904f");
    fg.addColorStop(0.6, "#177040");
    fg.addColorStop(1, "#0f4a2a");
    ctx.fillStyle = fg;
    ctx.fillRect(BX, BY, CELL * 8, CELL * 8);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < CELL * 8; j++)
      for (let i = 0; i < CELL * 8; i++) if (rnd() < 0.08) rect(ctx, BX + i, BY + j, 1, 1, "rgba(4,20,10,0.25)");
    for (let k = 0; k <= 8; k++) {
      rect(ctx, BX + k * CELL - (k === 8 ? 1 : 0), BY, 1, CELL * 8, "#062014");
      rect(ctx, BX, BY + k * CELL - (k === 8 ? 1 : 0), CELL * 8, 1, "#062014");
    }
    for (const [cx, cy] of [
      [2, 2],
      [2, 6],
      [6, 2],
      [6, 6],
    ])
      rect(ctx, BX + cx * CELL - 1, BY + cy * CELL - 1, 3, 3, "#062014");
  });
  return { ...sim, total, disc, big, bg };
}
type State = ReturnType<typeof build>;

function paint(ctx: Ctx, t: number, s: State) {
  ctx.imageSmoothingEnabled = false;
  const lt = (((t + OFFSET) % s.total) + s.total) % s.total;
  const n = s.moves.length;
  const playing = lt < n * MOVE_T;
  const k = playing ? Math.floor(lt / MOVE_T) : n - 1;
  const u = playing ? lt - k * MOVE_T : MOVE_T;
  const mv = s.moves[k];
  ctx.drawImage(s.bg, 0, 0);

  const cx = (c: number) => BX + (c & 7) * CELL + 5;
  const cy = (c: number) => BY + (c >> 3) * CELL + 5;
  const flipIdx = new Map<number, number>();
  mv.flips.forEach((f, i) => flipIdx.set(f, i));
  const placeAt = 0.38; // valid dots show first, then the disc lands
  let black = 0;
  let white = 0;

  for (let c = 0; c < 64; c++) {
    let p = mv.before[c];
    const x = cx(c);
    const y = cy(c);
    if (c === mv.cell && u >= placeAt) {
      const pk = (u - placeAt) / PLACE_T;
      const img = s.disc[mv.p as 1 | 2];
      if (pk < 1) {
        const sz = Math.round(img.width * (0.5 + Math.min(1, pk) * 0.7));
        ctx.drawImage(img, Math.round(x - sz / 2), Math.round(y - sz / 2), sz, sz);
      } else {
        rect(ctx, x - 3, y + 4, 7, 1, "rgba(0,0,0,0.3)");
        ctx.drawImage(img, x - 4, y - 4);
      }
      if (mv.p === 1) black++;
      else white++;
      continue;
    }
    const fi = flipIdx.get(c);
    if (fi !== undefined) {
      const fk = (u - placeAt - PLACE_T - mv.dist[fi] * STEP_T) / FLIP_T;
      if (fk > 0.5) p = mv.p;
      if (fk > 0 && fk < 1) {
        drawFlip(ctx, mv.before[c], mv.p, fk, x, y);
        if (p === 1) black++;
        else white++;
        continue;
      }
    }
    if (!p) continue;
    if (p === 1) black++;
    else white++;
    rect(ctx, x - 3, y + 4, 7, 1, "rgba(0,0,0,0.3)");
    ctx.drawImage(s.disc[p as 1 | 2], x - 4, y - 4);
  }

  // Valid move dots (before the disc lands) and the landing glow.
  if (u < placeAt) {
    for (const v of mv.valid) {
      const a = 0.55 + Math.sin(t * 6 + v) * 0.25;
      rect(ctx, cx(v) - 1, cy(v) - 1, 2, 2, rgba("#ffd23f", a));
    }
  } else if (u < placeAt + 0.6) {
    glow(ctx, cx(mv.cell), cy(mv.cell), 14, "#ffd23f", 0.5 * (1 - (u - placeAt) / 0.6));
  }
  if (u >= placeAt) rect(ctx, cx(mv.cell), cy(mv.cell), 1, 1, "#ffd23f");

  // Side cards.
  const turn = mv.p;
  glow(ctx, turn === 1 ? 19 : 140, 30, 15, "#2ecc71", 0.4);
  ctx.drawImage(s.big[1], 12, 23);
  ctx.drawImage(s.big[2], 133, 23);
  text(ctx, "YOU", 20, 41, "#cfe9d8", 1, "center");
  text(ctx, "CPU", 141, 41, "#cfe9d8", 1, "center");
  text(ctx, String(black), 20, 52, "#ffffff", 2, "center", "#04140a");
  text(ctx, String(white), 141, 52, "#ffffff", 2, "center", "#04140a");
  // Balance bar.
  const bw = Math.round((26 * black) / Math.max(1, black + white));
  rect(ctx, 6, 67, 28, 5, "#2ecc71");
  rect(ctx, 127, 67, 28, 5, "#2ecc71");
  rect(ctx, 7, 68, bw, 3, "#1b1b1b");
  rect(ctx, 7 + bw, 68, 26 - bw, 3, "#f4f4f4");
  rect(ctx, 128, 68, 26 - bw, 3, "#f4f4f4");
  rect(ctx, 128 + 26 - bw, 68, bw, 3, "#1b1b1b");
  if (!playing && Math.floor(lt * 3) % 2 === 0) {
    rect(ctx, 0, 37, PW, 14, "rgba(4,20,10,0.85)");
    rect(ctx, 0, 37, PW, 1, "#2ecc71");
    rect(ctx, 0, 50, PW, 1, "#2ecc71");
    text(ctx, black > white ? "BLACK WINS" : black < white ? "WHITE WINS" : "DRAW", PW / 2, 40, "#ffd23f", 2, "center", "#04140a");
  }
}

export default scene({
  setup(r) {
    const s = build(r);
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0, 3.3, 7.7]) paint(sctx, tt, s);
    return s;
  },
  draw: paint,
});
