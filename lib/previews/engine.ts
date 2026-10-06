/**
 * Tiny pixel-art toolkit for wall previews.
 *
 * Every preview renders into a PW×PH canvas that the wall scales up with
 * `image-rendering: pixelated`. Scenes must be deterministic for a given
 * time `t` (seconds) so they render identically in the browser and in the
 * Node preview renderer (scripts/render-previews.ts).
 *
 * Environment-agnostic: never touch `document`/`window` at module scope.
 * Off-screen surfaces come from `surface()`, which uses a swappable factory.
 */

export const PW = 160;
export const PH = 90;

export type Ctx = CanvasRenderingContext2D;
export type Rng = () => number;

/** Anything drawImage accepts that we can also create off-screen. */
export interface Surface {
  width: number;
  height: number;
  getContext(type: "2d"): unknown;
}

type Factory = (w: number, h: number) => Surface;

let factory: Factory = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

export function setCanvasFactory(f: Factory): void {
  factory = f;
}

/** Create an off-screen surface, optionally painting it once. */
export function surface(w: number, h: number, paint?: (ctx: Ctx) => void): CanvasImageSource & Surface {
  const s = factory(w, h);
  const ctx = s.getContext("2d") as Ctx;
  ctx.imageSmoothingEnabled = false;
  if (paint) paint(ctx);
  return s as unknown as CanvasImageSource & Surface;
}

// ---------------------------------------------------------------------------
// Scenes

export interface Scene<S = unknown> {
  /** Runs once per canvas. Pre-render static layers here. */
  setup?: (rng: Rng) => S;
  /** Paint the full frame for time t (seconds). Must cover every pixel. */
  draw: (ctx: Ctx, t: number, state: S) => void;
}

export function scene<S>(s: Scene<S>): Scene<S> {
  return s;
}

// ---------------------------------------------------------------------------
// Randomness & noise

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth 1D value noise in [0,1]. Deterministic per seed. */
export function noise1(seed: number): (x: number) => number {
  const r = rng(seed);
  const table = Array.from({ length: 256 }, () => r());
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = table[i & 255];
    const b = table[(i + 1) & 255];
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  };
}

