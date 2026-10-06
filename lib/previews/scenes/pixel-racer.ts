import { PH, PW, mix, pad, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// A frame from the game: the same scanline pseudo-3D road (curves + hills)
// receding into the banded sunset, palms scaling past, traffic being
// overtaken and the red car's tail-lights glowing. Pure function of t.

const HZ = 42; // horizon row
const SEG = 200;
const ROAD_W = 1000;
const CAM_H = 1000;
const CAM_D = 1 / Math.tan((50 * Math.PI) / 180);
const PLAYER_Z = CAM_H * CAM_D;
const DRAW = 72;
const RUMBLE = 3;
const SPS = 24; // segments per second
const FOG_LV = 14;

const SKY = ["#1a0b2e", "#231038", "#2d1444", "#3a1c5c", "#4e2068", "#68266e", "#862c72", "#a83474", "#cc3e76", "#ef4a78", "#ff5c78", "#ff7774", "#ff9470", "#ffb36b"];
const FOG = "#e0607c";
const INK = "#12081f";
const ROADC = {
  grassL: "#3f1a5c",
  grassD: "#351652",
  roadL: "#4c4266",
  roadD: "#463c5e",
  rumbleL: "#fff0f4",
  rumbleD: "#ff4f7b",
  lane: "#ffe66d",
};

const curveAt = (i: number) => 2.4 * Math.sin(i / 70) + 1.5 * Math.sin(i / 23 + 1.3);
const hillAt = (i: number) => 1500 * Math.sin(i / 47) + 500 * Math.sin(i / 19 + 0.5);
// Background swing = integral of the curve over time (matches the game's heading).
const headingAt = (i: number) => -(2.4 * 70 * Math.cos(i / 70) + 1.5 * 23 * Math.cos(i / 23 + 1.3)) * 0.13;

type Img = ReturnType<typeof surface>;

function periodicRidge(w: number, r: Rng, terms: number[][]) {
  const ph = terms.map(() => r() * Math.PI);
  return (x: number) => {
    let v = 0;
    terms.forEach((t, i) => {
      v += t[1] * Math.pow(1 - Math.abs(Math.sin((Math.PI * t[0] * x) / w + ph[i])), t[2]);
    });
    return v;
  };
}

function car(body: string, dark: string, deep: string, light: string, wing: boolean, lean: number): Img {
  return surface(32, 16, (c) => {
    const R = (x: number, y: number, w: number, h: number, col: string) => rect(c, x, y, w, h, col);
    const M = (x: number, y: number, w: number, h: number, col: string) => (R(x, y, w, h, col), R(32 - x - w, y, w, h, col));
    const co = lean;
    R(2, 14, 28, 2, "rgba(12,4,24,0.55)");
    R(1, 9, 6, 6, "#15101b");
    R(25, 9, 6, 6, "#15101b");
    M(2, 11, 4, 1, "#2f2839");
    M(2, 13, 4, 1, "#2f2839");
    R(2, 10, 28, 3, deep);
    R(7, 12, 18, 2, "#1d1424");
    M(8, 12, 2, 1, "#d8d0e0");
    R(1, 6, 30, 5, body);
    R(1, 6, 30, 1, light);
    R(1, 10, 30, 1, dark);
    R(2, 7, 28, 3, "#1a0812");
    M(3, 7, 6, 3, "#ff3a46");
    M(4, 8, 3, 1, "#ffd27a");
    R(13, 10, 6, 2, "#f2ead6");
    R(3, 5, 26, 1, light);
    for (let y = 1; y <= 5; y++) {
      const half = 6 + Math.round((y - 1) * 0.75);
      R(16 - half + co, y, half * 2, 1, y === 1 ? "#ffb3bf" : body);
      if (y >= 2) R(16 - half + 1 + co, y, half * 2 - 2, 1, y === 2 ? "#46345e" : "#221834");
    }
    R(18 + co, 3, 1, 1, "#2de2e6");
    R(17 + co, 4, 1, 1, "#2de2e6");
    if (wing) {
      R(1 + co, 4, 30, 1, light);
      R(1 + co, 5, 30, 1, dark);
      R(1 + co, 3, 2, 4, deep);
      R(29 + co, 3, 2, 4, deep);
    }
    if (lean !== 0) R(lean < 0 ? 31 : 0, 6, 1, 5, dark);
  });
}

function palm(r: Rng, h: number, bend: number): Img {
  return surface(32, h, (c) => {
    const top = 9;
    for (let y = h - 1; y >= top; y--) {
      const t = (h - 1 - y) / (h - 1 - top);
      const cx = 16 + bend * t * t;
      const w = t > 0.6 ? 2 : 3;
      rect(c, Math.round(cx - w / 2), y, w, 1, (h - y) % 4 === 0 ? "#45203e" : "#6b3550");
      rect(c, Math.round(cx - w / 2) + w - 1, y, 1, 1, "#b0606e");
    }
    const tx = 16 + bend;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.97 + (i / 6) * Math.PI * 0.94 + (r() - 0.5) * 0.2;
      const len = 10 + r() * 4;
      const droop = 5 + r() * 4;
      for (let s = 0; s <= len; s++) {
        const k = s / len;
        const fx = Math.round(tx + Math.cos(a) * s);
        const fy = Math.round(top + Math.sin(a) * s * 0.55 + droop * k * k);
        if (s > 2 && s % 2 === 0) rect(c, fx, fy + 1, 1, 1 + Math.round(k * 2), "#0f4646");
        rect(c, fx, fy, 1, 1, s < len * 0.6 ? "#4cc8ae" : "#1f7a70");
      }
    }
    rect(c, tx - 1, top, 2, 2, "#4a1e3a");
  });
}

