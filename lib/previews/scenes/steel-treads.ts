import { PH, PW, pad, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract mode: a small Steel Treads skirmish is simulated in setup (olive
// player tank defending the bunker, tan enemy tanks rolling in from the top,
// shells chewing through brick) and recorded at 30 fps. draw() replays it.
// Brick damage is replayed incrementally into a cached wall layer.

const FPS = 30;
const NF = 600; // 20 s
const CELL = 4;
const COLS = PW / CELL; // 40
const ROWS = Math.floor(PH / CELL); // 22
const MAXT = 4;
const MAXS = 6;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const BASE = { x: 72, y: 72 };
const SPAWNS = [
  [0, 0],
  [72, 0],
  [144, 0],
];

const C = {
  ink: "#1a1608",
  dark: "#3d3618",
  olive: "#6e7f3a",
  oliveL: "#8fa04a",
  oliveD: "#4a5628",
  tan: "#c8a45a",
  tanL: "#e0c47a",
  tanD: "#9a7c3a",
  orange: "#ff6b3d",
  cream: "#e8e2c8",
  yellow: "#ffd25a",
  brick: "#b0553a",
  brickL: "#d8774a",
  mortar: "#5a2e1e",
  steel: "#9a9884",
  steelL: "#d6d2bc",
  steelD: "#5a5848",
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

interface Skin {
  base: string;
  hi: string;
  lo: string;
  tur: string;
}

function makeTank(c: Skin, heavy: boolean, frame: number) {
  return surface(16, 16, (ctx) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => rect(ctx, x, y, w, h, col);
    R(0, 1, 4, 15, C.ink);
    R(12, 1, 4, 15, C.ink);
    R(1, 2, 2, 13, C.dark);
    R(13, 2, 2, 13, C.dark);
    for (let y = 2 + frame; y < 15; y += 2) {
      R(1, y, 2, 1, "#6e6a50");
      R(13, y, 2, 1, "#6e6a50");
    }
    R(3, 3, 10, 12, C.ink);
    R(4, 4, 8, 10, c.base);
    R(4, 4, 8, 1, c.hi);
    R(4, 4, 1, 10, c.hi);
    R(11, 5, 1, 9, c.lo);
    R(5, 13, 6, 1, c.lo);
    const tw = heavy ? 8 : 6;
    const tx = 8 - tw / 2;
    R(tx - 1, 5, tw + 2, tw + 1, C.ink);
    R(tx, 6, tw, tw - 1, c.tur);
    R(tx, 6, tw, 1, c.hi);
    const bw = heavy ? 3 : 2;
    R(8 - Math.ceil(bw / 2) - 1, 0, bw + 2, 8, C.ink);
    R(8 - Math.ceil(bw / 2), 1, bw, 7, c.tur);
  });
}

interface Tank {
  team: number;
  heavy: boolean;
  x: number;
  y: number;
  dir: number;
  hp: number;
  spawn: number;
  anim: number;
  dist: number;
  cool: number;
  turnT: number;
  fireT: number;
  flash: number;
  dead: boolean;
}
interface Shell {
  x: number;
  y: number;
  dir: number;
  team: number;
  owner: Tank;
  dead?: boolean;
}
interface Ev {
  f: number;
  x: number;
  y: number;
  big: boolean;
}

function buildMap(cells: Uint8Array) {
  const set = (tx: number, ty: number, v: number) => {
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const cx = tx * 2 + i;
        const cy = ty * 2 + j;
        if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) cells[cy * COLS + cx] = v;
      }
  };
  // symmetric brick blocks + a little steel (tile = 8px)
  const blocks = [
    [3, 3, 2, 4, 1],
    [7, 2, 3, 1, 1],
    [6, 5, 1, 3, 1],
    [3, 8, 4, 1, 1],
    [8, 7, 1, 1, 2],
  ];
  for (const [tx, ty, w, h, v] of blocks) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        set(tx + x, ty + y, v);
        set(19 - (tx + x), ty + y, v);
      }
  }
  set(9, 5, 2);
  set(10, 5, 2);
  // bunker fortification
  for (let i = -1; i < 3; i++) set(9 + i, 8, 1);
  set(8, 9, 1);
  set(8, 10, 1);
  set(11, 9, 1);
  set(11, 10, 1);
}

