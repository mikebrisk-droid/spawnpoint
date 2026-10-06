import { PH, PW, draw, fbm, pad, rect, rgba, scene, sprite, surface, text, type Rng } from "../engine.ts";

// Scripted attract loop: each 9 s cycle a gold-foil lander drops in from the
// top, brakes on its engine, drifts over one of three pads and touches down in
// a puff of dust; then a quick fade and the next lander targets another pad.

const CYCLE = 9;
const TOUCH = 5.4;
const SEG = 4;
const NS = PW / SEG;

const SPACE = "#05060a";
const DEEP = "#1b1f2b";
const RIM = "#a7b4c8";
const GOLD = "#ffe066";
const BLUE = "#5ab9ff";
const HOT = "#ff6b3d";

const LANDER = [
  ".....W.....",
  "....SSS....",
  "...SBBSS...",
  "...SSSSS...",
  "..GGGGGGG..",
  "..GHGGGHG..",
  "..ggggggg..",
  "..L.NNN.L..",
  ".L..NNN..L.",
  "L.........L",
  "FF.......FF",
];
const FLAME = [
  ["YWWWY", ".YWY.", ".OYO.", "..O..", "..O.."],
  ["YWWWY", ".YWY.", ".YOY.", ".OOO.", "..O..", "..O.."],
];

function smooth(s: number) {
  const k = Math.max(0, Math.min(1, s));
  return k * k * (3 - 2 * k);
}
function easeOut(s: number) {
  const k = Math.max(0, Math.min(1, s));
  return 1 - (1 - k) ** 3;
}

