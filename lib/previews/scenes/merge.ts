import { PH, PW, glow, mix, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: a 1-ply expectimax AI plays real games of Merge in setup. Each
// recorded move stores the slide paths, merges and the spawned tile, and draw()
// animates the move for time t — slide, pop, spawn — so frames are pure in t.

const N = 4;
const TS = 18;
const GAP = 2;
const BW = N * TS + (N + 1) * GAP; // 82
const BX = Math.round((PW - BW) / 2);
const BY = Math.round((PH - BW) / 2);
const MOVE_T = 0.5; // seconds per move
const SLIDE = 0.11;
const MOVES = 260;

const TILE: Record<number, [string, string]> = {
  2: ["#f2e2c0", "#6b5232"],
  4: ["#f6d697", "#6b5232"],
  8: ["#ffcf6b", "#5a3a12"],
  16: ["#ffad5c", "#fff7e8"],
  32: ["#ff8f5a", "#fff7e8"],
  64: ["#ff6c4f", "#fff7e8"],
  128: ["#ff5a7a", "#ffffff"],
  256: ["#f24d95", "#ffffff"],
  512: ["#d14bb5", "#ffffff"],
  1024: ["#6bd0ff", "#10283a"],
  2048: ["#ffcf6b", "#ffffff"],
};

type Vals = number[];
interface Move {
  from: Vals; // board before the move
  to: Vals; // board after the move + spawn
  paths: number[]; // packed fx,fy,tx,ty,v
  merges: number[]; // cell indices that merged
  spawn: number; // cell index of the new tile
  dir: number;
  score: number; // score after the move
  gained: number;
}

function slide(vals: Vals, dir: number) {
  const out = new Array(16).fill(0);
  const paths: number[] = [];
  const merges: number[] = [];
  let gained = 0;
  let moved = false;
  const at = (line: number, k: number) =>
    dir === 0 ? [k, line] : dir === 1 ? [N - 1 - k, line] : dir === 2 ? [line, k] : [line, N - 1 - k];
  for (let line = 0; line < N; line++) {
    const cells: { x: number; y: number; v: number }[] = [];
    for (let k = 0; k < N; k++) {
      const [x, y] = at(line, k);
      if (vals[y * N + x]) cells.push({ x, y, v: vals[y * N + x] });
    }
    let pos = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const [tx, ty] = at(line, pos);
      if (i + 1 < cells.length && cells[i + 1].v === c.v) {
        const d = cells[i + 1];
        out[ty * N + tx] = c.v * 2;
        paths.push(c.x, c.y, tx, ty, c.v, d.x, d.y, tx, ty, d.v);
        merges.push(ty * N + tx);
        gained += c.v * 2;
        moved = true;
        i++;
      } else {
        out[ty * N + tx] = c.v;
        paths.push(c.x, c.y, tx, ty, c.v);
        if (tx !== c.x || ty !== c.y) moved = true;
      }
      pos++;
    }
  }
  return { out, paths, merges, gained, moved };
}

// Snake-shaped weight map keeps big tiles in the bottom-left corner.
const WEIGHT = [
  [3, 4, 11, 12],
  [2, 5, 10, 13],
  [1, 6, 9, 14],
  [0, 7, 8, 15],
].flat().map((w) => Math.pow(2.2, w));

function heuristic(v: Vals): number {
  let s = 0;
  let empty = 0;
  for (let i = 0; i < 16; i++) {
    s += v[i] * WEIGHT[i];
    if (!v[i]) empty++;
  }
  return s + empty * 900;
}

function simulate(r: Rng) {
  const spawnInto = (v: Vals) => {
    const e: number[] = [];
    for (let i = 0; i < 16; i++) if (!v[i]) e.push(i);
    if (!e.length) return -1;
    const c = e[Math.floor(r() * e.length)];
    v[c] = r() < 0.9 ? 2 : 4;
    return c;
  };
  const choose = (v: Vals) => {
    let best = -1;
    let bestS = -Infinity;
    for (let d = 0; d < 4; d++) {
      const res = slide(v, d);
      if (!res.moved) continue;
      // expectation over spawn positions (2s only, cheap)
      let sum = 0;
      let n = 0;
      for (let i = 0; i < 16; i++) {
        if (res.out[i]) continue;
        res.out[i] = 2;
        sum += heuristic(res.out);
        res.out[i] = 0;
        n++;
      }
      const sc = (n ? sum / n : heuristic(res.out)) + res.gained * 4 + r() * 0.01;
      if (sc > bestS) {
        bestS = sc;
        best = d;
      }
    }
    return best;
  };
  const warm = () => {
    const v: Vals = new Array(16).fill(0);
    spawnInto(v);
    spawnInto(v);
    let score = 0;
    for (let i = 0; i < 260; i++) {
      const d = choose(v);
      if (d < 0) break;
      const res = slide(v, d);
      for (let k = 0; k < 16; k++) v[k] = res.out[k];
      score += res.gained;
      spawnInto(v);
    }
    return { v, score };
  };

  const moves: Move[] = [];
  let { v, score } = warm();
  while (moves.length < MOVES) {
    const d = choose(v);
    if (d < 0) {
      ({ v, score } = warm());
      continue;
    }
    const res = slide(v, d);
    const to = res.out.slice();
    const spawn = spawnInto(to);
    score += res.gained;
    moves.push({ from: v.slice(), to, paths: res.paths, merges: res.merges, spawn, dir: d, score, gained: res.gained });
    v = to;
  }
  return moves;
}

