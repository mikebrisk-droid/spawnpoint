import { PH, PW, glow, line, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract loop: simulated games of Drop Four. A disc hovers, picks a column,
// drops behind the glossy grid (visible through the holes) and bounces; when
// four line up they glow, then the discs fall out and a new game begins.

const COLS = 7;
const ROWS = 6;
const CELL = 11;
const BX = 41; // first hole cell left
const BY = 19; // top hole row
const HOVER_Y = 9;
const MOVE_T = 0.62; // seconds per move
const WIN_T = 2.4;
const CLEAR_T = 0.7;

const RED = { main: "#ff4f4f", light: "#ff8576", hi: "#ffd0c8", dark: "#cf2f3b", rim: "#7d1424" };
const YEL = { main: "#ffd23f", light: "#ffe57c", hi: "#fff8d6", dark: "#d9a114", rim: "#86580a" };

interface Game {
  moves: number[];
  win: number[]; // 4 cells (c * 6 + r)
  winner: number;
}

function lines(): number[][] {
  const out: number[][] = [];
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++)
      for (const [dc, dr] of dirs) {
        const ec = c + dc * 3;
        const er = r + dr * 3;
        if (ec < 0 || ec >= COLS || er < 0 || er >= ROWS) continue;
        out.push([0, 1, 2, 3].map((k) => (c + dc * k) * 6 + (r + dr * k)));
      }
  return out;
}
const LINES = lines();

function simulate(r: Rng): Game {
  for (let attempt = 0; attempt < 50; attempt++) {
    const grid = new Array<number>(42).fill(0);
    const h = new Array<number>(7).fill(0);
    const moves: number[] = [];
    let p = 1;
    const winAt = (who: number) => LINES.find((L) => L.every((c) => grid[c] === who));
    const tryWin = (c: number, who: number) => {
      if (h[c] >= 6) return false;
      grid[c * 6 + h[c]] = who;
      const w = !!winAt(who);
      grid[c * 6 + h[c]] = 0;
      return w;
    };
    for (let n = 0; n < 42; n++) {
      const legal = [0, 1, 2, 3, 4, 5, 6].filter((c) => h[c] < 6);
      let c = legal.find((x) => tryWin(x, p));
      if (c === undefined && r() < 0.7) c = legal.find((x) => tryWin(x, 3 - p));
      if (c === undefined) {
        const weights = legal.map((x) => 4 - Math.abs(3 - x) + r() * 3);
        c = legal[weights.indexOf(Math.max(...weights))];
      }
      grid[c * 6 + h[c]] = p;
      h[c]++;
      moves.push(c);
      const w = winAt(p);
      if (w) {
        if (moves.length >= 13) return { moves, win: w, winner: p };
        break;
      }
      p = 3 - p;
    }
  }
  return { moves: [3, 2, 3, 2, 3, 2, 3], win: [18, 19, 20, 21], winner: 1 };
}

function disc(pal: typeof RED, rad: number) {
  const d = rad * 2 + 1;
  return surface(d, d, (ctx) => {
    for (let j = 0; j < d; j++)
      for (let i = 0; i < d; i++) {
        const dx = i - rad;
        const dy = j - rad;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > rad + 0.4) continue;
        const lit = (dx + dy) / (rad * 2);
        let c = pal.main;
        if (dist > rad - 0.6) c = pal.rim;
        else if (lit < -0.3) c = pal.light;
        else if (lit > 0.3) c = pal.dark;
        if (dist > rad * 0.45 && dist < rad * 0.45 + 1 && rad > 4) c = lit < 0 ? pal.dark : pal.light;
        ctx.fillStyle = c;
        ctx.fillRect(i, j, 1, 1);
      }
    ctx.fillStyle = pal.hi;
    ctx.fillRect(rad - Math.ceil(rad * 0.55), rad - Math.ceil(rad * 0.55), 2, 1);
  });
}

const cx = (c: number) => BX + c * CELL + 5;
const cy = (r: number) => BY + (ROWS - 1 - r) * CELL + 5;

