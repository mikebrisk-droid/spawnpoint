import { PH, PW, glow, rect, rgba, scene, surface, text, type Ctx } from "../engine.ts";

// Attract loop: a short scripted game (a classic opening trap) replays on a
// moody marble-and-walnut board. The last move glows amber; it ends in mate.

const SQ = 10;
const BX = 40; // board left
const BY = 5; // board top
const PLY = 1.15; // seconds per ply
const SLIDE = 0.32;
const HOLD = 3.2; // checkmate hold
const MOVES = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "c6d4", "f3e5", "d8g5", "e5f7", "g5g2", "h1f1", "g2e4", "c4e2", "d4f3"];
const NOTES = ["E4", "E5", "NF3", "NC6", "BC4", "ND4", "NxE5", "QG5", "NxF7", "QxG2", "RF1", "QxE4+", "BE2", "NF3#"];
const CHECKS = new Set([12, 14]); // positions (after n plies) with a king in check
const LOOP = MOVES.length * PLY + HOLD;
const OFFSET = 4.4 * PLY; // wall frame shows the middlegame, not the opening

const START = [
  "rnbqkbnr",
  "pppppppp",
  "........",
  "........",
  "........",
  "........",
  "PPPPPPPP",
  "RNBQKBNR",
];

// 7-wide body masks; outline is added automatically.
const MASK: Record<string, string[]> = {
  p: ["..###..", "..###..", "...#...", "..###..", ".#####.", ".#####."],
  r: [".#.#.#.", ".#####.", "..###..", "..###..", "..###..", ".#####.", "#######"],
  n: ["..#.#..", ".####..", "######.", "##.###.", "...###.", "..####.", ".#####.", "#######"],
  b: ["...#...", "..###..", ".##.##.", ".#.###.", "..###..", "...#...", "..###..", "#######"],
  q: ["#.#.#.#", "#######", ".#####.", "..###..", "...#...", "..###..", ".#####.", "#######"],
  k: ["...#...", "..###..", "...#...", ".#####.", "..###..", "...#...", "..###..", ".#####.", "#######"],
};

interface Pal {
  o: string;
  h: string;
  b: string;
  s: string;
}
const IVORY: Pal = { o: "#120f0a", h: "#fffbef", b: "#e8d8b0", s: "#b09a70" };
const GOLD: Pal = { o: "#120f0a", h: "#ffe9a8", b: "#e0a646", s: "#9c6427" };

function pieceSprite(mask: string[], pal: Pal) {
  const h = mask.length;
  const w = mask[0].length;
  const body = (i: number, j: number) => j >= 0 && j < h && i >= 0 && i < w && mask[j][i] === "#";
  return surface(w + 2, h + 2, (ctx) => {
    ctx.fillStyle = pal.o;
    for (let j = -1; j <= h; j++) {
      for (let i = -1; i <= w; i++) {
        if (body(i, j)) continue;
        if (body(i - 1, j) || body(i + 1, j) || body(i, j - 1) || body(i, j + 1)) ctx.fillRect(i + 1, j + 1, 1, 1);
      }
    }
    for (let j = 0; j < h; j++) {
      let l = -1;
      let r = -1;
      for (let i = 0; i < w; i++) {
        if (mask[j][i] === "#") {
          if (l < 0) l = i;
          r = i;
        }
      }
      for (let i = 0; i < w; i++) {
        if (mask[j][i] !== "#") continue;
        const t = r > l ? (i - l) / (r - l) : 0.5;
        ctx.fillStyle = t < 0.3 || !body(i, j - 1) ? pal.h : t > 0.68 ? pal.s : pal.b;
        if (j === h - 1) ctx.fillStyle = pal.s;
        ctx.fillRect(i + 1, j + 1, 1, 1);
      }
    }
  });
}

function toIdx(sq: string) {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - Number(sq[1]); // row 0 = rank 8
  return r * 8 + f;
}

function marble(ctx: Ctx, sx: number, sy: number, seed: number) {
  for (let j = 0; j < SQ; j++) {
    for (let i = 0; i < SQ; i++) {
      const v = Math.sin((i + seed) * 0.5 + Math.sin((j + seed * 1.7) * 0.45) * 2.1);
      ctx.fillStyle = v > 0.86 ? "#6a7890" : v < -0.88 ? "#46526a" : "#56637a";
      ctx.fillRect(sx + i, sy + j, 1, 1);
    }
  }
}
function walnut(ctx: Ctx, sx: number, sy: number, seed: number) {
  for (let j = 0; j < SQ; j++) {
    for (let i = 0; i < SQ; i++) {
      const v = Math.sin((j + seed) * 1.3 + Math.sin((i + seed) * 0.35) * 1.8);
      ctx.fillStyle = v > 0.75 ? "#4c3c2a" : v < -0.8 ? "#2f251a" : "#3d3022";
      ctx.fillRect(sx + i, sy + j, 1, 1);
    }
  }
}