function simulate(r: Rng) {
  const cells = new Uint8Array(COLS * ROWS);
  buildMap(cells);
  const initial = cells.slice();
  const tanks: Tank[] = [];
  const shells: Shell[] = [];
  const booms: Ev[] = [];
  const bites: { f: number; cells: number[] }[] = [];
  const rec = {
    tk: new Int16Array(NF * MAXT * 5),
    sh: new Int16Array(NF * MAXS * 3),
    shN: new Uint8Array(NF),
    score: new Int32Array(NF),
  };
  const track: number[] = [];
  const player: Tank = { team: 0, heavy: false, x: 48, y: 72, dir: 0, hp: 1, spawn: 0, anim: 0, dist: 0, cool: 0, turnT: 0, fireT: 0, flash: 0, dead: false };
  tanks.push(player);
  let spawnT = 0.5;
  let spawnI = 0;
  let score = 3400;
  let aiT = 0;
  let aiD = 0;
  const WARM = 45;
  const dt = 1 / FPS;

  const blocked = (self: Tank, nx: number, ny: number) => {
    if (nx < 0 || ny < 0 || nx > PW - 16 || ny > ROWS * CELL - 16) return true;
    for (let cy = Math.floor(ny / CELL); cy <= Math.floor((ny + 15.99) / CELL); cy++)
      for (let cx = Math.floor(nx / CELL); cx <= Math.floor((nx + 15.99) / CELL); cx++) if (cells[cy * COLS + cx]) return true;
    if (nx < BASE.x + 16 && nx + 16 > BASE.x && ny < BASE.y + 16 && ny + 16 > BASE.y) return true;
    for (const o of tanks) {
      if (o === self || o.dead) continue;
      if (nx < o.x + 16 && nx + 16 > o.x && ny < o.y + 16 && ny + 16 > o.y) {
        if (self.x < o.x + 16 && self.x + 16 > o.x && self.y < o.y + 16 && self.y + 16 > o.y) continue;
        return true;
      }
    }
    return false;
  };
  const move = (t: Tank, d: number) => {
    let m = 0;
    for (let s = d; s > 0; s -= 1) {
      const st = Math.min(1, s);
      const nx = t.x + DX[t.dir] * st;
      const ny = t.y + DY[t.dir] * st;
      if (blocked(t, nx, ny)) break;
      t.x = nx;
      t.y = ny;
      m += st;
    }
    t.dist += m;
    if (t.dist > 3) {
      t.dist -= 3;
      t.anim ^= 1;
      track.push(Math.round(t.x), Math.round(t.y), t.dir);
    }
    return m;
  };
  const turn = (t: Tank, d: number) => {
    if (t.dir === d) return;
    if ((t.dir + d) % 2 === 1) {
      if (d % 2 === 0) {
        const sx = Math.round(t.x / 8) * 8;
        if (!blocked(t, sx, t.y)) t.x = sx;
      } else {
        const sy = Math.round(t.y / 8) * 8;
        if (!blocked(t, t.x, sy)) t.y = sy;
      }
    }
    t.dir = d;
  };
  const fire = (t: Tank) => {
    if (t.cool > 0 || shells.some((s) => s.owner === t)) return;
    shells.push({ x: t.x + 8 + DX[t.dir] * 9, y: t.y + 8 + DY[t.dir] * 9, dir: t.dir, team: t.team, owner: t });
    t.cool = t.team === 0 ? 0.3 : 0.7;
  };

  for (let f = 0; f < WARM + NF; f++) {
    const fr = f - WARM;
    // spawns
    spawnT -= dt;
    const enemies = tanks.filter((t) => t.team === 1 && !t.dead).length;
    if (spawnT <= 0 && enemies < 4) {
      const sp = SPAWNS[spawnI++ % 3];
      const probe: Tank = { team: 1, heavy: r() < 0.3, x: sp[0], y: sp[1], dir: 2, hp: 1, spawn: 0.8, anim: 0, dist: 0, cool: 0.5, turnT: 1 + r() * 2, fireT: 1 + r(), flash: 0, dead: false };
      probe.hp = probe.heavy ? 2 : 1;
      if (!blocked(probe, sp[0], sp[1])) {
        tanks.push(probe);
        spawnT = 1.4;
      } else spawnT = 0.4;
    }
    // tanks
    for (const t of tanks) {
      if (t.dead) continue;
      if (t.cool > 0) t.cool -= dt;
      if (t.flash > 0) t.flash -= dt;
      if (t.spawn > 0) {
        t.spawn -= dt;
        continue;
      }
      if (t.team === 0) {
        let best: Tank | null = null;
        let bd = 1e9;
        for (const e of tanks) {
          if (e.team !== 1 || e.dead || e.spawn > 0) continue;
          const d = Math.abs(e.x - t.x) + Math.abs(e.y - t.y);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        aiT -= dt;
        let go = true;
        if (best) {
          const dx = best.x - t.x;
          const dy = best.y - t.y;
          const al = Math.abs(dx) < 7 ? (dy < 0 ? 0 : 2) : Math.abs(dy) < 7 ? (dx < 0 ? 3 : 1) : -1;
          if (al >= 0) {
            turn(t, al);
            fire(t);
            go = false;
          } else if (aiT <= 0) {
            aiT = 0.5 + r() * 0.9;
            aiD = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 3 : 1) : dy < 0 ? 0 : 2;
            if (r() < 0.25) aiD = Math.floor(r() * 4);
          }
        }
        if (go) {
          turn(t, aiD);
          if (move(t, 34 * dt) < 0.2) {
            aiT = 0;
            fire(t);
          }
        }
      } else {
        t.turnT -= dt;
        t.fireT -= dt;
        const aligned = Math.abs(player.x - t.x) < 5 ? (player.y < t.y ? 0 : 2) : Math.abs(player.y - t.y) < 5 ? (player.x < t.x ? 3 : 1) : -1;
        if (aligned >= 0 && r() < 0.05) turn(t, aligned);
        if (t.fireT <= 0) {
          t.fireT = 0.6 + r() * 1.0;
          if (aligned === t.dir || r() < 0.55) fire(t);
        }
        if (t.turnT <= 0) {
          t.turnT = 1 + r() * 2.2;
          const w = [0.5, 1, 2, 1];
          w[(t.dir + 2) % 4] *= 0.4;
          let x = r() * (w[0] + w[1] + w[2] + w[3]);
          let d = 0;
          while (d < 3 && x > w[d]) x -= w[d++];
          turn(t, d);
        }
        if (move(t, (t.heavy ? 18 : 24) * dt) < 0.2) t.turnT = Math.min(t.turnT, 0.15);
      }
    }
    // shells
    for (const s of shells) {
      if (s.dead) continue;
      for (let k = 0; k < 3 && !s.dead; k++) {
        s.x += DX[s.dir] * 2;
        s.y += DY[s.dir] * 2;
        if (s.x < 0 || s.y < 0 || s.x >= PW || s.y >= ROWS * CELL) {
          s.dead = true;
          if (fr >= 0) booms.push({ f: fr, x: s.x, y: s.y, big: false });
          break;
        }
        const cx = Math.floor(s.x / CELL);
        const cy = Math.floor(s.y / CELL);
        if (cells[cy * COLS + cx]) {
          s.dead = true;
          const bite: number[] = [];
          const horiz = s.dir % 2 === 1;
          for (let dep = 0; dep < 2; dep++)
            for (let w = -2; w < 2; w++) {
              const x = horiz ? cx + DX[s.dir] * dep : cx + w;
              const y = horiz ? cy + w : cy + DY[s.dir] * dep;
              if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
              if (cells[y * COLS + x] === 1) {
                cells[y * COLS + x] = 0;
                bite.push(y * COLS + x);
              }
            }
          if (fr >= 0) {
            booms.push({ f: fr, x: s.x - DX[s.dir] * 2, y: s.y - DY[s.dir] * 2, big: false });
            if (bite.length) bites.push({ f: fr, cells: bite });
          }
          break;
        }
        if (s.x > BASE.x && s.x < BASE.x + 16 && s.y > BASE.y && s.y < BASE.y + 16) {
          s.dead = true;
          if (fr >= 0) booms.push({ f: fr, x: s.x, y: s.y, big: false });
          break;
        }
        for (const t of tanks) {
          if (t.dead || t.spawn > 0 || t.team === s.team) continue;
          if (s.x > t.x && s.x < t.x + 16 && s.y > t.y && s.y < t.y + 16) {
            s.dead = true;
            if (t.team === 1) {
              t.hp--;
              t.flash = 0.1;
              if (t.hp <= 0) {
                t.dead = true;
                score += t.heavy ? 400 : 100;
                if (fr >= 0) booms.push({ f: fr, x: t.x + 8, y: t.y + 8, big: true });
              } else if (fr >= 0) booms.push({ f: fr, x: s.x, y: s.y, big: false });
            } else if (fr >= 0) booms.push({ f: fr, x: s.x, y: s.y, big: false });
            break;
          }
        }
      }
    }
    for (let i = shells.length - 1; i >= 0; i--) if (shells[i].dead) shells.splice(i, 1);
    for (let i = tanks.length - 1; i >= 0; i--) if (tanks[i].dead) tanks.splice(i, 1);

    if (fr < 0) continue;
    for (let i = 0; i < Math.min(MAXT, tanks.length); i++) {
      const t = tanks[i];
      const o = (fr * MAXT + i) * 5;
      rec.tk[o] = Math.round(t.x);
      rec.tk[o + 1] = Math.round(t.y);
      rec.tk[o + 2] = t.dir;
      rec.tk[o + 3] = t.team === 0 ? 1 : t.heavy ? 3 : 2;
      rec.tk[o + 4] = t.anim + (t.spawn > 0 ? 2 : 0) + (t.flash > 0 ? 4 : 0);
    }
    rec.shN[fr] = Math.min(MAXS, shells.length);
    for (let i = 0; i < rec.shN[fr]; i++) {
      const o = (fr * MAXS + i) * 3;
      rec.sh[o] = Math.round(shells[i].x);
      rec.sh[o + 1] = Math.round(shells[i].y);
      rec.sh[o + 2] = shells[i].dir + shells[i].team * 4;
    }
    rec.score[fr] = score;
  }
  return { ...rec, booms, bites, initial, track };
}

