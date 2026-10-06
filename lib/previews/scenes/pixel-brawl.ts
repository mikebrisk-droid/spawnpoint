import { PH, PW, rect, rgba, scene, surface, text, type Ctx, type Rng } from "../engine.ts";

// A scripted 8-second exchange between EMBER (red) and TIDE (blue) on the
// sunset rooftop: jabs into a guard, a counter kick, a flying kick knockdown,
// a get-up fireball that gets blocked, then both reset to their marks.
// Fighters use the game's skeleton poses, rasterised as outlined capsules.

const LOOP = 8;
const FW = 72;
const FH = 72;
const AX = 36;
const AY = 66;
const GROUND = 82;
const S = 0.88;
const LEN = { th: 12 * S, sh: 12 * S, tor: 15 * S, ua: 9 * S, fa: 8 * S };
const DEG = Math.PI / 180;
const INK = "#1a0a12";
const SKIN = "#f2d0a4";
const SKIN_D = "#c98f62";
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Pose = number[];
// [pelvisX, torso, frontUpper, frontFore, backUpper, backFore, frontThigh, frontShin, backThigh, backShin, headTilt]
const P: Record<string, Pose> = {
  idle: [0, -78, 40, -58, 78, -72, 62, 98, 118, 96, 0],
  idle2: [0, -81, 46, -52, 82, -66, 65, 101, 116, 99, 2],
  walkA: [1, -80, 40, -58, 78, -72, 50, 92, 124, 98, 0],
  walkB: [1, -80, 40, -58, 78, -72, 92, 118, 92, 96, 0],
  jabC: [0, -77, 75, -125, 82, -70, 60, 98, 120, 96, 0],
  jab: [3, -72, -2, -2, 92, -110, 54, 96, 124, 95, -4],
  kickC: [-1, -98, 30, -40, 110, -30, -15, 75, 96, 92, 0],
  kick: [-2, -112, 70, -10, 150, 100, -14, -10, 98, 91, 6],
  jump: [0, -86, -10, -80, 50, -40, 20, 125, 60, 140, 0],
  jkick: [0, -98, 25, -45, 130, 70, 32, 30, 70, 150, 4],
  block: [-1, -96, 32, -84, 55, -82, 70, 100, 116, 95, 4],
  hit: [-2, -126, 160, 175, 165, 125, 68, 96, 112, 93, 18],
  fall: [0, -160, 200, 210, 170, 200, -20, 10, 10, 35, 20],
  lie: [0, 180, 175, 190, 168, 182, -3, 4, 3, 0, 0],
  getup: [0, -60, 70, 80, 100, 95, 0, 90, 92, 178, -10],
  spC: [-1, -80, 112, 175, 106, 178, 48, 100, 128, 95, 0],
  sp: [2, -74, 0, 0, 8, 6, 44, 100, 132, 95, -4],
};

interface Def {
  gi: string;
  giD: string;
  giL: string;
  pants: string;
  band: string;
  hair: string;
  shot: string[];
}
const EMBER: Def = { gi: "#ff6b3d", giD: "#b8402a", giL: "#ff9a6a", pants: "#d9502f", band: "#ffd23f", hair: "#2a1a3a", shot: ["#ffd23f", "#ff6b3d", "#fff4e0"] };
const TIDE: Def = { gi: "#3d8bff", giD: "#2456b8", giL: "#8ab8ff", pants: "#2f6fe0", band: "#fff4e0", hair: "#22285a", shot: ["#bfe0ff", "#3d8bff", "#ffffff"] };

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const k = Math.max(0, Math.min(1, t));
  return a.map((v, i) => v + (b[i] - v) * k);
}
function seg(t: number, a: number, b: number): number {
  return Math.max(0, Math.min(1, (t - a) / (b - a)));
}
function ease(k: number): number {
  return 1 - (1 - k) * (1 - k);
}