function build() {
  {
    // Replay the game to get a board per ply.
    const boards: string[][] = [START.join("").split("")];
    for (const mv of MOVES) {
      const b = boards[boards.length - 1].slice();
      const from = toIdx(mv.slice(0, 2));
      const to = toIdx(mv.slice(2, 4));
      b[to] = b[from];
      b[from] = ".";
      boards.push(b);
    }
    const sprites: Record<string, ReturnType<typeof pieceSprite>> = {};
    for (const k of Object.keys(MASK)) {
      sprites[k] = pieceSprite(MASK[k], GOLD);
      sprites[k.toUpperCase()] = pieceSprite(MASK[k], IVORY);
    }
    const bg = surface(PW, PH, (ctx) => {
      // Dark walnut table with warm light.
      rect(ctx, 0, 0, PW, PH, "#1a130c");
      for (let y = 0; y < PH; y++) {
        for (let x = 0; x < PW; x++) {
          const v = Math.sin(x * 0.05 + Math.sin(y * 0.3 + (y >> 4)) * 1.5);
          if (v > 0.9) rect(ctx, x, y, 1, 1, "#241a10");
          else if (v < -0.92) rect(ctx, x, y, 1, 1, "#120d08");
        }
      }
      const gr = ctx.createRadialGradient(PW / 2, PH / 2, 10, PW / 2, PH / 2, 95);
      gr.addColorStop(0, "rgba(255,180,100,0.22)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, PW, PH);
      // Side cards.
      for (const [x, w] of [
        [3, 33],
        [124, 33],
      ]) {
        rect(ctx, x, 6, w, 78, "rgba(32,42,58,0.8)");
        rect(ctx, x, 6, w, 1, "#8b6b45");
        rect(ctx, x, 83, w, 1, "#3a2f22");
      }
      // Frame.
      rect(ctx, BX - 4, BY - 4, 88, 88, "#3a2f22");
      rect(ctx, BX - 4, BY - 4, 88, 1, "#5e4a33");
      rect(ctx, BX - 4, BY - 4, 1, 88, "#5e4a33");
      rect(ctx, BX - 2, BY - 2, 84, 84, "#8b6b45");
      rect(ctx, BX - 1, BY - 1, 82, 82, "#120f0a");
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          if ((r + f) % 2 === 0) marble(ctx, BX + f * SQ, BY + r * SQ, r * 3 + f * 7);
          else walnut(ctx, BX + f * SQ, BY + r * SQ, r * 5 + f * 2);
        }
      }
    });
    return { boards, sprites, bg };
  }
}
type State = ReturnType<typeof build>;

