import { PH, PW, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: light-cycle rounds are simulated with the game's flood-fill
// AI during setup and recorded as turn points; draw() replays them, so a
// frame is a pure function of t. Walls of light, sharp turns, derez bursts.

const CELL = 2;
const GW = 76;
const GH = 37;
const OX = 4;
const OY = 12;
const SPS = 26; // steps per second
const BLACK = "#000308";
const COLS = ["#00e5ff", "#ff9f1c", "#ff2e63"];
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

type Img = ReturnType<typeof surface>;
type Pt = { s: number; x: number; y: number; d: number };
type RiderRec = { pts: Pt[]; death: number; col: number };
type Round = { start: number; len: number; riders: RiderRec[] };

function simulate(r: Rng): { rounds: Round[]; total: number } {
  const rounds: Round[] = [];
  let total = 0;
  while (total < 1900) {
    const n = 3;
    const rd = simRound(r, n);
    rounds.push({ start: total, len: rd.len, riders: rd.riders });
    total += rd.len + 30;
  }
  return { rounds, total };
}

function simRound(r: Rng, n: number) {
  const grid = new Uint8Array(GW * GH);
  const spawn = [
    { x: 8, y: 18, d: 0 },
    { x: GW - 9, y: 18, d: 2 },
    { x: 38, y: 3, d: 1 },
  ];
  const riders = spawn.slice(0, n).map((p, i) => ({ ...p, alive: true, rec: { pts: [{ s: 0, x: p.x, y: p.y, d: p.d }], death: -1, col: i } as RiderRec }));
  riders.forEach((rd, i) => (grid[rd.y * GW + rd.x] = i + 1));
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && grid[y * GW + x] === 0;
  const flood = (x0: number, y0: number, limit: number) => {
    if (!free(x0, y0)) return 0;
    const seen = new Uint8Array(GW * GH);
    const q = [y0 * GW + x0];
    seen[q[0]] = 1;
    for (let h = 0; h < q.length && q.length < limit; h++) {
      const c = q[h];
      const cx = c % GW;
      const cy = (c / GW) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        if (!free(nx, ny)) continue;
        const ni = ny * GW + nx;
        if (seen[ni]) continue;
        seen[ni] = 1;
        q.push(ni);
      }
    }
    return q.length;
  };
  let step = 0;
  let endAt = -1;
  for (; step < 900; step++) {
    for (let i = 0; i < riders.length; i++) {
      const rd = riders[i];
      if (!rd.alive) continue;
      // keep straight unless blocked soon, or on a whim
      let run = 0;
      while (run < 8 && free(rd.x + DX[rd.d] * (run + 1), rd.y + DY[rd.d] * (run + 1))) run++;
      if (run < 5 || r() < 0.06) {
        let best = rd.d;
        let bestS = -1e9;
        for (const d of [rd.d, (rd.d + 1) % 4, (rd.d + 3) % 4]) {
          const nx = rd.x + DX[d];
          const ny = rd.y + DY[d];
          if (!free(nx, ny)) continue;
          const other = riders[(i + 1) % riders.length];
          const tx = other.x + DX[other.d] * 6;
          const ty = other.y + DY[other.d] * 6;
          const sc = Math.min(flood(nx, ny, 260), 240) - (Math.abs(nx - tx) + Math.abs(ny - ty)) * 1.5 + (d === rd.d ? 3 : 0) + r() * 4;
          if (sc > bestS) {
            bestS = sc;
            best = d;
          }
        }
        if (best !== rd.d) {
          rd.d = best;
          rd.rec.pts.push({ s: step, x: rd.x, y: rd.y, d: best });
        }
      }
      const nx = rd.x + DX[rd.d];
      const ny = rd.y + DY[rd.d];
      if (!free(nx, ny)) {
        rd.alive = false;
        rd.rec.death = step;
        continue;
      }
      rd.x = nx;
      rd.y = ny;
      grid[ny * GW + nx] = i + 1;
    }
    const alive = riders.filter((x) => x.alive).length;
    if (alive <= 1 && endAt < 0) endAt = step + 20;
    if (endAt >= 0 && step >= endAt) break;
  }
  // a survivor stops where the round ends
  riders.forEach((rd) => {
    if (rd.alive) rd.rec.death = -2 - step;
  });
  return { len: step, riders: riders.map((x) => x.rec) };
}

