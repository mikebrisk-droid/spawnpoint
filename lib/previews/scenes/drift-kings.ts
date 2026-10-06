import { PH, PW, rect, rgba, scene, surface, text, textWidth, type Rng } from "../engine.ts";

// Close-up of the circuit's neon hairpin. Pass after pass the car flicks in,
// slides around the apex cones in a cloud of smoke, and leaves glowing pink
// skid marks; the cyan best-lap ghost shadows it and the chain counts up.

const CX = 116; // hairpin centre
const CY = 45;
const R = 26; // racing-line radius
const RH = 9; // road half width
const TOP = CY - R;
const BOT = CY + R;
const L1 = CX + 14; // bottom straight from x = -14
const L2 = Math.PI * R;
const L3 = CX + 14;
const GAP = 26;
const LT = L1 + L2 + L3 + GAP;
const SPEED = 74;
const PINK = "#ff2e63";
const CYAN = "#2ef2ff";
const YEL = "#ffe066";
const INK = "#05060c";

type Img = ReturnType<typeof surface>;

/** Car state at distance d along the repeating pass. */
function at(d: number) {
  const pass = Math.floor(d / LT);
  let s = d - pass * LT;
  let x: number;
  let y: number;
  let dir: number;
  let drift: number;
  if (s < L1) {
    x = -14 + s;
    y = BOT;
    dir = 0;
    drift = Math.max(0, 1 - (L1 - s) / 16);
  } else if ((s -= L1) < L2) {
    const u = s / L2;
    const ang = Math.PI / 2 - u * Math.PI;
    x = CX + Math.cos(ang) * R;
    y = CY + Math.sin(ang) * R;
    dir = ang - Math.PI / 2;
    drift = 1;
  } else {
    s -= L2;
    x = CX - s;
    y = TOP;
    dir = -Math.PI;
    drift = Math.max(0, 1 - s / 24);
  }
  return { x, y, dir, drift: drift * drift * (3 - 2 * drift), pass, s: d - pass * LT };
}
const heading = (p: ReturnType<typeof at>) => p.dir - p.drift * 0.62;

/** Distance from the racing line (two straights joined by the hairpin arc). */
function lineDist(x: number, y: number): [number, boolean] {
  if (x >= CX) return [Math.abs(Math.hypot(x - CX, y - CY) - R), true];
  return [Math.min(Math.abs(y - TOP), Math.abs(y - BOT)), false];
}

function carSprite(body: string, dark: string, light: string, stripe: string): Img {
  return surface(16, 9, (c) => {
    rect(c, 2, 0, 3, 1, INK);
    rect(c, 10, 0, 3, 1, INK);
    rect(c, 2, 8, 3, 1, INK);
    rect(c, 10, 8, 3, 1, INK);
    rect(c, 1, 1, 14, 7, body);
    rect(c, 15, 2, 1, 5, body);
    rect(c, 0, 2, 1, 5, dark);
    rect(c, 1, 1, 14, 1, dark);
    rect(c, 1, 7, 14, 1, dark);
    rect(c, 2, 2, 12, 1, light);
    rect(c, 0, 4, 16, 1, stripe);
    rect(c, 9, 2, 2, 5, INK);
    rect(c, 10, 3, 1, 1, CYAN);
    rect(c, 5, 2, 4, 5, light);
    rect(c, 5, 4, 4, 1, stripe);
    rect(c, 4, 2, 1, 5, INK);
    rect(c, 0, 1, 2, 7, dark);
    rect(c, 15, 2, 1, 1, "#fff8d0");
    rect(c, 15, 6, 1, 1, "#fff8d0");
    rect(c, 0, 2, 1, 1, "#ff6080");
    rect(c, 0, 6, 1, 1, "#ff6080");
  });
}

function rotations(src: Img, n: number): Img[] {
  return Array.from({ length: n }, (_, i) =>
    surface(20, 20, (c) => {
      c.imageSmoothingEnabled = true;
      c.translate(10, 10);
      c.rotate((i / n) * Math.PI * 2);
      c.drawImage(src, -8, -4.5);
    }),
  );
}

function radial(size: number, col: string, a: number): Img {
  return surface(size, size, (c) => {
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, rgba(col, a));
    g.addColorStop(0.45, rgba(col, a * 0.35));
    g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  });
}

function building(c: CanvasRenderingContext2D, r: Rng, x: number, y: number, w: number, h: number, neon: string) {
  rect(c, x + 2, y + 2, w, h, "#020307");
  rect(c, x, y, w, h, ["#22263c", "#282c46", "#1e2236"][Math.floor(r() * 3)]);
  rect(c, x, y, w, 1, "#4e5574");
  rect(c, x, y, 1, h, "#4e5574");
  rect(c, x + 3, y + 3, Math.max(1, w - 6), Math.max(1, h - 6), "rgba(0,0,0,0.22)");
  if (w > 9) rect(c, x + 3 + Math.floor(r() * (w - 8)), y + 3, 3, 2, "#5a6078");
  rect(c, x + 2, y + h - 2, Math.max(2, w - 4), 1, neon);
}