/** Layered noise, handy for terrain ridges. */
export function fbm(seed: number, octaves = 3): (x: number) => number {
  const ns = Array.from({ length: octaves }, (_, i) => noise1(seed + i * 101));
  return (x: number) => {
    let v = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (const n of ns) {
      v += n(x * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return v / norm;
  };
}

// ---------------------------------------------------------------------------
// Time helpers

/** Quantise time to a retro frame rate (e.g. 12 fps sprite animation). */
export function step(t: number, fps: number): number {
  return Math.floor(t * fps) / fps;
}

/** Integer frame index for a cycle of n frames at fps. */
export function frame(t: number, fps: number, n: number): number {
  return Math.floor(t * fps) % n;
}

/** Triangle wave 0→1→0 over period seconds. */
export function pingpong(t: number, period: number): number {
  const p = (t / period) % 1;
  return p < 0.5 ? p * 2 : 2 - p * 2;
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// Color

export function hexToRgb(c: string): [number, number, number] {
  let h = c.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const v = (x: number) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, "0");
  return `#${v(r)}${v(g)}${v(b)}`;
}

export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}

/** amt < 0 darkens toward black, amt > 0 lightens toward white. */
export function shade(c: string, amt: number): string {
  return amt < 0 ? mix(c, "#000000", -amt) : mix(c, "#ffffff", amt);
}

export function rgba(c: string, a: number): string {
  const [r, g, b] = hexToRgb(c);
  return `rgba(${r},${g},${b},${a})`;
}

// ---------------------------------------------------------------------------
// Primitives (all snap to whole pixels)

export function rect(ctx: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  ctx.fillStyle = c;
  ctx.fillRect(x0, y0, Math.round(x + w) - x0, Math.round(y + h) - y0);
}

export function px(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

export function fill(ctx: Ctx, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, PW, PH);
}

/** Outlined rectangle (1px border). */
export function frameRect(ctx: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  rect(ctx, x, y, w, 1, c);
  rect(ctx, x, y + h - 1, w, 1, c);
  rect(ctx, x, y, 1, h, c);
  rect(ctx, x + w - 1, y, 1, h, c);
}

/** 50% checkerboard of color c, for retro dithering. */
export function dither(ctx: Ctx, x: number, y: number, w: number, h: number, c: string, phase = 0): void {
  ctx.fillStyle = c;
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  for (let j = 0; j < h; j++) {
    for (let i = (j + phase) & 1; i < w; i += 2) ctx.fillRect(x0 + i, y0 + j, 1, 1);
  }
}

/**
 * Horizontal color bands (16-bit sky). Each band gets equal height with a
 * one-row checker dither at the seams.
 */
export function bands(ctx: Ctx, x: number, y: number, w: number, h: number, colors: string[], ditherSeams = true): void {
  const n = colors.length;
  const bh = h / n;
  for (let i = 0; i < n; i++) {
    const y0 = Math.round(y + i * bh);
    const y1 = Math.round(y + (i + 1) * bh);
    rect(ctx, x, y0, w, y1 - y0, colors[i]);
    if (ditherSeams && i > 0) dither(ctx, x, y0 - 1, w, 1, colors[i], 0);
    if (ditherSeams && i < n - 1) dither(ctx, x, y1, w, 1, colors[i], 1);
  }
}

/** Smooth vertical gradient (not banded). */
export function vgrad(ctx: Ctx, x: number, y: number, w: number, h: number, stops: string[]): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  stops.forEach((c, i) => g.addColorStop(i / Math.max(1, stops.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Filled pixel circle. */
export function disc(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  ctx.fillStyle = c;
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  const rr = r * r;
  for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
    const span = Math.floor(Math.sqrt(Math.max(0, rr - dy * dy)));
    if (rr - dy * dy < 0) continue;
    ctx.fillRect(x0 - span, y0 + dy, span * 2 + 1, 1);
  }
}

/** Pixel circle outline. */
export function ring(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  ctx.fillStyle = c;
  const steps = Math.max(8, Math.ceil(r * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

/** Bresenham line, crisp pixels. */
export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string): void {
  ctx.fillStyle = c;
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 1024; guard++) {
    ctx.fillRect(ax, ay, 1, 1);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

/** Filled polygon from flat [x0,y0,x1,y1,...]. Slightly soft edges. */
export function poly(ctx: Ctx, pts: number[], c: string): void {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
}

/** Soft additive glow. Use sparingly; it is what makes screens feel lit. */
export function glow(ctx: Ctx, x: number, y: number, r: number, c: string, a = 0.5): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(c, a));
  g.addColorStop(1, rgba(c, 0));
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = prev;
}

/**
 * Silhouette ridge (mountains, dunes, skylines) filled down to `bottom`.
 * `n` maps world x → [0,1]; `scroll` shifts the world for parallax.
 */
export function ridge(
  ctx: Ctx,
  n: (x: number) => number,
  baseY: number,
  amp: number,
  freq: number,
  scroll: number,
  c: string,
  bottom = PH,
): void {
  ctx.fillStyle = c;
  for (let x = 0; x < PW; x++) {
    const h = Math.round(baseY - n((x + scroll) * freq) * amp);
    ctx.fillRect(x, h, 1, bottom - h);
  }
}

/** Blocky city skyline with optional lit windows. Deterministic per seed. */
export function skyline(
  ctx: Ctx,
  seed: number,
  baseY: number,
  minH: number,
  maxH: number,
  scroll: number,
  c: string,
  windowColor?: string,
): void {
  const r = rng(seed);
  const widths: number[] = [];
  const heights: number[] = [];
  const lit: number[] = [];
  let total = 0;
  while (total < PW * 3) {
    const w = 6 + Math.floor(r() * 12);
    widths.push(w);
    heights.push(minH + Math.floor(r() * (maxH - minH)));
    lit.push(Math.floor(r() * 1e6));
    total += w + 1;
  }
  let x = -((scroll % total) + total) % total;
  let i = 0;
  while (x < PW) {
    const k = i % widths.length;
    const w = widths[k];
    const h = heights[k];
    rect(ctx, x, baseY - h, w, h, c);
    if (windowColor) {
      const lr = rng(lit[k]);
      for (let wy = baseY - h + 2; wy < baseY - 2; wy += 3) {
        for (let wx = x + 1; wx < x + w - 1; wx += 2) {
          if (lr() < 0.33) px(ctx, wx, wy, windowColor);
        }
      }
    }
    x += w + 1;
    i++;
  }
}

/** Scrolling starfield from a precomputed list. */
export interface Star {
  x: number;
  y: number;
  z: number;
}

export function makeStars(r: Rng, n: number, w = PW, h = PH): Star[] {
  return Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, z: 0.2 + r() * 0.8 }));
}

export function drawStars(
  ctx: Ctx,
  stars: Star[],
  t: number,
  vx: number,
  vy: number,
  colors: string[] = ["#ffffff"],
  twinkle = true,
): void {
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const x = (((s.x + vx * t * s.z) % PW) + PW) % PW;
    const y = (((s.y + vy * t * s.z) % PH) + PH) % PH;
    const on = !twinkle || Math.sin(t * 3 + i * 1.7) > -0.6;
    if (!on) continue;
    const c = colors[i % colors.length];
    px(ctx, x, y, s.z > 0.75 ? c : mix(c, "#000000", 0.45));
    if (s.z > 0.93) {
      px(ctx, x - 1, y, mix(c, "#000000", 0.6));
      px(ctx, x + 1, y, mix(c, "#000000", 0.6));
    }
  }
}