export default scene({
  setup(r) {
    const n = fbm(Math.floor(r() * 1e6), 3);
    const hts: number[] = [];
    for (let i = 0; i <= NS; i++) hts.push(Math.max(50, Math.min(84, 66 + (n(i * 0.2) - 0.5) * 56 + Math.sin(i * 0.55) * 3)));
    const pads = [
      { i0: 5, w: 4, mult: 2 },
      { i0: 17, w: 3, mult: 5 },
      { i0: 29, w: 5, mult: 1 },
    ].map((p) => {
      let y = 0;
      for (let i = p.i0; i <= p.i0 + p.w; i++) y = Math.max(y, hts[i]);
      y = Math.round(Math.min(80, Math.max(58, y - 1)));
      for (let i = p.i0; i <= p.i0 + p.w; i++) hts[i] = y;
      return { x0: p.i0 * SEG, x1: (p.i0 + p.w) * SEG, y, mult: p.mult };
    });
    const ground = (x: number) => {
      const i = Math.max(0, Math.min(NS - 1, Math.floor(x / SEG)));
      const f = (x - i * SEG) / SEG;
      return hts[i] + (hts[i + 1] - hts[i]) * f;
    };

    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, PH);
      g.addColorStop(0, "#07080f");
      g.addColorStop(0.5, "#10131d");
      g.addColorStop(0.75, DEEP);
      g.addColorStop(1, DEEP);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      for (let i = 0; i < 4; i++) {
        const gx = 20 + i * 40;
        const gg = ctx.createRadialGradient(gx, 18 + i * 6, 0, gx, 18 + i * 6, 36);
        gg.addColorStop(0, "rgba(100,120,190,0.08)");
        gg.addColorStop(1, "rgba(100,120,190,0)");
        ctx.fillStyle = gg;
        ctx.fillRect(0, 0, PW, PH);
      }
      for (let i = 0; i < 70; i++) {
        const b = r();
        rect(ctx, Math.floor(r() * PW), Math.floor(r() * 56), 1, 1, b > 0.85 ? "#ffffff" : b > 0.45 ? "rgba(214,222,234,0.75)" : "rgba(167,180,200,0.45)");
      }
      // The Earth.
      const ex = 128;
      const ey = 19;
      const er = 10;
      const atm = ctx.createRadialGradient(ex, ey, er * 0.8, ex, ey, er * 2.1);
      atm.addColorStop(0, "rgba(90,185,255,0.45)");
      atm.addColorStop(1, "rgba(90,185,255,0)");
      ctx.fillStyle = atm;
      ctx.fillRect(ex - er * 2.2, ey - er * 2.2, er * 4.4, er * 4.4);
      const lands = [
        [-4, -4, 4.5, 3],
        [3, 1, 3.5, 4.5],
        [-5, 4, 3, 2],
        [5, -6, 2.5, 1.5],
      ];
      const clouds = [
        [-7, -1, 5],
        [-1, 6, 6],
        [0, -8, 4],
        [4, 4, 3],
      ];
      for (let y = -er; y <= er; y++) {
        for (let x = -er; x <= er; x++) {
          const d = Math.hypot(x, y);
          if (d > er + 0.3) continue;
          let c = "#1d5fb8";
          for (const [lx, ly, rx, ry] of lands) {
            const q = ((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2;
            if (q <= 1) c = q < 0.35 ? "#a8925a" : "#4f9a4a";
          }
          for (const [cx, cy, w] of clouds) if (y === cy && x >= cx && x < cx + w) c = "#f2f6ff";
          const lit = (x + y * 0.8) / er;
          if (lit > 0.55) c = "#06102a";
          else if (lit > 0.2) c = c === "#1d5fb8" ? "#143f80" : c === "#f2f6ff" ? "#9aa8c8" : "#2c4a3a";
          else if (d > er - 1.2) c = c === "#1d5fb8" ? "#6fc0ff" : c;
          rect(ctx, ex + x, ey + y, 1, 1, c);
        }
      }
      // Far ridge.
      for (let x = 0; x < PW; x++) {
        const h = Math.round(54 + Math.sin(x * 0.06 + 2) * 4 + Math.sin(x * 0.17) * 2);
        rect(ctx, x, h, 1, PH - h, "#191d29");
      }
      // Moonscape.
      for (let x = 0; x < PW; x++) {
        const h = Math.round(ground(x + 0.5));
        const gg = ctx.createLinearGradient(0, h, 0, PH);
        gg.addColorStop(0, "#7c879e");
        gg.addColorStop(0.25, "#5a6479");
        gg.addColorStop(1, "#2c3244");
        ctx.fillStyle = gg;
        ctx.fillRect(x, h, 1, PH - h);
        rect(ctx, x, h, 1, 1, RIM);
      }
      for (let k = 0; k < 16; k++) {
        const cx = r() * PW;
        const top = ground(cx);
        const cy = top + 5 + r() * (PH - top - 4);
        const rr = 2 + r() * 4;
        for (let dy = -rr * 0.5; dy <= rr * 0.5; dy++) {
          const span = Math.sqrt(Math.max(0, 1 - (dy / (rr * 0.5)) ** 2)) * rr;
          rect(ctx, cx - span, cy + dy, span * 2, 1, "rgba(28,32,46,0.55)");
        }
        rect(ctx, cx - rr * 0.6, cy + rr * 0.45, rr * 1.2, 1, "rgba(200,210,228,0.45)");
      }
      for (let k = 0; k < 220; k++) {
        const x = Math.floor(r() * PW);
        const y = Math.floor(ground(x) + 2 + r() * 30);
        if (y < PH) rect(ctx, x, y, 1, 1, r() < 0.5 ? "rgba(167,180,200,0.25)" : "rgba(10,12,20,0.3)");
      }
      for (const p of pads) {
        rect(ctx, p.x0, p.y, p.x1 - p.x0, 1, "#b9c3d6");
        rect(ctx, p.x0 + 1, p.y + 1, p.x1 - p.x0 - 2, 2, "#2a3042");
        const label = "x" + p.mult;
        rect(ctx, (p.x0 + p.x1) / 2 - 5, p.y + 4, 10, 7, "rgba(5,6,10,0.6)");
        text(ctx, label, (p.x0 + p.x1) / 2, p.y + 5, p.mult >= 5 ? HOT : p.mult >= 2 ? GOLD : BLUE, 1, "center");
      }
    });

    const glowOf = (c: string, rad: number, a: number) =>
      surface(rad * 2, rad * 2, (ctx) => {
        const g = ctx.createRadialGradient(rad, rad, 0, rad, rad, rad);
        g.addColorStop(0, rgba(c, a));
        g.addColorStop(0.45, rgba(c, a * 0.35));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, rad * 2, rad * 2);
      });

    return {
      bg,
      pads,
      ground,
      lander: sprite(LANDER, { W: "#ffffff", S: "#d6deea", B: BLUE, G: GOLD, H: "#fff6c8", g: "#b8860b", L: "#b9c3d6", N: "#5c6478", F: "#e6ebf3" }),
      flames: FLAME.map((rows) => sprite(rows, { Y: GOLD, W: "#ffffff", O: HOT })),
      glowF: glowOf(GOLD, 12, 0.55),
      glowP: glowOf(HOT, 6, 0.8),
      glowB: glowOf(BLUE, 6, 0.8),
    };
  },

  draw(ctx, t, s) {
    const tt = Math.max(0, t) + 1.8; // start mid-descent
    const k = Math.floor(tt / CYCLE);
    const c = tt - k * CYCLE;
    const p = s.pads[[1, 0, 2][k % 3]];
    ctx.drawImage(s.bg, 0, 0);

    // Pad beacons.
    for (let i = 0; i < s.pads.length; i++) {
      const q = s.pads[i];
      const on = Math.floor(tt * 3 + i) % 2 === 0;
      const gl = q.mult >= 5 ? s.glowP : s.glowB;
      if (on) {
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(gl, q.x0 - 6, q.y - 7);
        ctx.drawImage(gl, q.x1 - 6, q.y - 7);
        ctx.globalCompositeOperation = "source-over";
      }
      rect(ctx, q.x0, q.y - 1, 1, 1, on ? "#ffffff" : q.mult >= 5 ? HOT : BLUE);
      rect(ctx, q.x1 - 1, q.y - 1, 1, 1, on ? "#ffffff" : q.mult >= 5 ? HOT : BLUE);
    }

    // Lander trajectory: drift over the pad, smooth-step down to touchdown.
    const px = (p.x0 + p.x1) / 2;
    const side = k % 2 ? 1 : -1;
    const sx = px + side * 46;
    const x = sx + (px - sx) * easeOut(c / 4.2);
    const y0 = -12;
    const y1 = p.y - 11;
    const y = c < TOUCH ? y0 + (y1 - y0) * smooth(c / TOUCH) : y1;
    const thrust = c > 1.1 && c < TOUCH;
    const lx = Math.round(x - 5);
    const ly = Math.round(y);

    // Dust kicked up near the ground, and the touchdown puff.
    const alt = p.y - (y + 11);
    if (thrust && alt < 14) {
      const kk = 1 - alt / 14;
      for (let i = 0; i < 10; i++) {
        const ph = (tt * 2.2 + i * 0.37) % 1;
        const dir = i % 2 ? 1 : -1;
        const dx = dir * (3 + ph * 22 * kk);
        rect(ctx, px + dx + ((i * 3) % 5) - 2, p.y - 1 - Math.sin(ph * Math.PI) * 4 * kk, 1, 1, rgba(i % 3 ? RIM : "#ffffff", (1 - ph) * kk));
      }
    }
    const since = c - TOUCH;
    if (since >= 0 && since < 0.8) {
      for (let i = 0; i < 14; i++) {
        const a = Math.PI + (i / 13) * Math.PI;
        const d = 3 + since * (14 + (i % 4) * 5);
        rect(ctx, px + Math.cos(a) * d, p.y - 1 + Math.sin(a) * d * 0.35, 1, 1, rgba(i % 2 ? RIM : GOLD, 1 - since / 0.8));
      }
    }

    // Lander + flame.
    if (thrust) {
      const fl = s.flames[Math.floor(tt * 14) % 2];
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.glowF, lx + 5 - 12, ly + 12 - 12);
      ctx.globalCompositeOperation = "source-over";
      draw(ctx, fl, lx + 3, ly + 9);
    }
    draw(ctx, s.lander, lx, ly);

    if (since >= 0.2 && since < 2.6) {
      const a = Math.min(1, (since - 0.2) * 4, (2.6 - since) * 3);
      text(ctx, "TOUCHDOWN", PW / 2, 30, rgba(GOLD, a), 2, "center", rgba(SPACE, a));
      text(ctx, "x" + p.mult + "  +" + p.mult * 100, PW / 2, 43, rgba("#d6deea", a), 1, "center");
    }

    // HUD.
    const landings = 7 + k;
    text(ctx, "SCORE " + pad(landings * 230, 5), 3, 2, "#d6deea");
    text(ctx, "FUEL", 62, 2, "#7d889c");
    const fuel = 0.82 - (c / CYCLE) * 0.25 + (since > 0 ? 0.12 : 0);
    rect(ctx, 79, 2, 34, 4, "rgba(167,180,200,0.25)");
    rect(ctx, 79, 2, Math.round(34 * fuel), 4, fuel < 0.5 ? GOLD : BLUE);
    if (!thrust || alt > 30) {
      text(ctx, "ALT " + Math.max(0, Math.round(alt)), 3, 10, "#7d889c");
    } else text(ctx, "ALT " + Math.max(0, Math.round(alt)), 3, 10, GOLD);

    // Cycle fade.
    const fade = c > CYCLE - 0.35 ? (c - (CYCLE - 0.35)) / 0.35 : c < 0.3 && k > 0 ? 1 - c / 0.3 : 0;
    if (fade > 0) {
      ctx.fillStyle = rgba(SPACE, Math.min(1, fade));
      ctx.fillRect(0, 0, PW, PH);
    }
  },
});
