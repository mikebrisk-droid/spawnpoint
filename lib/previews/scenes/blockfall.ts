import { PH, PW, glow, mix, pad, rect, rgba, scene, sprite, surface, text, type Rng } from "../engine.ts";

// Attract mode: an AI plays a real game of Blockfall during setup (7-bag,
// rotation, gravity, line clears); draw() replays the recorded ticks, so every
// frame is a pure function of t.

const CELL = 5;
const COLS = 10;
const ROWS = 16;
const WX = 55;
const WY = 6;
const TPS = 15; // simulation ticks per second
const STEPS = 2400;
const CLEAR_TICKS = 6;

const COLORS = ["#4fe3ff", "#5b7cff", "#ff9d4d", "#ffd166", "#7cff6b", "#b06bff", "#ff5d8f"];
const BASE: { n: number; c: [number, number][] }[] = [
  { n: 4, c: [[0, 1], [1, 1], [2, 1], [3, 1]] }, // I
  { n: 3, c: [[0, 0], [0, 1], [1, 1], [2, 1]] }, // J
  { n: 3, c: [[2, 0], [0, 1], [1, 1], [2, 1]] }, // L
  { n: 2, c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, // O
  { n: 3, c: [[1, 0], [2, 0], [0, 1], [1, 1]] }, // S
  { n: 3, c: [[1, 0], [0, 1], [1, 1], [2, 1]] }, // T
  { n: 3, c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, // Z
];
const SHAPES: [number, number][][][] = BASE.map((b) => {
  const rots: [number, number][][] = [b.c];
  for (let r = 1; r < 4; r++) rots.push(rots[r - 1].map(([x, y]) => [b.n - 1 - y, x] as [number, number]));
  return rots;
});

function fits(board: Uint8Array, t: number, r: number, x: number, y: number): boolean {
  for (const [cx, cy] of SHAPES[t][r]) {
    const X = x + cx;
    const Y = y + cy;
    if (X < 0 || X >= COLS || Y < 0 || Y >= ROWS) return false;
    if (board[Y * COLS + X]) return false;
  }
  return true;
}

function evaluate(board: Uint8Array, t: number, r: number, x: number, y: number): number {
  const b = board.slice();
  for (const [cx, cy] of SHAPES[t][r]) b[(y + cy) * COLS + x + cx] = t + 1;
  let lines = 0;
  const full: boolean[] = [];
  for (let yy = 0; yy < ROWS; yy++) {
    let f = true;
    for (let xx = 0; xx < COLS; xx++) if (!b[yy * COLS + xx]) f = false;
    full.push(f);
    if (f) lines++;
  }
  let agg = 0;
  let holes = 0;
  let bump = 0;
  let prev = -1;
  const nonFull = ROWS - lines;
  for (let xx = 0; xx < COLS; xx++) {
    let idx = 0;
    let top = -1;
    for (let yy = 0; yy < ROWS; yy++) {
      if (full[yy]) continue;
      if (b[yy * COLS + xx]) {
        if (top < 0) top = idx;
      } else if (top >= 0) holes++;
      idx++;
    }
    const h = top < 0 ? 0 : nonFull - top;
    agg += h;
    if (prev >= 0) bump += Math.abs(h - prev);
    prev = h;
  }
  return -0.51 * agg + 0.76 * lines - 0.75 * holes - 0.18 * bump;
}

function simulate(rand: Rng) {
  const boards: Uint8Array[] = [];
  const bIdx = new Uint16Array(STEPS);
  const pt = new Int8Array(STEPS).fill(-1);
  const pr = new Int8Array(STEPS);
  const pxA = new Int8Array(STEPS);
  const pyA = new Int8Array(STEPS);
  const gyA = new Int8Array(STEPS);
  const clearA = new Uint8Array(STEPS); // ticks left in a line clear
  const clearMask = new Uint16Array(STEPS); // bit per row being cleared
  const trailA = new Uint8Array(STEPS); // hard-drop trail strength
  const trailInfo = new Int32Array(STEPS); // packed t, r, x, from, to
  const scoreA = new Int32Array(STEPS);
  const linesA = new Uint16Array(STEPS);
  const holdA = new Int8Array(STEPS);
  const nextA: Int8Array[] = [new Int8Array(STEPS), new Int8Array(STEPS), new Int8Array(STEPS)];
  const popA = new Uint8Array(STEPS); // lines in last clear (for the popup)
  const popAge = new Uint16Array(STEPS);

  let board = new Uint8Array(COLS * ROWS);
  let bag: number[] = [];
  const queue: number[] = [];
  const draw = () => {
    if (!bag.length) {
      bag = [0, 1, 2, 3, 4, 5, 6];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop() as number;
  };
  const refill = () => {
    while (queue.length < 4) queue.push(draw());
  };
  const garbageRow = (gap: number) => {
    const row = new Uint8Array(COLS);
    for (let x = 0; x < COLS; x++) row[x] = x === gap ? 0 : 1 + Math.floor(rand() * 7);
    return row;
  };
  const pushGarbage = () => {
    const nb = new Uint8Array(COLS * ROWS);
    nb.set(board.subarray(COLS), 0);
    nb.set(garbageRow(Math.floor(rand() * COLS)), (ROWS - 1) * COLS);
    board = nb;
  };
  const stackHeight = () => {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (board[y * COLS + x]) return ROWS - y;
    return 0;
  };
  const resetBoard = () => {
    board = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < 6; i++) pushGarbage();
  };

  resetBoard();
  boards.push(board.slice());
  refill();
  let hold = 5;
  let pieces = 0;
  let score = 0;
  let lines = 0;
  let cur = { t: 0, r: 0, x: 3, y: 0 };
  let target = { r: 0, x: 3, hard: false };
  let active = false;
  let clearing = 0;
  let rowsMask = 0;
  let trail = 0;
  let tInfo = 0;
  let gravity = 0;
  let wait = 0;
  let lastPop = 0;
  let popT = 999;

  const plan = () => {
    let best = -1e9;
    for (let r = 0; r < 4; r++) {
      for (let x = -2; x < COLS; x++) {
        if (!fits(board, cur.t, r, x, cur.y)) continue;
        let y = cur.y;
        while (fits(board, cur.t, r, x, y + 1)) y++;
        const s = evaluate(board, cur.t, r, x, y) + rand() * 0.05;
        if (s > best) {
          best = s;
          target = { r, x, hard: rand() < 0.45 };
        }
      }
    }
  };
  const spawn = (t: number) => {
    cur = { t, r: 0, x: t === 3 ? 4 : 3, y: 0 };
    if (!fits(board, t, 0, cur.x, 0)) {
      resetBoard();
      boards.push(board.slice());
    }
    active = true;
    gravity = 0;
    wait = 3;
    plan();
  };
  const next = () => {
    pieces++;
    refill();
    let t = queue.shift() as number;
    refill();
    if (pieces % 9 === 0) {
      const h = hold;
      hold = t;
      t = h;
    }
    spawn(t);
  };
  const lock = () => {
    for (const [cx, cy] of SHAPES[cur.t][cur.r]) board[(cur.y + cy) * COLS + cur.x + cx] = cur.t + 1;
    active = false;
    rowsMask = 0;
    let n = 0;
    for (let y = 0; y < ROWS; y++) {
      let f = true;
      for (let x = 0; x < COLS; x++) if (!board[y * COLS + x]) f = false;
      if (f) {
        rowsMask |= 1 << y;
        n++;
      }
    }
    boards.push(board.slice());
    if (n) {
      clearing = CLEAR_TICKS;
      lines += n;
      score += [0, 100, 300, 500, 800][n] * (1 + Math.floor(lines / 10));
      lastPop = n;
      popT = 0;
    }
  };
  const finishClear = () => {
    const keep: Uint8Array[] = [];
    for (let y = 0; y < ROWS; y++) if (!(rowsMask & (1 << y))) keep.push(board.slice(y * COLS, y * COLS + COLS));
    const nb = new Uint8Array(COLS * ROWS);
    const off = ROWS - keep.length;
    keep.forEach((row, i) => nb.set(row, (off + i) * COLS));
    board = nb;
    rowsMask = 0;
    while (stackHeight() < 5) pushGarbage();
    boards.push(board.slice());
  };

  next();
  for (let s = 0; s < STEPS; s++) {
    // record
    bIdx[s] = boards.length - 1;
    if (active) {
      pt[s] = cur.t;
      pr[s] = cur.r;
      pxA[s] = cur.x;
      pyA[s] = cur.y;
      let gy = cur.y;
      while (fits(board, cur.t, cur.r, cur.x, gy + 1)) gy++;
      gyA[s] = gy;
    }
    clearA[s] = clearing;
    clearMask[s] = rowsMask;
    trailA[s] = trail;
    trailInfo[s] = tInfo;
    scoreA[s] = score;
    linesA[s] = lines;
    holdA[s] = hold;
    for (let k = 0; k < 3; k++) nextA[k][s] = queue[k];
    popA[s] = lastPop;
    popAge[s] = Math.min(popT, 999);
    popT++;
    if (trail) trail--;

    // advance
    if (clearing) {
      clearing--;
      if (!clearing) {
        finishClear();
        next();
      }
      continue;
    }
    if (!active) {
      next();
      continue;
    }
    if (wait > 0) {
      wait--;
      continue;
    }
    if (cur.r !== target.r) {
      const to = (cur.r + 1) % 4;
      let done = false;
      for (const dx of [0, -1, 1, -2, 2]) {
        if (fits(board, cur.t, to, cur.x + dx, cur.y)) {
          cur.r = to;
          cur.x += dx;
          done = true;
          break;
        }
      }
      if (!done) target.r = cur.r;
    } else if (cur.x !== target.x) {
      const dx = cur.x < target.x ? 1 : -1;
      if (fits(board, cur.t, cur.r, cur.x + dx, cur.y)) cur.x += dx;
      else target.x = cur.x;
    } else if (target.hard) {
      let gy = cur.y;
      while (fits(board, cur.t, cur.r, cur.x, gy + 1)) gy++;
      tInfo = cur.t | (cur.r << 3) | ((cur.x + 4) << 5) | (cur.y << 10) | (gy << 15);
      trail = 4;
      cur.y = gy;
      lock();
      continue;
    } else if (fits(board, cur.t, cur.r, cur.x, cur.y + 1)) {
      cur.y++;
      continue;
    } else {
      lock();
      continue;
    }
    gravity++;
    if (gravity >= 4) {
      gravity = 0;
      if (fits(board, cur.t, cur.r, cur.x, cur.y + 1)) cur.y++;
    }
  }
  return { boards, bIdx, pt, pr, pxA, pyA, gyA, clearA, clearMask, trailA, trailInfo, scoreA, linesA, holdA, nextA, popA, popAge };
}

function blockSprite(c: string, s: number) {
  const h = mix(c, "#ffffff", 0.5);
  const d = mix(c, "#000000", 0.42);
  const w = mix(c, "#ffffff", 0.85);
  if (s === 5) return sprite(["hhhhb", "hwbbd", "hbbbd", "hbbbd", "bdddd"], { h, b: c, d, w });
  if (s === 4) return sprite(["hhhb", "hwbd", "hbbd", "bddd"], { h, b: c, d, w });
  return sprite(["hhb", "hbd", "bdd"], { h, b: c, d });
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const blocks = COLORS.map((c) => blockSprite(c, 5));
    const mid = COLORS.map((c) => blockSprite(c, 4));
    const small = COLORS.map((c) => blockSprite(c, 3));
    const ghosts = COLORS.map((c) =>
      sprite(["ooooo", "o...o", "o.i.o", "o...o", "ooooo"], { o: rgba(c, 0.7), i: rgba(c, 0.35) }),
    );
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#1c0e3a");
      g.addColorStop(0.6, "#2e1858");
      g.addColorStop(1, "#43217a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      // diagonal pinstripes
      ctx.fillStyle = "rgba(176,107,255,0.08)";
      for (let i = -PH; i < PW; i += 6) for (let y = 0; y < PH; y++) ctx.fillRect(i + y, y, 1, 1);
      const rg = ctx.createRadialGradient(PW / 2, PH / 2, 6, PW / 2, PH / 2, 80);
      rg.addColorStop(0, "rgba(176,107,255,0.35)");
      rg.addColorStop(1, "rgba(176,107,255,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, PW, PH);
      // side panels
      const panel = (x: number, y: number, w: number, h: number) => {
        rect(ctx, x, y, w, h, "rgba(14,7,30,0.82)");
        rect(ctx, x, y, w, 1, "#6a42b0");
        rect(ctx, x, y + h - 1, w, 1, "#3b2470");
        rect(ctx, x, y, 1, h, "#3b2470");
        rect(ctx, x + w - 1, y, 1, h, "#3b2470");
      };
      panel(14, 6, 35, 24);
      panel(14, 34, 35, 50);
      panel(111, 6, 35, 46);
      panel(111, 56, 35, 28);
      // well frame + interior
      rect(ctx, WX - 3, WY - 3, COLS * CELL + 6, ROWS * CELL + 6, "#b06bff");
      rect(ctx, WX - 2, WY - 2, COLS * CELL + 4, ROWS * CELL + 4, "#4a2a85");
      rect(ctx, WX - 1, WY - 1, COLS * CELL + 2, ROWS * CELL + 2, "#6a42b0");
      const wg = ctx.createLinearGradient(0, WY, 0, WY + ROWS * CELL);
      wg.addColorStop(0, "#0c0619");
      wg.addColorStop(1, "#1a0d36");
      ctx.fillStyle = wg;
      ctx.fillRect(WX, WY, COLS * CELL, ROWS * CELL);
      for (let x = 1; x < COLS; x++) for (let y = 1; y < ROWS; y++) rect(ctx, WX + x * CELL, WY + y * CELL, 1, 1, "#2c1a52");
      glow(ctx, WX + 25, WY + 40, 46, "#b06bff", 0.18);
      // static HUD labels
      text(ctx, "HOLD", 17, 9, "#9a86c9");
      text(ctx, "NEXT", 114, 9, "#9a86c9");
      text(ctx, "LINES", 17, 37, "#9a86c9");
      text(ctx, "LEVEL", 17, 60, "#9a86c9");
        text(ctx, "SCORE", 114, 59, "#9a86c9");
      text(ctx, "HI", 114, 75, "#5d4a8a");
      text(ctx, "48210", 144, 75, "#9a86c9", 1, "right");
    });
    return { ...sim, blocks, mid, small, ghosts, bg };
  },

  draw(ctx, t, s) {
    const step = Math.floor(t * TPS) % STEPS;
    const frac = t * TPS - Math.floor(t * TPS);
    ctx.drawImage(s.bg, 0, 0);

    // settled cells
    const board = s.boards[s.bIdx[step]];
    const clear = s.clearA[step];
    const mask = s.clearMask[step];
    const prog = clear ? CLEAR_TICKS - clear + frac : 0; // 0..CLEAR_TICKS
    for (let y = 0; y < ROWS; y++) {
      const clearing = clear && mask & (1 << y);
      for (let x = 0; x < COLS; x++) {
        const v = board[y * COLS + x];
        if (!v) continue;
        if (clearing) {
          const k = Math.min(Math.abs(x - 4.5) - 0.5, 4);
          if (prog > 1.6 + k * 0.9) continue;
          rect(ctx, WX + x * CELL, WY + y * CELL, CELL, CELL, prog < 1.6 ? "#ffffff" : mix(COLORS[v - 1], "#ffffff", 0.6));
        } else {
          ctx.drawImage(s.blocks[v - 1], WX + x * CELL, WY + y * CELL);
        }
      }
      if (clearing) {
        const a = Math.max(0, 1 - prog / CLEAR_TICKS);
        const ext = Math.round(prog * 6);
        rect(ctx, WX - ext, WY + y * CELL + 2, COLS * CELL + ext * 2, 1, rgba("#ffffff", a));
        glow(ctx, WX + 25, WY + y * CELL + 2, 34, "#e6c8ff", 0.5 * a);
        // sparks flying out of the row
        for (let i = 0; i < 8; i++) {
          const dir = i % 2 ? 1 : -1;
          const sx = WX + 25 + dir * (8 + prog * (4 + (i % 4) * 3));
          const sy = WY + y * CELL + 2 - prog * (i % 3) + prog * prog * 0.25;
          rect(ctx, sx, sy, 1, 1, rgba(COLORS[(i + y) % 7], a));
        }
      }
    }

    // hard-drop trail
    const pt = s.pt[step];
    if (pt >= 0) {
      const r = s.pr[step];
      const x = s.pxA[step];
      const y = s.pyA[step];
      const gy = s.gyA[step];
      if (gy !== y) for (const [cx, cy] of SHAPES[pt][r]) ctx.drawImage(s.ghosts[pt], WX + (x + cx) * CELL, WY + (gy + cy) * CELL);
      let mx = 0;
      let my = 0;
      for (const [cx, cy] of SHAPES[pt][r]) {
        mx += WX + (x + cx) * CELL + 2.5;
        my += WY + (y + cy) * CELL + 2.5;
      }
      glow(ctx, mx / 4, my / 4, 16, COLORS[pt], 0.45);
      for (const [cx, cy] of SHAPES[pt][r]) ctx.drawImage(s.blocks[pt], WX + (x + cx) * CELL, WY + (y + cy) * CELL);
    }
    const trail = s.trailA[step];
    if (trail) {
      // columns lit behind the piece that was just hard-dropped
      const info = s.trailInfo[step];
      const tt = info & 7;
      const r = (info >> 3) & 3;
      const x = ((info >> 5) & 31) - 4;
      const from = (info >> 10) & 31;
      const to = (info >> 15) & 31;
      const a = Math.max(0, (trail - frac) / 4);
      const tops: Record<number, number> = {};
      for (const [cx, cy] of SHAPES[tt][r]) if (tops[cx] === undefined || cy < tops[cx]) tops[cx] = cy;
      for (const k in tops) {
        const cx = Number(k);
        const top = WY + (from + tops[cx]) * CELL;
        const bot = WY + (to + tops[cx]) * CELL;
        if (bot > top) {
          const g = ctx.createLinearGradient(0, top, 0, bot);
          g.addColorStop(0, rgba(COLORS[tt], 0));
          g.addColorStop(1, rgba(COLORS[tt], 0.55 * a));
          ctx.fillStyle = g;
          ctx.fillRect(WX + (x + cx) * CELL + 1, top, 3, bot - top);
        }
      }
    }

    // popup for the last clear
    const age = s.popAge[step];
    if (s.popA[step] && age < 14) {
      const label = ["", "SINGLE", "DOUBLE", "TRIPLE", "QUAD!"][s.popA[step]];
      const yy = WY + 26 - Math.min(age, 4);
      if (age < 12 || Math.floor(t * 12) % 2) text(ctx, label, WX + 25, yy, s.popA[step] >= 4 ? "#4fe3ff" : "#ffffff", 1, "center", "#120a24");
    }

    // HUD: hold
    drawMini(ctx, s.mid, s.holdA[step], 31.5, 22, 4);
    // stats
    text(ctx, String(s.linesA[step]), 17, 44, "#ffffff", 2);
    text(ctx, String(1 + Math.floor(s.linesA[step] / 10)), 17, 67, "#ffd166", 2);
    // next
    drawMini(ctx, s.mid, s.nextA[0][step], 128.5, 23, 4);
    drawMini(ctx, s.small, s.nextA[1][step], 128.5, 36, 3);
    drawMini(ctx, s.small, s.nextA[2][step], 128.5, 45, 3);
    text(ctx, pad(s.scoreA[step], 6), 114, 67, "#ffffff");
  },
});

function drawMini(ctx: CanvasRenderingContext2D, imgs: (CanvasImageSource & { width: number })[], t: number, cx: number, cy: number, size: number) {
  if (t < 0) return;
  const cs = SHAPES[t][0];
  let minX = 9;
  let maxX = -9;
  let minY = 9;
  let maxY = -9;
  for (const [x, y] of cs) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const ox = Math.round(cx - ((maxX - minX + 1) * size) / 2);
  const oy = Math.round(cy - ((maxY - minY + 1) * size) / 2);
  for (const [x, y] of cs) ctx.drawImage(imgs[t], ox + (x - minX) * size, oy + (y - minY) * size);
}
