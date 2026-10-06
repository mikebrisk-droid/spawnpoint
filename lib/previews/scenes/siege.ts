import { PH, PW, bands, glow, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract loop: two sandstone castles trade boulders across a dusky valley.
// Each shot arcs along a dotted trail, blasts a crater (terrain snapshots are
// precomputed per impact) and the third hit brings down the right-hand keep.

const G = 60; // px/s^2 in preview space
const LOOP = 13;

interface Shot {
  from: 0 | 1;
  fire: number; // time of launch
  flight: number;
  tx: number;
  ty: number;
  dmg: number; // damage to the keep it lands on
}

const SHOTS: Shot[] = [
  { from: 0, fire: 0.6, flight: 1.5, tx: 116, ty: 64, dmg: 0 },
  { from: 1, fire: 2.9, flight: 1.5, tx: 25, ty: 53, dmg: 30 },
  { from: 0, fire: 5.1, flight: 1.5, tx: 139, ty: 52, dmg: 45 },
  { from: 1, fire: 7.3, flight: 1.4, tx: 3, ty: 64, dmg: 0 },
  { from: 0, fire: 9.3, flight: 1.5, tx: 144, ty: 49, dmg: 55 },
];
const COLLAPSE_AT = SHOTS[4].fire + SHOTS[4].flight;

const CAT = [
  { x: 38, y: 62 },
  { x: 122, y: 62 },
];

function groundY(x: number, phase: number) {
  let h = 0;
  h += 14 * Math.exp(-Math.pow((x - 80) / 17, 2));
  h += 3 * Math.exp(-Math.pow((x - 58) / 8, 2)) + 2 * Math.exp(-Math.pow((x - 104) / 7, 2));
  h += Math.sin(x * 0.2 + phase) * 0.8;
  const hill = 71 - h;
  // Blend into flat plateaus for the castles and catapults.
  const wl = x < 44 ? 1 : x < 54 ? 1 - (x - 44) / 10 : 0;
  const wr = x > 116 ? 1 : x > 106 ? 1 - (116 - x) / 10 : 0;
  const w = Math.max(wl, wr);
  return Math.round(hill * (1 - w) + 63 * w);
}

// Castle blueprint (left castle; mirrored for the right). s stone, l light, w window, g gate.
const CASTLE = [
  ".........l.l.l.l.........",
  ".........lllllll.........",
  ".........sssssss.........",
  ".........ssswsss.........",
  ".........sssssss.........",
  "l.l.l....sssssss....l.l.l",
  "lllll....ssswsss....lllll",
  "sssss....sssssss....sssss",
  "sswss.l.lsssssssl.l.sswss",
  "ssssslllllllllllllllsssss",
  "sssssssssssssssssssssssss",
  "sswssssssssssssssssssswss",
  "sssssssssssssssssssssssss",
  "ssssssssssgggggssssssssss",
  "sssssssssgggggggsssssssss",
  "sssssssssgggggggsssssssss",
];
const CW = CASTLE[0].length;
const CH = CASTLE.length;

function build(r: Rng) {
  const phase = r() * 6;
  // Base terrain + castles as a colour grid (null = air).
  const base: (string | null)[] = new Array(PW * PH).fill(null);
  const heights: number[] = [];
  for (let x = 0; x < PW; x++) {
    const top = groundY(x, phase);
    heights.push(top);
    for (let y = top; y < PH; y++) {
      const d = y - top;
      let c = d === 0 ? "#8fb35f" : d < 2 ? "#6b8a4a" : d < 6 ? "#6a4a34" : d < 13 ? "#5e4230" : "#4a3226";
      if (d >= 2 && r() < 0.06) c = "#463024";
      base[y * PW + x] = c;
    }
  }
  const castleOwner: number[] = new Array(PW * PH).fill(-1);
  const castleBox = [
    { x0: 16 - Math.floor(CW / 2), y0: 63 - CH },
    { x0: 144 - Math.floor(CW / 2), y0: 63 - CH },
  ];
  for (let side = 0; side < 2; side++) {
    const { x0, y0 } = castleBox[side];
    for (let j = 0; j < CH; j++)
      for (let i = 0; i < CW; i++) {
        const ch = CASTLE[j][side === 0 ? i : CW - 1 - i];
        if (ch === ".") continue;
        const idx = (y0 + j) * PW + x0 + i;
        let c = "#c58b5c";
        if (ch === "l") c = "#e3ae7c";
        else if (ch === "w") c = "#ffc460";
        else if (ch === "g") c = "#4a2e20";
        else if ((i + j * 2) % 5 === 0) c = "#a8744c";
        const inner = side === 0 ? i === CW - 1 || CASTLE[j][i + 1] === "." : i === 0 || CASTLE[j][CW - i] === ".";
        if (ch === "s" && inner) c = "#f2c494";
        base[idx] = c;
        castleOwner[idx] = side;
      }
  }

  // Terrain snapshots: after 0..5 impacts (+ collapse of the right castle).
  const snaps = [];
  const craters: { x: number; y: number; r: number }[] = [];
  for (let k = 0; k <= SHOTS.length; k++) {
    if (k > 0) craters.push({ x: SHOTS[k - 1].tx, y: SHOTS[k - 1].ty, r: 5 });
    const grid = base.slice();
    for (const c of craters) {
      for (let y = Math.floor(c.y - c.r - 2); y <= c.y + c.r + 2; y++)
        for (let x = Math.floor(c.x - c.r - 2); x <= c.x + c.r + 2; x++) {
          if (x < 0 || x >= PW || y < 0 || y >= PH) continue;
          const d2 = (x - c.x) ** 2 + (y - c.y) ** 2;
          const idx = y * PW + x;
          if (!grid[idx]) continue;
          if (d2 <= c.r * c.r) grid[idx] = null;
          else if (d2 <= (c.r + 1.6) ** 2) grid[idx] = "#2e1f1a";
        }
    }
    if (k === SHOTS.length) for (let i = 0; i < grid.length; i++) if (castleOwner[i] === 1) grid[i] = null;
    snaps.push(
      surface(PW, PH, (ctx) => {
        for (let i = 0; i < grid.length; i++) {
          const c = grid[i];
          if (!c) continue;
          ctx.fillStyle = c;
          ctx.fillRect(i % PW, Math.floor(i / PW), 1, 1);
        }
      }),
    );
  }

  const sky = surface(PW, PH, (ctx) => {
    bands(ctx, 0, 0, PW, 64, ["#1a1424", "#251b31", "#30233e", "#4a3a5a", "#64466a", "#86526c", "#b0646a", "#d87e6a"]);
    rect(ctx, 0, 64, PW, PH - 64, "#d87e6a");
    for (let x = 0; x < PW; x++) {
      const h1 = Math.round(48 + Math.sin(x * 0.05 + 1) * 5 + Math.sin(x * 0.13) * 2);
      rect(ctx, x, h1, 1, PH - h1, "#5a3d5e");
    }
    for (let x = 0; x < PW; x++) {
      const h2 = Math.round(54 + Math.sin(x * 0.07 + 3) * 4 + Math.sin(x * 0.19) * 2);
      rect(ctx, x, h2, 1, PH - h2, "#3a2a48");
    }
  });
  const stars = Array.from({ length: 26 }, () => ({ x: Math.floor(r() * PW), y: Math.floor(r() * 30), p: r() * 6 }));
  const debris = SHOTS.map(() =>
    Array.from({ length: 14 }, () => {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.4;
      const sp = 14 + r() * 30;
      return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c: r() < 0.5 ? "#c58b5c" : r() < 0.5 ? "#6a4a34" : "#ffd27a" };
    }),
  );
  const rubble = Array.from({ length: 60 }, () => ({
    x: castleBox[1].x0 + r() * CW,
    y: castleBox[1].y0 + r() * CH,
    vx: (r() - 0.5) * 30,
    vy: -r() * 30,
    c: r() < 0.6 ? "#c58b5c" : r() < 0.5 ? "#e3ae7c" : "#a8744c",
  }));
  const clouds = Array.from({ length: 4 }, () => ({ x: r() * PW, y: 8 + Math.floor(r() * 22), w: 10 + Math.floor(r() * 14) }));
  return { snaps, sky, stars, debris, rubble, clouds, heights };
}
type State = ReturnType<typeof build>;