function build(r: Rng) {
  const sim = simulate(r);
  const ground = surface(PW, PH, (ctx) => {
    const pal = ["#766234", "#846f3c", "#927c46", "#a08a54"];
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const rip = Math.sin((x + Math.sin(y * 0.07) * 14) * 0.13 + y * 0.06) * 0.5 + 0.5;
        const n = Math.sin(x * 0.045 + 1.3) * Math.cos(y * 0.07 + 0.4) * 0.5 + 0.5;
        const v = n * 0.6 + rip * 0.3 + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.16;
        ctx.fillStyle = pal[v < 0.38 ? 0 : v < 0.52 ? 1 : v < 0.68 ? 2 : 3];
        ctx.fillRect(x, y, 1, 1);
      }
    // tread marks from the whole skirmish
    ctx.fillStyle = "rgba(61,54,24,0.22)";
    const tr = sim.track;
    for (let i = 0; i < tr.length; i += 3) {
      const x = tr[i];
      const y = tr[i + 1];
      if (tr[i + 2] % 2 === 0) {
        ctx.fillRect(x + 1, y + 7, 2, 2);
        ctx.fillRect(x + 13, y + 7, 2, 2);
      } else {
        ctx.fillRect(x + 7, y + 1, 2, 2);
        ctx.fillRect(x + 7, y + 13, 2, 2);
      }
    }
  });
  const walls = surface(PW, PH, (ctx) => {
    for (let cy = 0; cy < ROWS; cy++)
      for (let cx = 0; cx < COLS; cx++) {
        const v = sim.initial[cy * COLS + cx];
        if (!v) continue;
        const x = cx * CELL;
        const y = cy * CELL;
        if (v === 1) {
          const rightHalf = (x + (cy % 2) * 4) % 8 === 4;
          rect(ctx, x, y, 4, 4, C.mortar);
          rect(ctx, x, y, rightHalf ? 3 : 4, 3, C.brick);
          rect(ctx, x, y, rightHalf ? 3 : 4, 1, C.brickL);
        } else {
          rect(ctx, x, y, 4, 4, C.steelD);
          rect(ctx, x, y, 3, 3, C.steel);
          rect(ctx, x, y, 3, 1, C.steelL);
          rect(ctx, x, y, 1, 3, C.steelL);
        }
      }
  });
  const skins: Record<string, Skin> = {
    player: { base: C.olive, hi: C.oliveL, lo: C.oliveD, tur: "#7d9040" },
    grunt: { base: C.tan, hi: C.tanL, lo: C.tanD, tur: "#b8944c" },
    heavy: { base: "#a08850", hi: "#c8b078", lo: "#5c4a26", tur: "#8a7444" },
    white: { base: "#ffffff", hi: "#ffffff", lo: "#ffffff", tur: "#ffffff" },
  };
  const glow = (color: string, rr: number, a: number) =>
    surface(rr * 2, rr * 2, (ctx) => {
      const g = ctx.createRadialGradient(rr, rr, 0, rr, rr, rr);
      g.addColorStop(0, rgba(color, a));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, rr * 2, rr * 2);
    });
  return {
    ...sim,
    ground,
    walls,
    wallCache: surface(PW, PH),
    cacheF: -1,
    cacheBite: 0,
    tanks: [
      [makeTank(skins.player, false, 0), makeTank(skins.player, false, 1)],
      [makeTank(skins.grunt, false, 0), makeTank(skins.grunt, false, 1)],
      [makeTank(skins.heavy, true, 0), makeTank(skins.heavy, true, 1)],
    ],
    white: makeTank(skins.white, false, 0),
    base: surface(16, 16, (ctx) => {
      rect(ctx, 0, 4, 16, 12, C.ink);
      for (let i = 0; i < 4; i++) {
        rect(ctx, 1 + i * 4, 5, 3, 3, i % 2 ? C.tanL : C.tan);
        rect(ctx, 1 + i * 4, 12, 3, 3, i % 2 ? C.tan : C.tanL);
      }
      rect(ctx, 1, 8, 3, 4, C.tan);
      rect(ctx, 12, 8, 3, 4, C.tanL);
      rect(ctx, 4, 8, 8, 4, C.dark);
      rect(ctx, 5, 9, 6, 2, C.olive);
      rect(ctx, 7, 0, 1, 9, C.cream);
      rect(ctx, 8, 0, 4, 3, C.orange);
    }),
    gOrange: glow(C.orange, 14, 0.7),
    gYellow: glow(C.yellow, 6, 0.6),
    gWhite: glow("#ffffff", 8, 0.9),
  };
}

