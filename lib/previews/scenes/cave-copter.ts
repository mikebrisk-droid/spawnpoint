import { PH, PW, rgba, scene, surface, text, type Ctx } from "../engine.ts";

// A periodic cave: walls, obstacles and the copter's flight line are all
// built from integer-frequency sines over LOOP_PX, so the scroll repeats
// exactly. The smoke trail is just the flight path behind the copter.

const LOOP_PX = 640;
const SPEED = 64;
const LOOP = LOOP_PX / SPEED; // 10 s
const COPTER_X = 46;
const TAU = Math.PI * 2;

const wave = (x: number, k: number, ph: number) => Math.sin((x / LOOP_PX) * TAU * k + ph);
const center = (x: number) => 47 + 9 * wave(x, 2, 0.7) + 5 * wave(x, 5, 1.9);
const width = (x: number) => 56 + 7 * wave(x, 3, 0.2);
const ceil = (x: number) => center(x) - width(x) / 2 + 1.6 * wave(x, 23, 0.4) + 0.7 * wave(x, 61, 2.2);
const floor = (x: number) => center(x) + width(x) / 2 + 1.6 * wave(x, 29, 1.1) + 0.6 * wave(x, 71, 0.3);

interface Obs {
  x: number;
  top: boolean;
  len: number;
  w: number;
}
const OBS: Obs[] = [
  { x: 150, top: true, len: 19, w: 16 },
  { x: 318, top: false, len: 17, w: 18 },
  { x: 470, top: true, len: 16, w: 14 },
  { x: 590, top: false, len: 15, w: 16 },
];
const GEMS = [236, 400, 540];

// Flight line: tunnel centre pushed away from each obstacle, then smoothed.
function rawPath(x: number): number {
  let y = center(x);
  for (const o of OBS) {
    let d = x - o.x;
    d = ((d + LOOP_PX / 2) % LOOP_PX + LOOP_PX) % LOOP_PX - LOOP_PX / 2;
    const k = Math.exp(-(d * d) / (2 * 26 * 26));
    y += (o.top ? 1 : -1) * k * (o.len * 0.62);
  }
  return y;
}
const PATH = new Float32Array(LOOP_PX);
for (let x = 0; x < LOOP_PX; x++) {
  let s = 0;
  let n = 0;
  for (let k = -14; k <= 14; k++) {
    s += rawPath(((x + k) % LOOP_PX + LOOP_PX) % LOOP_PX);
    n++;
  }
  PATH[x] = s / n;
}
const path = (x: number) => {
  const xx = ((x % LOOP_PX) + LOOP_PX) % LOOP_PX;
  const i = Math.floor(xx);
  const f = xx - i;
  return PATH[i] * (1 - f) + PATH[(i + 1) % LOOP_PX] * f;
};

const CP: Record<string, string> = { k: "#120a06", b: "#e08a4e", h: "#ffd23f", s: "#a8582a", w: "#7fd4ff", W: "#ffffff", t: "#ff5d5d", d: "#3a2214" };
const inE = (u: number, v: number, cx: number, cy: number, rx: number, ry: number) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1;
function copterColor(u: number, v: number): string | null {
  if (inE(u, v, 4.6, -1.2, 2.8, 2.1) && u > 2.4) return u > 5.6 && v < -1.6 ? "W" : "w";
  if (inE(u, v, 1.5, 0, 6.6, 4.2)) return v < -2.2 ? "h" : v > 2.2 ? "s" : "b";
  if (u >= -12 && u <= -4 && v >= -1.3 && v <= 0.9) return v < -0.5 ? "h" : "b";
  if (u >= -13 && u <= -10 && v >= -4.5 + (u + 13) * 0.6 && v <= -0.6) return "t";
  if (Math.abs(v - 5.6) <= 0.55 && u >= -4.5 && u <= 6.5) return "d";
  if ((Math.abs(u + 2) <= 0.5 || Math.abs(u - 3.5) <= 0.5) && v >= 3.8 && v <= 5.6) return "d";
  if (Math.abs(u - 1.2) <= 0.6 && v >= -5.6 && v <= -3.9) return "d";
  return null;
}
function copterSprite(deg: number) {
  const S = 32;
  const a = (deg * Math.PI) / 180;
  const cs = Math.cos(-a);
  const sn = Math.sin(-a);
  const grid: (string | null)[][] = [];
  for (let py = 0; py < S; py++) {
    grid.push([]);
    for (let px = 0; px < S; px++) {
      const dx = px + 0.5 - S / 2;
      const dy = py + 0.5 - S / 2;
      grid[py].push(copterColor(dx * cs - dy * sn, dx * sn + dy * cs));
    }
  }
  return surface(S, S, (ctx) => {
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      let ch = grid[py][px];
      if (!ch) {
        if (!((px > 0 && grid[py][px - 1]) || (px < S - 1 && grid[py][px + 1]) || (py > 0 && grid[py - 1][px]) || (py < S - 1 && grid[py + 1][px]))) continue;
        ch = "k";
      }
      ctx.fillStyle = CP[ch];
      ctx.fillRect(px, py, 1, 1);
    }
  });
}

