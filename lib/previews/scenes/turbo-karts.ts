import { PH, PW, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// A sunny S-bend of the kart circuit: four karts dice through it lap after
// lap, item boxes bob and pop when someone drives through, the boost pad
// flings karts forward. Rainbow curbs, mowed grass, round trees.

const NAVY = "#0b1a2a";
const YEL = "#ffd400";
const RED = "#ff4f4f";
const BLUE = "#4f8bff";
const GRASS_L = "#5ac85a";
const WHITE = "#e8e8e8";
const RH = 12;
const X_START = -30;
const X_END = PW + 30;

type Img = ReturnType<typeof surface>;

const curveY = (x: number) => 47 + 17 * Math.sin(((x + 10) / 170) * Math.PI * 2);

// Arc-length table of the centre line.
const PTS: { x: number; y: number; s: number; a: number }[] = [];
(() => {
  let s = 0;
  let px = X_START;
  let py = curveY(X_START);
  for (let x = X_START; x <= X_END; x += 0.5) {
    const y = curveY(x);
    s += Math.hypot(x - px, y - py);
    PTS.push({ x, y, s, a: Math.atan2(curveY(x + 0.5) - y, 0.5) });
    px = x;
    py = y;
  }
})();
const LEN = PTS[PTS.length - 1].s;

function atS(s: number) {
  const u = ((s % LEN) + LEN) % LEN;
  let lo = 0;
  let hi = PTS.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (PTS[m].s < u) lo = m;
    else hi = m;
  }
  return PTS[hi];
}

function kart(body: string, dark: string, light: string): Img {
  return surface(14, 10, (c) => {
    rect(c, 1, 0, 4, 2, NAVY);
    rect(c, 1, 8, 4, 2, NAVY);
    rect(c, 9, 0, 3, 2, NAVY);
    rect(c, 9, 8, 3, 2, NAVY);
    rect(c, 0, 2, 2, 6, "#3a4458");
    rect(c, 2, 2, 10, 6, body);
    rect(c, 12, 3, 2, 4, body);
    rect(c, 2, 2, 10, 1, light);
    rect(c, 2, 7, 10, 1, dark);
    rect(c, 13, 3, 1, 4, dark);
    rect(c, 5, 3, 4, 4, "#ffffff");
    rect(c, 8, 4, 1, 2, NAVY);
    rect(c, 9, 4, 2, 2, "#2a3446");
  });
}

function rotations(src: Img, n: number): Img[] {
  return Array.from({ length: n }, (_, i) =>
    surface(18, 18, (c) => {
      c.imageSmoothingEnabled = true;
      c.translate(9, 9);
      c.rotate((i / n) * Math.PI * 2);
      c.drawImage(src, -7, -5);
    }),
  );
}

function box(col: string): Img {
  return surface(9, 9, (c) => {
    rect(c, 0, 1, 9, 7, NAVY);
    rect(c, 1, 0, 7, 9, NAVY);
    rect(c, 1, 1, 7, 7, col);
    rect(c, 1, 1, 7, 2, "rgba(255,255,255,0.5)");
    rect(c, 3, 2, 3, 1, "#ffffff");
    rect(c, 5, 3, 1, 1, "#ffffff");
    rect(c, 4, 4, 1, 1, "#ffffff");
    rect(c, 4, 6, 1, 1, "#ffffff");
  });
}