function launch(s: Shot) {
  const c = CAT[s.from];
  const x0 = c.x + (s.from === 0 ? 2 : -2);
  const y0 = c.y - 8;
  const T = s.flight;
  const vx = (s.tx - x0) / T;
  const vy = (s.ty - y0 - 0.5 * G * T * T) / T;
  return { x0, y0, vx, vy };
}

function catapult(ctx: Ctx, side: 0 | 1, arm: number) {
  const { x, y } = CAT[side];
  const dir = side === 0 ? 1 : -1;
  rect(ctx, x - 4, y - 2, 9, 1, "#6a4428");
  rect(ctx, x - 4, y - 1, 2, 1, "#2a1a12");
  rect(ctx, x + 3, y - 1, 2, 1, "#2a1a12");
  rect(ctx, x - dir, y - 6, 1, 4, "#4a2e1c");
  // Arm swings from back (rest) to forward (fired).
  const a = Math.PI * 0.85 + (Math.PI * 0.2 - Math.PI * 0.85) * arm;
  const ex = x - dir + Math.cos(Math.PI - a) * 7 * dir;
  const ey = y - 6 - Math.sin(a) * 7;
  for (let i = 0; i <= 7; i++) rect(ctx, x - dir + ((ex - (x - dir)) * i) / 7, y - 6 + ((ey - (y - 6)) * i) / 7, 1, 1, "#8a5a34");
  return { ex, ey };
}