export default scene({
  setup(r) {
    const bg = surface(PW, PH, (c) => {
      const img = c.createImageData(PW, PH);
      const D = img.data;
      for (let y = 0; y < PH; y++) {
        for (let x = 0; x < PW; x++) {
          const [d, arc] = lineDist(x + 0.5, y + 0.5);
          const nz = ((x * 73856093) ^ (y * 19349663)) % 5;
          let col: number[];
          if (d < RH - 1) col = [50 + nz, 55 + nz, 82 + nz];
          else if (d < RH) col = [150, 158, 184];
          else if (d < RH + 2) {
            const k = Math.floor(Math.atan2(y - CY, x - CX) * 9);
            col = arc ? (k % 2 === 0 ? [255, 46, 99] : [236, 240, 255]) : [30, 33, 50];
          } else if (d < RH + 4) col = [28 + nz, 31 + nz, 48 + nz];
          else if (d < RH + 5) col = arc ? [255, 46, 99] : [46, 242, 255];
          else if (d < RH + 7) col = arc ? (Math.floor(Math.atan2(y - CY, x - CX) * 6) % 2 === 0 ? [255, 46, 99] : [22, 24, 34]) : [154, 163, 181];
          else if (d < RH + 8) col = [3, 3, 7];
          else col = [24 + (nz >> 1), 27 + (nz >> 1), 44 + (nz >> 1)];
          // the infield between the straights is a plaza, not track
          const o = (y * PW + x) * 4;
          D[o] = col[0];
          D[o + 1] = col[1];
          D[o + 2] = col[2];
          D[o + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      // centre dashes
      for (let x = 0; x < CX; x += 8) {
        rect(c, x, TOP, 4, 1, "#464c68");
        rect(c, x + 4, BOT, 4, 1, "#464c68");
      }
      // infield blocks
      const iy = TOP + RH + 9;
      const ih = BOT - TOP - 2 * RH - 18;
      building(c, r, 3, iy, 34, ih, CYAN);
      building(c, r, 42, iy, 40, ih, PINK);
      // glow pools: neon at the hairpin, warm on the straights
      c.globalCompositeOperation = "lighter";
      const warm = radial(48, "#ffe8b0", 0.2);
      const pinkG = radial(70, PINK, 0.26);
      const cyanG = radial(50, CYAN, 0.2);
      for (const x of [20, 66]) {
        c.drawImage(warm, x - 22, TOP - 22);
        c.drawImage(warm, x + 20 - 22, BOT - 22);
      }
      c.drawImage(pinkG, CX + 6 - 35, CY - 35);
      c.drawImage(cyanG, 40 - 25, CY - 25);
      c.globalCompositeOperation = "source-over";
      // burnt-in skid marks around the hairpin
      for (let d = L1 - 30; d < L1 + L2 + 30; d += 0.4) {
        const p = at(d);
        if (p.drift < 0.25) continue;
        const h = heading(p);
        for (const side of [-1, 1]) {
          const wx = p.x - Math.cos(h) * 5 - Math.sin(h) * side * 3;
          const wy = p.y - Math.sin(h) * 5 + Math.cos(h) * side * 3;
          rect(c, wx, wy, 1, 1, "rgba(8,4,14,0.5)");
          rect(c, wx, wy, 1, 1, rgba(PINK, 0.18));
        }
      }
      // apex cones
      for (const a of [-0.9, 0, 0.9]) {
        const cx = CX + Math.cos(a) * (R - RH + 2);
        const cy = CY + Math.sin(a) * (R - RH + 2);
        rect(c, cx - 1, cy - 1, 3, 3, "#3a3f5a");
        rect(c, cx, cy, 1, 1, YEL);
      }
      // start line
      for (let y = BOT - RH; y < BOT + RH; y += 2) {
        rect(c, 46, y, 2, 2, ((y - BOT + RH) / 2) % 2 === 0 ? "#e8ecff" : INK);
        rect(c, 48, y, 2, 2, ((y - BOT + RH) / 2) % 2 === 0 ? INK : "#e8ecff");
      }
    });
    const car = rotations(carSprite(PINK, "#a8143e", "#ff7a9a", "#f4f6ff"), 48);
    const ghost = rotations(carSprite(CYAN, "#128a9a", "#a8fbff", INK), 48);
    const puff = surface(16, 16, (c) => {
      const g = c.createRadialGradient(8, 8, 0, 8, 8, 8);
      g.addColorStop(0, "rgba(236,240,255,0.95)");
      g.addColorStop(0.55, "rgba(220,226,250,0.7)");
      g.addColorStop(1, "rgba(200,206,235,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 16, 16);
    });
    const under = radial(30, CYAN, 0.55);
    const tail = radial(10, PINK, 0.95);
    const beam = surface(34, 22, (c) => {
      const g = c.createLinearGradient(0, 0, 34, 0);
      g.addColorStop(0, "rgba(255,248,208,0.35)");
      g.addColorStop(1, "rgba(255,248,208,0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 9);
      c.lineTo(34, 0);
      c.lineTo(34, 22);
      c.lineTo(0, 13);
      c.closePath();
      c.fill();
    });
    const vignette = surface(PW, PH, (c) => {
      const g = c.createRadialGradient(PW / 2, PH / 2, 50, PW / 2, PH / 2, 100);
      g.addColorStop(0, "rgba(5,6,12,0)");
      g.addColorStop(1, "rgba(5,6,12,0.4)");
      c.fillStyle = g;
      c.fillRect(0, 0, PW, PH);
    });
    const state = { bg, car, ghost, puff, under, tail, beam, vignette };
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 1.7, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = { bg: Img; car: Img[]; ghost: Img[]; puff: Img; under: Img; tail: Img; beam: Img; vignette: Img };

function blitCar(ctx: CanvasRenderingContext2D, set: Img[], x: number, y: number, a: number) {
  const n = set.length;
  const i = ((Math.round((a / (Math.PI * 2)) * n) % n) + n) % n;
  ctx.drawImage(set[i], Math.round(x) - 10, Math.round(y) - 10);
}

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  ctx.drawImage(s.bg, 0, 0);
  const d = t * SPEED + 60;
  const p = at(d);

  // fresh glowing skids
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < 40; k++) {
    const q = at(d - k * 1.6);
    if (q.pass !== p.pass || q.drift < 0.2) continue;
    const h = heading(q);
    ctx.fillStyle = rgba(PINK, (1 - k / 40) * 0.9 * q.drift);
    for (const side of [-1, 1]) {
      const wx = q.x - Math.cos(h) * 5 - Math.sin(h) * side * 3;
      const wy = q.y - Math.sin(h) * 5 + Math.cos(h) * side * 3;
      ctx.fillRect(Math.round(wx), Math.round(wy), 1, 1);
    }
  }
  ctx.globalCompositeOperation = "source-over";

  // smoke clouds billowing to the outside of the hairpin
  for (let k = 22; k >= 1; k--) {
    const age = k * 0.065;
    const q = at(d - age * SPEED);
    if (q.drift < 0.3) continue;
    const h = heading(q);
    const ox = -Math.sin(q.dir) * age * 14;
    const oy = Math.cos(q.dir) * age * 14;
    const r = 3 + age * 9;
    ctx.globalAlpha = Math.max(0, 0.8 * (1 - age / 1.5)) * q.drift;
    for (const side of [-1, 1]) {
      const px = q.x - Math.cos(h) * 6 - Math.sin(h) * side * 3 + ox;
      const py = q.y - Math.sin(h) * 6 + Math.cos(h) * side * 3 + oy;
      ctx.drawImage(s.puff, px - r, py - r, r * 2, r * 2);
    }
  }
  ctx.globalAlpha = 1;

  // ghost a few lengths behind
  const gq = at(d - 30);
  if (gq.pass === p.pass || gq.s > L1 - 40) {
    ctx.globalAlpha = 0.5;
    blitCar(ctx, s.ghost, gq.x, gq.y, heading(gq));
    ctx.globalAlpha = 1;
  }

  // car with underglow, headlight beam and tail lights
  const h = heading(p);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s.under, Math.round(p.x) - 15, Math.round(p.y) - 15);
  ctx.save();
  ctx.translate(p.x + Math.cos(h) * 8, p.y + Math.sin(h) * 8);
  ctx.rotate(h);
  ctx.drawImage(s.beam, 0, -11);
  ctx.restore();
  ctx.drawImage(s.tail, Math.round(p.x - Math.cos(h) * 8) - 5, Math.round(p.y - Math.sin(h) * 8) - 5);
  ctx.globalCompositeOperation = "source-over";
  blitCar(ctx, s.car, p.x, p.y, h);

  ctx.drawImage(s.vignette, 0, 0);

  // HUD
  const mult = (p.pass % 4) + 2;
  const sIn = p.s - (L1 - 16);
  const live = Math.max(0, Math.min(1, sIn / (L2 + 40)));
  const pts = Math.floor(live * 420) * mult;
  text(ctx, "LAP " + ((p.pass % 3) + 1) + "/3", 3, 1, "#ffffff", 1, "left", INK);
  text(ctx, "BEST 0:20.47", PW - 3, 1, CYAN, 1, "right", INK);
  const mid = CY - 6;
  const sliding = live > 0.01 && live < 1;
  text(ctx, "DRIFT", 42, mid, sliding && Math.floor(t * 8) % 2 ? "#ffffff" : PINK, 1, "center", INK);
  // between hairpins show the chain that was just banked
  const shown = live > 0.01 ? String(pts) : "+" + 420 * (((p.pass + 3) % 4) + 2);
  text(ctx, shown, 42, mid + 7, live > 0.01 ? "#ffffff" : CYAN, 2, "center", INK);
  if (live > 0.01) text(ctx, "x" + mult, 42 + textWidth(shown, 2) / 2 + 4, mid + 11, YEL, 1, "left", INK);
}