/** Head cell of a recorded rider at local step k. */
function headAt(rec: RiderRec, k: number) {
  const end = rec.death >= 0 ? rec.death : -rec.death - 2;
  const kk = Math.min(k, end);
  let p = rec.pts[0];
  for (const q of rec.pts) {
    if (q.s <= kk) p = q;
    else break;
  }
  const n = kk - p.s;
  return { x: p.x + DX[p.d] * n, y: p.y + DY[p.d] * n, d: p.d, last: p };
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const floor = surface(PW, PH, (c) => {
      rect(c, 0, 0, PW, PH, BLACK);
      const aw = GW * CELL;
      const ah = GH * CELL;
      const g = c.createRadialGradient(OX + aw / 2, OY + ah / 2, 5, OX + aw / 2, OY + ah / 2, aw * 0.6);
      g.addColorStop(0, "#00384a");
      g.addColorStop(1, "#00121a");
      c.fillStyle = g;
      c.fillRect(OX, OY, aw, ah);
      for (let x = 0; x <= aw; x += 8) rect(c, OX + x, OY, 1, ah, x % 32 === 0 ? "#00788c" : "#004556");
      for (let y = 0; y <= ah; y += 8) rect(c, OX, OY + y, aw, 1, y % 32 === 0 ? "#00788c" : "#004556");
      rect(c, OX - 2, OY - 2, aw + 4, 1, "#00e5ff");
      rect(c, OX - 2, OY + ah + 1, aw + 4, 1, "#00e5ff");
      rect(c, OX - 2, OY - 2, 1, ah + 4, "#00e5ff");
      rect(c, OX + aw + 1, OY - 2, 1, ah + 4, "#00e5ff");
    });
    const glows = COLS.map((col) =>
      surface(26, 26, (c) => {
        const g = c.createRadialGradient(13, 13, 0, 13, 13, 13);
        g.addColorStop(0, rgba(col, 0.85));
        g.addColorStop(0.4, rgba(col, 0.3));
        g.addColorStop(1, rgba(col, 0));
        c.fillStyle = g;
        c.fillRect(0, 0, 26, 26);
      }),
    );
    const state = { ...sim, floor, glows };
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 2, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = { rounds: Round[]; total: number; floor: Img; glows: Img[] };

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  ctx.drawImage(s.floor, 0, 0);
  const g = Math.floor(t * SPS) % s.total;
  let ri = 0;
  for (let i = 0; i < s.rounds.length; i++) if (s.rounds[i].start <= g) ri = i;
  const round = s.rounds[ri];
  const k = g - round.start;
  const cx = (x: number) => OX + x * CELL;
  const cy = (y: number) => OY + y * CELL;

  for (const rec of round.riders) {
    const col = COLS[rec.col];
    const dead = rec.death >= 0 && k > rec.death;
    const fade = dead ? Math.max(0, 1 - (k - rec.death) / 16) : 1;
    if (fade <= 0) continue;
    const head = headAt(rec, k);
    // trail = straight runs between turn points up to the head
    const runs: number[][] = [];
    const pts = rec.pts.filter((p) => p.s <= Math.min(k, head.last.s));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = i + 1 < pts.length ? pts[i + 1] : { x: head.x, y: head.y };
      runs.push([Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 1, Math.abs(b.y - a.y) + 1]);
    }
    ctx.globalAlpha = fade * 0.28;
    ctx.fillStyle = col;
    for (const [x, y, w, h] of runs) ctx.fillRect(cx(x) - 1, cy(y) - 1, w * CELL + 2, h * CELL + 2);
    ctx.globalAlpha = dead ? fade * (Math.floor(t * 20) % 2 ? 1 : 0.5) : 1;
    for (const [x, y, w, h] of runs) ctx.fillRect(cx(x), cy(y), w * CELL, h * CELL);
    ctx.fillStyle = "#e8ffff";
    ctx.globalAlpha *= 0.5;
    for (const [x, y, w, h] of runs) ctx.fillRect(cx(x) + (w > 1 ? 0 : 0.5), cy(y) + (h > 1 ? 0 : 0.5), w > 1 ? w * CELL : 1, h > 1 ? h * CELL : 1);
    ctx.globalAlpha = 1;

    const hx = cx(head.x) + 1;
    const hy = cy(head.y) + 1;
    if (!dead && !(rec.death >= 0 && k >= rec.death)) {
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glows[rec.col], hx - 13, hy - 13);
      ctx.globalCompositeOperation = "source-over";
      // the cycle itself
      const d = head.d;
      rect(ctx, hx - 2 - DX[d] * 2 - (DY[d] ? 0 : 0), hy - 1 - DY[d] * 2, DX[d] ? 5 : 3, DX[d] ? 3 : 5, col);
      rect(ctx, hx - 1 + DX[d], hy - 1 + DY[d], 2, 2, "#ffffff");
      // sparks just after a turn
      const since = k - head.last.s;
      if (since < 5 && head.last.s > 0) {
        for (let j = 0; j < 5; j++) {
          const a = hash(head.last.s * 7 + j) * Math.PI * 2;
          const rr = 2 + since * 2 * hash(j + head.last.s);
          rect(ctx, cx(head.last.x) + 1 + Math.cos(a) * rr, cy(head.last.y) + 1 + Math.sin(a) * rr, 1, 1, j % 2 ? "#ffffff" : col);
        }
      }
    } else if (rec.death >= 0 && k - rec.death < 14) {
      // derez burst
      const age = k - rec.death;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - age / 14;
      ctx.drawImage(s.glows[rec.col], hx - 13, hy - 13);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      for (let j = 0; j < 16; j++) {
        const a = hash(rec.death * 3 + j) * Math.PI * 2;
        const rr = age * (1 + hash(j * 5 + rec.death) * 2.2);
        rect(ctx, hx + Math.cos(a) * rr, hy + Math.sin(a) * rr, 1, 1, j % 3 ? col : "#ffffff");
      }
    }
  }

  // HUD
  text(ctx, "ROUND " + ((ri % 5) + 1), 4, 3, "#00e5ff", 1, "left");
  round.riders.forEach((rec, i) => {
    const out = rec.death >= 0 && k > rec.death;
    rect(ctx, 50 + i * 7, 3, 5, 5, out ? "#0a2a32" : COLS[rec.col]);
  });
  text(ctx, String(4200 + ri * 1500 + Math.min(k, round.len) * 10).padStart(6, "0"), PW - 4, 3, "#e8ffff", 1, "right");
}