type State = ReturnType<typeof build>;

function syncWalls(s: State, f: number): void {
  const ctx = s.wallCache.getContext("2d") as Ctx;
  if (f < s.cacheF || s.cacheF < 0) {
    ctx.clearRect(0, 0, PW, PH);
    ctx.drawImage(s.walls, 0, 0);
    s.cacheBite = 0;
  }
  while (s.cacheBite < s.bites.length && s.bites[s.cacheBite].f <= f) {
    for (const c of s.bites[s.cacheBite].cells) ctx.clearRect((c % COLS) * CELL, Math.floor(c / COLS) * CELL, CELL, CELL);
    s.cacheBite++;
  }
  s.cacheF = f;
}

function paint(ctx: Ctx, t: number, s: State): void {
  const f = ((Math.floor(t * FPS) % NF) + NF) % NF;
  ctx.drawImage(s.ground, 0, 0);
  syncWalls(s, f);
  ctx.globalAlpha = 0.3;
  ctx.drawImage(s.wallCache, 2, 2);
  ctx.globalAlpha = 1;
  ctx.drawImage(s.wallCache, 0, 0);
  ctx.drawImage(s.base, BASE.x, BASE.y);

  for (let i = 0; i < MAXT; i++) {
    const o = (f * MAXT + i) * 5;
    const kind = s.tk[o + 3];
    if (!kind) continue;
    const x = s.tk[o];
    const y = s.tk[o + 1];
    const fl = s.tk[o + 4];
    if (fl & 2) {
      const k = Math.floor(t * 16) % 4;
      const r = [3, 5, 7, 5][k];
      rect(ctx, x + 8 - r, y + 7, r * 2, 2, k % 2 ? C.cream : C.yellow);
      rect(ctx, x + 7, y + 8 - r, 2, r * 2, k % 2 ? C.cream : C.yellow);
      continue;
    }
    rect(ctx, x + 2, y + 3, 15, 14, "rgba(26,22,8,0.35)");
    const img = fl & 4 ? s.white : s.tanks[kind - 1][fl & 1];
    ctx.save();
    ctx.translate(x + 8, y + 8);
    ctx.rotate((s.tk[o + 2] * Math.PI) / 2);
    ctx.drawImage(img, -8, -8);
    ctx.restore();
  }

  // shells + tracers
  const sn = s.shN[f];
  for (let i = 0; i < sn; i++) {
    const o = (f * MAXS + i) * 3;
    const x = s.sh[o];
    const y = s.sh[o + 1];
    const dir = s.sh[o + 2] % 4;
    const mine = s.sh[o + 2] < 4;
    for (let k = 1; k < 6; k++) {
      ctx.globalAlpha = 1 - k / 6;
      rect(ctx, x - DX[dir] * k * 2, y - DY[dir] * k * 2, 1, 1, mine ? C.yellow : C.orange);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gYellow, x - 6, y - 6, 12, 12);
    ctx.globalCompositeOperation = "source-over";
    rect(ctx, x - 2, y - 2, 4, 4, C.ink);
    rect(ctx, x - 1, y - 1, 2, 2, mine ? C.cream : C.orange);
  }

  // explosions
  for (const b of s.booms) {
    const age = ((f - b.f + NF) % NF) / FPS;
    const life = b.big ? 0.6 : 0.2;
    if (age >= life) continue;
    const k = age / life;
    if (b.big) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - k;
      const r = 8 + k * 12;
      ctx.drawImage(s.gOrange, b.x - r * 1.4, b.y - r * 1.4, r * 2.8, r * 2.8);
      if (age < 0.1) ctx.drawImage(s.gWhite, b.x - 9, b.y - 9, 18, 18);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      for (let i = 0; i < 10; i++) {
        const a = i * 2.39996 + b.f;
        const d = (6 + (i % 4) * 4) * Math.min(1, age * 5);
        const col = k < 0.3 ? "#ffffff" : k < 0.55 ? C.yellow : k < 0.8 ? C.orange : "#6a6048";
        rect(ctx, b.x + Math.cos(a) * d - 1, b.y + Math.sin(a) * d - 1 - age * 10 * (i % 2), 2, 2, col);
      }
    } else {
      const pr = Math.max(1, Math.round(4 * (0.5 + k)));
      ctx.globalAlpha = 1 - k;
      rect(ctx, b.x - pr, b.y - 1, pr * 2, 2, k < 0.4 ? C.yellow : C.cream);
      rect(ctx, b.x - 1, b.y - pr, 2, pr * 2, k < 0.4 ? C.yellow : C.cream);
      ctx.globalAlpha = 1;
    }
  }

  // HUD
  rect(ctx, PW - 58, PH - 9, 58, 9, rgba(C.ink, 0.75));
  text(ctx, pad(s.score[f], 6), PW - 55, PH - 7, C.cream, 1, "left");
  for (let i = 0; i < 3; i++) {
    rect(ctx, PW - 28 + i * 8, PH - 6, 5, 4, C.olive);
    rect(ctx, PW - 26 + i * 8, PH - 8, 1, 2, C.olive);
  }
}

export default scene({
  setup(r) {
    const s = build(r);
    paint(surface(PW, PH).getContext("2d") as Ctx, 0, s);
    return s;
  },
  draw: paint,
});