function paint(ctx: Ctx, t: number, s: State) {
  {
    ctx.imageSmoothingEnabled = false;
    const lt = (((t + OFFSET) % LOOP) + LOOP) % LOOP;
    const k = Math.min(MOVES.length - 1, Math.floor(lt / PLY)); // ply being played
    const u = lt - k * PLY;
    const ending = lt >= MOVES.length * PLY;
    const sliding = !ending && u < SLIDE;
    const before = s.boards[k];
    const done = ending ? MOVES.length : sliding ? k : k + 1; // plies completed
    const board = s.boards[done];

    ctx.drawImage(s.bg, 0, 0);
    const sqXY = (idx: number) => [BX + (idx % 8) * SQ, BY + Math.floor(idx / 8) * SQ];

    // Last move: amber squares and glow (the focal point).
    if (done > 0) {
      const mv = MOVES[done - 1];
      const pulse = 0.28 + Math.sin(t * 3) * 0.06;
      for (const sq of [mv.slice(0, 2), mv.slice(2, 4)]) {
        const [x, y] = sqXY(toIdx(sq));
        rect(ctx, x, y, SQ, SQ, rgba("#ffd27a", pulse));
        rect(ctx, x, y, SQ, 1, rgba("#ffd27a", 0.7));
        rect(ctx, x, y + SQ - 1, SQ, 1, rgba("#ffd27a", 0.7));
      }
      const [tx, ty] = sqXY(toIdx(mv.slice(2, 4)));
      glow(ctx, tx + 5, ty + 5, 16, "#ffd27a", 0.45);
    }
    // King in check.
    if (CHECKS.has(done)) {
      const ki = board.indexOf("K");
      const [x, y] = sqXY(ki);
      glow(ctx, x + 5, y + 5, 14 + Math.sin(t * 9) * 2, "#ff5d3d", 0.8);
      rect(ctx, x, y, SQ, SQ, rgba("#ff5d3d", 0.3));
    }

    // Pieces (moving one drawn last, lifted).
    const movingTo = sliding ? toIdx(MOVES[k].slice(2, 4)) : -1;
    const movingFrom = sliding ? toIdx(MOVES[k].slice(0, 2)) : -1;
    for (let i = 0; i < 64; i++) {
      let p = board[i];
      if (sliding) {
        if (i === movingFrom) continue;
        p = before[i];
      }
      if (p === ".") continue;
      if (ending && done === MOVES.length && p === "K") continue;
      const [x, y] = sqXY(i);
      const img = s.sprites[p];
      rect(ctx, x + 2, y + SQ - 2, SQ - 4, 1, "rgba(0,0,0,0.4)");
      ctx.drawImage(img, x + 1 + Math.floor((8 - img.width) / 2) + 0, y + SQ - img.height);
    }
    if (sliding) {
      const e = 1 - Math.pow(1 - u / SLIDE, 3);
      const [x0, y0] = sqXY(movingFrom);
      const [x1, y1] = sqXY(movingTo);
      const p = before[movingFrom];
      const img = s.sprites[p];
      const lift = Math.sin((u / SLIDE) * Math.PI) * (p.toLowerCase() === "n" ? 5 : 2);
      const x = x0 + (x1 - x0) * e;
      const y = y0 + (y1 - y0) * e - lift;
      rect(ctx, x + 2, y0 + (y1 - y0) * e + SQ - 2, SQ - 4, 1, "rgba(0,0,0,0.3)");
      ctx.drawImage(img, Math.round(x + 1 + Math.floor((8 - img.width) / 2)), Math.round(y + SQ - img.height));
    }
    // Capture sparks.
    const capPly = done - 1;
    if (!ending && !sliding && capPly >= 0 && NOTES[capPly].includes("x") && u < SLIDE + 0.5) {
      const a = 1 - (u - SLIDE) / 0.5;
      const [x, y] = sqXY(toIdx(MOVES[capPly].slice(2, 4)));
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + capPly;
        const r = 3 + (u - SLIDE) * 22;
        rect(ctx, x + 5 + Math.cos(ang) * r, y + 5 + Math.sin(ang) * r * 0.8, 1, 1, rgba(i % 2 ? "#fff4cf" : "#ffd27a", a));
      }
    }
    // Toppled ivory king on mate.
    if (ending) {
      const ki = board.indexOf("K");
      const [x, y] = sqXY(ki);
      glow(ctx, x + 5, y + 5, 18, "#ff5d3d", 0.7);
      ctx.save();
      ctx.translate(x + 5, y + SQ - 1);
      ctx.rotate(Math.min(1, (lt - MOVES.length * PLY) / 0.4) * (Math.PI / 2));
      ctx.drawImage(s.sprites.K, -5, -s.sprites.K.height);
      ctx.restore();
    }

    // HUD: player cards with big kings; the side to move glows.
    const sideToMove = done % 2;
    const kg = s.sprites.k;
    const kv = s.sprites.K;
    if (!ending) glow(ctx, 19, sideToMove === 1 ? 22 : 62, 16 + Math.sin(t * 4) * 2, "#ffd27a", 0.4);
    ctx.drawImage(kg, 10, 9, kg.width * 2, kg.height * 2);
    ctx.drawImage(kv, 10, 49, kv.width * 2, kv.height * 2);
    text(ctx, "CPU", 19, 33, "#ffd27a", 1, "center");
    text(ctx, "YOU", 19, 73, "#efe2c2", 1, "center");
    if (!ending && sideToMove === 1) {
      const w = Math.floor(((t * 1.4) % 1) * 22);
      rect(ctx, 8, 40, 22, 1, "#3a2f22");
      rect(ctx, 8 + Math.max(0, w - 6), 40, Math.min(6, w), 1, "#ffd27a");
    }
    text(ctx, "MOVES", 140, 10, "#ffd27a", 1, "center");
    const first = Math.max(0, done - 6);
    for (let n = first; n < done; n++) {
      const row = n - first;
      const col = n % 2 === 0 ? "#efe2c2" : "#f0b24a";
      const label = n % 2 === 0 ? Math.floor(n / 2) + 1 + "." : "";
      text(ctx, label + NOTES[n], n % 2 === 0 ? 127 : 131, 18 + row * 9, n === done - 1 ? "#ffffff" : col);
    }
    if (ending && Math.floor(lt * 4) % 2 === 0) {
      rect(ctx, 0, 37, PW, 15, "rgba(18,15,10,0.85)");
      rect(ctx, 0, 37, PW, 1, "#ffd27a");
      rect(ctx, 0, 51, PW, 1, "#ffd27a");
      text(ctx, "CHECKMATE", PW / 2, 40, "#ffd27a", 2, "center", "#120f0a");
    }
  }
}

export default scene({
  setup() {
    const s = build();
    // Warm up (JIT, gradients) so the first wall frame is as cheap as the rest.
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0, 2.1, 9.3]) paint(sctx, tt, s);
    return s;
  },
  draw: paint,
});