function tree(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.fillStyle = "rgba(11,26,42,0.3)";
  c.beginPath();
  c.ellipse(x + r * 0.45, y + r * 0.5, r, r * 0.8, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = NAVY;
  c.beginPath();
  c.arc(x, y, r + 1, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#24702e";
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#2f8a3a";
  c.beginPath();
  c.arc(x - r * 0.15, y - r * 0.15, r * 0.78, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = GRASS_L;
  c.beginPath();
  c.arc(x - r * 0.35, y - r * 0.38, r * 0.38, 0, Math.PI * 2);
  c.fill();
}

const KARTS = [
  { v: 46, o: 60, lane: -5, col: 0 },
  { v: 44.5, o: 30, lane: 5, col: 1 },
  { v: 45.5, o: 0, lane: -1, col: 2 },
  { v: 43.5, o: 92, lane: 6, col: 3 },
];
const BOX_S = LEN * 0.5;
const BOX_LANES = [-8, -3, 3, 8];
const PAD_S = LEN * 0.24;

function kartAt(k: (typeof KARTS)[number], t: number) {
  const s = t * k.v + k.o;
  // a little weaving, and a burst after the boost pad
  const lane = k.lane + Math.sin(t * 0.9 + k.o) * 2.5;
  return { s, lane };
}

export default scene({
  setup(r: Rng) {
    const bg = surface(PW, PH, (c) => {
      const img = c.createImageData(PW, PH);
      const D = img.data;
      const RB = [[255, 79, 79], [232, 232, 232], [255, 212, 0], [232, 232, 232], [79, 139, 255], [232, 232, 232]];
      for (let y = 0; y < PH; y++) {
        for (let x = 0; x < PW; x++) {
          // nearest centre-line sample (search a small x window)
          let best = 1e9;
          let bs = 0;
          const i0 = Math.max(0, Math.floor((x - 24 - X_START) * 2));
          const i1 = Math.min(PTS.length - 1, Math.ceil((x + 24 - X_START) * 2));
          for (let i = i0; i <= i1; i += 2) {
            const p = PTS[i];
            const d = (p.x - x - 0.5) ** 2 + (p.y - y - 0.5) ** 2;
            if (d < best) {
              best = d;
              bs = p.s;
            }
          }
          const d = Math.sqrt(best);
          const nz = ((x * 73856093) ^ (y * 19349663)) % 5;
          let col: number[];
          if (d < RH - 1.5) col = [107 + nz, 112 + nz, 128 + nz];
          else if (d < RH - 0.5) col = [232, 232, 232];
          else if (d < RH + 2.5) col = RB[Math.floor(bs / 5) % RB.length];
          else {
            const band = Math.floor((x + y) / 12) % 2;
            col = band ? [52, 150, 64] : [47, 138, 58];
            if (d < RH + 4.5) col = [col[0] - 10, col[1] - 22, col[2] - 10];
          }
          const o = (y * PW + x) * 4;
          D[o] = col[0];
          D[o + 1] = col[1];
          D[o + 2] = col[2];
          D[o + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      // flowers
      const fl = [RED, YEL, WHITE, BLUE, "#ff9ad0"];
      for (let i = 0; i < 160; i++) {
        const x = Math.floor(r() * PW);
        const y = Math.floor(r() * PH);
        if (Math.abs(y - curveY(x)) < RH + 6) continue;
        rect(c, x, y, 1, 1, fl[Math.floor(r() * fl.length)]);
      }
      // trees off the racing surface
      const spots: number[][] = [];
      for (let i = 0; i < 300 && spots.length < 16; i++) {
        const x = 4 + r() * (PW - 8);
        const y = 4 + r() * (PH - 8);
        const rad = 5 + r() * 4;
        if (Math.abs(y - curveY(x)) < RH + rad + 5) continue;
        if (spots.some(([sx, sy, sr]) => Math.hypot(sx - x, sy - y) < sr + rad + 1)) continue;
        if (y < 14 && (x < 40 || x > 112)) continue; // keep the HUD corners readable
        spots.push([x, y, rad]);
      }
      spots.sort((a, b) => a[1] - b[1]).forEach(([x, y, rad]) => tree(c, x, y, rad));
      // boost pad
      const pp = atS(PAD_S);
      c.save();
      c.translate(pp.x, pp.y + 3);
      c.rotate(pp.a);
      rect(c, -9, -6, 18, 12, NAVY);
      rect(c, -8, -5, 16, 10, "#3a4458");
      for (let j = 0; j < 3; j++) for (let k = 0; k < 4; k++) {
        rect(c, -6 + j * 5 + k, -4 + k, 1, 1, YEL);
        rect(c, -6 + j * 5 + k, 3 - k, 1, 1, YEL);
      }
      c.restore();
    });
    const sprites = [
      kart(YEL, "#b89400", "#fff07a"),
      kart(RED, "#b82a2a", "#ff9a9a"),
      kart(BLUE, "#2a5ac0", "#9ac0ff"),
      kart(GRASS_L, "#2f8a3a", "#b0f0a0"),
    ].map((k) => rotations(k, 32));
    const boxes = [RED, YEL, BLUE, GRASS_L].map(box);
    const shadow = surface(14, 10, (c) => {
      c.fillStyle = "rgba(11,26,42,0.35)";
      c.beginPath();
      c.ellipse(7, 5, 7, 5, 0, 0, Math.PI * 2);
      c.fill();
    });
    const flame = surface(10, 10, (c) => {
      const g = c.createRadialGradient(5, 5, 0, 5, 5, 5);
      g.addColorStop(0, "rgba(255,240,150,1)");
      g.addColorStop(0.5, rgba("#ff9a3a", 0.8));
      g.addColorStop(1, rgba("#ff4f4f", 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 10, 10);
    });
    const icon = surface(14, 14, (c) => {
      rect(c, 0, 0, 14, 14, NAVY);
      rect(c, 1, 1, 12, 12, WHITE);
      rect(c, 4, 3, 6, 8, NAVY);
      rect(c, 5, 4, 4, 6, RED);
      rect(c, 5, 6, 4, 1, YEL);
      rect(c, 5, 2, 4, 1, "#9aa3b5");
      rect(c, 6, 11, 2, 2, "#ff9a3a");
    });
    const state = { bg, sprites, boxes, shadow, flame, icon };
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 0.5, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = { bg: Img; sprites: Img[][]; boxes: Img[]; shadow: Img; flame: Img; icon: Img };

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  ctx.drawImage(s.bg, 0, 0);

  // where is every kart now, and half a second ago (for box pops / boosts)
  const now = KARTS.map((k) => kartAt(k, t));
  const before = KARTS.map((k) => kartAt(k, t - 0.5));

  // item boxes: hidden briefly after a kart drives through them
  BOX_LANES.forEach((lane, i) => {
    const p = atS(BOX_S);
    const nx = -Math.sin(p.a);
    const ny = Math.cos(p.a);
    let hidden = false;
    now.forEach((k, j) => {
      const a = ((before[j].s % LEN) + LEN) % LEN;
      const b = ((k.s % LEN) + LEN) % LEN;
      if (a <= BOX_S && b >= BOX_S && Math.abs(k.lane - lane) < 5) hidden = true;
    });
    const bx = p.x + nx * lane;
    const by = p.y + ny * lane;
    if (hidden) {
      ctx.fillStyle = "#ffffff";
      for (let q = 0; q < 6; q++) {
        const ang = q * 1.05 + t * 3;
        ctx.fillRect(Math.round(bx + Math.cos(ang) * 6), Math.round(by + Math.sin(ang) * 6 - 3), 1, 1);
      }
      return;
    }
    ctx.drawImage(s.shadow, Math.round(bx) - 5, Math.round(by) - 1, 10, 6);
    const bob = Math.round(Math.sin(t * 4 + i) * 1.2);
    ctx.drawImage(s.boxes[(Math.floor(t * 6) + i) % 4], Math.round(bx) - 4, Math.round(by) - 7 + bob);
  });

  // karts back to front by y
  const order = now.map((k, i) => ({ k, i, p: atS(k.s) })).sort((a, b) => a.p.y - b.p.y);
  for (const { k, i, p } of order) {
    const nx = -Math.sin(p.a);
    const ny = Math.cos(p.a);
    const x = p.x + nx * k.lane;
    const y = p.y + ny * k.lane;
    if (x < -12 || x > PW + 12) continue;
    // boost burst for a moment after the pad
    const u = ((k.s % LEN) + LEN) % LEN;
    const boosted = u > PAD_S && u < PAD_S + 34;
    ctx.drawImage(s.shadow, Math.round(x) - 6, Math.round(y) - 3);
    if (boosted) {
      ctx.globalCompositeOperation = "lighter";
      for (let f = 1; f <= 3; f++) {
        ctx.globalAlpha = 0.9 - f * 0.25;
        ctx.drawImage(s.flame, Math.round(x - Math.cos(p.a) * (6 + f * 4)) - 5, Math.round(y - Math.sin(p.a) * (6 + f * 4)) - 5);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    const set = s.sprites[KARTS[i].col];
    const n = set.length;
    const idx = ((Math.round((p.a / (Math.PI * 2)) * n) % n) + n) % n;
    ctx.drawImage(set[idx], Math.round(x) - 9, Math.round(y) - 9);
    if (KARTS[i].col === 0) {
      const my = Math.round(y) - 12 + Math.round(Math.sin(t * 6));
      rect(ctx, Math.round(x) - 2, my, 5, 1, YEL);
      rect(ctx, Math.round(x) - 1, my + 1, 3, 1, YEL);
      rect(ctx, Math.round(x), my + 2, 1, 1, YEL);
    }
  }

  // HUD: position, lap, item slot
  const rank = 1 + now.filter((k, i) => i > 0 && k.s > now[0].s).length;
  const pos = ["1ST", "2ND", "3RD", "4TH"][rank - 1];
  const pc = rank === 1 ? YEL : WHITE;
  text(ctx, pos, 4, 3, NAVY, 2);
  text(ctx, pos, 3, 2, pc, 2);
  text(ctx, "/4", 28, 6, "#ffffff", 1, "left", NAVY);
  text(ctx, "LAP " + ((Math.floor(t / 7) % 3) + 1) + "/3", PW - 4, 3, "#ffffff", 1, "right", NAVY);
  ctx.drawImage(s.icon, PW / 2 - 7, 2);
}