function build(r: Rng) {
  {
    const games = [simulate(r), simulate(r), simulate(r)];
    const durations = games.map((g) => g.moves.length * MOVE_T + WIN_T + CLEAR_T);
    const total = durations.reduce((a, b) => a + b, 0);
    const red = disc(RED, 4);
    const yel = disc(YEL, 4);
    const bigRed = disc(RED, 7);
    const bigYel = disc(YEL, 7);
    const dim = disc({ main: "#02050e", light: "#02050e", hi: "#02050e", dark: "#02050e", rim: "#02050e" }, 4);
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#0a1a40");
      g.addColorStop(1, "#050a1a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      const rg = ctx.createRadialGradient(PW / 2, 50, 4, PW / 2, 50, 90);
      rg.addColorStop(0, "rgba(63,123,255,0.45)");
      rg.addColorStop(1, "rgba(63,123,255,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, PW, PH);
      for (let i = -PH; i < PW; i += 8) for (let y = 0; y < PH; y += 2) rect(ctx, i + y, y, 1, 1, "rgba(111,134,184,0.08)");
      // Backplate behind the holes.
      rect(ctx, BX - 1, BY - 1, COLS * CELL + 1, ROWS * CELL + 1, "#030712");
      // Side cards.
      rect(ctx, 3, 18, 33, 60, "rgba(18,58,138,0.5)");
      rect(ctx, 124, 18, 33, 60, "rgba(18,58,138,0.5)");
      rect(ctx, 3, 18, 33, 1, "#ff4f4f");
      rect(ctx, 124, 18, 33, 1, "#ffd23f");
    });
    const board = surface(PW, PH, (ctx) => {
      const x0 = BX - 3;
      const y0 = BY - 3;
      const w = COLS * CELL + 5;
      const h = ROWS * CELL + 5;
      for (let y = y0; y < y0 + h; y++) {
        const t = (y - y0) / h;
        rect(ctx, x0, y, w, 1, t < 0.06 ? "#7aa6ff" : t < 0.55 ? "#3f7bff" : "#3470f0");
      }
      rect(ctx, x0, y0, w, 1, "#b8d0ff");
      rect(ctx, x0, y0 + h - 1, w, 1, "#1d4fc4");
      rect(ctx, x0 + 10, y0 + 1, 8, h - 2, "rgba(255,255,255,0.07)");
      rect(ctx, x0 + 40, y0 + 1, 5, h - 2, "rgba(255,255,255,0.05)");
      for (let c = 0; c < COLS; c++)
        for (let r = 0; r < ROWS; r++) {
          const hx = cx(c);
          const hy = cy(r);
          for (let j = -6; j <= 6; j++)
            for (let i = -6; i <= 6; i++) {
              const d = Math.sqrt(i * i + j * j);
              if (d <= 4.45) ctx.clearRect(hx + i, hy + j, 1, 1);
              else if (d <= 5.3) {
                ctx.fillStyle = i + j < 0 ? "#173f9e" : "#8db3ff";
                ctx.fillRect(hx + i, hy + j, 1, 1);
              }
            }
        }
    });
    return { games, durations, total, red, yel, bigRed, bigYel, dim, bg, board };
  }
}
type State = ReturnType<typeof build>;