function capsule(ctx: Ctx, ax: number, ay: number, bx: number, by: number, r0: number, r1: number, col: string): void {
  const minx = Math.floor(Math.min(ax - r0, bx - r1));
  const maxx = Math.ceil(Math.max(ax + r0, bx + r1));
  const miny = Math.floor(Math.min(ay - r0, by - r1));
  const maxy = Math.ceil(Math.max(ay + r0, by + r1));
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  ctx.fillStyle = col;
  for (let py = miny; py <= maxy; py++) {
    let run = -1;
    const cy = py + 0.5;
    for (let px = minx; px <= maxx + 1; px++) {
      let inside = false;
      if (px <= maxx) {
        const cx = px + 0.5;
        let t = ((cx - ax) * dx + (cy - ay) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + dx * t - cx;
        const qy = ay + dy * t - cy;
        const r = r0 + (r1 - r0) * t;
        inside = qx * qx + qy * qy <= r * r;
      }
      if (inside && run < 0) run = px;
      else if (!inside && run >= 0) {
        ctx.fillRect(run, py, px - run, 1);
        run = -1;
      }
    }
  }
}

function limb(ctx: Ctx, a: number[], b: number[], r0: number, r1: number, col: string): void {
  capsule(ctx, a[0], a[1], b[0], b[1], r0 + 1, r1 + 1, INK);
  capsule(ctx, a[0], a[1], b[0], b[1], r0, r1, col);
}

function drawFighter(ctx: Ctx, x: number, y: number, face: number, pose: Pose, d: Def, white: boolean, t: number): void {
  const dx = (a: number) => Math.cos(a * DEG) * face;
  const dy = (a: number) => Math.sin(a * DEG);
  const px = pose[0] * face * S;
  const tor = pose[1];
  const nx = px + dx(tor) * LEN.tor;
  const ny = dy(tor) * LEN.tor;
  const shx = px + dx(tor) * (LEN.tor - 2);
  const shy = dy(tor) * (LEN.tor - 2);
  const hx = px + dx(tor + pose[10]) * (LEN.tor + 6 * S);
  const hy = dy(tor + pose[10]) * (LEN.tor + 6 * S);
  const fhx = px + 1.4 * face;
  const bhx = px - 1.4 * face;
  const fk = [fhx + dx(pose[6]) * LEN.th, dy(pose[6]) * LEN.th];
  const fa = [fk[0] + dx(pose[7]) * LEN.sh, fk[1] + dy(pose[7]) * LEN.sh];
  const bk = [bhx + dx(pose[8]) * LEN.th, dy(pose[8]) * LEN.th];
  const ba = [bk[0] + dx(pose[9]) * LEN.sh, bk[1] + dy(pose[9]) * LEN.sh];
  const fe = [shx + dx(pose[2]) * LEN.ua, shy + dy(pose[2]) * LEN.ua];
  const fw = [fe[0] + dx(pose[3]) * LEN.fa, fe[1] + dy(pose[3]) * LEN.fa];
  const be = [shx + dx(pose[4]) * LEN.ua, shy + dy(pose[4]) * LEN.ua];
  const bw = [be[0] + dx(pose[5]) * LEN.fa, be[1] + dy(pose[5]) * LEN.fa];
  const low = Math.max(fa[1] + 2, ba[1] + 2, fk[1] + 3, bk[1] + 3, 4, ny + 5, hy + 5, fw[1] + 2, bw[1] + 2);
  const oy = y - low;
  const T = (p: number[]) => [x + p[0], oy + p[1]];
  const W = white;
  const gi = W ? "#ffffff" : d.gi;
  const giD = W ? "#ffffff" : d.giD;
  const pants = W ? "#ffffff" : d.pants;
  const skin = W ? "#ffffff" : SKIN;
  const skinD = W ? "#ffffff" : SKIN_D;
  const pel = T([px, 0]);
  const neck = T([nx, ny]);
  const sh = T([shx, shy]);
  // back arm, back leg
  limb(ctx, sh, T(be), 2.4, 2.1, giD);
  limb(ctx, T(be), T(bw), 1.9, 1.7, skinD);
  capsule(ctx, T(bw)[0], T(bw)[1], T(bw)[0], T(bw)[1], 3.1, 3.1, INK);
  capsule(ctx, T(bw)[0], T(bw)[1], T(bw)[0], T(bw)[1], 2.1, 2.1, W ? "#ffffff" : "#c9b8a8");
  limb(ctx, T([bhx, 0]), T(bk), 3.6, 3.1, giD);
  limb(ctx, T(bk), T(ba), 2.9, 2.2, giD);
  // torso + belt
  limb(ctx, pel, neck, 4.5, 5.6, gi);
  const ux = (neck[0] - pel[0]) / LEN.tor;
  const uy = (neck[1] - pel[1]) / LEN.tor;
  capsule(ctx, pel[0] + ux * 8 - uy * 2 * face, pel[1] + uy * 8 + ux * 2 * face, neck[0] - ux, neck[1] - uy, 1, 1.8, W ? "#ffffff" : d.giL);
  const bx = pel[0] + ux * 3;
  const by = pel[1] + uy * 3;
  capsule(ctx, bx - uy * 4.8, by + ux * 4.8, bx + uy * 4.8, by - ux * 4.8, 1, 1, W ? "#ffffff" : INK);
  // front leg
  limb(ctx, T([fhx, 0]), T(fk), 3.8, 3.2, pants);
  limb(ctx, T(fk), T(fa), 3, 2.3, pants);
  const fa2 = T(fa);
  capsule(ctx, fa2[0], fa2[1], fa2[0] + face * 3.5, fa2[1] + 0.5, 2.4, 1.8, INK);
  capsule(ctx, fa2[0], fa2[1], fa2[0] + face * 3.5, fa2[1] + 0.5, 1.5, 1, skin);
  const ba2 = T(ba);
  capsule(ctx, ba2[0], ba2[1], ba2[0] + face * 3.5, ba2[1] + 0.5, 2.4, 1.8, INK);
  capsule(ctx, ba2[0], ba2[1], ba2[0] + face * 3.5, ba2[1] + 0.5, 1.5, 1, skinD);
  // head
  const hc = T([hx, hy]);
  const R = 4.7;
  capsule(ctx, hc[0], hc[1], hc[0], hc[1], R + 1, R + 1, INK);
  const cosA = Math.cos((tor + 90) * DEG);
  const sinA = Math.sin((tor + 90) * DEG);
  const rx = Math.round(hc[0]);
  const ry = Math.round(hc[1]);
  for (let yy = -5; yy <= 5; yy++) {
    let runC = "";
    let runX = 0;
    for (let xx = -5; xx <= 6; xx++) {
      let c = "";
      if (xx <= 5) {
        const ddx = xx + rx + 0.5 - hc[0];
        const ddy = yy + ry + 0.5 - hc[1];
        if (ddx * ddx + ddy * ddy <= R * R) {
          const lx = ddx * face * cosA + ddy * sinA;
          const ly = -ddx * sinA * face + ddy * cosA;
          c = skin;
          if (ly < -1.4 || (lx < 0.3 && ly < 1.6)) c = W ? "#ffffff" : d.hair;
          if (ly >= -2.6 && ly < -1.4) c = W ? "#ffffff" : d.band;
        }
      }
      if (c !== runC) {
        if (runC) {
          ctx.fillStyle = runC;
          ctx.fillRect(rx + runX, ry + yy, xx - runX, 1);
        }
        runC = c;
        runX = xx;
      }
    }
  }
  if (!W) {
    rect(ctx, hc[0] + face * 2.2 - (face < 0 ? 1 : 0), hc[1] - 1, 1, 2, INK);
    const wav = Math.sin(t * 12 + face) * 0.8;
    rect(ctx, hc[0] - face * 6 - 1, hc[1] - 2 + wav * 0.5, 2, 1, d.band);
    rect(ctx, hc[0] - face * 8 - 1, hc[1] - 1 + wav, 2, 1, d.band);
  }
  // front arm on top
  limb(ctx, sh, T(fe), 2.5, 2.2, gi);
  limb(ctx, T(fe), T(fw), 1.9, 1.8, skin);
  const fw2 = T(fw);
  capsule(ctx, fw2[0], fw2[1], fw2[0], fw2[1], 3.2, 3.2, INK);
  capsule(ctx, fw2[0], fw2[1], fw2[0], fw2[1], 2.2, 2.2, W ? "#ffffff" : "#fff4e0");
}

interface FS {
  x: number;
  y: number;
  pose: Pose;
  white: boolean;
}

function bob(t: number): Pose {
  return lerpPose(P.idle, P.idle2, 0.5 + 0.5 * Math.sin(t * 5.4));
}
function walk(t: number): Pose {
  return lerpPose(P.walkA, P.walkB, 0.5 - 0.5 * Math.cos(t * 9.6));
}
function attack(t: number, a: number, chamber: Pose, act: Pose, st: number, ac: number, rc: number): Pose {
  const u = t - a;
  if (u < st) return lerpPose(P.idle, chamber, u / st);
  if (u < st + ac) return act;
  return lerpPose(act, P.idle, ease((u - st - ac) / rc));
}

function ember(t: number): FS {
  let x = 56;
  let y = GROUND;
  let pose = bob(t);
  let white = false;
  if (t < 1.0) x = 56;
  else if (t < 1.6) {
    x = 56 + 8 * seg(t, 1.0, 1.6);
    pose = walk(t);
  } else if (t < 1.85) {
    x = 64;
    pose = attack(t, 1.6, P.jabC, P.jab, 0.07, 0.06, 0.12);
  } else if (t < 2.1) {
    x = 64;
    pose = attack(t, 1.85, P.jabC, P.jab, 0.07, 0.06, 0.12);
  } else if (t < 2.3) x = 64;
  else if (t < 2.75) {
    x = 64 - 8 * ease(seg(t, 2.3, 2.75));
    pose = P.hit;
    white = t < 2.36;
  } else if (t < 3.2) x = 56;
  else if (t < 4.05) {
    const k = seg(t, 3.2, 4.05);
    x = 56 + 26 * k;
    y = GROUND - Math.sin(k * Math.PI) * 24;
    pose = k < 0.4 ? P.jump : P.jkick;
  } else if (t < 4.25) {
    x = 82;
    pose = lerpPose(P.jump, P.idle, seg(t, 4.05, 4.25));
  } else if (t < 4.6) x = 82;
  else if (t < 5.4) {
    x = 82 - 10 * seg(t, 4.6, 5.4);
    pose = walk(t);
  } else if (t < 6.45) x = 72;
  else if (t < 7.15) {
    x = t < 6.9 ? 72 : 72 - 3 * ease(seg(t, 6.9, 7.15));
    pose = P.block;
  } else {
    x = 69 - 13 * seg(t, 7.15, 8);
    pose = walk(t);
  }
  return { x, y, pose, white };
}

function tide(t: number): FS {
  let x = 104;
  let y = GROUND;
  let pose = bob(t + 0.4);
  let white = false;
  if (t < 1.55) x = 104;
  else if (t < 2.1) pose = P.block;
  else if (t < 2.6) {
    x = 104 - 4 * seg(t, 2.1, 2.3);
    pose = attack(t, 2.1, P.kickC, P.kick, 0.13, 0.1, 0.25);
  } else if (t < 3.95) x = 100;
  else if (t < 4.6) {
    const k = seg(t, 3.95, 4.6);
    x = 100 + 16 * ease(k);
    y = GROUND - Math.sin(k * Math.PI) * 10;
    pose = P.fall;
    white = t < 4.0;
  } else if (t < 5.3) {
    x = 116;
    pose = P.lie;
  } else if (t < 5.8) {
    x = 116;
    pose = lerpPose(P.lie, P.getup, seg(t, 5.3, 5.6) * 1.3);
    if (t > 5.6) pose = lerpPose(P.getup, P.idle, seg(t, 5.6, 5.8));
  } else if (t < 6.1) x = 116;
  else if (t < 6.75) {
    x = 116;
    pose = attack(t, 6.1, P.spC, P.sp, 0.2, 0.1, 0.3);
  } else if (t < 7.2) x = 116;
  else {
    x = 116 - 12 * seg(t, 7.2, 8);
    pose = walk(t);
  }
  return { x, y, pose, white };
}

function makeStage() {
  return surface(PW, PH, (ctx) => {
    const sky = ["#1a0a12", "#2a1a3a", "#3e1838", "#5c1f3a", "#86283a", "#b83a32", "#e0522f", "#ff6b3d", "#ff8f3d"];
    const bh = 66 / sky.length;
    for (let i = 0; i < sky.length; i++) {
      const y0 = Math.round(i * bh);
      rect(ctx, 0, y0, PW, PH - y0, sky[i]);
      if (i > 0) for (let x = i & 1; x < PW; x += 2) rect(ctx, x, y0 - 1, 1, 1, sky[i]);
    }
    const g = ctx.createRadialGradient(80, 48, 26, 80, 48, 60);
    g.addColorStop(0, rgba("#ff8f3d", 0.5));
    g.addColorStop(1, rgba("#ff6b3d", 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, PW, PH);
    const sr = 33;
    for (let py = 48 - sr; py <= 48 + sr; py++) {
      const span = Math.floor(Math.sqrt(Math.max(0, sr * sr - (py - 48) * (py - 48))));
      for (let px = 80 - span; px <= 80 + span; px++) {
        const k = (py - (48 - sr)) / (sr * 2);
        const lvl = k * 3 + (BAYER[(py & 3) * 4 + (px & 3)] / 16) * 0.9;
        ctx.fillStyle = lvl < 0.9 ? "#ffe680" : lvl < 1.7 ? "#ffd23f" : lvl < 2.5 ? "#ffa83a" : "#ff8a3d";
        ctx.fillRect(px, py, 1, 1);
      }
    }
    rect(ctx, 30, 30, 48, 1, "#5c1f3a");
    rect(ctx, 92, 37, 50, 1, "#3e1838");
    rect(ctx, 56, 44, 36, 1, "#5c1f3a");
    // pagoda skyline
    const sil = (base: number, col: string, seed: number) => {
      let px = -4;
      let k = seed;
      ctx.fillStyle = col;
      while (px < PW + 4) {
        k = (k * 1103515245 + 12345) & 0x7fffffff;
        const w = 6 + (k % 10);
        const h = 3 + ((k >> 8) % 10);
        ctx.fillRect(px, base - h, w, PH);
        if ((k >> 4) % 3 === 0) {
          ctx.fillRect(px - 1, base - h - 3, w + 2, 1);
          ctx.fillRect(px + 1, base - h - 5, w - 2, 2);
          ctx.fillRect(px + 2, base - h - 7, w - 4, 1);
        }
        px += w + ((k >> 12) % 4);
      }
    };
    sil(60, "#3a1630", 7);
    sil(66, "#2a1a3a", 3);
    // deck
    rect(ctx, 0, 66, PW, PH - 66, "#4a1e16");
    for (let r = 0; r < 4; r++) {
      const ry = 67 + r * 4;
      rect(ctx, 0, ry, PW, 3, r % 2 ? "#6a2f1e" : "#5c271a");
      rect(ctx, 0, ry, PW, 1, "#8f4426");
      for (let s = (r * 17) % 20; s < PW; s += 23) rect(ctx, s, ry + 1, 1, 2, "#4a1e16");
    }
    const rg = ctx.createRadialGradient(80, 70, 4, 80, 70, 70);
    rg.addColorStop(0, rgba("#ffb43a", 0.35));
    rg.addColorStop(1, rgba("#ffb43a", 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 66, PW, 18);
    rect(ctx, 0, 83, PW, 7, INK);
    for (let x = 0; x < PW; x += 6) {
      rect(ctx, x, 84, 5, 6, "#2a1a3a");
      rect(ctx, x, 84, 5, 1, "#4a2f5a");
    }
    rect(ctx, 0, 83, PW, 1, "#ff6b3d");
    // pillars + eaves
    for (const px of [2, PW - 8]) {
      rect(ctx, px - 1, 0, 8, 84, INK);
      rect(ctx, px, 0, 6, 84, "#7a1e1e");
      rect(ctx, px + 1, 0, 2, 84, "#a8322a");
    }
    for (let i = 0; i < 34; i++) {
      const yy = Math.round(9 - Math.pow(i / 34, 2) * 7);
      rect(ctx, i, 0, 1, yy + 2, INK);
      rect(ctx, i, 0, 1, yy, "#2a1a3a");
      rect(ctx, PW - 1 - i, 0, 1, yy + 2, INK);
      rect(ctx, PW - 1 - i, 0, 1, yy, "#2a1a3a");
    }
  });
}

function glowSurf(color: string, r: number, a: number) {
  return surface(r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, r * 2, r * 2);
  });
}

function build(r: Rng) {
  const embers = Array.from({ length: 12 }, () => ({ x: r() * PW, y: r() * 70, v: 4 + r() * 6 }));
  return {
    stage: makeStage(),
    shadow: surface(28, 4, (ctx) => {
      ctx.fillStyle = "rgba(26,10,18,0.55)";
      ctx.fillRect(3, 0, 22, 4);
      ctx.fillRect(0, 1, 28, 2);
    }),
    gWhite: glowSurf("#ffffff", 10, 0.9),
    gBlue: glowSurf("#3d8bff", 12, 0.7),
    gLantern: glowSurf("#ff8f3d", 14, 0.45),
    embers,
    // Fighter sprites are re-rasterised at 12 fps (classic sprite cadence) and
    // memoised, so most wall frames only blit them.
    labels: makeLabels(),
    fight: makeFight(),
    digits: makeDigits(),
    cache: [surface(FW, FH), surface(FW, FH)],
    cacheKey: [-1, -1],
  };
}

type State = ReturnType<typeof build>;

function spark(ctx: Ctx, s: State, x: number, y: number, age: number, big: boolean, guard: boolean): void {
  if (age < 0 || age > 0.22) return;
  const k = age / 0.22;
  const r = (big ? 9 : 6) * (0.5 + k * 0.8);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 1 - k;
  ctx.drawImage(guard ? s.gBlue : s.gWhite, x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  const n = big ? 8 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    const r1 = r * (i % 2 ? 0.75 : 1.1);
    for (let q = r * 0.3; q < r1; q++) {
      rect(ctx, x + Math.cos(a) * q, y + Math.sin(a) * q, 1, 1, guard ? (q > r1 - 2 ? "#3d8bff" : "#bfe0ff") : q > r1 - 2 ? "#ff6b3d" : k < 0.4 ? "#ffffff" : "#ffd23f");
    }
  }
}

function hpBar(ctx: Ctx, x: number, w: number, hp: number, right: boolean): void {
  rect(ctx, x - 1, 2, w + 2, 6, INK);
  rect(ctx, x, 3, w, 4, "#3a1018");
  const cur = Math.round((w * hp) / 100);
  rect(ctx, right ? x + w - cur : x, 3, cur, 4, "#ffd23f");
  rect(ctx, right ? x + w - cur : x, 3, cur, 1, "#fff4c0");
}

function makeLabels() {
  return surface(PW, 18, (ctx) => {
    text(ctx, "EMBER", 6, 10, "#fff4e0", 1, "left", INK);
    text(ctx, "TIDE", PW - 6, 10, "#fff4e0", 1, "right", INK);
  });
}

function makeFight() {
  return surface(80, 26, (ctx) => {
    for (const [ox, oy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [2, 2],
    ]) {
      text(ctx, "FIGHT!", 40 + ox, 6 + oy, INK, 3, "center");
    }
    text(ctx, "FIGHT!", 40, 6, "#ffd23f", 3, "center");
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 6 + 9, 80, 6);
    ctx.clip();
    text(ctx, "FIGHT!", 40, 6, "#ff6b3d", 3, "center");
    ctx.restore();
  });
}

