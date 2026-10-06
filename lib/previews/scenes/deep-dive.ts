import { PH, PW, rgba, scene, sprite, surface, text, type Ctx } from "../engine.ts";

// A scripted 12 s dive, pure in t: the sub leaves the surface, torpedoes a
// shark, scoops up a diver and surfaces to refill its air. Everything ambient
// (rays, kelp, fish, bubbles) is periodic over the same loop.

const LOOP = 12;
const TAU = Math.PI * 2;
const SURF = 13;
const SEABED = 82;

// Sub keyframes [t, x, y] (closed loop; Catmull-Rom between them).
const KEYS: [number, number, number][] = [
  [0, 50, 15], [1.6, 54, 40], [3.0, 58, 60], [4.6, 72, 48], [6.6, 90, 60], [8.4, 98, 70], [10.0, 76, 44], [11.0, 58, 16],
];
function subAt(t: number): [number, number] {
  const tt = ((t % LOOP) + LOOP) % LOOP;
  const n = KEYS.length;
  let i = 0;
  while (i < n - 1 && KEYS[i + 1][0] <= tt) i++;
  const k0 = KEYS[(i - 1 + n) % n];
  const k1 = KEYS[i];
  const k2 = KEYS[(i + 1) % n];
  const k3 = KEYS[(i + 2) % n];
  const t1 = k1[0];
  const t2 = i + 1 < n ? k2[0] : LOOP;
  const u = (tt - t1) / (t2 - t1);
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  return [cr(k0[1], k1[1], k2[1], k3[1]), cr(k0[2], k1[2], k2[2], k3[2])];
}