function paint(ctx: Ctx, t: number, s: State) {
  {
    ctx.imageSmoothingEnabled = false;
    // Which game, and how far into it?
    let lt = (((t + 6.5) % s.total) + s.total) % s.total;
    let gi = 0;
    while (gi < s.games.length - 1 && lt >= s.durations[gi]) lt -= s.durations[gi++];
    const game = s.games[gi];
    const nMoves = game.moves.length;
    const playT = nMoves * MOVE_T;
    const k = lt < playT ? Math.floor(lt / MOVE_T) : nMoves; // moves fully placed
    const u = lt < playT ? lt - k * MOVE_T : 0;
    const winPhase = lt >= playT && lt < playT + WIN_T;
    const clearPhase = lt >= playT + WIN_T;
    const wins = [0, 0];
    for (let i = 0; i < gi; i++) wins[s.games[i].winner - 1]++;

    ctx.drawImage(s.bg, 0, 0);

    // Replay placed discs.
    const h = [0, 0, 0, 0, 0, 0, 0];
    const placed: { c: number; r: number; p: number }[] = [];
    for (let i = 0; i < k; i++) {
      const c = game.moves[i];
      placed.push({ c, r: h[c]++, p: (i % 2) + 1 });
    }
    const clearDrop = clearPhase ? (lt - playT - WIN_T) * (lt - playT - WIN_T) * 600 : 0;
    const winSet = new Set(game.win);
    for (const d of placed) {
      const img = d.p === 1 ? s.red : s.yel;
      ctx.drawImage(img, cx(d.c) - 4, Math.round(cy(d.r) - 4 + clearDrop * (1 + d.c * 0.05)));
      if (winPhase && !winSet.has(d.c * 6 + d.r)) {
        ctx.globalAlpha = 0.5;
        ctx.drawImage(s.dim, cx(d.c) - 4, cy(d.r) - 4);
        ctx.globalAlpha = 1;
      }
    }

    // The disc in play: hover → drop with a bounce.
    let hoverX = -1;
    let hoverP = 0;
    if (!winPhase && !clearPhase && k < nMoves) {
      const c = game.moves[k];
      const p = (k % 2) + 1;
      const prevC = k > 0 ? game.moves[k - 1] : 3;
      const img = p === 1 ? s.red : s.yel;
      if (u < 0.28) {
        const e = Math.min(1, u / 0.22);
        hoverX = cx(prevC) + (cx(c) - cx(prevC)) * (e * e * (3 - 2 * e));
        hoverP = p;
      } else {
        const ty = cy(h[c]);
        const ft = u - 0.28;
        let y = HOVER_Y + 0.5 * 900 * ft * ft;
        if (y >= ty) {
          const bt = ft - Math.sqrt((2 * (ty - HOVER_Y)) / 900);
          y = ty - Math.max(0, Math.sin(bt * 22) * 3 * Math.exp(-bt * 10));
        }
        ctx.drawImage(img, cx(c) - 4, Math.round(y) - 4);
      }
    }

    ctx.drawImage(s.board, 0, 0);

    if (hoverX >= 0) {
      const img = hoverP === 1 ? s.red : s.yel;
      glow(ctx, hoverX, HOVER_Y, 12, hoverP === 1 ? "#ff4f4f" : "#ffd23f", 0.6);
      ctx.drawImage(img, Math.round(hoverX) - 4, HOVER_Y - 4 + Math.round(Math.sin(t * 6)));
    }

    // Winning line.
    if (winPhase) {
      const wt = lt - playT;
      const col = game.winner === 1 ? "#ff4f4f" : "#ffd23f";
      const pulse = 0.6 + Math.sin(wt * 10) * 0.4;
      const a = game.win[0];
      const b = game.win[3];
      const x0 = cx(Math.floor(a / 6));
      const y0 = cy(a % 6);
      const x1 = cx(Math.floor(b / 6));
      const y1 = cy(b % 6);
      for (const cell of game.win) glow(ctx, cx(Math.floor(cell / 6)), cy(cell % 6), 10, col, 0.5 * pulse);
      const e = Math.min(1, wt / 0.3);
      const xe = x0 + (x1 - x0) * e;
      const ye = y0 + (y1 - y0) * e;
      for (const [ox, oy] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
      ])
        line(ctx, x0 + ox, y0 + oy, xe + ox, ye + oy, rgba(col, 0.9));
      line(ctx, x0, y0, xe, ye, "#ffffff");
      if (Math.floor(wt * 3) % 2 === 0) {
        rect(ctx, 0, 0, PW, 9, "rgba(5,10,26,0.8)");
        text(ctx, game.winner === 1 ? "YOU WIN!" : "CPU WINS!", PW / 2, 2, col, 1, "center");
      }
    }

    // Side cards.
    const turnP = winPhase || clearPhase ? 0 : (k % 2) + 1;
    if (turnP === 1) glow(ctx, 19, 34, 16, "#ff4f4f", 0.35);
    if (turnP === 2) glow(ctx, 140, 34, 16, "#ffd23f", 0.35);
    ctx.drawImage(s.bigRed, 12, 27);
    ctx.drawImage(s.bigYel, 133, 27);
    text(ctx, "YOU", 20, 46, "#ffd0c8", 1, "center");
    text(ctx, "CPU", 141, 46, "#fff8d6", 1, "center");
    text(ctx, String(wins[0]), 20, 56, "#ffffff", 2, "center", "#7d1424");
    text(ctx, String(wins[1]), 141, 56, "#ffffff", 2, "center", "#86580a");
  }
}

export default scene({
  setup(r) {
    const s = build(r);
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0, 5.2, 12.4]) paint(sctx, tt, s);
    return s;
  },
  draw: paint,
});
