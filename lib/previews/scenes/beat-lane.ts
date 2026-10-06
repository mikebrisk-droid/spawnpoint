import { PH, PW, pad, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// Seamless 2-bar loop at 120 BPM: notes stream down a synthwave highway and
// get hit perfectly on the beat, with sparkle bursts, a beat-pulsing sun and
// equalizer bars (same look as public/games/beat-lane).

const BEAT = 0.5;
const LOOP = 8 * BEAT;
const APPROACH = 1.25;
const VPX = 80;
const VPY = 21;
const JY = 74;
const LANE_W = 15;
const HW_L = 50;
const K = 4.5;
const BG = "#08041a";
const DEEP = "#1e0f45";
const PURPLE = "#9b5cff";
const PINK = "#ff4fd8";
const CYAN = "#4ff0ff";
const YELLOW = "#ffe066";
const WHITE = "#f4f0ff";
const LANE = [PINK, CYAN, YELLOW, "#b07cff"];

// [beat within the loop, lane]
const NOTES: [number, number][] = [
  [0, 0], [0.5, 1], [1, 2], [1.5, 1], [2, 3], [2.5, 2], [3, 0], [3, 3],
  [4, 1], [4.5, 2], [5, 3], [5.25, 2], [5.5, 1], [6, 0], [6.5, 1], [7, 2], [7.5, 3],
];

const sc = (d: number) => 1 / (1 + K * Math.max(-0.12, d));
const yAt = (d: number) => VPY + (JY - VPY) * sc(d);
const edge = (i: number, d: number) => VPX + (HW_L + i * LANE_W - VPX) * sc(d);

type Img = ReturnType<typeof surface>;
const GLOW: Record<string, Img> = {};
function glowSprite(c: string): Img {
  if (!GLOW[c]) {
    GLOW[c] = surface(48, 48, (x) => {
      const g = x.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0, rgba(c, 0.9));
      g.addColorStop(0.35, rgba(c, 0.32));
      g.addColorStop(1, rgba(c, 0));
      x.fillStyle = g;
      x.fillRect(0, 0, 48, 48);
    });
  }
  return GLOW[c];
}
function glow(ctx: Ctx, x: number, y: number, r: number, c: string, a: number) {
  if (a <= 0.01) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(glowSprite(c), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
// Text is cached as sprites (per-pixel glyph drawing is the hot path).
const TEXT: Record<string, Img> = {};
function textSprite(str: string, color: string, scale: number, shadow?: string): Img {
  const key = str + "|" + color + "|" + scale + "|" + (shadow || "");
  if (!TEXT[key]) {
    const w = (str.length * 4 - 1) * scale + scale + 1;
    const h = 5 * scale + scale + 1;
    TEXT[key] = surface(w, h, (x) => text(x, str, 0, 0, color, scale, "left", shadow));
  }
  return TEXT[key];
}
function stext(ctx: Ctx, str: string, x: number, y: number, color: string, scale = 1, align: "left" | "center" | "right" = "left", shadow?: string) {
  const w = (str.length * 4 - 1) * scale;
  let cx = Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x);
  // Digits are drawn one by one so numbers don't create a sprite per value.
  if (/^[0-9]+$/.test(str)) {
    for (const ch of str) {
      ctx.drawImage(textSprite(ch, color, scale, shadow), cx, Math.round(y));
      cx += 4 * scale;
    }
    return;
  }
  ctx.drawImage(textSprite(str, color, scale, shadow), cx, Math.round(y));
}

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface State {
  sky: Img;
  sun: Img;
  sparks: { dx: number; dy: number; s: number }[];
}

export default scene({
  setup(r: Rng) {
    const sky = surface(PW, PH, (x) => {
      const g = x.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, BG);
      g.addColorStop(0.16, "#1a0b3e");
      g.addColorStop(0.23, "#3a1670");
      g.addColorStop(0.25, DEEP);
      g.addColorStop(1, "#140a34");
      x.fillStyle = g;
      x.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 40; i++) rect(x, Math.floor(hash(i, 1) * PW), Math.floor(hash(i, 2) * 18), 1, 1, rgba(WHITE, 0.25 + hash(i, 3) * 0.6));
      for (let layer = 0; layer < 2; layer++) {
        x.fillStyle = layer ? "#2a1458" : "#1a0c3c";
        x.beginPath();
        x.moveTo(0, VPY + 1);
        for (let mx = 0; mx <= PW; mx += 2) {
          const h = (Math.sin(mx * 0.09 + layer * 2) * 0.5 + 0.5) * (layer ? 4 : 7) + hash(mx, layer) * 1.5;
          x.lineTo(mx, VPY + 0.5 - h);
        }
        x.lineTo(PW, VPY + 1);
        x.closePath();
        x.fill();
      }
      rect(x, 0, VPY, PW, 1, rgba(PINK, 0.7));
      // Static radial grid lines on the ground.
      for (let k = -9; k <= 9; k++) {
        x.strokeStyle = rgba(PURPLE, 0.3);
        x.lineWidth = 0.5;
        x.beginPath();
        x.moveTo(VPX + k * 0.6, VPY + 1);
        x.lineTo(VPX + k * 40, PH);
        x.stroke();
      }
    });
    const sun = surface(36, 24, (x) => {
      const r0 = 16;
      const sg = x.createLinearGradient(0, 18 - r0, 0, 18 + r0);
      sg.addColorStop(0, YELLOW);
      sg.addColorStop(0.55, "#ff8a6a");
      sg.addColorStop(1, PINK);
      x.fillStyle = sg;
      x.beginPath();
      x.arc(18, 18, r0, 0, Math.PI * 2);
      x.fill();
      x.globalCompositeOperation = "destination-out";
      for (let k = 0; k < 4; k++) x.fillRect(0, 20 + k * 3, 36, 1);
    });
    const sparks = Array.from({ length: 10 }, () => {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.6;
      return { dx: Math.cos(a), dy: Math.sin(a), s: 6 + r() * 12 };
    });
    const state: State = { sky, sun, sparks };
    const warm = surface(PW, PH);
    for (const wt of [0.1, 1.3, 2.6]) paint(warm.getContext("2d") as Ctx, wt, state);
    return state;
  },
  draw: (ctx, t, s) => paint(ctx, t, s),
});