export default scene({
  setup(r) {
    const sky = surface(PW, HZ + 2, (c) => {
      const n = SKY.length;
      const bh = (HZ + 2) / n;
      for (let i = 0; i < n; i++) {
        const y0 = Math.round(i * bh);
        const y1 = Math.round((i + 1) * bh);
        rect(c, 0, y0, PW, y1 - y0, SKY[i]);
        if (i > 0) for (let x = (i & 1); x < PW; x += 2) rect(c, x, y0, 1, 1, SKY[i - 1]);
      }
    });
    const sunR = 22;
    const sun = surface(sunR * 2 + 1, sunR * 2 + 1, (c) => {
      const d = sunR * 2 + 1;
      const cut = new Uint8Array(d);
      let y = Math.round(sunR * 0.95);
      let gap = 1;
      let spc = 4;
      while (y < d) {
        for (let k = 0; k < gap && y + k < d; k++) cut[y + k] = 1;
        y += gap + spc;
        spc = Math.max(2, spc - 1);
        gap = Math.min(3, gap + 1);
      }
      for (let yy = 0; yy < d; yy++) {
        if (cut[yy]) continue;
        const dy = yy - sunR;
        const span = Math.floor(Math.sqrt(Math.max(0, sunR * sunR - dy * dy)));
        const t = yy / d;
        const col = t < 0.32 ? mix("#fff3a0", "#ffe66d", t / 0.32) : t < 0.62 ? mix("#ffe66d", "#ffb36b", (t - 0.32) / 0.3) : mix("#ffb36b", "#ff4f7b", (t - 0.62) / 0.38);
        rect(c, sunR - span, yy, span * 2 + 1, 1, col);
      }
    });
    const mw = 320;
    const far = periodicRidge(mw, r, [[3, 0.55, 1.6], [5, 0.35, 1.4], [11, 0.18, 1.2], [23, 0.08, 1]]);
    const mtn = surface(mw, 26, (c) => {
      let prev = 0;
      for (let x = 0; x < mw; x++) {
        const top = Math.round(26 - 3 - far(x) * 21);
        rect(c, x, top, 1, 26 - top, "#5c2170");
        rect(c, x, top, 1, top <= prev ? 2 : 1, top <= prev ? "#a8448a" : "#7a2c7e");
        prev = top;
      }
    });
    const near = periodicRidge(mw, r, [[4, 0.6, 0.5], [9, 0.3, 0.7], [19, 0.1, 1]]);
    const hills = surface(mw, 12, (c) => {
      for (let x = 0; x < mw; x++) {
        const top = Math.round(12 - 2 - near(x) * 8);
        rect(c, x, top, 1, 12 - top, "#3a1650");
        rect(c, x, top, 1, 1, "#5a2468");
        if (r() < 0.05 && top < 8) rect(c, x, top + 2, 1, 1, r() < 0.5 ? "#2de2e6" : "#ffe66d");
      }
    });
    const clouds = surface(mw, 24, (c) => {
      for (let i = 0; i < 9; i++) {
        const y = 1 + Math.floor(r() * 21);
        const x = Math.floor(r() * mw);
        const len = 12 + Math.floor(r() * 44);
        for (const o of [-mw, 0, mw]) {
          rect(c, x + o + 1, y + 1, len - 2, 1, "#c2407a");
          rect(c, x + o, y, len, 1, y > 12 ? "#ff8a8a" : "#ff6f8f");
          if (len > 20) rect(c, x + o + 2, y, len - 6, 1, "#ffc0a8");
        }
      }
    });
    const haze = surface(PW, 10, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 10);
      g.addColorStop(0, rgba(FOG, 0));
      g.addColorStop(1, rgba(FOG, 0.9));
      c.fillStyle = g;
      c.fillRect(0, 0, PW, 10);
    });
    const vignette = surface(PW, PH, (c) => {
      const g = c.createRadialGradient(PW / 2, PH * 0.55, 40, PW / 2, PH * 0.55, 105);
      g.addColorStop(0, "rgba(10,4,20,0)");
      g.addColorStop(1, "rgba(10,4,20,0.4)");
      c.fillStyle = g;
      c.fillRect(0, 0, PW, PH);
    });
    const fog: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(ROADC)) fog[k] = Array.from({ length: FOG_LV }, (_, i) => mix(v, FOG, i / (FOG_LV - 1)));
    const fogIdx = Array.from({ length: DRAW + 1 }, (_, n) => {
      const d = n / DRAW;
      return Math.round((1 - Math.exp(-d * d * 3.4)) * (FOG_LV - 1));
    });
    const player = [-1, 0, 1].map((l) => car("#e8233f", "#a0122c", "#6a0a20", "#ff5d72", true, l));
    const traffic = [
      car("#24bcc8", "#127080", "#0a4050", "#7af0f2", false, 0),
      car("#f2c23e", "#a8761e", "#6a4612", "#fff09a", false, 0),
      car("#8150d8", "#4a2a88", "#2c1658", "#b892ff", false, 0),
      car("#dcd2ec", "#8a80a4", "#5a5274", "#ffffff", false, 0),
    ];
    const palms = [palm(r, 56, 3), palm(r, 50, -3), palm(r, 60, 2)];
    const gate = surface(96, 34, (c) => {
      for (let y = 8; y < 34; y++) {
        const col = Math.floor((y - 8) / 3) % 2 ? "#2de2e6" : "#fff0f4";
        rect(c, 1, y, 4, 1, col);
        rect(c, 91, y, 4, 1, col);
      }
      rect(c, 0, 0, 96, 9, "#1a0b2e");
      for (let x = 0; x < 96; x += 3) for (let y = 1; y < 8; y += 3) if ((x + y) % 2 === 0) rect(c, x, y, 3, 3, "#fff4f8");
      rect(c, 0, 0, 96, 1, "#ff4f7b");
      rect(c, 0, 8, 96, 1, "#ff4f7b");
    });
    const radial = (size: number, col: string, a: number) =>
      surface(size, size, (c) => {
        const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        g.addColorStop(0, rgba(col, a));
        g.addColorStop(0.4, rgba(col, a * 0.4));
        g.addColorStop(1, rgba(col, 0));
        c.fillStyle = g;
        c.fillRect(0, 0, size, size);
      });
    const sunGlow = radial(96, "#ff8a6a", 0.5);
    const tailGlow = radial(16, "#ff2a3a", 0.9);
    const label = (str: string, col: string) => surface(str.length * 4 + 1, 6, (c) => text(c, str, 0, 0, col, 1, "left", INK));
    const digits = (col: string, sc: number) =>
      Array.from({ length: 10 }, (_, d) => surface(4 * sc, 6 * sc, (c) => text(c, String(d), 0, 0, col, sc, "left", INK)));
    const hud = {
      time: label("TIME", "#2de2e6"),
      kmh: label("KM/H", "#2de2e6"),
      white: digits("#ffffff", 1),
      yellow: digits("#ffe66d", 2),
      pink: digits("#ff4f7b", 2),
    };
    const state = { sky, sun, mtn, hills, clouds, haze, vignette, fog, fogIdx, player, traffic, palms, gate, sunGlow, tailGlow, hud };
    // Warm-up pass: pays the one-time JIT / first-blit cost here instead of in frame 1.
    paint(surface(PW, PH).getContext("2d") as CanvasRenderingContext2D, 0.4, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

type State = {
  sky: Img; sun: Img; mtn: Img; hills: Img; clouds: Img; haze: Img; vignette: Img;
  fog: Record<string, string[]>; fogIdx: number[]; player: Img[]; traffic: Img[]; palms: Img[]; gate: Img;
  sunGlow: Img; tailGlow: Img; hud: { time: Img; kmh: Img; white: Img[]; yellow: Img[]; pink: Img[] };
};

function paint(ctx: CanvasRenderingContext2D, t: number, s: State): void {
  {
    const z = t * SPS * SEG;
    const iz = z / SEG;
    const heading = headingAt(iz + PLAYER_Z / SEG);
    const W2 = PW / 2;

    // --- background
    ctx.drawImage(s.sky, 0, 0);
    const sunX = W2 - heading * 0.5;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.sunGlow, Math.round(sunX - 48), HZ - 13 - 48);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(s.sun, Math.round(sunX - 22), HZ - 13 - 22);
    const wrap = (img: Img, off: number, y: number) => {
      const w = img.width;
      const o = ((Math.round(off) % w) + w) % w;
      ctx.drawImage(img, -o, y);
      if (w - o < PW) ctx.drawImage(img, w - o, y);
    };
    wrap(s.clouds, heading * 0.17 + t * 1.5, 8);
    wrap(s.mtn, heading * 0.3, HZ - 25);
    wrap(s.hills, heading * 0.5 + 20, HZ - 10);
    rect(ctx, 0, HZ, PW, PH - HZ, FOG);
    ctx.drawImage(s.haze, 0, HZ - 9);

    // --- project segment edges
    const base = Math.floor(iz);
    const basePct = iz - base;
    const pi = Math.floor(iz + PLAYER_Z / SEG);
    const pp = iz + PLAYER_Z / SEG - pi;
    const camY = hillAt(pi) + (hillAt(pi + 1) - hillAt(pi)) * pp + CAM_H;
    const px = 0.2 * Math.sin(t * 0.55) - curveAt(pi) * 0.05;
    const camX = px * ROAD_W;
    const ex: number[] = [];
    const ey: number[] = [];
    const ew: number[] = [];
    const es: number[] = [];
    let x = 0;
    let dx = -curveAt(base) * basePct;
    for (let n = 0; n <= DRAW; n++) {
      const zr = (base + n) * SEG - z;
      const sc = zr > 0.5 ? CAM_D / zr : 0;
      ex.push(W2 + sc * (x - camX) * W2);
      ey.push(HZ + sc * (camY - hillAt(base + n)) * (PH - HZ));
      ew.push(sc * ROAD_W * W2);
      es.push(sc);
      x += dx;
      dx += curveAt(base + n);
    }

    // --- road rows, front to back
    const clip: number[] = [];
    let maxy = PH;
    for (let n = 0; n < DRAW; n++) {
      clip.push(maxy);
      if (es[n] === 0) continue;
      const fy = ey[n + 1];
      const ny = ey[n];
      if (fy >= ny) continue;
      const yTop = Math.max(0, Math.round(fy));
      if (yTop >= maxy) continue;
      const yBot = Math.min(maxy, Math.round(ny));
      const idx = base + n;
      const light = Math.floor(idx / RUMBLE) % 2 === 0;
      const f = s.fogIdx[n];
      rect(ctx, 0, yTop, PW, yBot - yTop, light ? s.fog.grassL[f] : s.fog.grassD[f]);
      const inv = 1 / (ny - fy);
      for (let y = yTop; y < yBot; y++) {
        const k = (y + 0.5 - fy) * inv;
        const cx = ex[n + 1] + (ex[n] - ex[n + 1]) * k;
        const w = ew[n + 1] + (ew[n] - ew[n + 1]) * k;
        const rw = w / 6;
        const a = Math.round(cx - w - rw);
        ctx.fillStyle = light ? s.fog.rumbleL[f] : s.fog.rumbleD[f];
        ctx.fillRect(a, y, Math.round(cx + w + rw) - a, 1);
        const a2 = Math.round(cx - w);
        ctx.fillStyle = light ? s.fog.roadL[f] : s.fog.roadD[f];
        ctx.fillRect(a2, y, Math.round(cx + w) - a2, 1);
        if (light && w > 4) {
          const lw = Math.max(1, Math.round(w / 34));
          ctx.fillStyle = s.fog.lane[f];
          ctx.fillRect(Math.round(cx - w / 3 - lw / 2), y, lw, 1);
          ctx.fillRect(Math.round(cx + w / 3 - lw / 2), y, lw, 1);
        }
      }
      maxy = yTop;
    }

    // --- traffic: overtaken in the side lanes
    const L = 64;
    type CarDraw = { n: number; p: number; x: number; img: Img };
    const cars: CarDraw[] = [];
    for (let k = 0; k < 3; k++) {
      const u = t * 9 + k * (L / 3) + 7;
      const cyc = Math.floor(u / L);
      const rel = L - (u - cyc * L); // segments ahead of the player
      const lane = (cyc + k) % 2 === 0 ? -2 / 3 : 2 / 3;
      const zc = rel + PLAYER_Z / SEG + basePct;
      const n = Math.floor(zc);
      if (n < 1 || n >= DRAW) continue;
      cars.push({ n, p: zc - n, x: lane, img: s.traffic[(cyc * 3 + k) % 4] });
    }

    // --- sprites back to front
    const blit = (img: Img, cx: number, by: number, dw: number, cl: number) => {
      const dh = (dw * img.height) / img.width;
      const x0 = Math.round(cx - dw / 2);
      const y0 = Math.round(by - dh);
      const w = Math.round(dw);
      const h = Math.round(dh);
      if (w < 1 || h < 1 || x0 > PW || x0 + w < 0) return;
      const vis = Math.min(h, Math.round(cl) - y0);
      if (vis <= 0) return;
      if (vis < h) ctx.drawImage(img, 0, 0, img.width, Math.max(1, (img.height * vis) / h), x0, y0, w, vis);
      else ctx.drawImage(img, x0, y0, w, h);
    };
    for (let n = DRAW - 1; n >= 1; n--) {
      if (es[n] === 0) continue;
      const idx = base + n;
      const sc = es[n];
      if (idx % 4 === 0) {
        const side = idx % 8 === 0 ? -1 : 1;
        const off = side * (1.38 + ((idx * 7919) % 10) / 14);
        const img = s.palms[(idx / 4) % 3];
        blit(img, ex[n] + sc * off * ROAD_W * W2, ey[n], 720 * sc * W2, clip[n]);
      }
      if (idx % 150 === 75) blit(s.gate, ex[n], ey[n], 2700 * sc * W2, clip[n]);
      for (const c of cars) {
        if (c.n !== n) continue;
        const csc = es[n] + (es[n + 1] - es[n]) * c.p;
        const cx = ex[n] + (ex[n + 1] - ex[n]) * c.p + csc * c.x * ROAD_W * W2;
        const cy = ey[n] + (ey[n + 1] - ey[n]) * c.p;
        const dw = 405 * csc * W2;
        blit(c.img, cx, cy, dw, clip[n]);
        if (dw > 5) {
          const gs = Math.max(4, dw * 0.45);
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(s.tailGlow, cx - dw * 0.31 - gs / 2, cy - dw * 0.26 - gs / 2, gs, gs);
          ctx.drawImage(s.tailGlow, cx + dw * 0.31 - gs / 2, cy - dw * 0.26 - gs / 2, gs, gs);
          ctx.globalCompositeOperation = "source-over";
        }
      }
    }

    // --- player car
    const cv = curveAt(pi);
    const frame = cv > 1.3 ? 2 : cv < -1.3 ? 0 : 1;
    const bounce = Math.floor(t * 7) % 9 === 0 ? 1 : 0;
    const cx = W2 - 16;
    const cy = PH - 17 - bounce;
    ctx.drawImage(s.player[frame], cx, cy);
    const lo = frame === 0 ? -1 : frame === 2 ? 1 : 0;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.75 + Math.sin(t * 9) * 0.08;
    ctx.drawImage(s.tailGlow, cx + 6 + lo - 8, cy + 8 - 8);
    ctx.drawImage(s.tailGlow, cx + 26 + lo - 8, cy + 8 - 8);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // speed lines at the edges
    for (let i = 0; i < 6; i++) {
      const a = i < 3 ? -Math.PI + 0.3 + i * 0.3 : -0.3 - (i - 3) * 0.3;
      const u = (i * 0.37 + t * 1.3) % 1;
      const r0 = 22 + u * u * 90;
      const len = 3 + u * 9;
      ctx.fillStyle = rgba("#ffffff", 0.4 * u);
      for (let k = 0; k < len; k += 1) {
        const sx = W2 + Math.cos(a) * (r0 + k);
        const sy = HZ - 4 + Math.sin(a) * (r0 + k) * 0.6;
        if (sx < 0 || sx >= PW || sy < 0) break;
        ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
      }
    }

    ctx.drawImage(s.vignette, 0, 0);

    // --- HUD
    const num = (str: string, set: Img[], x: number, y: number, adv: number) => {
      for (let i = 0; i < str.length; i++) ctx.drawImage(set[str.charCodeAt(i) - 48], x + i * adv, y);
    };
    const time = 59 - (Math.floor(t) % 40);
    ctx.drawImage(s.hud.time, 4, 3);
    num(String(time), time < 25 ? s.hud.pink : s.hud.yellow, 4, 10, 8);
    num(pad(12000 + Math.floor(t * 173), 7), s.hud.white, PW - 4 - 27, 3, 4);
    const kmh = 278 + Math.round(Math.sin(t * 0.8) * 9);
    num(String(kmh), s.hud.white, 4, PH - 15, 4);
    ctx.drawImage(s.hud.kmh, 17, PH - 15);
    for (let i = 0; i < 8; i++) {
      rect(ctx, 4 + i * 3, PH - 8, 2, 3, i < 6 ? "#2de2e6" : i < 7 ? "#ffe66d" : "#ff4f7b");
    }
  }
}