const FIRE_T = 3.0;
const TORP_V = 150;
const SHARK_V = 42;
const SHARK_Y = 60;
// torpedo (from x = 69) meets the shark (from x = 172 at t = 1) here:
const HIT_TAU = (172 - SHARK_V * (FIRE_T - 1) - 69) / (TORP_V + SHARK_V);
const HIT_T = FIRE_T + HIT_TAU;
const HIT_X = 69 + TORP_V * HIT_TAU;
const PICK_T = 8.4;
const DIVER_Y = 70;
const DIVER_V = (172 - 98) / (PICK_T - 3.5);
const DELIVER_T = 11.2;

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
    const subRows = (prop: string) =>
      [
        ".........kk.........",
        ".........kyk........",
        "......kkkkyyk.......",
        "...kkkyyyyyyykkk....",
        "..kyYYYYYYYYYyyyk...",
        prop[0] + "kyYyyyyyykwwkyyyk.",
        prop + "kyyyyyyykwbwkyyyk",
        prop[0] + "kyyyyyyyykwwkyyyk.",
        "..kyyoooooooooyk....",
        "...kkooooooookk.....",
        ".....kkkkkkkk.......",
      ].map((r) => (r + "....................").slice(0, 20));
    const subPal = { k: "#3a2a08", y: "#ffd23f", Y: "#fff3a0", o: "#d09a14", w: "#7ff0e0", b: "#ffffff", p: "#9ab8c8" };
    const sub = ["k.", "kp", ".k"].map((p) => sprite(subRows(p), subPal));
    const sharkPal = { k: "#0a1a2a", s: "#7a96b0", S: "#a8c0d4", w: "#e8f0f8", e: "#ff6b9d", t: "#ffffff" };
    const shark = [
      sprite(["..........kk..........", ".........kSk..........", "k.......kSSk..........", "kk....kkSSSSkkkkk.....", "kSk.kkSSSSSSSSSSSkk...",
        "kSSkSSSSSSSSSSSSSSSkk.", "kSsssssssssssssssseSk.", "kSk.kssswwwwwwwwssskkk", "kk...kkwwwwwwwwtktkt..", "k......kkkkkkkkk......"], sharkPal),
      sprite(["..........kk..........", ".........kSk..........", ".........kSk..........", "......kkkSSSkkkkk.....", "kk..kkSSSSSSSSSSSkk...",
        "kSkkSSSSSSSSSSSSSSSkk.", "kSSsssssssssssssssseSk", "kSk.kssswwwwwwwwssskk.", "kk...kkwwwwwwwwtktkt..", ".......kkkkkkkkk......"], sharkPal),
    ];
    const jPal = { k: "#5a1a3a", p: "#ff6b9d", P: "#ffc2d8", w: "#ffffff", t: "#ff9abd" };
    const jelly = [
      sprite(["...kkkkk...", "..kPPPPpk..", ".kPPwPpppk.", ".kPpppppppk", "kpppppppppk", "kkpkpkpkpkk", ".t.t.t.t.t.", ".t..t..t.t.", "..t.t.t..t.", "..t..t..t.."], jPal),
      sprite(["...........", "...kkkkk...", "..kPPPPpk..", ".kPPwPpppk.", "kpppppppppk", "kkpkpkpkpkk", "t.t..t.t..t", ".t.t..t..t.", ".t..t.t.t..", "t..t...t..t"], jPal),
    ];
    const dPal = { k: "#0a1a2a", s: "#ffd1a8", m: "#7ff0e0", M: "#ffffff", d: "#1f4a78", o: "#ff6b9d", y: "#ffd23f", Y: "#fff3b0", f: "#2bb3ff" };
    const diver = [
      sprite(["..........kkk...", "......kkkkksssk.", ".f...kYyyykmmMk.", "ffkkkkddddddkkss", "ff..kddoooodk...", ".....kkkkkkk...."], dPal),
      sprite(["..........kkk...", "ff....kkkkksssk.", "ff...kYyyykmmMk.", ".fkkkkddddddkkss", "....kddoooodk...", ".f...kkkkkkk...."], dPal),
    ];
    const chest = sprite(
      [".kkkkkkkkkk.", "kbbbbbbbbbbk", "kbBBBBBBBBbk", "kkkkkyykkkkk", "kbbbbyybbbbk", "kbbbbbbbbbbk", "kbbbbbbbbbbk", ".kkkkkkkkkk."],
      { k: "#2a1408", b: "#8a5a2a", B: "#b07a3f", y: "#ffd23f" },
    );
    const diverIcon = sprite([".kkk.", "kmmMk", ".kok.", "kdodk", ".k.k."], { k: "#0a1a2a", m: "#7ff0e0", M: "#ffffff", o: "#ff6b9d", d: "#1f4a78" });
    const diverOff = sprite([".kkk.", "kkkkk", ".kkk.", "kkkkk", ".k.k."], { k: "#18344e" });

    const back = surface(PW, PH, (x: Ctx) => {
      const sky = x.createLinearGradient(0, 0, 0, SURF);
      sky.addColorStop(0, "#2a6aa8");
      sky.addColorStop(1, "#9ad8ff");
      x.fillStyle = sky;
      x.fillRect(0, 0, PW, SURF);
      const w = x.createLinearGradient(0, SURF, 0, PH);
      w.addColorStop(0, "#2a96d0");
      w.addColorStop(0.3, "#167ab4");
      w.addColorStop(0.75, "#0a4a80");
      w.addColorStop(1, "#06305a");
      x.fillStyle = w;
      x.fillRect(0, SURF, PW, PH - SURF);
      x.fillStyle = "rgba(6,40,80,0.55)";
      for (let px = 0; px < PW; px++) {
        const h = 10 + Math.sin(px * 0.06 + 1) * 5 + Math.pow(Math.max(0, Math.sin(px * 0.035 + 2)), 8) * 20;
        x.fillRect(px, SEABED - Math.round(h), 1, Math.round(h));
      }
      for (let px = 0; px < PW; px++) {
        const top = SEABED - 2 + Math.round(Math.sin(px * 0.11) * 1.5 + Math.sin(px * 0.31 + 1) * 1);
        x.fillStyle = "#1f5a6a";
        x.fillRect(px, top, 1, PH - top);
        x.fillStyle = "#5fb0a8";
        x.fillRect(px, top, 1, 1);
        x.fillStyle = "#2f7a80";
        x.fillRect(px, top + 1, 1, 2);
      }
      for (let i = 0; i < 26; i++) {
        x.fillStyle = i % 3 ? "#174a58" : "#6fc0b8";
        x.fillRect((i * 37) % PW, SEABED + 3 + ((i * 7) % 5), 1 + (i % 2), 1);
      }
    });
    const glows = { gold: makeGlow("#ffd23f", 12, 0.6), pink: makeGlow("#ff6b9d", 11, 0.6), aqua: makeGlow("#7ff0e0", 6, 0.7), boom: makeGlow("#ffe6a0", 16, 0.9), gSub: makeGlow("#ffd23f", 14, 0.3) };
    surface(PW, PH, (x) => {
      for (const img of [back, ...sub, ...shark, ...jelly, ...diver, chest, diverIcon, diverOff, ...Object.values(glows)]) x.drawImage(img, 0, 0);
    });
    return { back, sub, shark, jelly, diver, chest, diverIcon, diverOff, ...glows };
}
type State = ReturnType<typeof build>;