function makeDigits() {
  return Array.from({ length: 9 }, (_, i) =>
    surface(16, 11, (ctx) => {
      rect(ctx, 0, 0, 16, 11, "#2a1a3a");
      text(ctx, String(60 - i), 8, 1, "#ffd23f", 2, "center", INK);
    }),
  );
}

function paint(ctx: Ctx, t: number, s: State): void {
  const tl = ((t % LOOP) + LOOP) % LOOP;
  ctx.drawImage(s.stage, 0, 0);
  // lanterns + drifting embers
  for (const [lx0, ly] of [
    [22, 22],
    [138, 22],
  ]) {
    const lx = lx0 + Math.sin(t * 1.6 + lx0) * 1.5;
    rect(ctx, lx0, 8, 1, ly - 12, INK);
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gLantern, lx - 14, ly - 14, 28, 28);
    ctx.globalCompositeOperation = "source-over";
    rect(ctx, lx - 3, ly - 5, 7, 9, INK);
    rect(ctx, lx - 2, ly - 4, 5, 7, "#e0402a");
    rect(ctx, lx - 1, ly - 4, 2, 7, "#ff8f3d");
    rect(ctx, lx - 3, ly - 1, 7, 1, INK);
  }
  for (const e of s.embers) {
    const y = (((e.y - t * e.v) % 70) + 70) % 70;
    rect(ctx, (e.x + Math.sin(t + e.y) * 3 + PW) % PW, y, 1, 1, e.v > 7 ? "#ffd23f" : "#ffb08a");
  }

  const tq = Math.floor(tl * 12) / 12;
  const a = ember(tl);
  const b = tide(tl);
  const aq = ember(tq);
  const bq = tide(tq);
  for (const f of [a, b]) {
    const k = Math.max(0.5, 1 - (GROUND - f.y) / 50);
    ctx.globalAlpha = k;
    ctx.drawImage(s.shadow, Math.round(f.x - 14 * k), GROUND - 2, Math.round(28 * k), 4);
    ctx.globalAlpha = 1;
  }
  // whoever is attacking draws on top
  const aFirst = tl > 2.05 && tl < 2.65;
  const bFirst = !aFirst && tl > 5.2 && tl < 6.0;
  const order: [FS, FS, Def, number, number][] = aFirst || bFirst
    ? [[a, aq, EMBER, 1, 0], [b, bq, TIDE, -1, 1]]
    : [[b, bq, TIDE, -1, 1], [a, aq, EMBER, 1, 0]];
  const key = Math.floor(tl * 12);
  for (const [f, fq, d, face, i] of order) {
    const c = s.cache[i];
    if (s.cacheKey[i] !== key) {
      const cx = c.getContext("2d") as Ctx;
      cx.clearRect(0, 0, FW, FH);
      drawFighter(cx, AX, AY, face, fq.pose, d, fq.white, tq);
      s.cacheKey[i] = key;
    }
    ctx.drawImage(c, Math.round(f.x) - AX, Math.round(f.y) - AY);
  }

  // TIDE's water orb, blocked by EMBER
  if (tl > 6.3 && tl < 6.95) {
    const ox = 97 - (tl - 6.3) * 28;
    const oy = GROUND - 24;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(s.gBlue, ox - 10, oy - 10, 20, 20);
    ctx.globalCompositeOperation = "source-over";
    for (let k = 0; k < 4; k++) rect(ctx, ox + 4 + k * 2, oy - 2 + k * 0.5 + Math.sin(t * 20 + k), 2, 3 - k * 0.5, k < 2 ? "#bfe0ff" : "#3d8bff");
    capsule(ctx, ox, oy, ox, oy, 4, 4, "#3d8bff");
    capsule(ctx, ox - 1, oy - 1, ox - 1, oy - 1, 2.6, 2.6, "#bfe0ff");
    rect(ctx, ox - 2, oy - 2, 1, 1, "#ffffff");
  }
  // impacts
  spark(ctx, s, 88, 52, tl - 1.68, false, true);
  spark(ctx, s, 88, 52, tl - 1.93, false, true);
  spark(ctx, s, 70, 58, tl - 2.32, true, false);
  spark(ctx, s, 96, 60, tl - 3.95, true, false);
  spark(ctx, s, 80, 58, tl - 6.92, true, true);
  // dust on landings
  for (const [t0, x] of [
    [4.05, 82],
    [4.6, 116],
  ]) {
    const age = tl - t0;
    if (age < 0 || age > 0.4) continue;
    for (let i = 0; i < 6; i++) {
      const dx = (i - 2.5) * (3 + age * 22);
      ctx.globalAlpha = 1 - age / 0.4;
      rect(ctx, x + dx, GROUND - 1 - age * 8 * (i % 2), 2, 1, i % 2 ? "#c98f62" : "#8f4426");
    }
    ctx.globalAlpha = 1;
  }

  // HUD: health bars, timer, FIGHT!
  let hpA = 100;
  let hpB = 100;
  if (tl > 2.32) hpA = 91;
  if (tl > 6.92) hpA = 88;
  if (tl > 3.95) hpB = 86;
  hpBar(ctx, 6, 62, hpA, false);
  hpBar(ctx, PW - 68, 62, hpB, true);
  ctx.drawImage(s.labels, 0, 0);
  rect(ctx, 71, 1, 18, 13, INK);
  ctx.drawImage(s.digits[Math.min(8, Math.floor(tl))], 72, 2);
  if (tl < 0.9) {
    ctx.globalAlpha = tl < 0.7 ? 1 : 1 - (tl - 0.7) / 0.2;
    ctx.drawImage(s.fight, 40, 20);
    ctx.globalAlpha = 1;
  }
}

export default scene({
  setup(r) {
    const s = build(r);
    paint(surface(PW, PH).getContext("2d") as Ctx, 2.3, s);
    return s;
  },
  draw: paint,
});
