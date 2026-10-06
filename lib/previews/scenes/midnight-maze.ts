import { PH, PW, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract mode: setup() plays a real round of Midnight Maze (same maze, wisp
// targeting, scatter/chase timer and the hero AI) and records it. draw()
// replays the recording through a camera that follows the hero, so frames are
// a pure function of t. The loop ends on a catch, which restarts at READY!.

const TS = 8;
const COLS = 39;
const ROWS = 21;
const TUNNEL = 10;
const BASE = 75;
const STEP = 1 / 60;
const REC = 2; // record every 2nd step (30 fps)
const DX = [0, -1, 0, 1];
const DY = [-1, 0, 1, 0];
const OPP = [2, 3, 0, 1];
const HUD = 8;

const MAZE_L = [
  "####################",
  "#................###",
  "#.######.#######.###",
  "#o######.#######.###",
  "#...................",
  "#.######.###.######.",
  "#.######.###.######.",
  "#........###........",
  "########.###.######-",
  "########.###.####===",
  "    .........####===",
  "########.###.####===",
  "########.###.#######",
  "#...................",
  "#.######.#######.###",
  "#o######.#######.###",
  "#...................",
  "####.#######.######.",
  "####.#######.######.",
  "####................",
  "####################",
];
const GRID = MAZE_L.map((l) => l + l.slice(0, 19).split("").reverse().join(""));

const WISPS = [
  { color: "#ff4d4d", light: "#ffb3a8", dark: "#a8202e", corner: [36, -3], home: [19, 7] },
  { color: "#ff4fd8", light: "#ffc2f2", dark: "#a8268f", corner: [2, -3], home: [19, 10] },
  { color: "#4ff0ff", light: "#d0fbff", dark: "#1f96b0", corner: [38, 23], home: [17, 10] },
  { color: "#ff8c42", light: "#ffd2b0", dark: "#b0521a", corner: [0, 23], home: [21, 10] },
];

const LANTERN = [
  [
    "......f......", ".....fF......", "....kkkkk....", "...bbbbbbb...", "..bLbbbbbbb..",
    ".bLbbbbbbbbd.", ".bLbbbbbbbbd.", "bLLbbbbbbbbdd", "rrrrrrrrrrrrr", "bLbbbbbbbbbdd",
    ".bLbbbbbbbbd.", "..bbbbbbbdd..", "...kkkkkkk...", ".....kt......", "......t......",
  ],
  [
    ".......f.....", "......Ff.....", "....kkkkk....", "...bbbbbbb...", "..bLbbbbbbb..",
    ".bLbbbbbbbbd.", ".bLbbbbbbbbd.", "bLLbbbbbbbbdd", "rrrrrrrrrrrrr", "bLbbbbbbbbbdd",
    ".bLbbbbbbbbd.", "..bbbbbbbdd..", "...kkkkkkk...", "......tk.....", ".....t.......",
  ],
];

type Cell = 0 | 1 | 2 | 3; // wall, path, door, house
interface Actor {
  x: number;
  y: number;
  dir: number;
  state: string;
  fright: boolean;
  id: number;
  bob: number;
}
interface Snap {
  hx: number;
  hy: number;
  hdir: number;
  hmove: boolean;
  w: { x: number; y: number; dir: number; state: number; fright: boolean }[];
  phase: number; // 0 ready, 1 play, 2 caught, 3 dying
  pt: number; // phase timer
  fright: number;
  score: number;
}

const cells: Cell[] = [];
for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
  const ch = GRID[y][x];
  cells.push(ch === "#" ? 0 : ch === "-" ? 2 : ch === "=" ? 3 : 1);
}
function cellAt(tx: number, ty: number): Cell {
  if (ty < 0 || ty >= ROWS) return 0;
  if (tx < 0 || tx >= COLS) return ty === TUNNEL ? 1 : 0;
  return cells[ty * COLS + tx];
}
const cx = (t: number) => t * TS + TS / 2;
const tileOf = (e: { x: number; y: number }) => [Math.floor(e.x / TS), Math.floor(e.y / TS)];

function simulate(r: Rng) {
  const pel = GRID.map((row) => [...row].map((ch) => (ch === "." ? 1 : ch === "o" ? 2 : 0)));
  const eatenAt: number[][] = GRID.map((row) => [...row].map(() => Infinity));
  let pelLeft = 0;
  pel.forEach((row) => row.forEach((p) => (pelLeft += p ? 1 : 0)));
  const hero = { x: cx(19), y: cx(16), dir: 1, want: 1, face: 1, moving: false, state: "", id: -1, fright: false, bob: 0 };
  const wisps: Actor[] = WISPS.map((d, i) => ({
    x: cx(d.home[0]), y: cx(d.home[1]), dir: i === 0 ? 1 : 0, state: i === 0 ? "active" : "house", fright: false, id: i, bob: i,
  }));
  const sched = [7, 20, 7, 20, 5, 20, 5, 1e9];
  let modeIdx = 0;
  let modeT = 0;
  let frightT = 0;
  let dots = 0;
  let idle = 0;
  let score = 0;
  let chain = 0;
  let phase = 0;
  let phaseT = 1.6;
  let time = 0;
  const snaps: Snap[] = [];

  const atCenter = (e: Actor | typeof hero) =>
    Math.abs((((e.x - 4) % 8) + 8) % 8) < 0.001 && Math.abs((((e.y - 4) % 8) + 8) % 8) < 0.001;
  const distToNext = (e: Actor | typeof hero) => {
    const d = e.dir;
    if (d === 3) return (Math.floor((e.x - 4) / 8 + 1e-6) + 1) * 8 + 4 - e.x;
    if (d === 1) return e.x - ((Math.ceil((e.x - 4) / 8 - 1e-6) - 1) * 8 + 4);
    if (d === 2) return (Math.floor((e.y - 4) / 8 + 1e-6) + 1) * 8 + 4 - e.y;
    return e.y - ((Math.ceil((e.y - 4) / 8 - 1e-6) - 1) * 8 + 4);
  };
  const move = (e: Actor | typeof hero, dist: number, onCenter: (e: Actor | typeof hero) => void) => {
    for (let guard = 0; guard < 6 && dist > 1e-6; guard++) {
      if (atCenter(e)) {
        e.x = Math.round(e.x);
        e.y = Math.round(e.y);
        if (e.x < 0) e.x += COLS * TS;
        else if (e.x > COLS * TS) e.x -= COLS * TS;
        onCenter(e);
        if (e.dir < 0 || e.state === "enter") return;
      }
      let d = distToNext(e);
      if (d <= 1e-6) d = 8;
      const m = Math.min(d, dist);
      const tx = e.x + DX[e.dir] * d;
      const ty = e.y + DY[e.dir] * d;
      e.x += DX[e.dir] * m;
      e.y += DY[e.dir] * m;
      dist -= m;
      if (m >= d - 1e-6) {
        e.x = tx;
        e.y = ty;
      }
    }
  };
  const heroCan = (tx: number, ty: number) => cellAt(tx, ty) === 1;
  const mode = () => (modeIdx % 2 === 0 ? "scatter" : "chase");

  const aiChoose = (tx: number, ty: number, reckless: boolean) => {
    const danger = new Uint8Array(COLS * ROWS);
    if (!reckless) {
      for (const w of wisps) {
        if (w.state !== "active" || (w.fright && frightT > 1.2)) continue;
        const [wx, wy] = tileOf(w);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const x = wx + dx;
          const y = wy + dy;
          if (Math.abs(dx) + Math.abs(dy) <= 2 && x >= 0 && y >= 0 && x < COLS && y < ROWS) danger[y * COLS + x] = 1;
        }
      }
    }
    const prev = new Int16Array(COLS * ROWS).fill(-1);
    const start = ty * COLS + Math.max(0, Math.min(COLS - 1, tx));
    const q = [start];
    prev[start] = start;
    let found = -1;
    for (let i = 0; i < q.length && found < 0; i++) {
      const c = q[i];
      const x0 = c % COLS;
      const y0 = (c / COLS) | 0;
      if (c !== start && pel[y0][x0]) {
        found = c;
        break;
      }
      if (c !== start && wisps.some((w) => w.state === "active" && w.fright && frightT > 1.5 && tileOf(w)[0] === x0 && tileOf(w)[1] === y0)) {
        found = c;
        break;
      }
      for (let d = 0; d < 4; d++) {
        let nx = x0 + DX[d];
        const ny = y0 + DY[d];
        if (nx < 0) nx = COLS - 1;
        else if (nx >= COLS) nx = 0;
        if (!heroCan(nx, ny)) continue;
        const n = ny * COLS + nx;
        if (prev[n] !== -1 || danger[n]) continue;
        prev[n] = c;
        q.push(n);
      }
    }
    if (found >= 0) {
      let s = found;
      while (prev[s] !== start) s = prev[s];
      for (let d = 0; d < 4; d++) {
        let ex = tx + DX[d];
        if (ex < 0) ex = COLS - 1;
        else if (ex >= COLS) ex = 0;
        if (ex === s % COLS && ty + DY[d] === ((s / COLS) | 0)) return d;
      }
    }
    let best = hero.dir >= 0 ? hero.dir : hero.face;
    let bestS = -1e9;
    for (let d = 0; d < 4; d++) {
      if (!heroCan(tx + DX[d], ty + DY[d])) continue;
      let sc = 1e9;
      for (const w of wisps) if (w.state === "active") sc = Math.min(sc, Math.hypot(tx + DX[d] - tileOf(w)[0], ty + DY[d] - tileOf(w)[1]));
      if (sc > bestS) {
        bestS = sc;
        best = d;
      }
    }
    return best;
  };

  const heroCenter = (h: Actor | typeof hero) => {
    const [tx, ty] = tileOf(h);
    hero.want = aiChoose(tx, ty, time > 24);
    if (heroCan(tx + DX[hero.want], ty + DY[hero.want])) h.dir = hero.want;
    else if (h.dir >= 0 && !heroCan(tx + DX[h.dir], ty + DY[h.dir])) {
      hero.face = h.dir;
      h.dir = -1;
    }
    if (h.dir >= 0) hero.face = h.dir;
  };
  const wispCan = (w: Actor, tx: number, ty: number) => {
    const c = cellAt(tx, ty);
    return c === 1 || (w.state === "eyes" && (c === 2 || c === 3));
  };
  const target = (w: Actor): number[] => {
    if (w.state === "eyes") return [19, 7];
    const ht = tileOf(hero);
    const hd = hero.dir >= 0 ? hero.dir : hero.face;
    if (mode() === "scatter") return WISPS[w.id].corner;
    if (w.id === 0) return ht;
    if (w.id === 1) return [ht[0] + DX[hd] * 4, ht[1] + DY[hd] * 4];
    if (w.id === 2) {
      const px = ht[0] + DX[hd] * 2;
      const py = ht[1] + DY[hd] * 2;
      const b = tileOf(wisps[0]);
      return [px * 2 - b[0], py * 2 - b[1]];
    }
    const wt = tileOf(w);
    return Math.hypot(wt[0] - ht[0], wt[1] - ht[1]) > 8 ? ht : WISPS[3].corner;
  };
  const wispCenter = (e: Actor | typeof hero) => {
    const w = e as Actor;
    const [tx, ty] = tileOf(w);
    if (w.state === "eyes" && tx === 19 && ty === 7) {
      w.state = "enter";
      return;
    }
    const opts: number[] = [];
    for (let d = 0; d < 4; d++) if (d !== OPP[w.dir] && wispCan(w, tx + DX[d], ty + DY[d])) opts.push(d);
    if (!opts.length) {
      w.dir = OPP[w.dir];
      return;
    }
    if (w.fright) {
      w.dir = opts[Math.floor(r() * opts.length)];
      return;
    }
    const tg = target(w);
    let best = opts[0];
    let bestD = 1e9;
    for (const d of opts) {
      const dd = (tx + DX[d] - tg[0]) ** 2 + (ty + DY[d] - tg[1]) ** 2;
      if (dd < bestD - 1e-9) {
        bestD = dd;
        best = d;
      }
    }
    w.dir = best;
  };

  const snap = () => {
    snaps.push({
      hx: hero.x,
      hy: hero.y,
      hdir: hero.face,
      hmove: hero.moving,
      w: wisps.map((w) => ({
        x: w.x, y: w.y, dir: w.dir, state: w.state === "eyes" || w.state === "enter" ? 2 : w.state === "house" ? 0 : 1, fright: w.fright,
      })),
      phase,
      pt: phaseT,
      fright: frightT,
      score,
    });
  };

  for (let f = 0; f < 60 * 60; f++) {
    time += STEP;
    if (phase === 0) {
      phaseT -= STEP;
      if (phaseT <= 0) phase = 1;
    } else if (phase === 2) {
      phaseT -= STEP;
      if (phaseT <= 0) {
        phase = 3;
        phaseT = 1.6;
      }
    } else if (phase === 3) {
      phaseT -= STEP;
      if (phaseT <= 0) break;
    } else if (phase === 4) {
      // eat pause
      phaseT -= STEP;
      for (const w of wisps) if (w.state === "eyes") move(w, BASE * 1.7 * STEP, wispCenter);
      if (phaseT <= 0) phase = 1;
    } else {
      if (frightT > 0) {
        frightT -= STEP;
        if (frightT <= 0) for (const w of wisps) w.fright = false;
      } else if ((modeT += STEP) >= sched[modeIdx]) {
        modeT = 0;
        modeIdx++;
        for (const w of wisps) if (w.state === "active") w.dir = OPP[w.dir];
      }
      idle += STEP;
      const rel = [0, 0, 25, 60];
      for (let i = 1; i < 4; i++) {
        if (wisps[i].state !== "house") continue;
        if (dots >= rel[i] || idle > 4) {
          wisps[i].state = "leave";
          idle = 0;
        }
        break;
      }
      // hero
      const bx = hero.x;
      const by = hero.y;
      if (hero.dir < 0) {
        const [tx, ty] = tileOf(hero);
        hero.want = aiChoose(tx, ty, time > 24);
        if (heroCan(tx + DX[hero.want], ty + DY[hero.want])) hero.dir = hero.want;
      }
      if (hero.dir >= 0) move(hero, (frightT > 0 ? 0.9 : 0.8) * BASE * STEP, heroCenter);
      hero.moving = Math.abs(hero.x - bx) + Math.abs(hero.y - by) > 0.01;
      const [htx, hty] = tileOf(hero);
      if (htx >= 0 && htx < COLS && pel[hty][htx] && Math.abs(hero.x - cx(htx)) < 3.5 && Math.abs(hero.y - cx(hty)) < 3.5) {
        const p = pel[hty][htx];
        pel[hty][htx] = 0;
        eatenAt[hty][htx] = time;
        pelLeft--;
        dots++;
        idle = 0;
        score += p === 1 ? 10 : 50;
        if (p === 2) {
          frightT = 7;
          chain = 0;
          for (const w of wisps) {
            if (w.state === "eyes" || w.state === "enter") continue;
            w.fright = true;
            if (w.state === "active") w.dir = OPP[w.dir];
          }
        }
      }
      // wisps
      for (const w of wisps) {
        if (w.state === "house") {
          w.bob += STEP * 6;
          w.y = cx(WISPS[w.id].home[1]) + Math.sin(w.bob) * 2;
        } else if (w.state === "leave") {
          const sp = 40 * STEP;
          if (Math.abs(w.x - cx(19)) > 0.01) {
            w.x += Math.max(-sp, Math.min(sp, cx(19) - w.x));
            w.y += Math.max(-sp, Math.min(sp, cx(10) - w.y));
          } else {
            w.dir = 0;
            w.y -= sp;
            if (w.y <= cx(7)) {
              w.y = cx(7);
              w.state = "active";
              w.dir = r() < 0.5 ? 1 : 3;
            }
          }
        } else if (w.state === "enter") {
          w.y += 90 * STEP;
          w.x = cx(19);
          w.dir = 2;
          if (w.y >= cx(10)) {
            w.y = cx(10);
            w.state = "leave";
            w.fright = false;
          }
        } else {
          const [tx, ty] = tileOf(w);
          let sp = w.state === "eyes" ? BASE * 1.7 : ty === TUNNEL && (tx < 5 || tx > COLS - 6) ? 0.4 * BASE : w.fright ? 0.5 * BASE : 0.75 * BASE;
          if (w.id === 0 && pelLeft < 26 && !w.fright && w.state === "active") sp *= 1.06;
          move(w, sp * STEP, wispCenter);
        }
      }
      // collisions
      for (const w of wisps) {
        if (w.state !== "active") continue;
        if (Math.abs(w.x - hero.x) < 6 && Math.abs(w.y - hero.y) < 6) {
          if (w.fright) {
            chain++;
            score += 100 * 2 ** Math.min(chain, 4);
            w.state = "eyes";
            w.fright = false;
            phase = 4;
            phaseT = 0.55;
          } else {
            phase = 2;
            phaseT = 0.7;
          }
          break;
        }
      }
      if (pelLeft <= 0) break;
    }
    if (f % REC === 0) snap();
  }
  return { snaps, eatenAt, dur: snaps.length * REC * STEP };
}

