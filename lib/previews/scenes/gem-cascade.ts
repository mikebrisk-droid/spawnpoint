import { PH, PW, glow, mix, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: setup() plays real match-3 turns (swap → clear → gravity →
// cascades, 4-in-a-row line gems that blast a whole row or column) and stores a
// timeline of segments. draw() finds the segment for t and animates it.

const N = 8;
const CS = 10;
const GS = 8;
const BX = Math.round((PW - N * CS) / 2);
const BY = 5;
const COL = ["#ff4f8b", "#4fd1ff", "#7cff6b", "#ffd23f", "#b06bff", "#eef2ff"];
const NT = 6;
const LOOP_TARGET = 80;

type Board = Int16Array; // -1 empty, else type + 8 * special (1 row, 2 col)
interface Seg {
  t0: number;
  dur: number;
  kind: "idle" | "swap" | "clear" | "fall";
  board: Board;
  a?: number;
  b?: number;
  back?: boolean;
  mask?: Uint8Array;
  beams?: number[]; // packed: row r → r, col c → 100 + c
  src?: Int16Array; // fall: source row per destination cell (negative = spawned)
  after?: Board;
  score: number;
  chain: number;
}

function inside(type: number, u: number, v: number): boolean {
  const au = Math.abs(u);
  const av = Math.abs(v);
  switch (type) {
    case 0: return au <= 0.95 && av <= 0.95 && au + av <= 1.35;
    case 1: return au * 0.92 + av * 0.98 <= 1.02;
    case 2: return au <= 0.75 && av <= 1 && 0.75 - au + (1 - av) >= 0.3;
    case 3: return u * u + v * v <= 1.0;
    case 4: return v >= -0.85 && au <= (1.05 - v) / 1.55;
    default: return av <= 0.9 && au + av * 0.56 <= 1.05;
  }
}

function gemSprite(type: number) {
  return surface(GS, GS, (ctx) => {
    const base = COL[type];
    const R = (GS - 1) / 2;
    const ins = (px: number, py: number) => inside(type, (px - R) / R, (py - R) / R);
    for (let py = 0; py < GS; py++) {
      for (let px = 0; px < GS; px++) {
        if (!ins(px, py)) continue;
        const edge = !ins(px - 1, py) || !ins(px + 1, py) || !ins(px, py - 1) || !ins(px, py + 1);
        const s = (px - R + (py - R)) / R;
        const c = edge ? mix(base, "#12061a", 0.45) : s < -0.6 ? mix(base, "#ffffff", 0.5) : s < 0.3 ? mix(base, "#ffffff", 0.12) : mix(base, "#000000", 0.2);
        ctx.fillStyle = c;
        ctx.fillRect(px, py, 1, 1);
      }
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(2, 2, 1, 1);
  });
}

function simulate(r: Rng) {
  const segs: Seg[] = [];
  let board: Board = new Int16Array(N * N);
  let t = 0;
  let score = 0;
  const T = (v: number) => (v < 0 ? -1 : v & 7);
  const at = (b: Board, x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? -1 : b[y * N + x]);
  const same = (a: number, b: number) => a >= 0 && b >= 0 && T(a) === T(b);
  const fresh = () => {
    for (let tries = 0; tries < 200; tries++) {
      for (let i = 0; i < N * N; i++) {
        const x = i % N;
        const y = Math.floor(i / N);
        let v = 0;
        do v = Math.floor(r() * NT);
        while ((x >= 2 && T(board[i - 1]) === v && T(board[i - 2]) === v) || (y >= 2 && T(board[i - N]) === v && T(board[i - 2 * N]) === v));
        board[i] = v;
      }
      if (findMoves().length) return;
    }
  };
  const runs = (b: Board) => {
    const out: { cells: number[]; dir: number }[] = [];
    for (let y = 0; y < N; y++) {
      let x = 0;
      while (x < N) {
        let k = x + 1;
        while (k < N && same(at(b, x, y), at(b, k, y))) k++;
        if (k - x >= 3) out.push({ cells: Array.from({ length: k - x }, (_, i) => y * N + x + i), dir: 0 });
        x = k;
      }
    }
    for (let x = 0; x < N; x++) {
      let y = 0;
      while (y < N) {
        let k = y + 1;
        while (k < N && same(at(b, x, y), at(b, x, k))) k++;
        if (k - y >= 3) out.push({ cells: Array.from({ length: k - y }, (_, i) => (y + i) * N + x), dir: 1 });
        y = k;
      }
    }
    return out;
  };
  function findMoves() {
    const moves: { a: number; b: number; v: number }[] = [];
    for (let i = 0; i < N * N; i++) {
      for (const d of [1, N]) {
        const j = i + d;
        if (j >= N * N || (d === 1 && i % N === N - 1)) continue;
        const b2 = board.slice();
        [b2[i], b2[j]] = [b2[j], b2[i]];
        const rs = runs(b2);
        if (rs.length) {
          let v = rs.reduce((s, q) => s + q.cells.length, 0) + Math.floor(i / N) * 0.1 + r();
          for (const q of rs) {
            if (q.cells.length >= 4) v += 5; // make line gems
            for (const c of q.cells) if (b2[c] >= 8) v += 8; // fire line gems
          }
          moves.push({ a: i, b: j, v });
        }
      }
    }
    return moves;
  }
  const push = (s: Omit<Seg, "t0" | "score">) => {
    segs.push({ ...s, t0: t, score });
    t += s.dur;
  };

  fresh();
  let failSwap = 0;
  while (t < LOOP_TARGET) {
    const moves = findMoves();
    if (!moves.length) {
      fresh();
      continue;
    }
    moves.sort((p, q) => q.v - p.v);
    // every few turns show a rejected swap, like a real player
    const bad = failSwap++ % 7 === 6;
    let mv = moves[Math.min(moves.length - 1, Math.floor(r() * 2))];
    if (bad) {
      const i = Math.floor(r() * (N * N - N));
      const b2 = board.slice();
      [b2[i], b2[i + N]] = [b2[i + N], b2[i]];
      if (!runs(b2).length) mv = { a: i, b: i + N, v: 0 };
    }
    push({ kind: "idle", dur: 0.55, board: board.slice(), a: mv.a, b: mv.b, chain: 0 });
    const b2 = board.slice();
    [b2[mv.a], b2[mv.b]] = [b2[mv.b], b2[mv.a]];
    if (!runs(b2).length) {
      push({ kind: "swap", dur: 0.3, board: board.slice(), a: mv.a, b: mv.b, back: true, chain: 0 });
      continue;
    }
    push({ kind: "swap", dur: 0.16, board: board.slice(), a: mv.a, b: mv.b, chain: 0 });
    board = b2;
    let chain = 0;
    let moved = [mv.a, mv.b];
    for (;;) {
      const rs = runs(board);
      if (!rs.length) break;
      chain++;
      const mask = new Uint8Array(N * N);
      const creates: [number, number][] = [];
      for (const run of rs) {
        for (const c of run.cells) mask[c] = 1;
        if (run.cells.length >= 4) {
          let spot = run.cells.find((c) => moved.includes(c)) ?? run.cells[1];
          creates.push([spot, T(board[spot]) + 8 * (run.dir === 0 ? 1 : 2)]);
        }
      }
      // line gems caught in the clear fire across their row / column
      const beams: number[] = [];
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < N * N; i++) {
          if (!mask[i] || board[i] < 8) continue;
          const sp = board[i] >> 3;
          const key = sp === 1 ? Math.floor(i / N) : 100 + (i % N);
          if (beams.includes(key)) continue;
          beams.push(key);
          for (let k = 0; k < N; k++) mask[sp === 1 ? Math.floor(i / N) * N + k : k * N + (i % N)] = 1;
        }
      }
      let n = 0;
      for (let i = 0; i < N * N; i++) n += mask[i];
      score += n * 10 * chain + creates.length * 60;
      push({ kind: "clear", dur: beams.length ? 0.42 : 0.3, board: board.slice(), mask, beams, chain });
      for (let i = 0; i < N * N; i++) if (mask[i]) board[i] = -1;
      for (const [c, v] of creates) board[c] = v;
      // gravity
      const src = new Int16Array(N * N);
      const after = new Int16Array(N * N).fill(-1);
      for (let x = 0; x < N; x++) {
        let w = N - 1;
        for (let y = N - 1; y >= 0; y--) {
          if (board[y * N + x] < 0) continue;
          after[w * N + x] = board[y * N + x];
          src[w * N + x] = y;
          w--;
        }
        for (let y = w, k = 1; y >= 0; y--, k++) {
          after[y * N + x] = Math.floor(r() * NT);
          src[y * N + x] = -k;
        }
      }
      push({ kind: "fall", dur: 0.32, board: board.slice(), src, after, chain });
      board = after;
      moved = [];
    }
  }
  return { segs, total: t, score };
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const gems = COL.map((_, i) => gemSprite(i));
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, PW, PH);
      g.addColorStop(0, "#2a0c3e");
      g.addColorStop(1, "#4a1660");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 6; i++) {
        const fx = -40 + i * 40;
        const lg = ctx.createLinearGradient(fx, 0, fx + 30, 0);
        lg.addColorStop(0, "rgba(255,79,139,0)");
        lg.addColorStop(0.5, "rgba(255,79,139,0.09)");
        lg.addColorStop(1, "rgba(255,79,139,0)");
        ctx.fillStyle = lg;
        ctx.save();
        ctx.transform(1, 0, -0.4, 1, 0, 0);
        ctx.fillRect(fx, 0, 30, PH);
        ctx.restore();
      }
      rect(ctx, BX - 3, BY - 3, N * CS + 6, N * CS + 6, "#ffd23f");
      rect(ctx, BX - 2, BY - 2, N * CS + 4, N * CS + 4, "#8a3a9a");
      rect(ctx, BX - 1, BY - 1, N * CS + 2, N * CS + 2, "#3a1050");
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) rect(ctx, BX + x * CS, BY + y * CS, CS, CS, (x + y) & 1 ? "#24092f" : "#30103f");
      // side panels
      const panel = (x: number, y: number, w: number, h: number) => {
        rect(ctx, x, y, w, h, "rgba(20,6,30,0.85)");
        rect(ctx, x, y, w, 1, "#ff4f8b");
        rect(ctx, x, y + h - 1, w, 1, "#5a2373");
      };
      panel(4, 30, 32, 26);
      panel(124, 30, 32, 26);
    });
    return { ...sim, gems, bg };
  },

  draw(ctx, t, s) {
    const T = t % s.total;
    let lo = 0;
    let hi = s.segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s.segs[mid].t0 <= T) lo = mid;
      else hi = mid - 1;
    }
    const seg = s.segs[lo];
    const p = Math.min(1, (T - seg.t0) / seg.dur);
    ctx.drawImage(s.bg, 0, 0);

    const gemAt = (v: number, x: number, y: number, scale = 1) => {
      if (v < 0) return;
      const img = s.gems[v & 7];
      const sz = Math.round(GS * scale);
      if (sz <= 0) return;
      const ox = Math.round(x + (CS - sz) / 2);
      const oy = Math.round(y + (CS - sz) / 2);
      ctx.drawImage(img, ox, oy, sz, sz);
      const sp = v >> 3;
      if (sp) {
        glow(ctx, x + CS / 2, y + CS / 2, 8, COL[v & 7], 0.5 + 0.3 * Math.sin(t * 8));
        if (sp === 1) rect(ctx, ox, oy + 3, sz, 2, "rgba(255,255,255,0.9)");
        else rect(ctx, ox + 3, oy, 2, sz, "rgba(255,255,255,0.9)");
      }
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(BX, BY, N * CS, N * CS);
    ctx.clip();
    const b = seg.board;
    if (seg.kind === "fall") {
      const e = p * p;
      for (let i = 0; i < N * N; i++) {
        const x = i % N;
        const y = Math.floor(i / N);
        const sy = seg.src![i];
        const fromY = sy;
        const yy = fromY + (y - fromY) * e;
        gemAt(seg.after![i], BX + x * CS, BY + yy * CS);
      }
    } else {
      for (let i = 0; i < N * N; i++) {
        const x = i % N;
        const y = Math.floor(i / N);
        let px = BX + x * CS;
        let py = BY + y * CS;
        let sc = 1;
        if (seg.kind === "swap" && (i === seg.a || i === seg.b)) {
          const o = i === seg.a ? seg.b! : seg.a!;
          let e = p < 0.5 || !seg.back ? Math.min(1, seg.back ? p * 2 : p) : 2 - p * 2;
          e = e * e * (3 - 2 * e);
          px += ((o % N) - x) * CS * e;
          py += (Math.floor(o / N) - y) * CS * e;
        }
        if (seg.kind === "clear" && seg.mask![i]) {
          sc = p < 0.3 ? 1 + p : Math.max(0, 1.3 * (1 - (p - 0.3) / 0.7));
          if (p < 0.35) {
            gemAt(b[i], px, py, sc);
            rect(ctx, px + 1, py + 1, CS - 2, CS - 2, rgba("#ffffff", 0.7 * (1 - p / 0.35)));
            continue;
          }
        }
        gemAt(b[i], px, py, sc);
      }
    }
    ctx.restore();

    // clear sparkles + line beams
    if (seg.kind === "clear") {
      const a = 1 - p;
      for (const key of seg.beams!) {
        if (key < 100) {
          const y = BY + key * CS + CS / 2;
          rect(ctx, BX - 6, y - 2, N * CS + 12, 4, rgba("#ffffff", 0.55 * a));
          rect(ctx, BX - 10, y, N * CS + 20, 1, rgba("#ffffff", a));
          glow(ctx, BX + N * CS / 2, y, 40, "#ff9ad0", 0.5 * a);
        } else {
          const x = BX + (key - 100) * CS + CS / 2;
          rect(ctx, x - 2, BY - 6, 4, N * CS + 12, rgba("#ffffff", 0.55 * a));
          rect(ctx, x, BY - 10, 1, N * CS + 20, rgba("#ffffff", a));
          glow(ctx, x, BY + N * CS / 2, 40, "#9ae6ff", 0.5 * a);
        }
      }
      for (let i = 0; i < N * N; i++) {
        if (!seg.mask![i]) continue;
        const cx = BX + (i % N) * CS + CS / 2;
        const cy = BY + Math.floor(i / N) * CS + CS / 2;
        const c = COL[Math.max(0, b[i]) & 7];
        for (let k = 0; k < 4; k++) {
          const ang = k * 1.57 + i * 0.7;
          const d = 2 + p * (8 + ((i * 7 + k * 3) % 6));
          rect(ctx, cx + Math.cos(ang) * d, cy + Math.sin(ang) * d + p * p * 4, 1, 1, rgba(k % 2 ? "#ffffff" : c, a));
        }
      }
    }

    // cursor during idle / swap
    if (seg.kind === "idle" || seg.kind === "swap") {
      const a = seg.a!;
      const prev = lo > 0 ? s.segs[lo - 1] : seg;
      let cx = a % N;
      let cy = Math.floor(a / N);
      if (seg.kind === "idle" && prev.a !== undefined) {
        const e = Math.min(1, p * 2.2);
        const k = e * e * (3 - 2 * e);
        cx = (prev.a % N) + (cx - (prev.a % N)) * k;
        cy = Math.floor(prev.a / N) + (cy - Math.floor(prev.a / N)) * k;
      }
      const px = Math.round(BX + cx * CS) - 1;
      const py = Math.round(BY + cy * CS) - 1;
      const c = seg.kind === "idle" && p > 0.6 ? "#ffffff" : "#ffd23f";
      if (seg.kind === "idle" && p > 0.6) rect(ctx, px + 1, py + 1, CS, CS, "rgba(255,210,63,0.3)");
      rect(ctx, px, py, 3, 1, c);
      rect(ctx, px, py, 1, 3, c);
      rect(ctx, px + CS - 1, py, 3, 1, c);
      rect(ctx, px + CS + 1, py, 1, 3, c);
      rect(ctx, px, py + CS + 1, 3, 1, c);
      rect(ctx, px, py + CS - 1, 1, 3, c);
      rect(ctx, px + CS - 1, py + CS + 1, 3, 1, c);
      rect(ctx, px + CS + 1, py + CS - 1, 1, 3, c);
    }

    // twinkles on resting gems
    for (let k = 0; k < 2; k++) {
      const ph = (t * 1.3 + k * 0.5) % 1;
      const n = Math.floor(t * 1.3 + k * 0.5);
      const c = (n * 37 + k * 11) % (N * N);
      const L = Math.round(Math.sin(ph * Math.PI) * 2);
      if (L <= 0) continue;
      const x = BX + (c % N) * CS + 3;
      const y = BY + Math.floor(c / N) * CS + 3;
      rect(ctx, x - L, y, L * 2 + 1, 1, "#ffffff");
      rect(ctx, x, y - L, 1, L * 2 + 1, "#ffffff");
    }

    // HUD
    text(ctx, "GEM", 20, 7, "#ffffff", 2, "center", "#ff4f8b");
    text(ctx, "CASCADE", 20, 20, "#ffd23f", 1, "center");
    text(ctx, "SCORE", 20, 34, "#c79be0", 1, "center");
    text(ctx, pad(seg.score, 5), 20, 44, "#ffffff", 1, "center");
    const left = 90 - (T / s.total) * 88;
    const secs = Math.ceil(left);
    text(ctx, "TIME", 140, 34, "#c79be0", 1, "center");
    text(ctx, Math.floor(secs / 60) + ":" + pad(secs % 60, 2), 140, 42, secs <= 10 && Math.floor(t * 4) % 2 ? "#ff4f6b" : "#ffffff", 1, "center");
    rect(ctx, 127, 50, 26, 3, "#12061a");
    rect(ctx, 127, 50, Math.round(26 * (left / 90)), 3, "#ff4f8b");
    if (seg.chain >= 2 && (seg.kind === "clear" || seg.kind === "fall")) {
      text(ctx, "X" + seg.chain, 140, 62, "#ffd23f", 2, "center", "#12061a");
      text(ctx, "CASCADE", 140, 75, "#ffd23f", 1, "center");
    }
    // gem roster
    for (let i = 0; i < 6; i++) ctx.drawImage(s.gems[i], 6 + (i % 3) * 10, 62 + Math.floor(i / 3) * 10);
  },
});
