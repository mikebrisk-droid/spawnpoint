import { PH, PW, glow, rect, rgba, scene, sprite, surface, text, type Rng } from "../engine.ts";

// Attract mode: a logic solver plays real Minefield boards during setup. Each
// game stores when every cell was opened or flagged plus cursor keyframes, so
// draw() can rebuild any instant: flood waves, flags, the occasional chain
// explosion and the victory sweep.

const COLS = 20;
const ROWS = 10;
const CS = 7;
const OX = Math.round((PW - COLS * CS) / 2);
const OY = 13;
const MINES = 26;
const ACT = 0.3; // seconds per solver action
const NUMC = ["", "#4fd1ff", "#7cff6b", "#ff5f5f", "#b78cff", "#ffa04f", "#4fffe0", "#ffd23f", "#e8eef8"];

interface Game {
  start: number;
  end: number;
  mine: Uint8Array;
  num: Uint8Array;
  openAt: Float32Array;
  flagAt: Float32Array;
  boom: number;
  boomAt: number;
  winAt: number;
  keys: number[]; // t, x, y triples (cursor keyframes)
  firstOpen: number;
}

function neighbours(i: number): number[] {
  const x = i % COLS;
  const y = Math.floor(i / COLS);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) out.push(ny * COLS + nx);
    }
  return out;
}

function playGame(r: Rng, start: number): Game {
  const N = COLS * ROWS;
  const mine = new Uint8Array(N);
  const num = new Uint8Array(N);
  const openAt = new Float32Array(N).fill(1e9);
  const flagAt = new Float32Array(N).fill(1e9);
  const state = new Uint8Array(N); // 0 hidden, 1 open, 2 flag
  const keys: number[] = [];
  let t = 0.35;
  let boom = -1;
  let boomAt = 1e9;
  let winAt = 1e9;
  let opened = 0;

  const first = Math.floor(ROWS / 2) * COLS + Math.floor(COLS / 2) - 3 + Math.floor(r() * 6);
  const fx = first % COLS;
  const fy = Math.floor(first / COLS);
  const cand: number[] = [];
  for (let i = 0; i < N; i++) if (Math.abs((i % COLS) - fx) > 1 || Math.abs(Math.floor(i / COLS) - fy) > 1) cand.push(i);
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  for (let i = 0; i < MINES; i++) mine[cand[i]] = 1;
  for (let i = 0; i < N; i++) num[i] = neighbours(i).reduce((s, k) => s + mine[k], 0);
  // measure the first opening; callers reject boards that open too little
  const seen = new Uint8Array(N);
  const fq = [first];
  seen[first] = 1;
  for (let k = 0; k < fq.length; k++) {
    if (num[fq[k]]) continue;
    for (const nb of neighbours(fq[k])) if (!seen[nb] && !mine[nb]) { seen[nb] = 1; fq.push(nb); }
  }
  const firstOpen = fq.length;

  const open = (i: number) => {
    if (state[i] !== 0) return;
    if (mine[i]) {
      state[i] = 1;
      boom = i;
      boomAt = t;
      return;
    }
    const q = [i];
    const depth = [0];
    state[i] = 1;
    openAt[i] = t;
    opened++;
    for (let k = 0; k < q.length; k++) {
      if (num[q[k]]) continue;
      for (const nb of neighbours(q[k])) {
        if (state[nb] === 0 && !mine[nb]) {
          state[nb] = 1;
          openAt[nb] = t + (depth[k] + 1) * 0.035;
          opened++;
          q.push(nb);
          depth.push(depth[k] + 1);
        }
      }
    }
  };
  const act = (i: number, kind: "open" | "flag" | "chord") => {
    keys.push(t, i % COLS, Math.floor(i / COLS));
    t += ACT * 0.6;
    if (kind === "flag") {
      state[i] = 2;
      flagAt[i] = t;
    } else if (kind === "chord") {
      for (const nb of neighbours(i)) if (state[nb] === 0) open(nb);
    } else open(i);
    t += ACT * 0.4;
  };

  act(first, "open");
  for (let guard = 0; guard < 400 && boom < 0; guard++) {
    if (opened === N - MINES) {
      winAt = t;
      break;
    }
    let done = false;
    for (let i = 0; i < N && !done; i++) {
      if (state[i] !== 1 || !num[i]) continue;
      let f = 0;
      const hid: number[] = [];
      for (const nb of neighbours(i)) {
        if (state[nb] === 2) f++;
        else if (state[nb] === 0) hid.push(nb);
      }
      if (!hid.length) continue;
      if (num[i] - f === hid.length) {
        act(hid[0], "flag");
        done = true;
      } else if (num[i] === f) {
        act(i, "chord");
        done = true;
      }
    }
    if (!done) {
      // risk-aware guess: lowest local mine ratio on the frontier, or a blind cell
      const risk = new Float32Array(N).fill(-1);
      for (let i = 0; i < N; i++) {
        if (state[i] !== 1 || !num[i]) continue;
        let f = 0;
        const hid: number[] = [];
        for (const nb of neighbours(i)) {
          if (state[nb] === 2) f++;
          else if (state[nb] === 0) hid.push(nb);
        }
        const p = hid.length ? (num[i] - f) / hid.length : 0;
        for (const h of hid) risk[h] = Math.max(risk[h], p);
      }
      let best = -1;
      let bestP = 2;
      let flagsLeft = MINES;
      let hiddenN = 0;
      for (let i = 0; i < N; i++) {
        if (state[i] === 2) flagsLeft--;
        if (state[i] === 0) hiddenN++;
      }
      const blind = hiddenN ? flagsLeft / hiddenN : 1;
      for (let i = 0; i < N; i++) {
        if (state[i] !== 0) continue;
        const p = (risk[i] < 0 ? blind : risk[i]) + r() * 0.02;
        if (p < bestP) {
          bestP = p;
          best = i;
        }
      }
      if (best < 0) break;
      act(best, "open");
    }
  }
  if (winAt < 1e9) for (let i = 0; i < N; i++) if (mine[i] && flagAt[i] > winAt) flagAt[i] = winAt + 0.25 + ((i % COLS) + Math.floor(i / COLS)) * 0.03;
  const end = boom >= 0 ? boomAt + 3.2 : winAt < 1e9 ? winAt + 3 : t + 1;
  return { start, end: start + end, mine, num, openAt, flagAt, boom, boomAt, winAt, keys, firstOpen };
}