function renderMaze(): CanvasImageSource & { width: number; height: number } {
  const MW = COLS * TS;
  const MH = ROWS * TS;
  return surface(MW, MH, (ctx: Ctx) => {
    const D = new Float32Array(MW * MH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) D[y * MW + x] = cells[Math.floor(y / TS) * COLS + Math.floor(x / TS)] === 0 ? 999 : 0;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x;
      if (!D[i]) continue;
      let v = D[i];
      if (x > 0) v = Math.min(v, D[i - 1] + 1);
      if (y > 0) v = Math.min(v, D[i - MW] + 1, x > 0 ? D[i - MW - 1] + 1.414 : 999, x < MW - 1 ? D[i - MW + 1] + 1.414 : 999);
      D[i] = v;
    }
    for (let y = MH - 1; y >= 0; y--) for (let x = MW - 1; x >= 0; x--) {
      const i = y * MW + x;
      if (!D[i]) continue;
      let v = D[i];
      if (x < MW - 1) v = Math.min(v, D[i + 1] + 1);
      if (y < MH - 1) v = Math.min(v, D[i + MW] + 1, x < MW - 1 ? D[i + MW + 1] + 1.414 : 999, x > 0 ? D[i + MW - 1] + 1.414 : 999);
      D[i] = v;
    }
    const img = ctx.createImageData(MW, MH);
    const d = img.data;
    const C = {
      glow: [40, 56, 255], core: [200, 212, 255], line: [80, 112, 255], fill: [24, 34, 132], fill2: [16, 23, 96], bg: [7, 10, 40],
    };
    for (let i = 0; i < D.length; i++) {
      const dd = D[i];
      let col = C.bg;
      let a = 255;
      if (dd === 0) col = C.bg;
      else if (dd < 1.6) [col, a] = [C.glow, 70];
      else if (dd < 2.6) [col, a] = [C.glow, 140];
      else if (dd < 3.2) col = C.core;
      else if (dd < 3.9) col = C.line;
      else if (dd < 4.6) col = C.fill2;
      else if (dd < 5.4) [col, a] = [C.line, 130];
      else col = ((i % MW) + Math.floor(i / MW)) % 3 === 0 ? C.fill2 : C.fill;
      const o = i * 4;
      // blend glow over the corridor background
      const k = a / 255;
      d[o] = Math.round(col[0] * k + C.bg[0] * (1 - k));
      d[o + 1] = Math.round(col[1] * k + C.bg[1] * (1 - k));
      d[o + 2] = Math.round(col[2] * k + C.bg[2] * (1 - k));
      d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = "#ff9be8";
    ctx.fillRect(19 * TS - 2, 8 * TS + 3, TS + 4, 2);
  });
}

