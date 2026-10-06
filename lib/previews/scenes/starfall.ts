import { PH, PW, draw, mix, pad, rect, rgba, scene, sprite, surface, text, type Rng } from "../engine.ts";

// Attract mode: the real ripple march (one alien steps per tick, so the
// formation speeds up as it thins) plays against an AI cannon during setup.
// Recorded compactly: position snapshots every 30 ticks + the single alien
// that moved each tick, plus kill / bolt / bomb / shield-erosion events.

const FPS = 60;
const N = FPS * 96;
const COLS = 8;
const ROWS = 4;
const NA = COLS * ROWS;
const CW = 15;
const CH = 10;
const TOP = 15;
const LEFT = 3;
const RIGHT = PW - 3;
const STEP_X = 2;
const STEP_Y = 3;
const CANNON_Y = 75;
const GROUND = 84;
const SHIELD_Y = 64;
const SNAP = 30;

const BG0 = "#020208";
const GREEN = "#6dff8e";
const MAG = "#ff4fd8";
const CYAN = "#4ff0ff";
const YELLOW = "#ffd23f";

const TYPES = ["probe", "beetle", "beetle", "grub"] as const;
const WIDTH = { probe: 8, beetle: 11, grub: 12 };
const COLOR = { probe: CYAN, beetle: MAG, grub: GREEN };
const PTS = { probe: 30, beetle: 20, grub: 10 };

const SPR: Record<string, string[][]> = {
  grub: [
    ["..XXXXXXXX..", ".XHHHHHHHHX.", "XX.XXXXXX.XX", "XX..XXXX..XX", "XXXXXXXXXXXX", ".XX.XXXX.XX.", "XX...XX...XX", ".X........X."],
    ["..XXXXXXXX..", ".XHHHHHHHHX.", "XX.XXXXXX.XX", "XX..XXXX..XX", "XXXXXXXXXXXX", ".XX.XXXX.XX.", "..XX.XX.XX..", ".X..X..X..X."],
  ],
  beetle: [
    ["...X...X...", "....X.X....", "..XHHHHHX..", ".XX.XXX.XX.", "XXXXXXXXXXX", "..XXXXXXX..", ".X.X...X.X.", "X.X.....X.X"],
    ["..X.....X..", "...X...X...", "..XHHHHHX..", ".XX.XXX.XX.", "XXXXXXXXXXX", "..XXXXXXX..", "..X.X.X.X..", ".X.......X."],
  ],
  probe: [
    ["...XX...", "..XHHX..", ".X.XX.X.", "XXXXXXXX", ".XXXXXX.", "..X..X..", ".XX..XX.", "X......X"],
    ["...XX...", "..XHHX..", ".X.XX.X.", "XXXXXXXX", ".XXXXXX.", "..X..X..", "..X..X..", ".X.XX.X."],
  ],
};
const BOOM = ["X...X.X...X", ".X..X.X..X.", "..X.....X..", "XX.......XX", "..X.....X..", ".X..X.X..X.", "X...X.X...X"];
const SHIELD = [
  "...XXXXXXXX...",
  "..XXXXXXXXXX..",
  ".XXXXXXXXXXXX.",
  "XXXXXXXXXXXXXX",
  "XXXXXXXXXXXXXX",
  "XXXXXXXXXXXXXX",
  "XXXX......XXXX",
  "XXX........XXX",
];
const CANNON = ["....W....", "...XXX...", ".XXXXXXX.", "XXHXXXHXX", "XXXXXXXXX"];
const SAUCER = ["....CCCC....", "..MMMMMMMM..", ".MYMMYMMYMM.", "MMMMMMMMMMMM", "..MM....MM.."];
const SHIELD_X = [0, 1, 2, 3].map((i) => Math.round((PW * (i + 1)) / 5 - 7));

interface Shot {
  f0: number;
  f1: number;
  x: number;
  y0: number;
  kind: number;
}
interface Kill {
  f: number;
  i: number;
  x: number;
  y: number;
  t: number;
}
interface Hole {
  f: number;
  wave: number;
  s: number;
  x: number;
  y: number;
}

