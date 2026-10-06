import { PH, PW, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// A close-up, endlessly looping slice of a cave room. setup() renders the
// rock strip once and simulates the hero running it (same physics as the
// game); draw() replays the recording, so frames are a pure function of t.

const T = 10;
const ROWS = 10;
const CAM_Y = 6; // world y shown at the top of the preview
const SPEED = 80; // px/s, constant run
const STEP = 1 / 60;
const JUMP_V = 224;
const G_HOLD = 640;
const G_FALL = 1150;

// 48 columns, loops seamlessly (both ends are flat ground).
const LEVEL = [
  "################################################",
  "################################################",
  "................................................",
  "................................................",
  ".....................b..........................",
  "................................................",
  "...............##...........----................",
  ".............#####..............................",
  "######...###############^^^##########...###^^^##",
  "######...###########################...#########",
];
const GEMS: [number, number][] = [
  [6, 6], [7, 5], [8, 6], [15, 5], [16, 5], [29, 5], [30, 5], [38, 5], [2, 6],
];
const LW = LEVEL[0].length * T;

const TEAL = ["#b9fff2", "#2fe0c4", "#16968c", "#ffffff"];
const VIOL = ["#ecd9ff", "#b56cff", "#6c35b6", "#ffffff"];

const HERO_PAL: Record<string, string> = {
  k: "#071419", h: "#4b3a82", H: "#7a64c4", s: "#ffd1a8", S: "#e3a27a", e: "#071419",
  r: "#ff6b6b", w: "#ecfbf6", W: "#9cc7c2", p: "#33508a", b: "#1a1c33",
};
const TOP = [
  "...kkkk..",
  "..kHHhhk.",
  ".kHhhhhhk",
  ".khhsssk.",
  ".khsssek.",
  "..kssssk.",
  ".krrrrrk.",
  ".kwwwwWk.",
  ".kWwwwWk.",
];
const LEGS = {
  runA: ["..kpppk..", ".kpk.kpk.", ".kbk..kbk"],
  runB: ["..kpppk..", "...kppk..", "...kbbk.."],
  runC: ["..kpppk..", ".kpk.kpk.", "kbk...kb."],
  jump: ["..kpppk..", ".kpkkpk..", ".kbk.kb.."],
  fall: ["..kpppk..", "..kpk.kpk", "..kb...kb"],
};

function tileAt(x: number, y: number): string {
  if (y < 0) return "#";
  if (y >= ROWS) return ".";
  const row = LEVEL[y];
  return row[((x % row.length) + row.length) % row.length];
}
const solid = (x: number, y: number) => tileAt(x, y) === "#";

function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shard(ctx: Ctx, bx: number, by: number, dy: number, len: number, wid: number, lean: number, pal: string[]) {
  for (let i = 0; i < len; i++) {
    const w = Math.max(1, Math.round(wid * (1 - (i / len) * 0.85)));
    const x0 = bx + Math.round(i * lean) - Math.floor(w / 2);
    for (let k = 0; k < w; k++) {
      ctx.fillStyle = i === len - 1 ? pal[3] : k < w / 2 - 0.5 ? pal[0] : k > w / 2 ? pal[2] : pal[1];
      ctx.fillRect(x0 + k, by + dy * i, 1, 1);
    }
  }
}

interface Frame {
  x: number;
  y: number;
  vy: number;
  ground: boolean;
}

function simulate() {
  const frames: Frame[] = [];
  const pickups: number[] = GEMS.map(() => -1);
  const landings: { t: number; x: number }[] = [];
  let x = 12;
  let y = 80 - 11;
  let vy = 0;
  let ground = true;
  let hold = 0;
  const startX = x;
  for (let f = 0; x < startX + LW; f++) {
    // AI: from the floor, jump for pits, spikes, walls and gems; on raised
    // ground just walk off the edge (the cave is too low for big jumps).
    if (ground) {
      let want = false;
      const front = x + 7;
      const onFloor = y >= 68;
      for (let d = 2; d <= 9; d++) {
        const tx = Math.floor((front + d) / T);
        if (solid(tx, Math.floor((y + 9) / T)) || solid(tx, Math.floor(y / T))) want = true;
        if (onFloor && tileAt(tx, Math.floor((y + 13) / T)) !== "#") want = true;
      }
      GEMS.forEach(([gx, gy], i) => {
        const dxl = ((gx * T + 5 - x) % LW + LW) % LW;
        const dy = y - (gy * T + 5);
        if (onFloor && pickups[i] < 0 && dxl > 6 && dxl < 20 && dy > 2 && dy < 34) want = true;
      });
      if (want) {
        vy = -JUMP_V;
        ground = false;
        hold = onFloor ? 0.3 : 0.12;
      }
    }
    hold -= STEP;
    const held = hold > 0;
    const prevVy = vy;
    vy = Math.min(270, vy + (vy < 0 && held ? G_HOLD : G_FALL) * STEP * (Math.abs(vy) < 38 && held ? 0.5 : 1));
    // horizontal: stop at walls (never happens on a clean run, but stay honest)
    const nx = x + SPEED * STEP;
    const wallT = Math.floor((nx + 6.99) / T);
    if (!solid(wallT, Math.floor(y / T)) && !solid(wallT, Math.floor((y + 10.99) / T))) x = nx;
    const prevBottom = y + 11;
    y += vy * STEP;
    ground = false;
    if (vy < 0) {
      const ty = Math.floor(y / T);
      if (solid(Math.floor(x / T), ty) || solid(Math.floor((x + 6.99) / T), ty)) {
        y = (ty + 1) * T;
        vy = 0;
      }
    } else if (vy > 0) {
      const ty = Math.floor((y + 11 - 0.01) / T);
      for (const tx of [Math.floor(x / T), Math.floor((x + 6.99) / T)]) {
        const t = tileAt(tx, ty);
        if (t === "#" || (t === "-" && prevBottom <= ty * T + 0.5)) {
          y = ty * T - 11;
          if (prevVy > 120) landings.push({ t: f * STEP, x: x + 3.5 });
          vy = 0;
          ground = true;
          break;
        }
      }
    }
    GEMS.forEach(([gx, gy], i) => {
      const wx = gx * T + 5;
      const wy = gy * T + 5;
      if (pickups[i] < 0 && x - 1 < wx + 4 && x + 8 > wx - 4 && y - 1 < wy + 4 && y + 12 > wy - 4) pickups[i] = f * STEP;
    });
    frames.push({ x, y, vy, ground });
  }
  return { frames, pickups, landings, dur: frames.length * STEP };
}

function makeGlow(c: string, r: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(c, 0.85));
    g.addColorStop(0.3, rgba(c, 0.3));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function build(r: Rng) {
    const sim = simulate();
    const glows: { x: number; y: number; c: number; ph: number }[] = [];
    const drips: { x: number; y: number; ph: number }[] = [];

    // Rock strip with soft depth shading, rendered 1 screen wider for wrap.
    const W2 = LW + PW;
    const layer = surface(W2, ROWS * T, (ctx) => {
      const H2 = ROWS * T;
      const M = new Uint8Array(W2 * H2);
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        if (solid(Math.floor(x / T), Math.floor(y / T))) M[y * W2 + x] = 1;
      }
      // ragged ceiling
      for (let x = 0; x < W2; x++) {
        const e = Math.floor((Math.sin((x % LW) * 0.9) * 0.5 + 0.5) * 1.6 + hash2(x % LW, 7) * 1.8);
        for (let k = 0; k < e; k++) M[(2 * T + k) * W2 + x] = 1;
      }
      // decorative stalactites with drip sources
      for (const sx of [92, 232, 345, 422]) {
        const len = 6 + (sx % 4);
        for (const off of [0, LW]) {
          for (let k = 0; k < len; k++) {
            const hw = Math.max(0, Math.round((1 - k / len) * 1.6));
            for (let q = -hw; q <= hw; q++) if (sx + off + q < W2) M[(2 * T + k) * W2 + sx + off + q] = 1;
          }
        }
        drips.push({ x: sx, y: 2 * T + len, ph: hash2(sx, 3) });
      }
      const D = new Float32Array(W2 * H2);
      for (let i = 0; i < D.length; i++) D[i] = M[i] ? 999 : 0;
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        const i = y * W2 + x;
        if (!D[i]) continue;
        let v = D[i];
        if (x > 0) v = Math.min(v, D[i - 1] + 1);
        if (y > 0) v = Math.min(v, D[i - W2] + 1, x > 0 ? D[i - W2 - 1] + 1.41 : 999, x < W2 - 1 ? D[i - W2 + 1] + 1.41 : 999);
        D[i] = v;
      }
      for (let y = H2 - 1; y >= 0; y--) for (let x = W2 - 1; x >= 0; x--) {
        const i = y * W2 + x;
        if (!D[i]) continue;
        let v = D[i];
        if (x < W2 - 1) v = Math.min(v, D[i + 1] + 1);
        if (y < H2 - 1) v = Math.min(v, D[i + W2] + 1, x < W2 - 1 ? D[i + W2 + 1] + 1.41 : 999, x > 0 ? D[i + W2 - 1] + 1.41 : 999);
        D[i] = v;
      }
      const bands = [[1.5, 36, 104, 112], [3.5, 27, 82, 92], [6.5, 21, 64, 73], [11, 15, 47, 56], [999, 10, 33, 41]];
      const img = ctx.createImageData(W2, H2);
      const d = img.data;
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        const i = y * W2 + x;
        if (!M[i]) continue;
        const dist = D[i] + (hash2(x >> 1, y >> 1) - 0.5) * 1.2;
        let b = 0;
        while (dist > bands[b][0]) b++;
        let [, rr, gg, bb] = bands[b];
        if (y > 0 && !M[i - W2]) [rr, gg, bb] = [72, 214, 194];
        else if (y > 1 && !M[i - 2 * W2]) [rr, gg, bb] = [40, 140, 134];
        else if (D[i] > 2.5 && hash2(x, y) < 0.05) [rr, gg, bb] = [rr * 0.7, gg * 0.7, bb * 0.7];
        const o = i * 4;
        d[o] = rr;
        d[o + 1] = gg;
        d[o + 2] = bb;
        d[o + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      for (let tx = 0; tx < W2 / T; tx++) {
        for (let ty = 0; ty < ROWS; ty++) {
          const t = tileAt(tx, ty);
          const X = tx * T;
          const Y = ty * T;
          if (t === "-") {
            ctx.fillStyle = "#7fe8d6"; ctx.fillRect(X, Y, T, 1);
            ctx.fillStyle = "#2c8c88"; ctx.fillRect(X, Y + 1, T, 2);
            ctx.fillStyle = "#16525a"; ctx.fillRect(X, Y + 3, T, 1);
          } else if (t === "^") {
            for (let s = 0; s < 3; s++) {
              const hgt = s === 1 ? 7 : 6;
              for (let k = 0; k < hgt; k++) {
                const w = k < 2 ? 1 : k < 4 ? 2 : 3;
                ctx.fillStyle = k === 0 ? "#fff0f0" : k < 3 ? "#ffb0b0" : "#ff6b6b";
                ctx.fillRect(X + 1 + s * 3 + (w === 1 ? 1 : 0), Y + T - hgt + k, w, 1);
              }
            }
          }
        }
      }
      // crystal clusters: ceiling and floor
      const ceil = [3, 11, 18, 26, 32, 39, 44];
      ceil.forEach((c, n) => {
        const pal = n % 2 ? VIOL : TEAL;
        const len = 9 + Math.floor(r() * 7);
        for (const off of [0, LW]) {
          const cx = c * T + 4 + off;
          if (cx > W2) continue;
          shard(ctx, cx - 3, 2 * T + 1, 1, len - 3, 4, -0.25, pal);
          shard(ctx, cx, 2 * T + 1, 1, len, 5, 0, pal);
          shard(ctx, cx + 3, 2 * T + 1, 1, len - 4, 3, 0.3, pal);
        }
        glows.push({ x: c * T + 4, y: 2 * T + len / 2, c: n % 2, ph: r() * 6 });
      });
      const floorC: [number, number, number][] = [[5, 8, 0], [9, 8, 1], [13, 7, 0], [36, 8, 1], [40, 8, 0], [47, 8, 1]];
      floorC.forEach(([c, row, v]) => {
        const pal = v ? VIOL : TEAL;
        const len = 10 + Math.floor(r() * 7);
        for (const off of [0, LW]) {
          const cx = c * T + 5 + off;
          if (cx > W2) continue;
          shard(ctx, cx - 3, row * T - 1, -1, len - 4, 3, -0.35, pal);
          shard(ctx, cx, row * T - 1, -1, len, 4, 0.1, pal);
          shard(ctx, cx + 3, row * T - 1, -1, len - 5, 3, 0.4, pal);
        }
        glows.push({ x: c * T + 5, y: row * T - len / 2, c: v, ph: r() * 6 });
      });
    });

    // Background: teal/violet haze and distant formations (period LW/2 at 0.5 parallax).
    const BW = LW / 2;
    const bg = surface(BW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#0b2a33");
      g.addColorStop(0.5, "#16505a");
      g.addColorStop(1, "#0c2c35");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, BW, PH);
      for (const [bx, by, c, rad, a] of [[40, 50, "#b56cff", 60, 0.28], [150, 40, "#2fe0c4", 70, 0.22]] as [number, number, string, number, number][]) {
        for (const off of [-BW, 0, BW]) {
          const gg = ctx.createRadialGradient(bx + off, by, 0, bx + off, by, rad);
          gg.addColorStop(0, rgba(c, a));
          gg.addColorStop(1, rgba(c, 0));
          ctx.fillStyle = gg;
          ctx.fillRect(bx + off - rad, by - rad, rad * 2, rad * 2);
        }
      }
      for (let x = 0; x < BW; x++) {
        const a = (x / BW) * Math.PI * 2;
        const top = 20 + Math.sin(a * 3) * 4 + Math.pow(Math.max(0, Math.sin(a * 11 + 1)), 6) * 22;
        const bot = 18 + Math.sin(a * 2 + 1) * 4 + Math.pow(Math.max(0, Math.sin(a * 9 + 2)), 6) * 20;
        ctx.fillStyle = "#0d3540";
        ctx.fillRect(x, 0, 1, Math.round(top));
        ctx.fillStyle = "#0b2e38";
        ctx.fillRect(x, PH - Math.round(bot), 1, Math.round(bot));
      }
    });

    const vignette = surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(PW / 2, PH / 2, 35, PW / 2, PH / 2, 105);
      g.addColorStop(0, "rgba(2,8,10,0)");
      g.addColorStop(1, "rgba(2,8,10,0.5)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    });

    const frame = (legs: string[]) => sprite(TOP.concat(legs), HERO_PAL);
    const bob = (legs: string[]) => sprite(["........."].concat(TOP, legs).slice(0, 12), HERO_PAL);
    const hero = {
      run: [frame(LEGS.runA), bob(LEGS.runB), frame(LEGS.runC), bob(LEGS.runB)],
      jump: frame(LEGS.jump),
      fall: frame(LEGS.fall),
    };
    const batPal = { v: "#8a4ee0", V: "#d2a6ff", k: "#1d0d33", e: "#ff6b6b" };
    const bat = [
      sprite(["v.........v", "vv.......vv", "vVv.k.k.vVv", ".vVvkkkvVv.", "..vvkekvv..", "....kkk...."], batPal),
      sprite(["....k.k....", "....kkk....", "..vvkekvv..", ".vVvkkkvVv.", "vVv.....vVv", "v.........v"], batPal),
    ];
    const gem = sprite(
      ["..kkk..", ".kYWyk.", "kYWyyyk", "kyyyyok", ".kyyok.", "..kok..", "...k..."],
      { k: "#5a3d06", Y: "#fff3b0", W: "#ffffff", y: "#ffd23f", o: "#c98f12" },
    );
    return {
      ...sim,
      layer,
      bg,
      vignette,
      hero,
      bat,
      gem,
      glows,
      drips,
      glowT: makeGlow("#2fe0c4", 18),
      glowV: makeGlow("#b56cff", 18),
      glowG: makeGlow("#ffd23f", 9),
      glowR: makeGlow("#ff6b6b", 8),
      glowS: makeGlow("#2fe0c4", 7),
    };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const n = s.frames.length;
    const cycle = Math.floor(t / s.dur);
    const ct = t - cycle * s.dur;
    const fi = Math.min(n - 1, Math.floor(ct / STEP));
    const f = s.frames[fi];
    const camX = f.x - 52;
    const cx = Math.round(((camX % LW) + LW) % LW);

    // parallax background
    const bx = Math.round(cx * 0.5) % s.bg.width;
    ctx.drawImage(s.bg, -bx, 0);
    ctx.drawImage(s.bg, -bx + s.bg.width, 0);
    if (-bx + 2 * s.bg.width < PW) ctx.drawImage(s.bg, -bx + 2 * s.bg.width, 0);

    const wx = (x: number) => {
      // world x (0..LW) to screen x, choosing the copy nearest the camera
      let sx = x - cx;
      if (sx < -40) sx += LW;
      if (sx > PW + 40) sx -= LW;
      return sx;
    };

    // ambient crystal light
    ctx.globalCompositeOperation = "lighter";
    for (const g of s.glows) {
      const sx = wx(g.x);
      if (sx < -20 || sx > PW + 20) continue;
      ctx.globalAlpha = 0.35 + Math.sin(t * 1.8 + g.ph) * 0.12;
      ctx.drawImage(g.c ? s.glowV : s.glowT, Math.round(sx - 18), Math.round(g.y - CAM_Y - 18));
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    ctx.drawImage(s.layer, cx, CAM_Y, PW, PH, 0, 0, PW, PH);

    ctx.globalCompositeOperation = "lighter";
    for (const g of s.glows) {
      const sx = wx(g.x);
      if (sx < -10 || sx > PW + 10) continue;
      ctx.globalAlpha = 0.45 + Math.sin(t * 2.4 + g.ph) * 0.15;
      ctx.drawImage(s.glowS, Math.round(sx - 7), Math.round(g.y - CAM_Y - 7));
    }
    // spike glow
    for (let c = 0; c < LEVEL[0].length; c++) {
      if (LEVEL[8][c] !== "^") continue;
      const sx = wx(c * T + 5);
      if (sx < -10 || sx > PW + 10) continue;
      ctx.globalAlpha = 0.6 + Math.sin(t * 4 + c) * 0.2;
      ctx.drawImage(s.glowR, Math.round(sx - 8), Math.round(8 * T + 6 - CAM_Y - 8));
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // drips
    for (const d of s.drips) {
      const sx = wx(d.x);
      if (sx < -2 || sx > PW + 2) continue;
      const ph = (t * 0.7 + d.ph) % 1;
      const fall = ph * ph * 60;
      const y = d.y + fall;
      if (y < 79) {
        ctx.fillStyle = "#8fe8ff";
        ctx.fillRect(Math.round(sx), Math.round(y - CAM_Y), 1, 2);
      } else if (ph < 0.98) {
        const k = (y - 79) / 6;
        ctx.fillStyle = rgba("#8fe8ff", Math.max(0, 1 - k));
        ctx.fillRect(Math.round(sx - 1 - k * 2), Math.round(79 - CAM_Y - k * 2), 1, 1);
        ctx.fillRect(Math.round(sx + 1 + k * 2), Math.round(79 - CAM_Y - k * 2), 1, 1);
      }
    }

    // gems (vanish when the hero grabs them this cycle)
    s.pickups.forEach((pt: number, i: number) => {
      const [gx, gy] = GEMS[i];
      const sx = wx(gx * T + 5);
      if (sx < -10 || sx > PW + 10) return;
      const sy = gy * T + 5 - CAM_Y + Math.round(Math.sin(t * 3 + i) * 1.5);
      if (pt >= 0 && ct >= pt) {
        const k = (ct - pt) / 0.4;
        if (k < 1) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            ctx.fillStyle = a % 2 ? "#ffffff" : "#ffd23f";
            ctx.fillRect(Math.round(sx + Math.cos(ang) * (3 + k * 10)), Math.round(sy + Math.sin(ang) * (3 + k * 10)), 1, 1);
          }
        }
        return;
      }
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowG, Math.round(sx - 9), Math.round(sy - 9));
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(s.gem, Math.round(sx - 3), Math.round(sy - 3));
      if ((t * 0.8 + i * 0.37) % 2 < 0.2) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(sx - 2), Math.round(sy - 5), 1, 5);
        ctx.fillRect(Math.round(sx - 4), Math.round(sy - 3), 5, 1);
      }
    });

    // bats (periodic over the loop so nothing pops)
    const u = ct / s.dur;
    for (let c = 0; c < LEVEL[4].length; c++) {
      if (LEVEL[4][c] !== "b") continue;
      const bxw = c * T + 5 + Math.sin(u * Math.PI * 2 * 3) * 18;
      const by = 4 * T + 3 + Math.sin(u * Math.PI * 2 * 7) * 4 - CAM_Y;
      const sx = wx(bxw);
      if (sx < -12 || sx > PW + 12) continue;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowR, Math.round(sx - 8), Math.round(by - 8));
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(s.bat[Math.floor(t * 10) % 2], Math.round(sx - 5), Math.round(by - 3));
    }

    // landing dust
    for (const l of s.landings) {
      const k = (ct - l.t) / 0.35;
      if (k < 0 || k > 1) continue;
      const sx = wx(l.x);
      ctx.fillStyle = rgba("#7fbfb8", 1 - k);
      for (let a = -2; a <= 2; a++) if (a) ctx.fillRect(Math.round(sx + a * (2 + k * 5)), Math.round(80 - CAM_Y - 1 - k * 3 * (3 - Math.abs(a))), 1, 1);
    }

    // hero + scarf trail built from its own recent path
    const hx = 52;
    const hy = f.y - CAM_Y;
    for (let i = 5; i >= 1; i--) {
      const pf = s.frames[(fi - i + n) % n];
      const sx = hx + 1 - i * 1.4;
      const sy = pf.y - CAM_Y + 6 + Math.sin(t * 16 + i * 1.3) * (i * 0.25) + i * 0.15;
      ctx.fillStyle = i >= 4 ? "#c23f52" : "#ff6b6b";
      ctx.fillRect(Math.round(sx), Math.round(sy), i >= 4 ? 1 : 2, i >= 4 ? 1 : 2);
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.55;
    ctx.drawImage(s.glowT, Math.round(hx + 3.5 - 18), Math.round(hy + 6 - 18));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    const spr = !f.ground ? (f.vy < -20 ? s.hero.jump : s.hero.fall) : s.hero.run[Math.floor(t * 11) % 4];
    ctx.drawImage(spr, Math.round(hx - 1), Math.round(hy - 1));

    ctx.drawImage(s.vignette, 0, 0);

    // HUD
    const got = s.pickups.filter((p: number) => p >= 0 && p <= ct).length;
    const total = s.pickups.filter((p: number) => p >= 0).length;
    const gems = cycle * total + got;
    text(ctx, "@@@", 3, 2, "#ff6b6b");
    ctx.drawImage(s.gem, 18, 1);
    text(ctx, "x" + gems, 27, 2, "#fff3b0");
    text(ctx, String(1200 + gems * 10).padStart(6, "0"), PW - 3, 2, "#d8fff6", 1, "right");
}

export default scene({
  setup(r: Rng) {
    const s = build(r);
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 1.3, s));
    return s;
  },
  draw: render,
});