function makeHero(dir: number, open: number) {
  return surface(13, 13, (ctx) => {
    const ang0 = [-Math.PI / 2, Math.PI, Math.PI / 2, 0][dir];
    for (let py = 0; py < 13; py++) for (let px = 0; px < 13; px++) {
      const dx = px - 6;
      const dy = py - 6;
      const rr = Math.sqrt(dx * dx + dy * dy);
      if (rr > 6.45) continue;
      const a = Math.atan2(dy, dx);
      const diff = Math.abs(((a - ang0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff < open && rr > 0.6) continue;
      ctx.fillStyle = dx + dy < -5.5 ? "#fff2a8" : dx + dy < -3 ? "#ffe270" : dx + dy > 6 ? "#d39a12" : rr > 5.6 ? "#f0b524" : "#ffd23f";
      ctx.fillRect(px, py, 1, 1);
    }
    if (open < 2.4) {
      const c = Math.cos(ang0);
      const s = Math.sin(ang0);
      ctx.fillStyle = "#3a2410";
      ctx.fillRect(Math.round(6 + 1 * c + 3.3 * s), Math.round(6 + 1 * s - 3.3 * c), 1, 1);
    }
  });
}

function makeLantern(base: string, light: string, dark: string, frame: number, fright: boolean) {
  const shade = (h: string, k: number) => {
    const n = parseInt(h.slice(1), 16);
    const f = (v: number) => Math.round(v * (1 + k));
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  };
  const pal: Record<string, string> = {
    f: fright ? "#bfe0ff" : "#fffbe0", F: light, k: shade(dark, -0.55), b: base, L: light, d: dark, r: shade(dark, -0.25), t: shade(dark, -0.3),
  };
  return surface(13, 15, (ctx) => {
    LANTERN[frame].forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === "." || !pal[ch]) return;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x, y, 1, 1);
    }));
    if (fright) {
      ctx.fillStyle = light;
      ctx.fillRect(4, 5, 2, 2);
      ctx.fillRect(8, 5, 2, 2);
      for (let m = 0; m < 9; m++) ctx.fillRect(2 + m, 10 + (m % 2), 1, 1);
    }
  });
}

