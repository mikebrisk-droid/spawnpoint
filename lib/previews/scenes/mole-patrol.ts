import { PH, PW, pad, rect, rgba, scene, sprite, surface, text, type Ctx, type Rng } from "../engine.ts";

// Seamless 6 s loop on the sunny lawn: moles in hard hats pop up, the mallet
// hops from hole to hole bonking them (BONK stars), skips the bombs and nails
// a golden mole. Same palette and characters as public/games/mole-patrol.

const LOOP = 6;
const DARK = "#0e1a08";
const DIRT = "#8a5a3c";
const GOLD = "#ffd23f";
const RED = "#ff6b6b";

const ROW_Y = [41, 60, 81];
const ROW_X = [[54, 80, 106], [48, 80, 112], [42, 80, 118]];
const RX = [11, 12, 13];
const RY = [3.5, 4, 4.5];
const HOLES = ROW_Y.flatMap((y, r) => ROW_X[r].map((x) => ({ x, y, rx: RX[r], ry: RY[r] })));

type Kind = "mole" | "gold" | "bomb";
// [hole, kind, pop time, bonk time (or -1 = skipped)]
const EVENTS: [number, Kind, number, number][] = [
  [4, "mole", 0.0, 0.55],
  [0, "bomb", 0.3, -1],
  [8, "mole", 0.45, 1.25],
  [2, "gold", 1.0, 1.9],
  [6, "mole", 1.4, 2.55],
  [1, "mole", 2.0, 3.15],
  [5, "bomb", 2.6, -1],
  [3, "mole", 2.9, 3.8],
  [7, "mole", 3.5, 4.45],
  [0, "mole", 4.0, 5.05],
  [4, "mole", 4.7, 5.65],
];
const BONKS = EVENTS.filter((e) => e[3] >= 0).map((e) => ({ hole: e[0], t: e[3], gold: e[1] === "gold" }));

const MOLE = [
  "....oooooooo....",
  "...oyyyyyyyyo...",
  "..oyywwyyyyyyo..",
  ".oyyyyyyyyyyyyo.",
  "oYYYYYYYYYYYYYYo",
  ".obbbbbbbbbbbbo.",
  ".obbbbbbbbbbbbo.",
  ".obbebbbbbbebbo.",
  ".obbebbbbbbebbo.",
  ".obbbbbmmbbbbbo.",
  ".obcbbmnnmbbcbo.",
  ".obbbbmnnmbbbbo.",
  ".oBbbbbttbbbbBo.",
  ".oBBbbbbbbbbBBo.",
  "opoBBBBBBBBBBopo",
  ".oo.oooooooo.oo.",
];
const DIZZY = [
  "....oooooooo....",
  "...oyyyyyyyyo...",
  "..oyywwyyyyyyo..",
  ".oyyyyyyyyyyyyo.",
  "oYYYYYYYYYYYYYYo",
  ".obbbbbbbbbbbbo.",
  ".obebebbbbebebo.",
  ".obbebbbbbbebbo.",
  ".obebebbbbebebo.",
  ".obbbbbmmbbbbbo.",
  ".obcbbmnnmbbcbo.",
  ".obbbbmmmmbbbbo.",
  ".oBbbbboobbbbBo.",
  ".oBBbbbbbbbbBBo.",
  "opoBBBBBBBBBBopo",
  ".oo.oooooooo.oo.",
];
const BOMB = [
  "...........ss...",
  "..........f.....",
  ".........f......",
  ".....oooooo.....",
  "...ooKKKKKKoo...",
  "..oKhhKKKKKKKo..",
  ".oKhKKKKKKKKKKo.",
  ".oKKwwKKKKwwKKo.",
  ".oKKwrKKKKwrKKo.",
  ".oKKKKKKKKKKKKo.",
  ".oKKKKrrrrKKKKo.",
  ".oKKKrKKKKrKKKo.",
  "..oKKKKKKKKKKo..",
  "...ooKKKKKKoo...",
  ".....oooooo.....",
  "................",
];
const MOLE_PAL = { o: "#3a2412", y: GOLD, Y: "#d9a514", w: "#fff7c8", b: "#7a4a2c", B: "#5a3420", e: "#1a0e06", m: "#d8a878", n: RED, t: "#ffffff", p: "#f4a0a0" };
const GOLD_PAL = { ...MOLE_PAL, o: "#6a4a08", y: "#ffffff", Y: "#d8e0e8", b: GOLD, B: "#e0a820", m: "#fff0a0", e: "#3a2412" };
const BOMB_PAL = { o: "#0a0a0e", K: "#24242c", h: "#6a6a7a", w: "#ffffff", r: RED, f: DIRT, s: GOLD };