function makeGlow(c: string, r: number, a: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.35, rgba(c, a * 0.3));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function build() {
    // Rock texture (period 64 divides LOOP_PX) and parallax layers.
    const rock = surface(64, 64, (x: Ctx) => {
      x.fillStyle = "#6a3c20";
      x.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 240; i++) {
        x.fillStyle = ["#7a4628", "#5a321a", "#8a542e", "#4a2814"][i % 4];
        x.fillRect((i * 37) % 64, (i * 53 + (i >> 3) * 7) % 64, 2 + (i % 3), 1 + (i % 2));
      }
      for (let s = 0; s < 64; s += 9) {
        x.fillStyle = "rgba(30,14,6,0.3)";
        for (let k = 0; k < 64; k++) x.fillRect(k, (s + Math.round(Math.sin((k / 64) * TAU * 3 + s) * 2) + 64) % 64, 1, 1);
      }
    });
    const back = surface(96, PH, (x) => {
      const g = x.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#3a1e10");
      g.addColorStop(0.5, "#5a3018");
      g.addColorStop(1, "#381c0e");
      x.fillStyle = g;
      x.fillRect(0, 0, 96, PH);
      for (let i = 0; i < 14; i++) {
        const bx = (i * 41) % 96;
        const by = (i * 29) % PH;
        const r = 3 + (i % 4) * 2;
        x.fillStyle = i % 2 ? "rgba(90,50,26,0.55)" : "rgba(30,14,6,0.35)";
        for (const off of [-96, 0, 96]) {
          x.beginPath();
          x.ellipse(bx + off, by, r * 1.6, r, 0, 0, TAU);
          x.fill();
        }
      }
      for (let i = 0; i < 4; i++) {
        const cx = 10 + i * 24;
        const cy = 20 + ((i * 37) % 50);
        const gg = x.createRadialGradient(cx, cy, 0, cx, cy, 8);
        gg.addColorStop(0, "rgba(127,212,255,0.4)");
        gg.addColorStop(1, "rgba(127,212,255,0)");
        x.fillStyle = gg;
        x.fillRect(cx - 8, cy - 8, 16, 16);
        x.fillStyle = "#7fd4ff";
        x.fillRect(cx, cy - 2, 1, 4);
        x.fillRect(cx - 2, cy, 1, 2);
        x.fillStyle = "#d8f4ff";
        x.fillRect(cx, cy - 2, 1, 1);
      }
    });
    const mid = surface(128, PH, (x) => {
      for (let i = 0; i < 4; i++) {
        const mx = i * 32 + 14;
        const top = i % 2 === 0;
        const len = 18 + ((i * 11) % 14);
        const wid = 7 + (i % 3) * 3;
        for (let k = 0; k < len; k++) {
          const ww = Math.max(1, wid * (1 - k / len));
          x.fillStyle = "#3a1e0e";
          x.fillRect(Math.round(mx - ww / 2), top ? k : PH - 1 - k, Math.round(ww), 1);
        }
      }
    });
    const puffs = [1, 2, 3, 4, 5].map((r) =>
      surface(r * 2 + 2, r * 2 + 2, (x) => {
        x.fillStyle = "#9a8a80";
        x.beginPath();
        x.arc(r + 1, r + 1, r, 0, TAU);
        x.fill();
        x.fillStyle = "#c8bab0";
        x.fillRect(r - Math.floor(r / 2), r - Math.floor(r / 2), Math.max(1, Math.floor(r / 2)), Math.max(1, Math.floor(r / 2)));
      }),
    );
    const copters = [-14, -7, 0, 7, 14].map(copterSprite);
    // The whole periodic rock strip (plus one screen for wrap-around), with a
    // transparent tunnel so the parallax layers show through.
    const SW = LOOP_PX + PW;
    const strip = surface(SW, PH, (x) => {
      for (let ty = 0; ty < PH; ty += 64) for (let tx = 0; tx < SW; tx += 64) x.drawImage(rock, tx, ty);
      for (let sx = 0; sx < SW; sx++) {
        const w = sx % LOOP_PX;
        const c = Math.round(ceil(w));
        const f = Math.round(floor(w));
        x.clearRect(sx, c, 1, f - c);
        x.fillStyle = "#a85a2c";
        x.fillRect(sx, c - 3, 1, 2);
        x.fillRect(sx, f + 1, 1, 2);
        x.fillStyle = "#ffa864";
        x.fillRect(sx, c - 1, 1, 1);
        x.fillRect(sx, f, 1, 1);
      }
      for (const o of OBS) {
        for (const off of [0, LOOP_PX]) {
          const half = o.w / 2;
          for (let k = -half; k <= half; k++) {
            const reach = o.len * (1 - Math.abs(k) / half);
            if (reach < 0.5) continue;
            const px = Math.round(o.x + off + k);
            if (px < 0 || px >= SW) continue;
            const wx = ((o.x + k) % LOOP_PX + LOOP_PX) % LOOP_PX;
            const base = o.top ? Math.round(ceil(wx)) : Math.round(floor(wx));
            x.fillStyle = k < -half * 0.3 ? "#9a5a30" : k > half * 0.4 ? "#4a2814" : "#7a4626";
            if (o.top) x.fillRect(px, base - 2, 1, Math.round(reach) + 2);
            else x.fillRect(px, base - Math.round(reach), 1, Math.round(reach) + 2);
            if (k < 0) {
              x.fillStyle = "#ffa864";
              x.fillRect(px, o.top ? base + Math.round(reach) - 1 : base - Math.round(reach), 1, 1);
            }
          }
        }
      }
    });
    const glows = { gGold: makeGlow("#ffd23f", 10, 0.8), gIce: makeGlow("#7fd4ff", 9, 0.6), gHead: makeGlow("#ffe0b0", 20, 0.35) };
    // draw every layer once so the first real frame doesn't pay for uploads
    surface(PW, PH, (x) => {
      for (const img of [back, mid, strip, ...puffs, ...copters, glows.gGold, glows.gIce, glows.gHead]) x.drawImage(img, 0, 0);
    });
    return { back, mid, puffs, copters, strip, ...glows };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const cam = lt * SPEED;
    const camI = Math.round(cam);
    const bx = Math.round(cam * 0.3) % 96;
    for (let x = -bx; x < PW; x += 96) ctx.drawImage(s.back, x, 0);
    const mx = Math.round(cam * 0.6) % 128;
    for (let x = -mx; x < PW; x += 128) ctx.drawImage(s.mid, x, 0);
    ctx.drawImage(s.strip, camI % LOOP_PX, 0, PW, PH, 0, 0, PW, PH);
    // drips from the stalactite tips
    for (const o of OBS) {
      if (!o.top) continue;
      let sx = o.x - cam;
      if (sx < -10) sx += LOOP_PX;
      if (sx < -4 || sx > PW + 4) continue;
      const ph = (lt * 0.9 + o.x * 0.01) % 1;
      ctx.fillStyle = "#7fd4ff";
      ctx.fillRect(Math.round(sx), Math.round(ceil(o.x) + o.len + ph * 26), 1, 2);
    }

    // gems: collected as the copter flies through them
    const cxw = cam + COPTER_X;
    for (const gx of GEMS) {
      let sx = gx - cam;
      if (sx < -20) sx += LOOP_PX;
      if (sx > PW + 20) sx -= LOOP_PX;
      if (sx < -10 || sx > PW + 10) continue;
      const gy = Math.round(path(gx) + Math.sin(t * 3 + gx) * 1.5);
      const since = (cxw - gx) / SPEED;
      if (sx <= COPTER_X + 6) {
        if (since >= 0 && since < 0.4) {
          const k = since / 0.4;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU;
            ctx.fillStyle = i % 2 ? "#ffffff" : "#ffd23f";
            ctx.fillRect(Math.round(sx + Math.cos(a) * (3 + k * 12)), Math.round(gy + Math.sin(a) * (3 + k * 12)), 1, 1);
          }
        }
        continue;
      }
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.gGold, Math.round(sx) - 10, gy - 10);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#5a3d06";
      ctx.fillRect(Math.round(sx) - 3, gy - 2, 7, 5);
      ctx.fillRect(Math.round(sx) - 2, gy - 3, 5, 7);
      ctx.fillStyle = "#ffd23f";
      ctx.fillRect(Math.round(sx) - 2, gy - 2, 5, 4);
      ctx.fillRect(Math.round(sx) - 1, gy - 3, 3, 6);
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(Math.round(sx) - 1, gy - 2, 2, 2);
    }

    // smoke trail = the flight path behind the copter
    for (let d = 52; d >= 6; d -= 3) {
      const age = d / SPEED;
      const r = Math.min(4, Math.floor(1 + age * 5));
      const y = path(cxw - d + 4) + 1 - age * 6;
      ctx.globalAlpha = Math.max(0, 0.75 - age * 0.85);
      ctx.drawImage(s.puffs[r], Math.round(COPTER_X - d - r - 1), Math.round(y - r - 1));
    }
    ctx.globalAlpha = 1;

    // copter, tilted along its path
    const y = path(cxw);
    const slope = (path(cxw + 3) - path(cxw - 3)) / 6;
    const deg = Math.max(-14, Math.min(14, (slope * 180) / Math.PI));
    const fi = Math.max(0, Math.min(4, Math.round(deg / 7) + 2));
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gHead, COPTER_X + 26 - 20, Math.round(y + slope * 26) - 20);
    ctx.drawImage(s.gIce, COPTER_X + 7 - 9, Math.round(y) - 1 - 9);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(s.copters[fi], COPTER_X - 16, Math.round(y) - 16);
    const ang = ((fi - 2) * 7 * Math.PI) / 180;
    const mastX = COPTER_X + 1 + Math.round(Math.sin(ang) * 5);
    const mastY = Math.round(y) - 6 + Math.round(Math.abs(ang) * 2);
    const len = 9 + Math.round(Math.abs(Math.cos(t * 40)) * 6);
    ctx.fillStyle = "rgba(230,220,210,0.9)";
    ctx.fillRect(mastX - len, mastY, len * 2 + 1, 1);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(mastX - 15, mastY - 1, 31, 1);
    ctx.fillStyle = "rgba(230,220,210,0.8)";
    if (Math.floor(t * 30) % 2) ctx.fillRect(COPTER_X - 15, Math.round(y) - 2 - Math.round(Math.sin(ang) * 12), 5, 1);
    else ctx.fillRect(COPTER_X - 13, Math.round(y) - 4 - Math.round(Math.sin(ang) * 12), 1, 5);

    // HUD
    ctx.fillStyle = "rgba(18,10,6,0.7)";
    ctx.fillRect(0, 0, PW, 7);
    const metres = 812 + Math.floor((t * SPEED) / 8);
    text(ctx, metres + " M", 2, 1, "#ffffff");
    text(ctx, "BEST 1460 M", PW - 2, 1, "#ffd23f", 1, "right");
}

export default scene({
  setup() {
    const s = build();
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 1.3, s));
    return s;
  },
  draw: render,
});