export default scene({
  setup(r) {
    const games: Game[] = [];
    let t = 0;
    let losses = 0;
    for (let tries = 0; t < 150 && tries < 400; tries++) {
      const g = playGame(r, t);
      // keep boards with a satisfying first opening; keep few, late losses
      if (g.firstOpen < 22) continue;
      if (g.boom >= 0 && (g.boomAt < 14 || losses >= games.length / 3)) continue;
      if (g.boom >= 0) losses++;
      games.push(g);
      t = g.end;
    }
    const tile = sprite(["hhhhhhm", "hbbbbbd", "hbbbbbd", "hbbbbbd", "hbbbbbd", "hbbbbbd", "mdddddd"], {
      h: "#a5b8d2",
      b: "#4d6280",
      d: "#1f293a",
      m: "#6d82a2",
    });
    const openT = sprite(["lllllll", "l......", "l......", "l......", "l......", "l......", "l......"], { l: "#16213a" });
    const flag = sprite([".rr..", ".rrrR", ".rr..", ".p...", "bbb.."], { r: "#ff4f4f", R: "#c22", p: "#dfe7f2", b: "#1c2533" });
    const mineS = sprite([".s.s.", "skkks", ".kwk.", "skkks", ".s.s."], { s: "#a5b8d2", k: "#05070b", w: "#ffffff" });
    const face = (mouth: string[]) =>
      sprite([".yyyyy.", "yykykyy", "yyyyyyy", ...mouth, ".yyyyy."], { y: "#ffd23f", k: "#1c1404" });
    const faces = {
      smile: face(["ykyyyky", "yykkkyy"]),
      dead: face(["yykkkyy", "ykyyyky"]),
      cool: sprite([".yyyyy.", "kkkkkkk", "ykkykky", "ykyyyky", "yykkkyy", ".yyyyy."], { y: "#ffd23f", k: "#1c1404" }),
    };
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#1a2433");
      g.addColorStop(1, "#0d131c");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      rect(ctx, 0, 0, PW, 10, "#2a374b");
      rect(ctx, 0, 0, PW, 1, "#4a5d78");
      rect(ctx, 0, 10, PW, 1, "#111823");
      rect(ctx, OX - 2, OY - 2, COLS * CS + 4, ROWS * CS + 4, "#06090e");
      rect(ctx, OX - 1, OY + ROWS * CS + 1, COLS * CS + 2, 1, "#4a5d78");
      rect(ctx, OX + COLS * CS + 1, OY - 1, 1, ROWS * CS + 2, "#4a5d78");
      // LED windows
      rect(ctx, 3, 2, 15, 7, "#070304");
      rect(ctx, PW - 18, 2, 15, 7, "#070304");
    });
    const nums = NUMC.map((c, n) => surface(3, 5, (x) => (n ? text(x, String(n), 0, 0, c) : undefined)));
    return { games, total: t, tile, openT, flag, mineS, faces, bg, nums };
  },

  draw(ctx, t, s) {
    const T = t % s.total;
    let g = s.games[0];
    for (const gm of s.games) if (T >= gm.start && T < gm.end) g = gm;
    const tl = T - g.start;
    ctx.drawImage(s.bg, 0, 0);

    const N = COLS * ROWS;
    let flags = 0;
    for (let i = 0; i < N; i++) {
      const x = OX + (i % COLS) * CS;
      const y = OY + Math.floor(i / COLS) * CS;
      const isBoom = i === g.boom && tl >= g.boomAt;
      let showMine = false;
      if (g.mine[i] && tl >= g.boomAt) {
        const bx = (g.boom % COLS) - (i % COLS);
        const by = Math.floor(g.boom / COLS) - Math.floor(i / COLS);
        showMine = isBoom || tl >= g.boomAt + 0.3 + Math.sqrt(bx * bx + by * by) * 0.06;
        if (g.flagAt[i] <= tl) showMine = false;
      }
      if (g.openAt[i] <= tl || showMine) {
        rect(ctx, x, y, CS, CS, isBoom ? (Math.floor(t * 8) % 2 ? "#ff4f4f" : "#b82a2a") : showMine ? "#4a2430" : "#223049");
        ctx.drawImage(s.openT, x, y);
        if (showMine) ctx.drawImage(s.mineS, x + 1, y + 1);
        else if (g.num[i]) ctx.drawImage(s.nums[g.num[i]], x + 2, y + 1);
        const age = tl - g.openAt[i];
        if (age >= 0 && age < 0.12) rect(ctx, x, y, CS, CS, rgba("#dce8ff", 0.55 * (1 - age / 0.12)));
      } else {
        ctx.drawImage(s.tile, x, y);
        if (g.flagAt[i] <= tl) {
          flags++;
          const age = tl - g.flagAt[i];
          ctx.drawImage(s.flag, x + 1, y + 1 - (age < 0.12 ? Math.round((1 - age / 0.12) * 3) : 0));
        }
      }
    }

    // explosion bloom
    if (g.boom >= 0 && tl >= g.boomAt) {
      const a = Math.max(0, 1 - (tl - g.boomAt) / 0.8);
      const bx = OX + (g.boom % COLS) * CS + 3.5;
      const by = OY + Math.floor(g.boom / COLS) * CS + 3.5;
      glow(ctx, bx, by, 26, "#ff4f4f", 0.35 + 0.5 * a);
      if (a > 0) {
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2;
          const rr = 4 + (1 - a) * 22;
          rect(ctx, bx + Math.cos(ang) * rr, by + Math.sin(ang) * rr, 1, 1, rgba(k % 2 ? "#ffd23f" : "#ffffff", a));
        }
      }
    }
    // victory sweep
    if (tl >= g.winAt) {
      const sw = OX + (tl - g.winAt) * 160 - 20;
      for (let k = -12; k <= 12; k++) {
        const a = 0.28 * (1 - Math.abs(k) / 12);
        rect(ctx, sw + k, OY, 1, ROWS * CS, rgba("#9fe6ff", a));
      }
    }

    // cursor glides between solver targets
    const keys = g.keys;
    let cx = keys[1];
    let cy = keys[2];
    for (let k = 0; k < keys.length; k += 3) {
      if (keys[k] > tl) {
        // glide from the previous target after it acted, arriving at keys[k]
        const k0 = Math.max(0, k - 3);
        const lead = Math.min(1, Math.max(0, (tl - (keys[k] - ACT * 0.4)) / (ACT * 0.4)));
        const e = lead * lead * (3 - 2 * lead);
        cx = keys[k0 + 1] + (keys[k + 1] - keys[k0 + 1]) * e;
        cy = keys[k0 + 2] + (keys[k + 2] - keys[k0 + 2]) * e;
        break;
      }
      cx = keys[k + 1];
      cy = keys[k + 2];
    }
    if (tl < g.boomAt && tl < g.winAt) {
      const px = Math.round(OX + cx * CS) - 1;
      const py = Math.round(OY + cy * CS) - 1;
      const c = "#ffd23f";
      rect(ctx, px, py, 3, 1, c);
      rect(ctx, px, py, 1, 3, c);
      rect(ctx, px + CS - 1, py, 3, 1, c);
      rect(ctx, px + CS + 1, py, 1, 3, c);
      rect(ctx, px, py + CS + 1, 3, 1, c);
      rect(ctx, px, py + CS - 1, 1, 3, c);
      rect(ctx, px + CS - 1, py + CS + 1, 3, 1, c);
      rect(ctx, px + CS + 1, py + CS - 1, 1, 3, c);
    }

    // HUD
    const left = Math.max(0, MINES - flags);
    text(ctx, String(left).padStart(3, "0"), 4, 3, "#ff4f4f");
    const secs = Math.min(999, Math.floor(Math.min(tl, g.boomAt, g.winAt)));
    text(ctx, String(secs).padStart(3, "0"), PW - 17, 3, "#ff4f4f");
    const faceImg = tl >= g.boomAt ? s.faces.dead : tl >= g.winAt ? s.faces.cool : s.faces.smile;
    rect(ctx, PW / 2 - 5, 1, 10, 9, "#4a5d78");
    rect(ctx, PW / 2 - 4, 2, 9, 8, "#1c2533");
    rect(ctx, PW / 2 - 4, 2, 8, 7, "#33425a");
    ctx.drawImage(faceImg, PW / 2 - 4, 2);
    if (tl >= g.winAt && Math.floor(t * 4) % 2 === 0) text(ctx, "CLEAR!", PW / 2, OY + 30, "#ffffff", 2, "center", "#1c2533");
  },
});