function makeGlow(c: string, r: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(c, 0.7));
    g.addColorStop(0.4, rgba(c, 0.22));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function build(r: Rng) {
    const sim = simulate(r);
    const opens = [0.06, 0.38, 0.7, 0.95];
    const hero = [0, 1, 2, 3].map((d) => opens.map((o) => makeHero(d, o)));
    const death = Array.from({ length: 10 }, (_, k) => makeHero(0, 0.95 + (k / 9) * 2.2));
    const lanterns = WISPS.map((w) => [0, 1].map((f) => makeLantern(w.color, w.light, w.dark, f, false)));
    const fright = [0, 1].map((f) => makeLantern("#2c3ae0", "#ffcfb0", "#1a238f", f, true));
    const flash = [0, 1].map((f) => makeLantern("#e8ecff", "#ff4d6d", "#b8c0e8", f, true));
    // smoothed camera track (pure function of the recording)
    const cam = sim.snaps.map((_, i) => {
      let sx = 0;
      let sy = 0;
      let n = 0;
      for (let k = Math.max(0, i - 8); k <= Math.min(sim.snaps.length - 1, i + 8); k++) {
        const s = sim.snaps[k];
        // ignore tunnel wraps
        if (Math.abs(s.hx - sim.snaps[i].hx) > 100) continue;
        sx += s.hx;
        sy += s.hy;
        n++;
      }
      return { x: sx / n, y: sy / n };
    });
    const vignette = surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(PW / 2, PH / 2 + 4, 40, PW / 2, PH / 2 + 4, 100);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,10,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    });
    return {
      ...sim,
      cam,
      maze: renderMaze(),
      hero,
      death,
      lanterns,
      fright,
      flash,
      vignette,
      gY: makeGlow("#ffd23f", 14),
      gW: WISPS.map((w) => makeGlow(w.color, 15)),
      gB: makeGlow("#3d5cff", 15),
      gO: makeGlow("#ffd23f", 9),
    };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const n = s.snaps.length;
    const fi = Math.floor((t % s.dur) / (REC * STEP)) % n;
    const lt = fi * REC * STEP; // time within the round
    const f = s.snaps[fi];
    const MW = COLS * TS;
    const MH = ROWS * TS;
    const camX = Math.round(Math.max(-4, Math.min(MW + 4 - PW, s.cam[fi].x - PW / 2)));
    const camY = Math.round(Math.max(-2, Math.min(MH + 2 - (PH - HUD), s.cam[fi].y - (PH - HUD) / 2)));
    const ox = -camX;
    const oy = HUD - camY;

    ctx.fillStyle = "#070a28";
    ctx.fillRect(0, 0, PW, PH);
    ctx.drawImage(s.maze, ox, oy);

    // pellets and orbs not yet eaten at this moment of the round
    ctx.fillStyle = "#ffcfa0";
    const tx0 = Math.max(0, Math.floor(camX / TS));
    const tx1 = Math.min(COLS - 1, Math.ceil((camX + PW) / TS));
    const ty0 = Math.max(0, Math.floor(camY / TS));
    const ty1 = Math.min(ROWS - 1, Math.ceil((camY + PH) / TS));
    const orbOn = Math.floor(t * 4) % 2 === 0;
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const ch = GRID[y][x];
      if ((ch !== "." && ch !== "o") || s.eatenAt[y][x] <= lt) continue;
      const px = ox + x * TS + 4;
      const py = oy + y * TS + 4;
      if (ch === ".") ctx.fillRect(px - 1, py - 1, 2, 2);
      else {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = orbOn ? 0.8 : 0.4;
        ctx.drawImage(s.gO, px - 9, py - 9);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        if (orbOn) {
          ctx.fillStyle = "#fff0c8";
          ctx.fillRect(px - 2, py - 3, 4, 6);
          ctx.fillRect(px - 3, py - 2, 6, 4);
          ctx.fillStyle = "#ffcfa0";
        }
      }
    }

    // wisps
    if (f.phase !== 3) {
      f.w.forEach((w, i) => {
        const sx = Math.round(ox + w.x);
        const sy = Math.round(oy + w.y);
        if (sx < -10 || sx > PW + 10 || sy < -10 || sy > PH + 10) return;
        const eyes = () => {
          const px = w.dir === 1 ? 0 : w.dir === 3 ? 1 : w.dir === 0 ? 1 : 0;
          const py = w.dir === 0 ? 0 : w.dir === 2 ? 2 : 1;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(sx - 3, sy - 4, 3, 4);
          ctx.fillRect(sx + 1, sy - 4, 3, 4);
          ctx.fillStyle = "#14123a";
          ctx.fillRect(sx - 3 + px, sy - 4 + py, 2, 2);
          ctx.fillRect(sx + 1 + px, sy - 4 + py, 2, 2);
        };
        if (w.state === 2) {
          eyes();
          return;
        }
        const fr = Math.floor(t * 7 + i * 0.5) % 2;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(w.fright ? s.gB : s.gW[i], sx - 15, sy - 15);
        ctx.globalCompositeOperation = "source-over";
        const img = w.fright ? (f.fright < 2 && Math.floor(t * 8) % 2 === 0 ? s.flash[fr] : s.fright[fr]) : s.lanterns[i][fr];
        ctx.drawImage(img, sx - 6, sy - 8);
        if (!w.fright) eyes();
      });
    }

    // hero
    const hx = Math.round(ox + f.hx);
    const hy = Math.round(oy + f.hy);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gY, hx - 14, hy - 14);
    ctx.globalCompositeOperation = "source-over";
    if (f.phase === 3) {
      const k = Math.min(9, Math.floor((1 - f.pt / 1.6) * 14));
      if (f.pt > 0.45) ctx.drawImage(s.death[k], hx - 6, hy - 6);
    } else {
      const seq = [0, 1, 2, 3, 2, 1];
      const mf = f.phase === 0 ? 2 : f.hmove ? seq[Math.floor(t * 18) % 6] : 1;
      ctx.drawImage(s.hero[f.hdir][mf], hx - 6, hy - 6);
    }
    if (f.phase === 0) text(ctx, "READY!", ox + 19 * TS + 4, oy + 13 * TS + 2, "#ffd23f", 1, "center", "#030518");

    ctx.drawImage(s.vignette, 0, 0);
    // HUD
    ctx.fillStyle = "#030518";
    ctx.fillRect(0, 0, PW, HUD - 1);
    text(ctx, String(f.score).padStart(5, "0"), 3, 1, "#ffffff");
    text(ctx, "HI 12470", PW / 2, 1, "#ffd23f", 1, "center");
    for (let i = 0; i < 2; i++) ctx.drawImage(s.hero[3][2], PW - 11 - i * 9, 0, 7, 7);
}

export default scene({
  setup(r: Rng) {
    const s = build(r);
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 6.0, s));
    return s;
  },
  draw: render,
});