function tileSurface(v: number) {
  return surface(TS, TS, (ctx) => {
    const [bg, fg] = TILE[v] ?? ["#ffffff", "#14100a"];
    const legend = v >= 2048;
    for (let y = 0; y < TS; y++) {
      for (let x = 0; x < TS; x++) {
        const corner = (x === 0 || x === TS - 1) && (y === 0 || y === TS - 1);
        if (corner) continue;
        let c = legend ? (x + y < TS ? mix("#ff5a7a", "#ffcf6b", (x + y) / TS) : mix("#ffcf6b", "#6bd0ff", (x + y - TS) / TS)) : bg;
        if (y >= TS - 2) c = mix(bg, "#000000", 0.4);
        else if (y < 7) c = mix(c, "#ffffff", 0.2);
        if (y === 0) c = mix(c, "#ffffff", 0.45);
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    rect(ctx, 2, 2, 3, 1, "rgba(255,255,255,0.85)");
    rect(ctx, 2, 3, 1, 1, "rgba(255,255,255,0.85)");
    const s = String(v);
    const sc = s.length <= 2 ? 2 : 1;
    const w = (s.length * 4 - 1) * sc;
    const tx = Math.round((TS - w) / 2);
    const ty = Math.round((TS - 2 - 5 * sc) / 2);
    if (legend) text(ctx, s, tx, ty, fg, sc, "left", "#7a2a3a");
    else text(ctx, s, tx, ty, fg, sc, "left", sc === 2 ? mix(bg, "#000000", 0.25) : undefined);
  });
}

export default scene({
  setup(r) {
    const moves = simulate(r);
    const tiles: Record<number, ReturnType<typeof tileSurface>> = {};
    for (let v = 2; v <= 8192; v *= 2) tiles[v] = tileSurface(v);
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#2a1f12");
      g.addColorStop(1, "#4a3620");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      for (let y = 0; y < PH; y += 6) {
        for (let x = ((y / 6) % 2) * 6; x < PW; x += 12) rect(ctx, x, y, 6, 6, "rgba(255,207,107,0.05)");
      }
      const rg = ctx.createRadialGradient(PW / 2, PH / 2, 10, PW / 2, PH / 2, 90);
      rg.addColorStop(0, "rgba(255,170,90,0.3)");
      rg.addColorStop(1, "rgba(255,170,90,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, PW, PH);
      // board
      rect(ctx, BX - 1, BY + 1, BW + 2, BW + 1, "rgba(0,0,0,0.35)");
      rect(ctx, BX, BY, BW, BW, "#5a4630");
      rect(ctx, BX + 1, BY + 1, BW - 2, BW - 3, "#3a2d1c");
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x = BX + GAP + i * (TS + GAP);
          const y = BY + GAP + j * (TS + GAP);
          rect(ctx, x, y, TS, TS, "#261d11");
          rect(ctx, x, y, TS, 1, "#1d160c");
        }
      }
      // side panels
      const panel = (x: number, y: number, w: number, h: number) => {
        rect(ctx, x, y + 1, w, h, "rgba(0,0,0,0.3)");
        rect(ctx, x, y, w, h, "#5a4630");
        rect(ctx, x + 1, y + 1, w - 2, h - 2, "#3a2d1c");
      };
      panel(5, 22, 32, 22);
      panel(5, 48, 32, 22);
      panel(123, 22, 32, 48);
      panel(5, 4, 32, 14);
      text(ctx, "MERGE", 21, 9, "#ffcf6b", 1, "center", "#7a3a18");
      text(ctx, "SCORE", 21, 25, "#c9a878", 1, "center");
      text(ctx, "BEST", 21, 51, "#c9a878", 1, "center");
      text(ctx, "48216", 21, 59, "#ffcf6b", 1, "center");
      text(ctx, "TOP", 139, 25, "#c9a878", 1, "center");
      text(ctx, "GOAL", 139, 56, "#7d6444", 1, "center");
      text(ctx, "2048", 139, 63, "#ff8f5a", 1, "center");
    });
    return { moves, tiles, bg };
  },

  draw(ctx, t, s) {
    const total = s.moves.length;
    const k = Math.floor(t / MOVE_T) % total;
    const ph = (t % MOVE_T) / MOVE_T;
    const sec = ph * MOVE_T;
    const m = s.moves[k];
    ctx.drawImage(s.bg, 0, 0);

    const cell = (i: number) => [BX + GAP + (i % N) * (TS + GAP), BY + GAP + Math.floor(i / N) * (TS + GAP)];
    let maxV = 0;
    if (sec < SLIDE) {
      const e = 1 - (1 - sec / SLIDE) * (1 - sec / SLIDE);
      for (let i = 0; i < m.paths.length; i += 5) {
        const fx = m.paths[i];
        const fy = m.paths[i + 1];
        const tx = m.paths[i + 2];
        const ty = m.paths[i + 3];
        const v = m.paths[i + 4];
        const x = BX + GAP + (fx + (tx - fx) * e) * (TS + GAP);
        const y = BY + GAP + (fy + (ty - fy) * e) * (TS + GAP);
        ctx.drawImage(s.tiles[v], Math.round(x), Math.round(y));
        maxV = Math.max(maxV, v);
      }
    } else {
      const after = sec - SLIDE;
      for (let i = 0; i < 16; i++) {
        const v = m.to[i];
        if (!v) continue;
        maxV = Math.max(maxV, v);
        const [x, y] = cell(i);
        if (i === m.spawn) {
          const g = Math.min(1, after / 0.12);
          if (g < 1) {
            const sz = Math.max(2, Math.round(TS * (0.3 + 0.7 * g)));
            ctx.drawImage(s.tiles[v], x + (TS - sz) / 2, y + (TS - sz) / 2, sz, sz);
            continue;
          }
        }
        ctx.drawImage(s.tiles[v], x, y);
      }
      // merge pops: bright rim + glow
      if (after < 0.2) {
        const a = 1 - after / 0.2;
        for (const i of m.merges) {
          const [x, y] = cell(i);
          const v = m.to[i];
          const c = (TILE[v] ?? ["#ffffff"])[0];
          glow(ctx, x + TS / 2, y + TS / 2, 16, v >= 128 ? c : "#ffe9b0", 0.6 * a);
          rect(ctx, x - 1, y - 1, TS + 2, 1, rgba("#ffffff", a));
          rect(ctx, x - 1, y + TS, TS + 2, 1, rgba("#ffffff", a));
          rect(ctx, x - 1, y, 1, TS, rgba("#ffffff", a));
          rect(ctx, x + TS, y, 1, TS, rgba("#ffffff", a));
          for (let p = 0; p < 6; p++) {
            const ang = (p / 6) * Math.PI * 2 + i;
            const rr = 8 + after * 60;
            rect(ctx, x + TS / 2 + Math.cos(ang) * rr, y + TS / 2 + Math.sin(ang) * rr, 1, 1, rgba(c, a));
          }
        }
      }
    }
    // the big tile always glows a little
    for (let i = 0; i < 16 && sec >= SLIDE; i++) {
      if (m.to[i] === maxV && maxV >= 128) {
        const [x, y] = cell(i);
        glow(ctx, x + TS / 2, y + TS / 2, 20, (TILE[maxV] ?? ["#ffffff"])[0], 0.28 + 0.08 * Math.sin(t * 4));
        break;
      }
    }

    // HUD
    const score = sec < SLIDE ? m.score - m.gained : m.score;
    text(ctx, pad(score, 5), 21, 33, "#ffffff", 1, "center");
    const top = s.tiles[Math.max(2, maxV)];
    ctx.drawImage(top, 130, 34);
    const gained = sec >= SLIDE ? m.gained : 0;
    if (gained > 0 && sec - SLIDE < 0.35) {
      const a = 1 - (sec - SLIDE) / 0.35;
      text(ctx, "+" + gained, 21, 40 - Math.round((sec - SLIDE) * 20), rgba("#ffcf6b", a), 1, "center");
    }
  },
});