function simulate(r: Rng) {
  const ax = new Uint8Array(NA);
  const ay = new Uint8Array(NA);
  const anim = new Uint8Array(NA);
  const alive = new Uint8Array(NA);
  const snapX: Uint8Array[] = [];
  const snapY: Uint8Array[] = [];
  const snapA: Uint8Array[] = [];
  const snapL: Uint8Array[] = [];
  const moved = new Int8Array(N).fill(-1);
  const movedX = new Uint8Array(N);
  const movedY = new Uint8Array(N);
  const cannonX = new Float32Array(N);
  const score = new Uint16Array(N);
  const waveOf = new Uint8Array(N);
  const bolts: Shot[] = [];
  const bombs: Shot[] = [];
  const kills: Kill[] = [];
  const holes: Hole[] = [];
  const shields = SHIELD_X.map(() => SHIELD.map((row) => row.split("").map((c) => (c === "X" ? 1 : 0))));
  const order: number[] = [];
  for (let row = ROWS - 1; row >= 0; row--) for (let q = 0; q < COLS; q++) order.push(row * COLS + q);

  let wave = 0;
  let idx = 0;
  let dir = 1;
  let descend = false;
  let edge = false;
  let passTicks = 0;
  let bolt: Shot | null = null;
  const live: Shot[] = [];
  let bombT = 40;
  let cx = 70;
  let pts = 0;
  let clearT = -1;
  let freeze = 0;
  let target = -1;

  const newWave = () => {
    wave++;
    const x0 = Math.round((PW - COLS * CW) / 2);
    for (let i = 0; i < NA; i++) {
      const t = TYPES[Math.floor(i / COLS)];
      ax[i] = x0 + (i % COLS) * CW + Math.floor((CW - WIDTH[t]) / 2);
      ay[i] = TOP + Math.floor(i / COLS) * CH;
      anim[i] = 0;
      alive[i] = 1;
    }
    idx = 0;
    dir = 1;
    descend = false;
    edge = false;
    passTicks = 0;
    for (const s of shields) for (let y = 0; y < SHIELD.length; y++) for (let x = 0; x < 14; x++) s[y][x] = SHIELD[y][x] === "X" ? 1 : 0;
  };
  const shieldAt = (x: number, y: number) => {
    for (let s = 0; s < 4; s++) {
      const lx = Math.floor(x - SHIELD_X[s]);
      const ly = Math.floor(y - SHIELD_Y);
      if (lx >= 0 && ly >= 0 && lx < 14 && ly < 8 && shields[s][ly][lx]) return s;
    }
    return -1;
  };
  const erode = (f: number, s: number, x: number, y: number) => {
    holes.push({ f, wave, s, x: Math.floor(x - SHIELD_X[s]), y: Math.floor(y - SHIELD_Y) });
    const cx0 = Math.floor(x - SHIELD_X[s]);
    const cy0 = Math.floor(y - SHIELD_Y);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) {
      const lx = cx0 + dx;
      const ly = cy0 + dy;
      if (lx >= 0 && ly >= 0 && lx < 14 && ly < 8 && Math.abs(dx) + Math.abs(dy) <= 2) shields[s][ly][lx] = 0;
    }
  };

  newWave();
  for (let f = 0; f < N; f++) {
    // Wave resets happen on snapshot boundaries so replay never straddles one.
    if (clearT > 70 && f % SNAP === 0) {
      clearT = -1;
      newWave();
    }
    if (f % SNAP === 0) {
      snapX.push(Uint8Array.from(ax));
      snapY.push(Uint8Array.from(ay));
      snapA.push(Uint8Array.from(anim));
      snapL.push(Uint8Array.from(alive));
    }
    const count = alive.reduce((a, b) => a + b, 0);
    if (clearT >= 0) clearT++;
    else if (freeze > 0) freeze--;
    else {
      // March: one alien per tick.
      passTicks++;
      while (idx < NA && !alive[order[idx]]) idx++;
      if (idx >= NA) {
        if (passTicks >= 3) {
          idx = 0;
          passTicks = 0;
          if (descend) (descend = false), (dir = -dir);
          else if (edge) descend = true;
          edge = false;
        }
      } else {
        const i = order[idx++];
        const t = TYPES[Math.floor(i / COLS)];
        if (descend) ay[i] = Math.min(CANNON_Y - 12, ay[i] + STEP_Y);
        else {
          ax[i] += dir * STEP_X;
          if (ax[i] <= LEFT || ax[i] + WIDTH[t] >= RIGHT) edge = true;
        }
        anim[i] ^= 1;
        moved[f] = i;
        movedX[f] = ax[i];
        movedY[f] = ay[i];
      }
    }

    // AI cannon: pick the lowest alien, lead it, dodge bombs.
    if (target < 0 || !alive[target]) {
      let best = -1;
      let by = -1;
      for (let i = 0; i < NA; i++) if (alive[i] && (ay[i] > by || (ay[i] === by && r() < 0.3))) (by = ay[i]), (best = i);
      target = best;
    }
    let want = cx;
    if (target >= 0) {
      const t = TYPES[Math.floor(target / COLS)];
      const passLen = Math.max(3, count);
      const lead = ((CANNON_Y - ay[target]) / 3) * (STEP_X / passLen) * dir;
      want = ax[target] + WIDTH[t] / 2 + lead;
    }
    for (const b of live) {
      const by = b.y0 + (f - b.f0) * 1.1;
      if (by > CANNON_Y - 26 && Math.abs(b.x + 1 - cx) < 8) want = cx + (b.x + 1 < cx ? 22 : -22);
    }
    let covered = false;
    for (let y = 0; y < 8; y++) if (shieldAt(Math.round(cx), SHIELD_Y + y) >= 0) covered = true;
    if (covered) {
      // Slide out from under the shield before shooting.
      const s0 = SHIELD_X.find((x) => cx >= x - 1 && cx <= x + 15);
      if (s0 !== undefined && Math.abs(want - cx) < 12) want = cx < s0 + 7 ? s0 - 3 : s0 + 17;
    }
    cx += Math.max(-1.3, Math.min(1.3, want - cx));
    cx = Math.max(LEFT + 5, Math.min(RIGHT - 5, cx));
    if (!bolt && !covered && clearT < 0 && target >= 0 && Math.abs(want - cx) < 3) {
      bolt = { f0: f, f1: N + 999, x: Math.round(cx), y0: CANNON_Y - 3, kind: 0 };
      bolts.push(bolt);
    }

    // Bolt flight.
    if (bolt) {
      const y = bolt.y0 - (f - bolt.f0) * 3;
      let done = y < 8;
      if (!done) {
        for (let i = 0; i < NA; i++) {
          if (!alive[i]) continue;
          const t = TYPES[Math.floor(i / COLS)];
          if (bolt.x >= ax[i] && bolt.x < ax[i] + WIDTH[t] && y <= ay[i] + 8 && y + 3 >= ay[i]) {
            alive[i] = 0;
            kills.push({ f, i, x: ax[i] + WIDTH[t] / 2, y: ay[i], t: Math.floor(i / COLS) });
            pts += PTS[t];
            freeze = 4;
            done = true;
            break;
          }
        }
      }
      if (!done) {
        const s = shieldAt(bolt.x, y);
        if (s >= 0) (erode(f, s, bolt.x, y), (done = true));
      }
      if (done) (bolt.f1 = f), (bolt = null);
    }

    // Bombs.
    if (clearT < 0 && --bombT <= 0) {
      bombT = 45 + Math.floor(r() * 50);
      const cols: number[] = [];
      for (let q = 0; q < COLS; q++) for (let row = ROWS - 1; row >= 0; row--) if (alive[row * COLS + q]) (cols.push(row * COLS + q), (row = -1));
      if (cols.length && live.length < 3) {
        const i = cols[Math.floor(r() * cols.length)];
        const t = TYPES[Math.floor(i / COLS)];
        const b = { f0: f, f1: N + 999, x: ax[i] + Math.floor(WIDTH[t] / 2) - 1, y0: ay[i] + 8, kind: Math.floor(r() * 2) };
        bombs.push(b);
        live.push(b);
      }
    }
    for (let k = live.length - 1; k >= 0; k--) {
      const b = live[k];
      const y = b.y0 + (f - b.f0) * 1.1;
      const s = shieldAt(b.x + 1, y + 5);
      if (s >= 0 || y + 5 >= GROUND || (y + 5 >= CANNON_Y && Math.abs(b.x + 1 - cx) < 5)) {
        if (s >= 0) erode(f, s, b.x + 1, y + 5);
        b.f1 = f;
        live.splice(k, 1);
      }
    }

    if (clearT < 0 && count === 0) {
      clearT = 0;
      for (const b of live) b.f1 = f;
      live.length = 0;
    }
    cannonX[f] = cx;
    score[f] = pts;
    waveOf[f] = wave;
  }
  return { snapX, snapY, snapA, snapL, moved, movedX, movedY, cannonX, score, waveOf, bolts, bombs, kills, holes };
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#0c0c34");
      g.addColorStop(0.5, "#08082a");
      g.addColorStop(0.85, "#082020");
      g.addColorStop(1, BG0);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      const pg = ctx.createRadialGradient(PW * 0.7, PH + 130, 125, PW * 0.7, PH + 130, 150);
      pg.addColorStop(0, "rgba(109,255,142,0)");
      pg.addColorStop(0.82, "rgba(109,255,142,0.16)");
      pg.addColorStop(0.92, "rgba(79,240,255,0.08)");
      pg.addColorStop(1, "rgba(79,240,255,0)");
      ctx.fillStyle = pg;
      ctx.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 4; i++) {
        const nx = r() * PW;
        const ny = 10 + r() * 45;
        const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, 40);
        ng.addColorStop(0, i % 2 ? "rgba(255,79,216,0.09)" : "rgba(79,240,255,0.08)");
        ng.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, PW, PH);
      }
      for (let i = 0; i < 60; i++) rect(ctx, Math.floor(r() * PW), Math.floor(7 + r() * 70), 1, 1, r() > 0.7 ? "#ffffff" : "rgba(170,190,255,0.55)");
      const gg = ctx.createLinearGradient(0, GROUND, 0, PH);
      gg.addColorStop(0, "#0d3a1e");
      gg.addColorStop(1, "#04140b");
      ctx.fillStyle = gg;
      ctx.fillRect(0, GROUND + 1, PW, PH - GROUND - 1);
      rect(ctx, 0, GROUND, PW, 1, GREEN);
    });
    const pal = (c: string) => ({ X: c, H: mix(c, "#ffffff", 0.55) });
    const spr: Record<string, ReturnType<typeof sprite>[]> = {};
    for (const k of ["grub", "beetle", "probe"]) spr[k] = SPR[k].map((rows) => sprite(rows, pal(COLOR[k as keyof typeof COLOR])));
    const glowOf = (c: string, rad: number, a: number) =>
      surface(rad * 2, rad * 2, (ctx) => {
        const g = ctx.createRadialGradient(rad, rad, 0, rad, rad, rad);
        g.addColorStop(0, rgba(c, a));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, rad * 2, rad * 2);
      });
    return {
      ...sim,
      bg,
      spr,
      booms: TYPES.map((t) => sprite(BOOM, { X: COLOR[t] })),
      boomW: sprite(BOOM, { X: "#ffffff" }),
      shield: sprite(SHIELD, { X: "#3fd468" }),
      shieldTop: sprite([SHIELD[0], SHIELD[1].replace(/X/g, ".")], { X: "#9dffb4" }),
      cannon: sprite(CANNON, { X: GREEN, W: "#ffffff", H: "#d6ffe0" }),
      saucer: sprite(SAUCER, { M: MAG, C: CYAN, Y: YELLOW }),
      glows: { grub: glowOf(GREEN, 9, 0.3), beetle: glowOf(MAG, 9, 0.32), probe: glowOf(CYAN, 8, 0.34) } as Record<string, ReturnType<typeof surface>>,
      glowY: glowOf(YELLOW, 5, 0.7),
      glowM: glowOf(MAG, 14, 0.45),
      scratch: surface(PW, 8),
      ax: new Uint8Array(NA),
      ay: new Uint8Array(NA),
      an: new Uint8Array(NA),
      al: new Uint8Array(NA),
    };
  },

  draw(ctx, t, s) {
    const f = Math.floor(Math.max(0, t) * FPS) % N;
    ctx.drawImage(s.bg, 0, 0);
    const wave = s.waveOf[f];

    // Shields with erosion holes (re-rendered into a scratch strip).
    const sc = s.scratch.getContext("2d") as CanvasRenderingContext2D;
    sc.clearRect(0, 0, PW, 8);
    for (const x of SHIELD_X) {
      sc.drawImage(s.shield, x, 0);
      sc.drawImage(s.shieldTop, x, 0);
    }
    for (const h of s.holes) {
      if (h.wave !== wave || h.f > f) continue;
      const x = SHIELD_X[h.s] + h.x;
      sc.clearRect(x - 1, h.y - 2, 3, 5);
      sc.clearRect(x - 2, h.y - 1, 5, 3);
    }
    ctx.drawImage(s.scratch, 0, SHIELD_Y);

    // Reconstruct the formation at frame f.
    const si = Math.floor(f / SNAP);
    s.ax.set(s.snapX[si]);
    s.ay.set(s.snapY[si]);
    s.an.set(s.snapA[si]);
    s.al.set(s.snapL[si]);
    for (let k = si * SNAP; k <= f; k++) {
      const i = s.moved[k];
      if (i >= 0) {
        s.ax[i] = s.movedX[k];
        s.ay[i] = s.movedY[k];
        s.an[i] ^= 1;
      }
    }
    for (const kl of s.kills) if (kl.f >= si * SNAP && kl.f <= f) s.al[kl.i] = 0;
    for (let i = 0; i < NA; i++) {
      if (!s.al[i]) continue;
      const tp = TYPES[Math.floor(i / COLS)];
      const gl = s.glows[tp];
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(gl, s.ax[i] + WIDTH[tp] / 2 - gl.width / 2, s.ay[i] + 4 - gl.height / 2);
      ctx.globalCompositeOperation = "source-over";
      draw(ctx, s.spr[tp][s.an[i]], s.ax[i], s.ay[i]);
    }

    // Explosions.
    for (const kl of s.kills) {
      const d = f - kl.f;
      if (d < 0 || d >= 24) continue;
      if (d < 14) draw(ctx, d < 4 ? s.boomW : s.booms[kl.t], kl.x - 5, kl.y);
      const c = [CYAN, MAG, MAG, GREEN][kl.t];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + kl.f;
        const dist = 3 + d * 0.9;
        rect(ctx, kl.x + Math.cos(a) * dist, kl.y + 4 + Math.sin(a) * dist, 1, 1, rgba(k % 2 ? "#ffffff" : c, 1 - d / 24));
      }
    }

    // Saucer pass.
    const sp = (t % 23) - 9;
    if (sp > 0 && sp < 6) {
      const x = Math.round(PW + 4 - sp * 30);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowM, x + 6 - 14, 7 + 2 - 14);
      ctx.globalCompositeOperation = "source-over";
      draw(ctx, s.saucer, x, 7);
    }

    // Bombs and bolts.
    for (const b of s.bombs) {
      if (b.f0 > f || b.f1 <= f) continue;
      const y = Math.round(b.y0 + (f - b.f0) * 1.1);
      const zig = Math.floor((f - b.f0) / 6) % 2;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowY, b.x + 1 - 5, y + 2 - 5);
      ctx.globalCompositeOperation = "source-over";
      if (b.kind === 0) {
        rect(ctx, b.x + zig, y, 1, 2, "#ffffff");
        rect(ctx, b.x + 1 - zig, y + 2, 1, 2, "#ffffff");
        rect(ctx, b.x + zig, y + 4, 1, 1, "#ffffff");
      } else {
        rect(ctx, b.x + 1, y, 1, 5, "#ffffff");
        rect(ctx, b.x, y + (zig ? 1 : 3), 3, 1, "#ffffff");
      }
    }
    for (const b of s.bolts) {
      if (b.f0 > f || b.f1 <= f) continue;
      const y = b.y0 - (f - b.f0) * 3;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowY, b.x - 5, y + 1 - 5);
      ctx.globalCompositeOperation = "source-over";
      rect(ctx, b.x, y, 1, 4, YELLOW);
      rect(ctx, b.x, y, 1, 1, "#ffffff");
    }

    // Cannon.
    draw(ctx, s.cannon, Math.round(s.cannonX[f]) - 4, CANNON_Y);

    // HUD.
    text(ctx, "SCORE " + pad(s.score[f] + 1240, 5), 3, 1, "#d9ffe2");
    text(ctx, "WAVE " + (wave + 2), PW - 3, 1, GREEN, 1, "right");
    for (let i = 0; i < 2; i++) draw(ctx, s.cannon, 4 + i * 11, 85);
  },
});