type Img = ReturnType<typeof surface>;
let GLOW: Img | null = null;
function glow(ctx: Ctx, x: number, y: number, r: number, a: number) {
  if (!GLOW) {
    GLOW = surface(48, 48, (g) => {
      const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      gr.addColorStop(0, rgba(GOLD, 0.95));
      gr.addColorStop(0.4, rgba(GOLD, 0.35));
      gr.addColorStop(1, rgba(GOLD, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 48, 48);
    });
  }
  if (a <= 0.01) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(GLOW, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function ellipse(x: Ctx, cx: number, cy: number, rx: number, ry: number, c: string) {
  x.fillStyle = c;
  x.beginPath();
  x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  x.fill();
}

interface State {
  base: Img;
  mole: Img;
  dizzy: Img;
  gold: Img;
  goldDizzy: Img;
  bomb: Img;
  stars: { dx: number; dy: number; s: number; c: number }[];
  texts: Record<string, Img>;
}

export default scene({
  setup(r: Rng) {
    const base = surface(PW, PH, (x) => {
      const sky = x.createLinearGradient(0, 0, 0, 20);
      sky.addColorStop(0, "#5ac0f0");
      sky.addColorStop(1, "#bfeaff");
      x.fillStyle = sky;
      x.fillRect(0, 0, PW, 20);
      const sun = x.createRadialGradient(140, 6, 1, 140, 6, 22);
      sun.addColorStop(0, "rgba(255,250,200,1)");
      sun.addColorStop(0.3, "rgba(255,240,150,0.6)");
      sun.addColorStop(1, "rgba(255,240,150,0)");
      x.fillStyle = sun;
      x.fillRect(110, 0, 50, 20);
      ellipse(x, 140, 6, 4, 4, "#fff6c0");
      for (const [cx, cy] of [[22, 6], [70, 4], [104, 8]]) {
        x.fillStyle = "#ffffff";
        for (let i = 0; i < 3; i++) {
          x.beginPath();
          x.arc(cx + i * 4 - 4, cy + (i % 2), 3 + (i % 2), 0, Math.PI * 2);
          x.fill();
        }
      }
      x.fillStyle = "#4f8f2a";
      for (let tx = -4; tx < PW + 6; tx += 8) {
        x.beginPath();
        x.arc(tx + hash(tx, 1) * 3, 17 + hash(tx, 2) * 2, 5 + hash(tx, 3) * 2, 0, Math.PI * 2);
        x.fill();
      }
      // Lawn + mowing stripes.
      const lg = x.createLinearGradient(0, 19, 0, PH);
      lg.addColorStop(0, "#86cc3e");
      lg.addColorStop(1, "#5aa02a");
      x.fillStyle = lg;
      x.fillRect(0, 19, PW, PH - 19);
      for (let s = 0; s < 8; s++) {
        x.fillStyle = s % 2 ? "rgba(255,255,255,0.07)" : "rgba(0,40,0,0.06)";
        x.beginPath();
        const x0 = s * 20 - 10;
        x.moveTo(80 + (x0 - 80) * 0.55, 19);
        x.lineTo(80 + (x0 + 20 - 80) * 0.55, 19);
        x.lineTo(80 + (x0 + 20 - 80) * 1.5, PH);
        x.lineTo(80 + (x0 - 80) * 1.5, PH);
        x.closePath();
        x.fill();
      }
      // Picket fence.
      rect(x, 0, 20, PW, 1, "#f4f0e0");
      rect(x, 0, 23, PW, 1, "#f4f0e0");
      for (let fx = 1; fx < PW; fx += 5) {
        rect(x, fx, 19, 3, 7, "#f4f0e0");
        rect(x, fx + 2, 19, 1, 7, "#c8c0a8");
      }
      rect(x, 0, 26, PW, 1, "rgba(0,40,0,0.2)");
      // Flowers.
      for (let i = 0; i < 26; i++) {
        const fx = hash(i, 5) * PW;
        const fy = 30 + hash(i, 6) * (PH - 32);
        if (HOLES.some((h) => Math.abs(fx - h.x) < h.rx + 6 && Math.abs(fy - h.y) < 7)) continue;
        rect(x, fx, fy, 1, 1, [GOLD, "#ffffff", RED, "#ff9ad8"][i % 4]);
      }
      // Holes.
      for (const h of HOLES) {
        ellipse(x, h.x, h.y + 1, h.rx + 5, h.ry + 3, "rgba(20,40,10,0.25)");
        ellipse(x, h.x, h.y, h.rx + 4, h.ry + 2.5, "#6a4428");
        ellipse(x, h.x, h.y - 0.5, h.rx + 3.5, h.ry + 2, DIRT);
        ellipse(x, h.x - 1, h.y - 1, h.rx + 1, h.ry + 0.5, "#a8744c");
        ellipse(x, h.x, h.y, h.rx, h.ry, "#3a2412");
        ellipse(x, h.x, h.y + 0.5, h.rx - 1.5, Math.max(1, h.ry - 1), "#1e1208");
      }
      // HUD frames.
      rect(x, 2, 2, 46, 9, "rgba(14,26,8,0.6)");
      rect(x, 68, 1, 24, 11, "rgba(14,26,8,0.6)");
      rect(x, PW - 36, 2, 34, 9, "rgba(14,26,8,0.6)");
      text(x, "SCORE", 4, 4, "#d8f0c0");
    });
    const stars = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 + r() * 0.4;
      return { dx: Math.cos(a), dy: Math.sin(a) * 0.8 - 0.3, s: 7 + r() * 7, c: r() };
    });
    const texts: Record<string, Img> = {};
    for (const w of ["BONK!", "POW!", "WHAM!"]) {
      texts[w] = surface(w.length * 4 + 2, 7, (x) => {
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) text(x, w, 1 + dx, 1 + dy, DARK);
        text(x, w, 1, 1, "#ffffff");
      });
    }
    const state: State = {
      base,
      mole: sprite(MOLE, MOLE_PAL),
      dizzy: sprite(DIZZY, MOLE_PAL),
      gold: sprite(MOLE, GOLD_PAL),
      goldDizzy: sprite(DIZZY, GOLD_PAL),
      bomb: sprite(BOMB, BOMB_PAL),
      stars,
      texts,
    };
    const warm = surface(PW, PH);
    for (const wt of [0.6, 1.98, 3.4]) paint(warm.getContext("2d") as Ctx, wt, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

function malletAt(t: number): { x: number; y: number; down: number } {
  // Ease from the previous bonk hole to the next, striking at each bonk time.
  let prev = BONKS[BONKS.length - 1];
  let prevT = prev.t - LOOP;
  let next = BONKS[0];
  for (let i = 0; i < BONKS.length; i++) {
    if (BONKS[i].t > t) {
      next = BONKS[i];
      prev = i ? BONKS[i - 1] : BONKS[BONKS.length - 1];
      prevT = i ? BONKS[i - 1].t : BONKS[BONKS.length - 1].t - LOOP;
      break;
    }
    if (i === BONKS.length - 1) {
      prev = BONKS[i];
      prevT = BONKS[i].t;
      next = BONKS[0];
    }
  }
  const nextT = next.t > prevT ? next.t : next.t + LOOP;
  const since = t - prevT;
  const travel = Math.max(0, Math.min(1, (since - 0.12) / Math.max(0.05, nextT - prevT - 0.2)));
  const e = travel * travel * (3 - 2 * travel);
  const a = HOLES[prev.hole];
  const b = HOLES[next.hole];
  const down = since < 0.12 ? 1 : 0;
  return { x: a.x + (b.x - a.x) * e, y: a.y - 11 + (b.y - a.y) * e, down };
}

function paint(ctx: Ctx, time: number, s: State) {
  const t = ((time % LOOP) + LOOP) % LOOP;
  ctx.drawImage(s.base, 0, 0);

  // Moles / bombs.
  let score = 1180;
  let combo = 7;
  for (const [hole, kind, pop, bonk] of EVENTS) {
    if (bonk >= 0 && t >= bonk) {
      score += kind === "gold" ? 60 : 30;
      combo++;
    }
    const h = HOLES[hole];
    const end = bonk >= 0 ? bonk + 0.42 : pop + 1.5;
    if (t < pop || t > end) continue;
    let p = Math.min(1, (t - pop) / 0.1);
    if (bonk >= 0 && t > bonk + 0.3) p = 1 - (t - bonk - 0.3) / 0.12;
    if (bonk < 0 && t > end - 0.12) p = (end - t) / 0.12;
    p = Math.max(0, Math.min(1, p));
    const hit = bonk >= 0 && t >= bonk;
    const img = kind === "bomb" ? s.bomb : kind === "gold" ? (hit ? s.goldDizzy : s.gold) : hit ? s.dizzy : s.mole;
    const top = Math.round(h.y + 2 - 16 * p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(h.x - 16, h.y - 26, 32, 28);
    ctx.clip();
    if (kind === "gold" && !hit) glow(ctx, h.x, top + 8, 16, 0.75);
    if (hit && t - bonk < 0.06) ctx.drawImage(img, h.x - 9, top + 3, 18, 13);
    else ctx.drawImage(img, h.x - 8, top);
    if (kind === "bomb") {
      const fl = Math.floor(t * 18) % 2;
      rect(ctx, h.x + 3 + fl, top, 1, 1, fl ? "#ffffff" : GOLD);
      glow(ctx, h.x + 3, top + 1, 4, 0.8);
    }
    ctx.restore();
    if (hit && t - bonk < 0.36) {
      for (let k = 0; k < 2; k++) {
        const a = t * 9 + k * Math.PI;
        rect(ctx, Math.round(h.x + Math.cos(a) * 8), Math.round(top - 1 + Math.sin(a) * 2), 2, 1, k ? "#ffffff" : GOLD);
      }
    }
  }

  // BONK stars + text.
  for (const b of BONKS) {
    const k = t - b.t;
    if (k < 0 || k > 0.45) continue;
    const h = HOLES[b.hole];
    const cx = h.x;
    const cy = h.y - 11;
    glow(ctx, cx, cy, b.gold ? 22 : 14, (1 - k / 0.45) * (b.gold ? 1 : 0.7));
    const e = 1 - (1 - Math.min(1, k / 0.45)) ** 2;
    for (const st of s.stars) {
      const d = st.s * e;
      const x = Math.round(cx + st.dx * d);
      const y = Math.round(cy + st.dy * d + k * k * 10);
      const col = st.c < 0.5 ? GOLD : "#ffffff";
      rect(ctx, x - 1, y, 3, 1, col);
      rect(ctx, x, y - 1, 1, 3, col);
    }
    const word = ["BONK!", "POW!", "WHAM!"][b.hole % 3];
    const img = s.texts[word];
    ctx.globalAlpha = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.15;
    ctx.drawImage(img, Math.round(cx - img.width / 2), Math.round(cy - 13 - k * 8));
    ctx.globalAlpha = 1;
  }

  // Mallet.
  const m = malletAt(t);
  const ang = m.down ? -0.05 : 0.85;
  ctx.save();
  ctx.translate(m.x + 13, m.y + 2);
  ctx.rotate(ang);
  rect(ctx, -10, -1, 13, 2, "#3a2412");
  rect(ctx, -10, -1, 13, 1, "#c08a5c");
  rect(ctx, -17, -6, 8, 12, "#3a1a14");
  rect(ctx, -16, -5, 6, 10, RED);
  rect(ctx, -16, -5, 2, 10, "#ffa0a0");
  rect(ctx, -16, -4, 6, 1, "#e8e8f0");
  rect(ctx, -16, 3, 6, 1, "#e8e8f0");
  ctx.restore();

  // HUD.
  text(ctx, pad(score, 4), 46, 4, GOLD, 1, "right");
  const sec = 42 - Math.floor(t);
  text(ctx, String(sec), 80, 3, "#fffdf0", 2, "center", DARK);
  text(ctx, "x" + (combo >= 10 ? 3 : 2), PW - 4, 4, GOLD, 1, "right");
  text(ctx, "COMBO", PW - 34, 4, "#d8f0c0");
  // Time bar.
  rect(ctx, 56, 13, 48, 1, "rgba(14,26,8,0.5)");
  rect(ctx, 56, 13, Math.round(48 * (sec / 60)), 1, GOLD);
}