function paint(ctx: Ctx, time: number, s: State) {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const sinceBeat = t % BEAT;
  const pulse = Math.exp(-sinceBeat * 8);

  ctx.drawImage(s.sky, 0, 0);

  // Sun.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PW, VPY + 1);
  ctx.clip();
  glow(ctx, VPX, VPY - 3, 46 + pulse * 6, PINK, 0.5 + pulse * 0.25);
  ctx.drawImage(s.sun, VPX - 18, VPY - 21);
  ctx.restore();

  // Ground grid scrolling with the beat.
  const ph = sinceBeat / BEAT;
  for (let j = 0; j < 10; j++) {
    const d = (j - ph) * (BEAT / APPROACH) * 0.5;
    if (d < -0.1) continue;
    const y = yAt(d);
    rect(ctx, 0, y, PW, 1, rgba(PURPLE, 0.12 + 0.3 * sc(d) + pulse * 0.08));
  }

  // EQ bars.
  const bandE = (b: number) => {
    const kick = Math.exp(-sinceBeat * 7);
    const snareBeat = Math.floor(t / BEAT) % 2 === 1 ? Math.exp(-sinceBeat * 6) : 0;
    const hat = Math.exp(-((t + BEAT / 2) % BEAT) * 10);
    return [kick, kick * 0.7 + 0.2, snareBeat + 0.15, 0.3 + 0.3 * Math.sin(t * 5 + b), hat * 0.8][b];
  };
  for (let b = 0; b < 5; b++) {
    const v = Math.min(1, bandE(b));
    const segs = 1 + Math.floor(v * 7);
    for (let side = 0; side < 2; side++) {
      const x = side ? PW - 6 - b * 5 : 2 + b * 5;
      for (let k = 0; k < segs; k++) rect(ctx, x, PH - 6 - k * 3, 4, 2, k < 3 ? CYAN : k < 6 ? PINK : YELLOW);
    }
  }

  // Highway.
  const far = 1.2;
  ctx.fillStyle = "rgba(14,6,36,0.88)";
  ctx.beginPath();
  ctx.moveTo(edge(0, far), yAt(far));
  ctx.lineTo(edge(4, far), yAt(far));
  ctx.lineTo(edge(4, -0.12), yAt(-0.12));
  ctx.lineTo(edge(0, -0.12), yAt(-0.12));
  ctx.closePath();
  ctx.fill();
  // Beat lines on the highway.
  for (let k = 0; k < 4; k++) {
    const bt = Math.ceil(t / BEAT + k) * BEAT;
    const d = (bt - t) / APPROACH;
    if (d > far) break;
    const bar = Math.round(bt / BEAT) % 4 === 0;
    rect(ctx, edge(0, d), yAt(d), edge(4, d) - edge(0, d), 1, rgba(bar ? CYAN : PURPLE, bar ? 0.6 : 0.35));
  }

  // Hits (lane beams + receptors flash) for notes in the last 0.3 s.
  const hits: { lane: number; k: number }[] = [];
  for (const [beat, lane] of NOTES) {
    for (const off of [-LOOP, 0]) {
      const k = t - (beat * BEAT + off);
      if (k >= 0 && k < 0.3) hits.push({ lane, k });
    }
  }
  for (const h of hits) {
    const a = (1 - h.k / 0.3) * 0.35;
    for (const [d0, aa] of [[0.6, 0.45], [0.25, 1]] as [number, number][]) {
      ctx.fillStyle = rgba(LANE[h.lane], a * aa);
      ctx.beginPath();
      ctx.moveTo(edge(h.lane, d0), yAt(d0));
      ctx.lineTo(edge(h.lane + 1, d0), yAt(d0));
      ctx.lineTo(edge(h.lane + 1, 0), JY);
      ctx.lineTo(edge(h.lane, 0), JY);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rails + lane lines.
  for (let e = 0; e <= 4; e++) {
    const rail = e === 0 || e === 4;
    ctx.strokeStyle = rail ? (e === 0 ? PINK : CYAN) : rgba(PURPLE, 0.5);
    ctx.lineWidth = rail ? 1 : 0.5;
    ctx.beginPath();
    ctx.moveTo(edge(e, far), yAt(far));
    ctx.lineTo(edge(e, -0.12), yAt(-0.12));
    ctx.stroke();
  }
  glow(ctx, edge(0, 0), JY, 10, PINK, 0.35 + pulse * 0.3);
  glow(ctx, edge(4, 0), JY, 10, CYAN, 0.35 + pulse * 0.3);

  // Notes.
  for (const [beat, lane] of NOTES) {
    for (const off of [0, LOOP]) {
      const nt = beat * BEAT + off;
      const d = (nt - t) / APPROACH;
      if (d > far || d < 0) continue;
      const s2 = sc(d);
      const y = yAt(d);
      const x0 = edge(lane, d);
      const x1 = edge(lane + 1, d);
      const w = (x1 - x0) * 0.86;
      const h = Math.max(1, 4.5 * s2);
      const cx = (x0 + x1) / 2;
      glow(ctx, cx, y, 4 + s2 * 8, LANE[lane], 0.6);
      rect(ctx, cx - w / 2, y - h / 2, w, h, LANE[lane]);
      if (h >= 2) rect(ctx, cx - w / 2 + 1, y - h / 2, w - 2, 1, "#ffffff");
    }
  }

  // Judgement line + receptors.
  rect(ctx, edge(0, 0), JY, edge(4, 0) - edge(0, 0), 1, rgba(WHITE, 0.8));
  for (let l = 0; l < 4; l++) {
    let on = 0;
    for (const h of hits) if (h.lane === l) on = Math.max(on, 1 - h.k / 0.3);
    const x0 = Math.round(edge(l, 0)) + 1;
    rect(ctx, x0, JY - 2, LANE_W - 2, 5, rgba(LANE[l], 0.15 + on * 0.6));
    rect(ctx, x0, JY - 2, LANE_W - 2, 1, LANE[l]);
    rect(ctx, x0, JY + 2, LANE_W - 2, 1, LANE[l]);
    if (on > 0) glow(ctx, x0 + LANE_W / 2, JY, 14, LANE[l], on * 0.8);
  }
  // Sparkles + rings.
  for (const h of hits) {
    const cx = edge(h.lane, 0) + LANE_W / 2;
    const k = h.k / 0.3;
    for (const p of s.sparks) {
      const dd = p.s * (1 - (1 - k) * (1 - k));
      rect(ctx, Math.round(cx + p.dx * dd), Math.round(JY + p.dy * dd + k * k * 4), 1, 1, k < 0.5 ? "#ffffff" : LANE[h.lane]);
    }
    ctx.strokeStyle = rgba(YELLOW, 1 - k);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(cx - 7 - k * 4, JY - 3 - k * 3, 14 + k * 8, 6 + k * 6);
  }

  // HUD: combo + judgement + score.
  let combo = 41;
  for (const [beat] of NOTES) if (t >= beat * BEAT) combo++;
  stext(ctx, String(combo), VPX, 33, "#d9d2ee", 2, "center", "#5a3a9a");
  stext(ctx, "COMBO", VPX, 45, "#45c8d8", 1, "center");
  const lastHit = hits.length ? Math.min(...hits.map((h) => h.k)) : 1;
  if (lastHit < 0.28) stext(ctx, "PERFECT", VPX, 56 - Math.round(Math.min(1, lastHit * 10) * 2), YELLOW, 1, "center", BG);
  stext(ctx, pad(83250 + combo * 300, 6), 3, 3, WHITE, 1, "left", PURPLE);
  stext(ctx, "BPM 120", PW - 3, 3, CYAN, 1, "right");
}