function render(ctx: Ctx, t: number, s: State) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const cycle = Math.floor(t / LOOP);
    const w = (k: number, ph = 0) => Math.sin((lt / LOOP) * TAU * k + ph);
    ctx.drawImage(s.back, 0, 0);

    // light rays
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      const x0 = 14 + i * 40;
      const sway = w(1 + (i % 2), i) * 10;
      const a = 0.09 + w(2, i * 2) * 0.03;
      ctx.fillStyle = rgba("#b8f0ff", a);
      ctx.beginPath();
      ctx.moveTo(x0, SURF);
      ctx.lineTo(x0 + 7 + (i % 2) * 4, SURF);
      ctx.lineTo(x0 + 24 + sway, SEABED);
      ctx.lineTo(x0 + 10 + sway, SEABED);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    // fish schools (period: 240 px every 12 s)
    for (let sc = 0; sc < 2; sc++) {
      const dir = sc ? -1 : 1;
      const base = (((lt * 20 + sc * 120) % 240) + 240) % 240 - 40;
      const x0 = dir > 0 ? base : PW - base;
      const y0 = sc ? 30 : 52;
      for (let k = 0; k < 7; k++) {
        const fx = Math.round(x0 - dir * ((k % 3) * 8 + Math.floor(k / 3) * 4));
        const fy = Math.round(y0 + (k % 3) * 4 - (k % 2) * 2 + w(6, k) * 1.5);
        ctx.fillStyle = sc ? "#3a9ad0" : "#2a7ab8";
        ctx.fillRect(fx - 2, fy, 5, 2);
        ctx.fillRect(fx - dir * 3, fy - 1 + (Math.floor(lt * 8 + k) % 2), 1, 3 - (Math.floor(lt * 8 + k) % 2));
        ctx.fillStyle = "#a8e4ff";
        ctx.fillRect(fx + dir, fy, 1, 1);
      }
    }

    // kelp (two batched passes: stalks, then highlights)
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass ? "#7ff0b0" : "#2f9a6a";
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const kx = 6 + i * 18 + ((i * 7) % 6);
        const h = 12 + ((i * 11) % 14);
        for (let k = 0; k < h; k++) {
          if ((k % 5 === 0) !== (pass === 1)) continue;
          const x = Math.round(kx + Math.sin((lt / LOOP) * TAU * 3 + i + k * 0.2) * (k * 0.16));
          ctx.rect(x, SEABED - k, 2, 1);
          if (k % 6 === 3) ctx.rect(x + (k % 12 === 3 ? 2 : -2), SEABED - k, 2, 1);
        }
      }
      ctx.fill();
    }
    // treasure
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.7 + w(4) * 0.3;
    ctx.drawImage(s.gold, 132 - 12, SEABED - 5 - 12);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(s.chest, 126, SEABED - 8);

    // jellyfish
    const jel = [[120, 34, 0], [140, 58, 2]];
    for (const [jx0, jy0, ph] of jel) {
      const jx = jx0 + w(1, ph) * 6;
      const jy = jy0 + w(5, ph) * 4;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.pink, Math.round(jx) - 11, Math.round(jy) - 12);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(s.jelly[(lt * 1.4 + ph) % 1 < 0.3 ? 1 : 0], Math.round(jx) - 5, Math.round(jy) - 5);
    }

    // diver swimming in from the right until the sub scoops them up
    if (lt >= 3.5 && lt < PICK_T) {
      const dx = 172 - DIVER_V * (lt - 3.5);
      const dy = DIVER_Y + Math.sin(lt * 2.4) * 1.5;
      ctx.save();
      ctx.translate(Math.round(dx) + 8, Math.round(dy) - 3);
      ctx.scale(-1, 1);
      ctx.drawImage(s.diver[Math.floor(lt * 5) % 2], 0, 0);
      ctx.restore();
    }

    // shark and the torpedo that stops it
    if (lt >= 1 && lt < HIT_T) {
      const sx = 172 - SHARK_V * (lt - 1);
      const sy = SHARK_Y + Math.sin(lt * 3) * 1.5;
      ctx.save();
      ctx.translate(Math.round(sx) + 11, Math.round(sy) - 5);
      ctx.scale(-1, 1);
      ctx.drawImage(s.shark[Math.floor(lt * 6) % 2], 0, 0);
      ctx.restore();
    }
    if (lt >= FIRE_T && lt < HIT_T) {
      const tx = 69 + TORP_V * (lt - FIRE_T);
      ctx.fillStyle = "#c8d8e8";
      ctx.fillRect(Math.round(tx) - 3, SHARK_Y + 1, 7, 2);
      ctx.fillStyle = "#ff6b9d";
      ctx.fillRect(Math.round(tx) + 3, SHARK_Y + 1, 1, 2);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(s.aqua, Math.round(tx) - 6 - 5, SHARK_Y + 2 - 6);
      ctx.globalCompositeOperation = "source-over";
      for (let k = 1; k < 6; k++) {
        ctx.fillStyle = rgba("#dff6ff", 0.7 - k * 0.1);
        ctx.fillRect(Math.round(tx - k * 6), Math.round(SHARK_Y + 1 - k * 1.5 - Math.sin(k) * 1), 1, 1);
      }
    }
    if (lt >= HIT_T && lt < HIT_T + 0.8) {
      const k = (lt - HIT_T) / 0.8;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(s.boom, Math.round(HIT_X) - 16, SHARK_Y - 16);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const r = 3 + k * 16;
        ctx.fillStyle = ["#ffd23f", "#ffffff", "#ff6b9d", "#7ff0e0"][i % 4];
        ctx.fillRect(Math.round(HIT_X + Math.cos(a) * r), Math.round(SHARK_Y + Math.sin(a) * r * 0.8 - k * 6), 1, 1);
      }
      if (k < 0.7) text(ctx, "+50", Math.round(HIT_X), Math.round(SHARK_Y - 10 - k * 8), "#ffffff", 1, "center", "#021022");
    }

    // the sub (faces the way it's moving), with its bubble wake
    const [x, y] = subAt(lt);
    const [px] = subAt(lt - 0.15);
    const face = x >= px ? 1 : -1;
    for (let k = 1; k <= 8; k++) {
      const [bx, by] = subAt(lt - k * 0.18);
      const rise = k * 2.2;
      if (by - rise < SURF + 1) continue;
      ctx.fillStyle = rgba("#dff6ff", Math.max(0, 0.85 - k * 0.09));
      const r = k % 3 === 0 ? 2 : 1;
      ctx.fillRect(Math.round(bx - face * 10 + Math.sin(k * 1.7 + lt * 4) * 1.5), Math.round(by + 1 - rise), r, r);
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gSub, Math.round(x) - 14, Math.round(y) - 14);
    // headlight
    ctx.fillStyle = "rgba(127,240,224,0.12)";
    ctx.beginPath();
    ctx.moveTo(x + face * 11, y - 1);
    ctx.lineTo(x + face * 52, y - 12);
    ctx.lineTo(x + face * 52, y + 13);
    ctx.lineTo(x + face * 11, y + 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    const img = s.sub[Math.floor(lt * 10) % 3];
    const surfaced = y < SURF + 5;
    const bob = surfaced ? Math.round(Math.sin(lt * 3)) : 0;
    if (face > 0) ctx.drawImage(img, Math.round(x) - 10, Math.round(y) - 6 + bob);
    else {
      ctx.save();
      ctx.translate(Math.round(x) + 10, Math.round(y) - 6 + bob);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
    if (lt >= PICK_T && lt < PICK_T + 0.6) {
      const k = (lt - PICK_T) / 0.6;
      text(ctx, "DIVER!", Math.round(x), Math.round(y - 12 - k * 6), "#7ff0e0", 1, "center", "#021022");
    }
    if (lt >= DELIVER_T && lt < DELIVER_T + 0.7) text(ctx, "+100", Math.round(x), Math.round(SURF - 9 + (lt - DELIVER_T) * -4 + 6), "#7ff0e0", 1, "center", "#021022");

    // surface line (batched)
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass ? "rgba(130,215,255,0.55)" : "rgba(225,250,255,0.9)";
      ctx.beginPath();
      for (let sx = 0; sx < PW; sx += 2) {
        const wy = SURF + Math.round(Math.sin(sx * 0.1 + (lt / LOOP) * TAU * 4) * 1 + Math.sin(sx * 0.27 - (lt / LOOP) * TAU * 6) * 0.7);
        if (pass) ctx.rect(sx, wy, 2, 2);
        else ctx.rect(sx, wy - 1, 2, 1);
      }
      ctx.fill();
    }

    // HUD: score, air, divers aboard
    const o2 = lt < 11 ? 100 - (lt / 11) * 44 : 56 + ((lt - 11) / 1) * 44;
    const score = 4210 + cycle * 150 + (lt >= HIT_T ? 50 : 0) + (lt >= DELIVER_T ? 100 : 0);
    text(ctx, String(score).padStart(6, "0"), 2, 2, "#ffffff", 1, "left", "#0a2a4a");
    text(ctx, "O2", 58, 2, o2 < 50 ? "#ffd23f" : "#7ff0e0", 1, "left", "#0a2a4a");
    ctx.fillStyle = "#06305a";
    ctx.fillRect(68, 2, 42, 5);
    ctx.fillStyle = o2 < 50 ? "#ffd23f" : "#7ff0e0";
    ctx.fillRect(69, 3, Math.round(40 * (o2 / 100)), 3);
    const aboard = lt >= PICK_T && lt < DELIVER_T ? 1 : 0;
    for (let i = 0; i < 3; i++) ctx.drawImage(i < aboard ? s.diverIcon : s.diverOff, 120 + i * 7, 1);
}

export default scene({
  setup() {
    const s = build();
    // one throwaway frame warms up every draw path before the wall starts
    surface(PW, PH, (c) => render(c, 3.3, s));
    return s;
  },
  draw: render,
});