// ---------------------------------------------------------------------------
// Sprites
//
// Define sprites as string rows. Each character maps to a palette color;
// "." (or " ") is transparent.
//   const ship = sprite(["..a..", ".aba.", "aabaa"], { a: "#fff", b: "#4af" });
//   draw(ctx, ship, x, y);

const spriteCache = new Map<string, CanvasImageSource & Surface>();

export function sprite(rows: string[], pal: Record<string, string>): CanvasImageSource & Surface {
  const key = rows.join("|") + JSON.stringify(pal);
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const s = surface(w, h, (ctx) => {
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === "." || ch === " ") continue;
        const c = pal[ch];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  spriteCache.set(key, s);
  return s;
}

/** Blit a sprite/surface at integer coords, optionally mirrored. */
export function draw(
  ctx: Ctx,
  img: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  flipX = false,
  scale = 1,
): void {
  const w = img.width * scale;
  const h = img.height * scale;
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (!flipX) {
    ctx.drawImage(img, ix, iy, w, h);
    return;
  }
  ctx.save();
  ctx.translate(ix + w, iy);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3×5 pixel font (uppercase, digits, a little punctuation). "@" is a heart.

const GLYPHS: Record<string, string> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110",
  E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101",
  I: "111010010010111", J: "001001001101010", K: "101101110101101", L: "100100100100111",
  M: "101111111101101", N: "111101101101101", O: "010101101101010", P: "110101110100100",
  Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010",
  U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
  "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010",
  "8": "111101111101111", "9": "111101111001110",
  " ": "000000000000000", ".": "000000000000010", ",": "000000000010100", ":": "000010000010000",
  "!": "010010010000010", "?": "110001010000010", "-": "000000111000000", "+": "000010111010000",
  "/": "001001010100100", "'": "010010000000000", "*": "000101010101000", "#": "101111101111101",
  "%": "101001010100101", "=": "000111000111000", "<": "001010100010001", ">": "100010001010100",
  "(": "001010010010001", ")": "100010010010100", "_": "000000000000111", "@": "101111111010000",
  $: "011110010011110", "&": "010101010101011", x: "000101010101000",
};

export function textWidth(s: string, scale = 1): number {
  return s.length ? (s.length * 4 - 1) * scale : 0;
}

/**
 * Draw 3×5 pixel text. Letters are uppercased (except "x").
 * align: anchor x at left, center or right edge. Optional 1px drop shadow.
 */
export function text(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  c: string,
  scale = 1,
  align: "left" | "center" | "right" = "left",
  shadow?: string,
): void {
  const str = s.replace(/[a-wyz]/g, (ch) => ch.toUpperCase());
  const w = textWidth(str, scale);
  let cx = Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x);
  const cy = Math.round(y);
  for (const ch of str) {
    const g = GLYPHS[ch] ?? GLYPHS["?"];
    for (let i = 0; i < 15; i++) {
      if (g[i] !== "1") continue;
      const gx = cx + (i % 3) * scale;
      const gy = cy + Math.floor(i / 3) * scale;
      if (shadow) {
        ctx.fillStyle = shadow;
        ctx.fillRect(gx + scale, gy + scale, scale, scale);
      }
      ctx.fillStyle = c;
      ctx.fillRect(gx, gy, scale, scale);
    }
    cx += 4 * scale;
  }
}

/** Zero-padded score string, e.g. pad(420, 6) → "000420". */
export function pad(n: number, digits: number): string {
  return Math.max(0, Math.floor(n)).toString().padStart(digits, "0");
}
