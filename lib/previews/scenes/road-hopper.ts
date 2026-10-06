import { PH, PW, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// A close-up camera follows a frog across the full Road Hopper board. Lane
// speeds are multiples of PERIOD / LOOP, so traffic repeats exactly every LOOP
// seconds; setup() simulates the hop-AI crossing to a home and back to the
// start before the loop point, so the whole preview is seamless in t.

const W = 320;
const LH = 12;
const TOP = 12;
const BOARD_H = TOP + 13 * LH + 12;
const MARGIN = 80;
const PERIOD = W + MARGIN * 2; // 480
const LOOP = 24;
const STEP = 1 / 60;
const HOP_T = 0.12;
const HOP_X = 16;
const HOMES = [32, 96, 160, 224, 288];
const HUD = 8;

interface Item {
  o: number;
  len: number;
  kind: string;
  dive: boolean;
  ph: number;
}
interface Lane {
  row: number;
  river: boolean;
  dir: number;
  speed: number;
  items: Item[];
}
const mk = (o: number, len: number, kind: string, dive = false, ph = 0): Item => ({ o, len, kind, dive, ph });
const LANES: Lane[] = [
  { row: 1, river: true, dir: 1, speed: 20, items: [mk(0, 64, "log"), mk(160, 64, "log"), mk(320, 64, "log")] },
  { row: 2, river: true, dir: -1, speed: 40, items: [mk(0, 26, "pads2", true, 0), mk(120, 26, "pads2"), mk(240, 26, "pads2"), mk(360, 26, "pads2")] },
  { row: 3, river: true, dir: 1, speed: 40, items: [mk(0, 104, "log"), mk(240, 104, "log")] },
  { row: 4, river: true, dir: 1, speed: 20, items: [mk(0, 48, "log"), mk(120, 48, "log"), mk(240, 48, "log"), mk(360, 48, "log")] },
  { row: 5, river: true, dir: -1, speed: 20, items: [mk(0, 38, "pads3", true, 3), mk(120, 38, "pads3"), mk(240, 38, "pads3"), mk(360, 38, "pads3")] },
  { row: 7, river: false, dir: -1, speed: 20, items: [mk(0, 30, "truck"), mk(160, 30, "truck"), mk(320, 30, "truck")] },
  { row: 8, river: false, dir: 1, speed: 80, items: [mk(0, 18, "racer"), mk(240, 18, "racer")] },
  { row: 9, river: false, dir: -1, speed: 40, items: [mk(0, 17, "van"), mk(120, 17, "van"), mk(240, 17, "van"), mk(360, 17, "van")] },
  { row: 10, river: false, dir: 1, speed: 20, items: [mk(0, 16, "tractor"), mk(120, 16, "tractor"), mk(240, 16, "tractor"), mk(360, 16, "tractor")] },
  { row: 11, river: false, dir: -1, speed: 40, items: [mk(0, 16, "car"), mk(160, 16, "car"), mk(320, 16, "car")] },
];
const laneOf = (row: number) => LANES.find((l) => l.row === row);
const rowY = (r: number) => TOP + r * LH;

function itemX(l: Lane, it: Item, t: number): number {
  let v = (it.o + l.dir * l.speed * t) % PERIOD;
  if (v < 0) v += PERIOD;
  return v - MARGIN;
}
function dive(it: Item, t: number): number {
  if (!it.dive) return 0;
  const p = (((t + it.ph) % 6) + 6) % 6 / 6;
  if (p < 0.62) return 0;
  if (p < 0.78) return ((p - 0.62) / 0.16) * 0.99;
  if (p < 0.95) return 1;
  return 0.5;
}

interface Frame {
  x: number;
  y: number; // centre y in board px
  lift: number;
  face: number;
  hop: boolean;
  dead: number; // 0 alive, 1 squashed, 2 splashed
  dt: number; // time since death
}

function simulate(seed: Rng) {
  const frames: Frame[] = [];
  let row = 12;
  let x = 160;
  let hop = -1; // progress, -1 = idle
  let fromX = 0;
  let fromRow = 0;
  let toRow = 0;
  let dx = 0;
  let face = 0;
  let wait = 0.6;
  let home = -1;
  let homeT = -1;
  let dead = 0;
  let deadT = 0;
  let deaths = 0;
  const homesDone: { i: number; t: number }[] = [];
  const open = () => HOMES.filter((_, i) => !homesDone.some((h) => h.i === i));
  const supported = (ln: Lane, px: number, t: number) =>
    ln.items.some((it) => px >= itemX(ln, it, t) + 2 && px <= itemX(ln, it, t) + it.len - 2 && dive(it, t) < 0.85);
  const safe = (r: number, px: number, t0: number, t1: number): boolean => {
    if (r === 12 || r === 6) return true;
    if (r === 0) return open().some((h) => Math.abs(h - px) <= 5);
    const l = laneOf(r)!;
    for (let t = t0; t <= t1; t += 0.05) {
      if (!l.river) {
        for (const it of l.items) {
          const ix = itemX(l, it, t);
          if (px + 9 > ix && px - 9 < ix + it.len) return false;
        }
      } else {
        const xx = px + l.dir * l.speed * (t - t0);
        if (xx < 14 || xx > W - 14) return false;
        if (!l.items.some((it) => xx >= itemX(l, it, t) + 4 && xx <= itemX(l, it, t) + it.len - 4 && dive(it, t) < 0.4)) return false;
      }
    }
    return true;
  };
  const start = (d: number) => {
    face = d;
    const nr = row + (d === 0 ? -1 : d === 2 ? 1 : 0);
    const nx = x + (d === 1 ? HOP_X : d === 3 ? -HOP_X : 0);
    if (nr < 0 || nr > 12 || nx < 6 || nx > W - 6) return;
    hop = 0;
    fromX = x;
    fromRow = row;
    toRow = nr;
    dx = nx - x;
  };
  const respawn = () => {
    row = 12;
    x = 160;
    face = 0;
    home = -1;
    dead = 0;
    hop = -1;
    wait = 0.4;
  };
  for (let f = 0; f < LOOP / STEP; f++) {
    const t = f * STEP;
    const late = t > LOOP - 7;
    const l = laneOf(row);
    const drift = l && l.river ? l.dir * l.speed * HOP_T : 0;
    if (hop < 0 && home < 0 && !dead && !(late && row === 12)) {
      wait -= STEP;
      if (wait <= 0) {
        const land = x + drift;
        if (late) start(0); // out of time: a reckless leap
        else if (row === 1) {
          const ahead = open().filter((h) => h - land >= -4).sort((a, b) => a - b)[0];
          if (ahead !== undefined && Math.abs(ahead - land) <= 4) start(0);
          else if (ahead === undefined && safe(1, x - HOP_X + drift, t + HOP_T, t + HOP_T + 0.3)) start(3);
        } else if (row === 2) {
          const good = open().some((h) => h - land >= -3 && h - land <= 44);
          if (good && safe(1, land, t + HOP_T * 0.6, t + HOP_T + 0.5)) start(0);
        } else if (safe(row - 1, land, t + HOP_T * 0.6, t + HOP_T + (row - 1 <= 5 ? 0.35 : 0.2))) start(0);
        if (hop < 0 && !safe(row, x, t, t + 0.3)) {
          for (const d of [3, 1, 2]) {
            const tx = x + (d === 1 ? HOP_X : d === 3 ? -HOP_X : 0) + drift;
            const tr = row + (d === 2 ? 1 : 0);
            if (tr <= 12 && tx > 8 && tx < W - 8 && safe(tr, tx, t + HOP_T, t + HOP_T + 0.3)) {
              start(d);
              break;
            }
          }
        }
        if (hop >= 0) wait = late ? 0.22 : 0.05 + seed() * 0.12;
      }
    }
    if (!dead && hop >= 0) {
      const src = laneOf(fromRow);
      if (src && src.river) fromX += src.dir * src.speed * STEP;
      hop += STEP / HOP_T;
      if (hop >= 1) {
        hop = -1;
        row = toRow;
        x = fromX + dx;
        if (row === 0) {
          const hi = HOMES.reduce((b, h, i) => (Math.abs(h - x) < Math.abs(HOMES[b] - x) ? i : b), 0);
          if (Math.abs(HOMES[hi] - x) <= 8 && !homesDone.some((h) => h.i === hi)) {
            home = hi;
            homeT = t;
            homesDone.push({ i: hi, t });
          } else {
            dead = 1;
            deadT = t;
          }
        } else {
          const ln = laneOf(row);
          if (ln && ln.river && !supported(ln, x, t)) {
            dead = 2;
            deadT = t;
          }
        }
      } else x = fromX + dx * hop;
    } else if (!dead && l && l.river && home < 0) {
      x += l.dir * l.speed * STEP;
      if (x < -2 || x > W + 2 || !supported(l, x, t)) {
        dead = 2;
        deadT = t;
      }
    }
    const lr = laneOf(row);
    if (!dead && lr && !lr.river) {
      for (const it of lr.items) {
        const ix = itemX(lr, it, t);
        if (x + 4 > ix + 1 && x - 4 < ix + it.len - 1) {
          dead = 1;
          deadT = t;
          hop = -1;
        }
      }
    }
    if (dead && t - deadT > 1.0) {
      deaths++;
      respawn();
    }
    if (home >= 0 && t - homeT > 0.9) respawn();
    const cy = hop >= 0 ? rowY(fromRow) + 6 + (rowY(toRow) - rowY(fromRow)) * hop : rowY(row) + 6;
    frames.push({ x, y: cy, lift: hop >= 0 ? Math.sin(hop * Math.PI) * 3 : 0, face, hop: hop >= 0, dead, dt: dead ? t - deadT : 0 });
  }
  const ok = homesDone.length > 0 && homesDone[0].t < 14 && row === 12 && hop < 0 && !dead && home < 0;
  return { frames, homesDone, ok, deaths };
}

function build(r: Rng) {
    // prefer loops with two frogs home and no deaths in the first crossing
    let sim = simulate(r);
    const score = (x: ReturnType<typeof simulate>) => (x.ok ? 10 : 0) + x.homesDone.length * 3 - x.deaths;
    for (let tries = 0; tries < 60; tries++) {
      const c = simulate(r);
      if (score(c) > score(sim)) sim = c;
      if (sim.ok && sim.homesDone.length >= 2) break;
    }

    // Camera: smoothed follow, wrapped so the loop start matches the loop end.
    const n = sim.frames.length;
    const camX: number[] = new Array(n);
    const camY: number[] = new Array(n);
    let cxs = 80;
    let cys = BOARD_H - (PH - HUD);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const f = sim.frames[i];
        const tx = Math.max(0, Math.min(W - PW, f.x - PW / 2));
        const ty = Math.max(0, Math.min(BOARD_H - (PH - HUD), f.y - (PH - HUD) / 2 - 6));
        cxs += (tx - cxs) * 0.06;
        cys += (ty - cys) * 0.07;
        camX[i] = cxs;
        camY[i] = cys;
      }
    }

    const pal = { g: "#8be04e", G: "#d4ff9a", d: "#4f9a2a", k: "#143010", w: "#ffffff", e: "#0b1a0b", y: "#ffd23f" };
    const idle = ["..kk...kk..", ".kwwk.kwwk.", ".kwek.kewk.", "kkgGgggGgkk", "kdgGgggggdk", ".kggyyyggk.", ".kgggggggk.", "kdkgggggkdk", "kd.kgggk.dk", "kk..kkk..kk", "..........."];
    const hopRows = ["..kk...kk..", ".kwwk.kwwk.", "kkwek.kewkk", "kdgGgggGgdk", ".kgGgggggk.", ".kggyyyggk.", ".kgggggggk.", "..kgggggk..", ".kdkgggkdk.", ".kd.kkk.dk.", ".kk.....kk."];
    const rot = (rows: string[]) => rows[0].split("").map((_, x) => rows.map((rw) => rw[x]).reverse().join(""));
    const frog: CanvasImageSource[][] = [[], []];
    let a = idle;
    let b = hopRows;
    for (let d = 0; d < 4; d++) {
      frog[0][d] = sprite(a, pal);
      frog[1][d] = sprite(b, pal);
      a = rot(a);
      b = rot(b);
    }
    const car = (body: string, dark: string, light: string) =>
      sprite(
        ["...kkkkkkkkk....", "..kbbbbbbbbbbk..", ".kbLbwwbbbwwbbkr", "kbbLbwwbbbwwbbbh", "kbbbbwwbbbwwbbbh",
          "kbbbbwwbbbwwbbbh", "kbbLbwwbbbwwbbbh", ".kbLbwwbbbwwbbkr", "..kbbbbbbbbbbk..", "...kkkkkkkkk...."],
        { k: "#111111", b: body, L: light, w: "#9fe3ff", h: "#fff6b0", r: dark },
      );
    const veh: Record<string, CanvasImageSource & { width: number; height: number }> = {
      car: car("#ffd23f", "#c98f12", "#fff3b0"),
      van: car("#ff7ad9", "#b8379a", "#ffd0f4"),
      racer: sprite(
        ["....kkkkkkkkk.....", "..kkrrrrrrrrrkk...", ".krrWrrkkkrrrrrkkh", "kwrrWrkwwkrrrrrrrh", "krrrWrkwwkrrrWWrrh",
          "krrrWrkwwkrrrWWrrh", "kwrrWrkwwkrrrrrrrh", ".krrWrrkkkrrrrrkkh", "..kkrrrrrrrrrkk...", "....kkkkkkkkk....."],
        { k: "#111111", r: "#ff5d5d", W: "#ffffff", w: "#9fe3ff", h: "#fff6b0" },
      ),
      tractor: sprite(
        [".kkkk.....kkk...", ".kkkk.bbbbkkk...", "..bbbbbbbbbbbbh.", ".bbbbbwwwbbbbbbh", ".bbbbbwwwbbbbbbh",
          ".bbbbbwwwbbbbbbh", ".bbbbbwwwbbbbbbh", "..bbbbbbbbbbbbh.", ".kkkk.bbbbkkk...", ".kkkk.....kkk..."],
        { k: "#151515", b: "#8be04e", w: "#e8ffd0", h: "#fff6b0" },
      ),
      truck: sprite(
        ["kkkkkkkkkkkkkkkkkkkkk.......", "kssssssssssssssssssssk.kkkk.", "kssssssssssssssssssssk.kbbbk", "kssssssssssssssssssssk.kbwbh",
          "kSSSSSSSSSSSSSSSSSSSSkkkbwbh", "kSSSSSSSSSSSSSSSSSSSSkkkbwbh", "kssssssssssssssssssssk.kbwbh", "kssssssssssssssssssssk.kbbbk",
          "kssssssssssssssssssssk.kkkk.", "kkkkkkkkkkkkkkkkkkkkk......."],
        { k: "#151515", s: "#e8eef2", S: "#c4ccd4", b: "#5ab9ff", w: "#9fe3ff", h: "#fff6b0" },
      ),
    };
    const pad = sprite(
      ["...gggg....", ".gggGGgg...", ".ggGGggg.g.", "gggGgggg.gg", "ggggggg...g", "gggggggggg.", "ggggggggggg", ".gggggggdg.", ".ggggggddg.", "...gdddd..."],
      { g: "#3fa83a", G: "#8be04e", d: "#2a7a28" },
    );
    const flower = sprite([".p.", "pyp", ".p."], { p: "#ff8ad8", y: "#ffd23f" });

    const board = surface(W, BOARD_H, (x: Ctx) => {
      x.fillStyle = "#0b1a0b";
      x.fillRect(0, 0, W, TOP);
      const by = rowY(0);
      x.fillStyle = "#1f5a1f";
      x.fillRect(0, by, W, LH);
      for (let i = 0; i < W; i += 4) {
        x.fillStyle = (i / 4) % 2 ? "#2f7a2f" : "#276b27";
        x.fillRect(i, by, 4, 3);
      }
      for (const hx of HOMES) {
        x.fillStyle = "#0f3a5a";
        x.fillRect(hx - 10, by + 1, 20, LH - 1);
        x.fillStyle = "#1a5a8a";
        x.fillRect(hx - 9, by + 2, 18, LH - 2);
        x.globalAlpha = 0.45;
        x.drawImage(pad, hx - 5, by + 1);
        x.globalAlpha = 1;
      }
      const g = x.createLinearGradient(0, rowY(1), 0, rowY(6));
      g.addColorStop(0, "#2f86d6");
      g.addColorStop(1, "#45a2ee");
      x.fillStyle = g;
      x.fillRect(0, rowY(1), W, LH * 5);
      x.fillStyle = "#9fd8ff";
      x.fillRect(0, rowY(1), W, 1);
      for (const rr of [6, 12]) {
        x.fillStyle = "#4fa83a";
        x.fillRect(0, rowY(rr), W, LH);
        x.fillStyle = "#6fc24e";
        x.fillRect(0, rowY(rr), W, 2);
        for (let i = 0; i < 36; i++) {
          x.fillStyle = ["#ffd23f", "#ff8ad8", "#ffffff", "#7fd45a"][i % 4];
          x.fillRect((i * 37 + rr * 13) % W, rowY(rr) + 3 + ((i * 7) % 6), 1, 1);
        }
      }
      x.fillStyle = "#2a2a2a";
      x.fillRect(0, rowY(7), W, LH * 5);
      x.fillStyle = "#d9d9d9";
      x.fillRect(0, rowY(7), W, 1);
      x.fillRect(0, rowY(12) - 1, W, 1);
      for (let rr = 8; rr <= 11; rr++) {
        for (let i = 0; i < W; i += 16) {
          x.fillStyle = rr === 9 ? "#ffd23f" : "#bdbdbd";
          x.fillRect(i + 2, rowY(rr), 8, 1);
        }
      }
      x.fillStyle = "#0b1a0b";
      x.fillRect(0, rowY(13), W, 12);
    });
    return { ...sim, camX, camY, frog, veh, pad, flower, board };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const fi = Math.min(s.frames.length - 1, Math.floor(lt / STEP));
    const f = s.frames[fi];
    const ox = -Math.round(s.camX[fi]);
    const oy = HUD - Math.round(s.camY[fi]);
    ctx.fillStyle = "#0b1a0b";
    ctx.fillRect(0, 0, PW, PH);
    ctx.drawImage(s.board, ox, oy);

    // homes: frogs that made it sit in their homes
    for (const h of s.homesDone) if (lt >= h.t + 0.12) ctx.drawImage(s.frog[0][2], ox + HOMES[h.i] - 5, oy + rowY(0) + 1);

    // water sparkles
    for (const l of LANES) {
      const y = oy + rowY(l.row);
      if (y < -LH || y > PH) continue;
      if (l.river) {
        for (let k = 0; k < 9; k++) {
          const sx = ((((k * 41 + l.dir * l.speed * lt * 0.5) % (W + 20)) + W + 20) % (W + 20)) - 10;
          ctx.fillStyle = k % 2 ? "rgba(255,255,255,0.35)" : "rgba(160,220,255,0.5)";
          ctx.fillRect(Math.round(ox + sx), y + 3 + ((k * 5) % 7), 4 + (k % 3) * 2, 1);
        }
      }
      for (const it of l.items) {
        const x = Math.round(ox + itemX(l, it, lt));
        if (x > PW + 4 || x + it.len < -4) continue;
        if (it.kind === "log") {
          ctx.fillStyle = "#3a2410";
          ctx.fillRect(x + 1, y + 1, it.len - 2, LH - 2);
          ctx.fillStyle = "#8a5a2b";
          ctx.fillRect(x + 2, y + 2, it.len - 4, LH - 4);
          ctx.fillStyle = "#b07a3f";
          ctx.fillRect(x + 3, y + 2, it.len - 6, 2);
          ctx.fillStyle = "#6a4220";
          for (let k = 8; k < it.len - 8; k += 11) ctx.fillRect(x + k, y + 6, 5, 1);
          ctx.fillStyle = "#e0b070";
          ctx.fillRect(x + it.len - 4, y + 2, 2, LH - 4);
          ctx.fillRect(x + 2, y + 2, 2, LH - 4);
        } else if (l.river) {
          const nPads = it.kind === "pads3" ? 3 : 2;
          const ds = dive(it, lt);
          for (let k = 0; k < nPads; k++) {
            const px = x + k * 13;
            if (ds >= 0.99) continue;
            ctx.globalAlpha = 1 - ds * 0.7;
            ctx.drawImage(s.pad, px, y + 1);
            if (!ds && (k + it.o / 120) % 3 === 0) ctx.drawImage(s.flower, px + 5, y + 3);
            ctx.globalAlpha = 1;
          }
        } else {
          const spr = s.veh[it.kind];
          const sx = Math.round(x + (it.len - spr.width) / 2);
          const sy = y + Math.round((LH - spr.height) / 2);
          ctx.fillStyle = "rgba(0,0,0,0.35)";
          ctx.fillRect(sx + 1, sy + spr.height - 1, spr.width - 2, 2);
          if (l.dir > 0) ctx.drawImage(spr, sx, sy);
          else {
            ctx.save();
            ctx.translate(sx + spr.width, sy);
            ctx.scale(-1, 1);
            ctx.drawImage(spr, 0, 0);
            ctx.restore();
          }
        }
      }
    }

    // frog (hidden during the short "made it home" beat)
    const cel = s.homesDone.find((h: { i: number; t: number }) => lt >= h.t && lt < h.t + 0.9);
    if (f.dead) {
      const px = Math.round(ox + f.x);
      const py = Math.round(oy + f.y);
      const k = f.dt;
      if (f.dead === 1) {
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.5) * 2);
        ctx.fillStyle = "#4f9a2a";
        ctx.fillRect(px - 7, py - 3, 14, 6);
        ctx.fillStyle = "#8be04e";
        ctx.fillRect(px - 5, py - 2, 10, 4);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px - 3, py - 1, 2, 2);
        ctx.fillRect(px + 2, py - 1, 2, 2);
        ctx.globalAlpha = 1;
        for (let i = 0; i < 8 && k < 0.4; i++) {
          const ang = (i / 8) * Math.PI * 2;
          ctx.fillStyle = i % 2 ? "#8be04e" : "#ff5d5d";
          ctx.fillRect(Math.round(px + Math.cos(ang) * (4 + k * 30)), Math.round(py + Math.sin(ang) * (3 + k * 20)), 1, 1);
        }
      } else {
        const rr = 2 + k * 14;
        ctx.fillStyle = `rgba(230,250,255,${Math.max(0, 1 - k)})`;
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          ctx.fillRect(Math.round(px + Math.cos(ang) * rr), Math.round(py + Math.sin(ang) * rr * 0.5), 1, 1);
        }
        if (k < 0.25) ctx.drawImage(s.frog[0][f.face], px - 5, py - 5 + Math.round(k * 12));
      }
    } else if (!cel) {
      const px = Math.round(ox + f.x);
      const py = Math.round(oy + f.y);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(px - 4, py + 3, 9, 2);
      ctx.drawImage(s.frog[f.hop ? 1 : 0][f.face], px - 5, py - 5 - Math.round(f.lift));
    } else {
      const k = (lt - cel.t) / 0.9;
      const hx = ox + HOMES[cel.i];
      const hy = oy + rowY(0) + 6;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        ctx.fillStyle = ["#ffd23f", "#8be04e", "#ffffff"][i % 3];
        ctx.fillRect(Math.round(hx + Math.cos(ang) * (4 + k * 16)), Math.round(hy + Math.sin(ang) * (3 + k * 10)), 1, 1);
      }
    }

    // HUD
    ctx.fillStyle = "#0b1a0b";
    ctx.fillRect(0, 0, PW, HUD);
    const done = s.homesDone.filter((h: { i: number; t: number }) => lt >= h.t).length;
    const rowsScore = Math.max(0, Math.min(12, Math.round((rowY(12) + 6 - f.y) / LH))) * 10;
    text(ctx, String(1450 + done * 450 + rowsScore).padStart(6, "0"), 2, 1, "#ffffff");
    text(ctx, "HI 8800", PW / 2 + 6, 1, "#ffd23f", 1, "center");
    for (let i = 0; i < 3; i++) ctx.drawImage(s.frog[0][0], PW - 10 - i * 9, 0, 7, 7);
}

export default scene({
  setup(r: Rng) {
    const s = build(r);
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 4.0, s));
    return s;
  },
  draw: render,
});
