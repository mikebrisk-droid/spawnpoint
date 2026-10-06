import { PH, PW, glow, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Attract loop: a hooded hero with a lantern crosses a torch-lit room, trades
// blows with a skeleton, cracks open a chest and takes the stairs down.
// Turn-based: positions are scripted per turn and tweened between turns.

const TS = 10;
const OX = 0;
const OY = -2;
const TURN = 0.34;

type P = [number, number];
// Hero / skeleton tile per turn (null = dead / gone).
const HERO: P[] = [
  [2, 6], [3, 6], [4, 6], [5, 6], [6, 6], [7, 6], [7, 5], [7, 5], [7, 5], [7, 5], [8, 5], [9, 5], [10, 5], [11, 5],
  [11, 4], [11, 4], [11, 5], [12, 5], [13, 5], [13, 6], [13, 6],
];
const SKEL: (P | null)[] = [
  [11, 3], [11, 3], [10, 3], [9, 3], [9, 4], [8, 4], [8, 5], [8, 5], [8, 5], null,
];
const ATTACKS: { turn: number; from: "h" | "s"; dmg: number }[] = [
  { turn: 7, from: "h", dmg: 4 },
  { turn: 8, from: "s", dmg: 3 },
  { turn: 9, from: "h", dmg: 6 },
];
const SKEL_DIES = 9;
const CHEST: P = [12, 4];
const CHEST_OPEN = 15;
const STAIRS: P = [13, 6];
const DESCEND = 20;
const LOOP = (HERO.length + 2) * TURN;

function build(r: Rng) {
  const W = 16;
  const H = 10;
  const floorAt = (x: number, y: number) => x >= 1 && x <= 14 && y >= 2 && y <= 7;
  const room = surface(PW, PH, (ctx) => {
    rect(ctx, 0, 0, PW, PH, "#0a0806");
    for (let ty = 0; ty < H; ty++)
      for (let tx = 0; tx < W; tx++) {
        const x = OX + tx * TS;
        const y = OY + ty * TS;
        if (floorAt(tx, ty)) {
          rect(ctx, x, y, TS, TS, "#2e241b");
          const off = (ty % 2) * 3;
          for (let k = -1; k < 2; k++) {
            const sx = x + k * 5 + off;
            const x0 = Math.max(x, sx + 1);
            const x1 = Math.min(x + TS, sx + 5);
            if (x1 <= x0) continue;
            const c = ["#5a4836", "#544332", "#604d3a"][(tx + ty + k + 3) % 3];
            rect(ctx, x0, y + 1, x1 - x0, 4, c);
            rect(ctx, x0, y + 6, x1 - x0, 3, c);
            rect(ctx, x0, y + 1, x1 - x0, 1, "#6e5c48");
            rect(ctx, x0, y + 6, x1 - x0, 1, "#6e5c48");
          }
          if (r() < 0.15) rect(ctx, x + 2 + Math.floor(r() * 6), y + 2 + Math.floor(r() * 6), 1, 1, "#241c15");
        } else if (floorAt(tx, ty + 1) && ty === 1) {
          // Brick wall face.
          rect(ctx, x, y, TS, TS, "#1e1712");
          for (let row = 0; row < 3; row++) {
            for (let b = -1; b < 2; b++) {
              const bx = x + b * 6 + (row % 2) * 3;
              const x0 = Math.max(x, bx);
              const x1 = Math.min(x + TS, bx + 5);
              if (x1 <= x0) continue;
              rect(ctx, x0, y + row * 3, x1 - x0, 2, ["#5c4b3c", "#665442", "#544537"][(b + row + tx + 3) % 3]);
            }
          }
          rect(ctx, x, y, TS, 1, "#7a6a5a");
          rect(ctx, x, y + 9, TS, 1, "#140f0b");
        } else {
          rect(ctx, x, y, TS, TS, "#2a221b");
          if (r() < 0.6) rect(ctx, x + Math.floor(r() * 8), y + Math.floor(r() * 8), 2, 2, "#342a21");
          if (floorAt(tx + 1, ty)) rect(ctx, x + TS - 1, y, 1, TS, "#4e4236");
          if (floorAt(tx - 1, ty)) rect(ctx, x, y, 1, TS, "#4e4236");
        }
      }
    // Stairs down.
    const sx = OX + STAIRS[0] * TS;
    const sy = OY + STAIRS[1] * TS;
    rect(ctx, sx, sy, TS, TS, "#0a0806");
    ["#6a5a4a", "#544537", "#3e3227", "#2a2119"].forEach((c, i) => rect(ctx, sx + 1 + i, sy + 7 - i * 2, 8 - i, 2, c));
    rect(ctx, sx, sy, TS, 1, "#7a6a5a");
    rect(ctx, sx, sy, 1, TS, "#7a6a5a");
  });
  const heroPal = { a: "#0a0806", b: "#6a5a4a", d: "#140f0b", e: "#ffd27a", j: "#8a7a68", g: "#ffd27a", h: "#ff9a3c" };
  const hero = sprite(
    ["..aaaa...", ".abjjba..", ".abddba..", ".adeeda..", "abjbbbbaa", "abjbbbbag", "abbbbbbah", ".abbbba..", ".aa..aa.."],
    heroPal,
  );
  const skel = sprite(
    ["..aaaa..", ".abbbba.", ".acbbca.", ".abbbba.", "..adda..", ".ab..ba.", "a.abba.a", "..a..a..", ".aa..aa."],
    { a: "#1a140e", b: "#e8e0d0", c: "#ff5d3d", d: "#9a9080" },
  );
  const chestC = sprite([".aaaaaa.", "abbbbbba", "acccccca", "abbddbba", "abbbbbba", ".aaaaaa."], {
    a: "#2a1a0e",
    b: "#8a5a2a",
    c: "#ffd27a",
    d: "#fff2c0",
  });
  const chestO = sprite([".aaaaaa.", "addddddA", "aeeeeeea", "abbddbba", "abbbbbba", ".aaaaaa."], {
    a: "#2a1a0e",
    b: "#8a5a2a",
    d: "#4a2e16",
    e: "#ffd27a",
    A: "#2a1a0e",
  });
  // Light mask: darkness with soft holes punched for the lantern and torches.
  const dark = surface(PW, PH);
  const holeL = surface(90, 90, (ctx) => {
    const g = ctx.createRadialGradient(45, 45, 4, 45, 45, 45);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.55, "rgba(0,0,0,0.75)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 90, 90);
  });
  const holeT = surface(56, 56, (ctx) => {
    const g = ctx.createRadialGradient(28, 28, 2, 28, 28, 28);
    g.addColorStop(0, "rgba(0,0,0,0.9)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 56, 56);
  });
  return { room, hero, skel, chestC, chestO, dark, holeL, holeT };
}
type State = ReturnType<typeof build>;

const TORCHES: P[] = [
  [4, 1],
  [10, 1],
];

function lerpPos(a: P, b: P, k: number) {
  const e = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
}

function paint(ctx: Ctx, t: number, s: State) {
  ctx.imageSmoothingEnabled = false;
  const lt = ((t % LOOP) + LOOP) % LOOP;
  const loopN = Math.floor(t / LOOP);
  const turn = Math.min(HERO.length - 1, Math.floor(lt / TURN));
  const k = (lt - turn * TURN) / 0.14;
  const fade = lt > (DESCEND + 0.5) * TURN ? Math.min(1, (lt - (DESCEND + 0.5) * TURN) / 0.4) : lt < 0.3 ? 1 - lt / 0.3 : 0;
  ctx.drawImage(s.room, 0, 0);

  const px = (x: number) => OX + x * TS;
  const py = (y: number) => OY + y * TS;

  // Torches.
  for (const [tx, ty] of TORCHES) {
    const x = px(tx) + 4;
    const y = py(ty) + 2;
    rect(ctx, x, y + 3, 2, 4, "#2a1c12");
    const f = Math.floor(t * 9 + tx) % 3;
    rect(ctx, x - (f === 1 ? 1 : 0), y - 1, 3, 3, "#ff6a1c");
    rect(ctx, x, y, 2, 2, "#ffd27a");
    rect(ctx, x + (f === 2 ? 1 : 0), y - 2, 1, 1, "#ff9a3c");
  }

  // Chest.
  const opened = turn >= CHEST_OPEN;
  ctx.drawImage(opened ? s.chestO : s.chestC, px(CHEST[0]) + 1, py(CHEST[1]) + 3);

  // Skeleton.
  const sk = turn < SKEL.length ? SKEL[turn] : null;
  const skPrev = turn > 0 && turn - 1 < SKEL.length ? SKEL[turn - 1] : sk;
  let sx = 0;
  let sy = 0;
  if (sk) {
    const p = lerpPos(skPrev || sk, sk, k);
    sx = px(p[0]) + 1;
    sy = py(p[1]);
  }
  const hp = lerpPos(HERO[Math.max(0, turn - 1)], HERO[turn], turn === 0 ? 1 : k);
  let hx = px(hp[0]);
  let hy = py(hp[1]);

  // Attack bumps.
  for (const a of ATTACKS) {
    if (turn !== a.turn) continue;
    const b = Math.sin(Math.min(1, k) * Math.PI) * 3;
    if (a.from === "h") hx += b;
    else sx -= b;
  }
  if (sk) {
    rect(ctx, sx + 1, sy + 9, 6, 1, "rgba(0,0,0,0.4)");
    const hit = ATTACKS.some((a) => a.turn === turn && a.from === "h" && k > 0.3 && k < 1.2);
    ctx.drawImage(s.skel, sx, sy + 1);
    if (hit) rect(ctx, sx, sy + 1, 8, 9, "rgba(255,255,255,0.55)");
    if (turn >= 2 && turn <= 3) text(ctx, "!", sx + 3, sy - 6, "#ff5d3d");
  }
  // Bones burst on death.
  if (turn === SKEL_DIES || turn === SKEL_DIES + 1) {
    const e = lt - SKEL_DIES * TURN;
    const [bx, by] = [px(8) + 5, py(5) + 5];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      rect(ctx, bx + Math.cos(ang) * e * 24, by + Math.sin(ang) * e * 18 + e * e * 30, 1, 1, i % 3 ? "#e8e0d0" : "#9a9080");
    }
  }
  // Hero.
  if (turn < DESCEND || k < 0.5) {
    rect(ctx, hx + 1, hy + 9, 7, 1, "rgba(0,0,0,0.4)");
    ctx.drawImage(s.hero, Math.round(hx), Math.round(hy));
  }
  // Damage numbers.
  for (const a of ATTACKS) {
    const age = lt - a.turn * TURN - 0.08;
    if (age < 0 || age > 0.6) continue;
    const tx = a.from === "h" ? px(8) + 4 : px(7) + 4;
    const ty = py(5) - 4 - age * 14;
    text(ctx, String(a.dmg), tx, ty, rgba(a.from === "h" ? "#ffffff" : "#ff5d3d", 1 - age / 0.6), 1, "center", "#0a0806");
  }

  // Lighting: darkness with holes for the lantern and torches.
  const d = s.dark.getContext("2d") as Ctx;
  d.globalCompositeOperation = "source-over";
  d.fillStyle = "rgba(10,8,6,0.8)";
  d.clearRect(0, 0, PW, PH);
  d.fillRect(0, 0, PW, PH);
  d.globalCompositeOperation = "destination-out";
  const lx = hx + 8;
  const ly = hy + 6;
  const flick = 1 + Math.sin(t * 7.3) * 0.04 + Math.sin(t * 17.1) * 0.03;
  const lr = 58 * flick;
  d.drawImage(s.holeL, lx - lr, ly - lr, lr * 2, lr * 2);
  for (const [tx, ty] of TORCHES) {
    const tr = 36 * (1 + Math.sin(t * 11 + tx) * 0.06);
    d.drawImage(s.holeT, px(tx) + 5 - tr, py(ty) + 3 - tr, tr * 2, tr * 2);
  }
  d.globalCompositeOperation = "source-over";
  ctx.drawImage(s.dark, 0, 0);
  // Warm glows.
  glow(ctx, lx, ly, 40 * flick, "#ffb050", 0.38);
  for (const [tx, ty] of TORCHES) glow(ctx, px(tx) + 5, py(ty) + 2, 18 + Math.sin(t * 9 + tx) * 2, "#ff8a2c", 0.45);
  // Chest sparkle.
  if (turn >= CHEST_OPEN && turn < CHEST_OPEN + 3) {
    const e = lt - CHEST_OPEN * TURN;
    glow(ctx, px(CHEST[0]) + 5, py(CHEST[1]) + 4, 14, "#ffd27a", 0.7 * Math.max(0, 1 - e));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + e * 3;
      rect(ctx, px(CHEST[0]) + 5 + Math.cos(ang) * (3 + e * 14), py(CHEST[1]) + 3 + Math.sin(ang) * (3 + e * 10) - e * 6, 1, 1, "#fff2c0");
    }
    text(ctx, "+25", px(CHEST[0]) + 5, py(CHEST[1]) - 4 - e * 8, "#ffd27a", 1, "center", "#0a0806");
  }

  // HUD.
  rect(ctx, 0, PH - 9, PW, 9, "#14100c");
  rect(ctx, 0, PH - 9, PW, 1, "#3a3028");
  text(ctx, "HP", 3, PH - 7, "#c8b8a0");
  const hpNow = turn >= 8 ? 15 : 18;
  rect(ctx, 13, PH - 7, 32, 5, "#2a1a14");
  rect(ctx, 14, PH - 6, Math.round((30 * hpNow) / 18), 3, "#d8402a");
  const gold = 40 + loopN * 25 + (turn >= CHEST_OPEN ? 25 : 0);
  rect(ctx, 52, PH - 6, 3, 3, "#ffd27a");
  text(ctx, String(gold % 1000), 57, PH - 7, "#ffd27a");
  text(ctx, "FLOOR " + (2 + (loopN % 8)), PW - 3, PH - 7, "#ff9a3c", 1, "right");

  if (fade > 0) {
    rect(ctx, 0, 0, PW, PH - 9, rgba("#0a0806", fade));
    if (lt > (DESCEND + 0.5) * TURN) text(ctx, "FLOOR " + (3 + (loopN % 8)), PW / 2, 38, rgba("#ff9a3c", fade), 2, "center");
  }
}

export default scene({
  setup(r) {
    const s = build(r);
    const scratch = surface(PW, PH);
    const sctx = scratch.getContext("2d") as Ctx;
    for (const tt of [0.4, 2.5, 5.3]) paint(sctx, tt, s);
    return s;
  },
  // Offset so t = 0 lands mid-room rather than on the floor-transition fade.
  draw: (ctx, t, s) => paint(ctx, t + 1.2, s),
});