function flag(ctx: Ctx, x: number, y: number, col: string, t: number, fall: number) {
  if (fall >= 1) return;
  const yy = y + fall * fall * 14;
  rect(ctx, x, yy - 6, 1, 6, "#3a2a20");
  for (let i = 0; i < 4; i++) rect(ctx, x + 1 + i, yy - 6 + Math.round(Math.sin(t * 8 + i)), 1, 3, i === 3 ? "#b8392a" : col);
}

function paint(ctx: Ctx, t: number, s: State) {
  ctx.imageSmoothingEnabled = false;
  const lt = ((t % LOOP) + LOOP) % LOOP;
  ctx.drawImage(s.sky, 0, 0);
  for (const st of s.stars) if (Math.sin(t * 2 + st.p) > -0.2) rect(ctx, st.x, st.y, 1, 1, "#c8b8e0");
  // Sun on the horizon.
  glow(ctx, 80, 52, 34, "#ffb070", 0.5);
  for (let dy = -7; dy <= 0; dy++) {
    const hw = Math.round(Math.sqrt(49 - dy * dy));
    rect(ctx, 80 - hw, 52 + dy, hw * 2, 1, "#ffd27a");
  }
  for (const c of s.clouds) {
    const x = ((c.x + t * 3) % (PW + 30)) - 20;
    rect(ctx, x, c.y, c.w, 2, "#6e5174");
    rect(ctx, x + 3, c.y - 1, c.w - 7, 1, "#8a6480");
  }

  // Terrain snapshot for impacts so far.
  let impacts = 0;
  for (const sh of SHOTS) if (lt >= sh.fire + sh.flight) impacts++;
  ctx.drawImage(s.snaps[impacts], 0, 0);

  // Flags.
  const fallR = lt >= COLLAPSE_AT ? Math.min(1, (lt - COLLAPSE_AT) / 0.5) : 0;
  flag(ctx, 16, 47, "#ffd27a", t, 0);
  flag(ctx, 144, 47, "#ff5d3d", t, fallR);

  // Catapults (arm swings at launch, eases back).
  for (const side of [0, 1] as const) {
    let arm = 0;
    for (const sh of SHOTS) {
      if (sh.from !== side) continue;
      const dt = lt - sh.fire;
      if (dt >= 0 && dt < 0.12) arm = dt / 0.12;
      else if (dt >= 0.12 && dt < 1.2) arm = Math.max(arm, 1 - (dt - 0.12) / 1.08);
    }
    catapult(ctx, side, arm);
  }

  // Boulder in flight with a dotted trail.
  for (let i = 0; i < SHOTS.length; i++) {
    const sh = SHOTS[i];
    const dt = lt - sh.fire;
    if (dt < 0 || dt > sh.flight + 0.9) continue;
    const L = launch(sh);
    const col = sh.from === 0 ? "#ffd27a" : "#ff8a6a";
    const tEnd = Math.min(dt, sh.flight);
    for (let k = 0.06; k < tEnd; k += 0.09) {
      const x = L.x0 + L.vx * k;
      const y = L.y0 + L.vy * k + 0.5 * G * k * k;
      const fade = dt > sh.flight ? 1 - (dt - sh.flight) / 0.9 : 1;
      rect(ctx, x, y, 1, 1, rgba(col, 0.85 * fade));
    }
    if (dt < sh.flight) {
      const x = L.x0 + L.vx * dt;
      const y = L.y0 + L.vy * dt + 0.5 * G * dt * dt;
      glow(ctx, x, y, 7, "#ff8a3d", 0.6);
      rect(ctx, x - 1, y - 1, 3, 3, "#8a7a7a");
      rect(ctx, x - 1, y - 1, 2, 1, "#d8c8b8");
    } else {
      // Explosion: flash, debris, smoke.
      const e = dt - sh.flight;
      if (e < 0.35) {
        glow(ctx, sh.tx, sh.ty, 14 + e * 30, "#ffd27a", 0.9 * (1 - e / 0.35));
        rect(ctx, sh.tx - 5 - e * 10, sh.ty, 10 + e * 20, 1, rgba("#fff2c0", 1 - e / 0.35));
      }
      for (const d of s.debris[i]) {
        const x = sh.tx + d.vx * e;
        const y = sh.ty + d.vy * e + 0.5 * 70 * e * e;
        if (y < PH) rect(ctx, x, y, 1, 1, rgba(d.c, Math.max(0, 1 - e / 0.9)));
      }
      const sm = Math.min(1, e / 0.9);
      const sa = 0.45 * (1 - sm);
      const sx = sh.tx + sm * 4;
      const sy = sh.ty - 5 - sm * 9;
      const sr = 2 + sm * 4;
      rect(ctx, sx - sr, sy - sr * 0.5, sr * 2, sr, rgba("#4a3a5a", sa));
      rect(ctx, sx - sr * 0.5, sy - sr, sr, sr * 2, rgba("#4a3a5a", sa));
    }
  }

  // Collapse rubble.
  if (lt >= COLLAPSE_AT) {
    const e = lt - COLLAPSE_AT;
    for (const d of s.rubble) {
      const y = Math.min(s.heights[Math.max(0, Math.min(PW - 1, Math.round(d.x + d.vx * Math.min(e, 1))))] - 1, d.y + d.vy * e + 0.5 * 80 * e * e);
      rect(ctx, d.x + d.vx * Math.min(e, 1), y, 1, 1, d.c);
    }
    if (e < 0.6) glow(ctx, 144, 54, 26, "#ff5d3d", 0.6 * (1 - e / 0.6));
  }

  // HUD: wind and keep bars.
  rect(ctx, 0, 0, PW, 8, "rgba(26,20,36,0.6)");
  text(ctx, "WIND", 66, 2, "#b8a0c0");
  rect(ctx, 84, 4, 9, 1, "#ffd27a");
  rect(ctx, 91, 3, 1, 3, "#ffd27a");
  rect(ctx, 90, 2, 1, 5, "#ffd27a");
  let hp0 = 100;
  let hp1 = 100;
  for (const sh of SHOTS)
    if (lt >= sh.fire + sh.flight) {
      if (sh.from === 0) hp1 -= sh.dmg;
      else hp0 -= sh.dmg;
    }
  hp1 = Math.max(0, hp1);
  const bar = (x: number, hp: number, col: string) => {
    rect(ctx, x, 32, 22, 3, "rgba(26,20,36,0.85)");
    rect(ctx, x + 1, 33, Math.round((20 * hp) / 100), 1, col);
  };
  bar(5, hp0, "#ffd27a");
  bar(133, hp1, "#ff5d3d");
  if (lt >= COLLAPSE_AT + 0.4 && Math.floor(lt * 3) % 2 === 0) text(ctx, "VICTORY!", PW / 2, 14, "#ffd27a", 2, "center", "#1a1424");
}

export default scene({
  setup(r) {
    const s = build(r);
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0, 2.2, 6.6, 11.4]) paint(sctx, tt, s);
    return s;
  },
  draw: paint,
});
