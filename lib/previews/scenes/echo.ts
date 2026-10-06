import { PH, PW, glow, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: setup() schedules a real Echo session — the machine plays a
// growing sequence, the player repeats it, rounds speed up, and eventually a
// miss resets the run. draw() looks up which pads are lit at time t.

const CX = 80;
const CY = 45;
const R = 40;
const RIN = 14;
const GAPW = 1.6;
const COLORS = ["#ffe14d", "#ff4f6b", "#4fd1ff", "#5aff7a"]; // up, right, down, left
const ANG = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

interface Ev {
  t: number;
  pad: number;
  dur: number;
  player: boolean;
}
interface Mark {
  t: number;
  round: number;
  status: string; // WATCH | GO | OK | MISS
  score: number;
  step: number; // inputs done this round
}

function schedule(r: Rng) {
  const evs: Ev[] = [];
  const marks: Mark[] = [];
  let t = 0.6;
  let score = 0;
  let seq: number[] = [];
  let missAt = 9 + Math.floor(r() * 4);
  while (t < 100) {
    seq.push(Math.floor(r() * 4));
    const n = seq.length;
    const on = Math.max(0.17, 0.42 - n * 0.022);
    const off = Math.max(0.06, 0.14 - n * 0.006);
    marks.push({ t, round: n, status: "WATCH", score, step: 0 });
    t += 0.35;
    for (const p of seq) {
      evs.push({ t, pad: p, dur: on, player: false });
      t += on + off;
    }
    marks.push({ t, round: n, status: "GO", score, step: 0 });
    t += 0.3;
    let missed = false;
    for (let i = 0; i < seq.length; i++) {
      let p = seq[i];
      if (n >= missAt && i === seq.length - 2) {
        p = (p + 1 + Math.floor(r() * 3)) % 4;
        missed = true;
      }
      evs.push({ t, pad: p, dur: 0.2, player: true });
      marks.push({ t: t + 0.01, round: n, status: "GO", score, step: i + 1 });
      t += 0.34;
      if (missed) break;
    }
    if (missed) {
      marks.push({ t, round: n, status: "MISS", score, step: 0 });
      t += 1.6;
      seq = [];
      score = 0;
      missAt = 9 + Math.floor(r() * 4);
      continue;
    }
    score += n * 10;
    marks.push({ t, round: n, status: "OK", score, step: seq.length });
    t += 0.7;
  }
  return { evs, marks, total: t };
}

function padSurface(i: number, lit: boolean) {
  const size = R * 2 + 2;
  return surface(size, size, (ctx) => {
    const base = COLORS[i];
    const n = parseInt(base.slice(1), 16);
    const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const dx = px - R - 0.5;
        const dy = py - R - 0.5;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > R || d < RIN) continue;
        if (Math.abs(dx - dy) / Math.SQRT2 < GAPW || Math.abs(dx + dy) / Math.SQRT2 < GAPW) continue;
        const pi = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 0 : 2) : dx > 0 ? 1 : 3;
        if (pi !== i) continue;
        const radial = (d - RIN) / (R - RIN);
        let k = lit ? 0.9 + 0.3 * (1 - Math.abs(radial - 0.55) * 1.6) : 0.5 + 0.14 * radial;
        let add = lit ? 80 * (1 - radial) : 0;
        if (R - d < 1.5) add += lit ? 60 : 45;
        else if (d - RIN < 1.5) k *= 0.6;
        if (dx + dy < -16 && radial > 0.45 && radial < 0.8) add += 16;
        const c = rgb.map((v) => Math.min(255, Math.round(v * k + add)));
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.fillRect(px, py, 1, 1);
      }
    }
  });
}

export default scene({
  setup(r) {
    const sch = schedule(r);
    const dim = [0, 1, 2, 3].map((i) => padSurface(i, false));
    const lit = [0, 1, 2, 3].map((i) => padSurface(i, true));
    const bg = surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(CX, CY, 10, CX, CY, 110);
      g.addColorStop(0, "#34345a");
      g.addColorStop(1, "#10101e");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
      for (let y = 2; y < PH; y += 4) for (let x = 2; x < PW; x += 4) rect(ctx, x, y, 1, 1, "rgba(170,170,230,0.08)");
      ctx.strokeStyle = "rgba(150,150,220,0.10)";
      for (let rr = R + 6; rr < 110; rr += 6) {
        ctx.beginPath();
        ctx.arc(CX, CY, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      // housing
      ctx.fillStyle = "#141420";
      ctx.beginPath();
      ctx.arc(CX, CY, R + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#34345a";
      ctx.beginPath();
      ctx.arc(CX, CY, R + 2.5, 0, Math.PI * 2);
      ctx.stroke();
      text(ctx, "ECHO", 4, 4, "#ffe14d", 2, "left", "#5a4a10");
      text(ctx, "ROUND", 4, 22, "#8a8ab0");
      text(ctx, "SCORE", PW - 4, 4, "#8a8ab0", 1, "right");
      text(ctx, "HI 0880", PW - 4, 22, "#4a4a6a", 1, "right");
    });
    const dial = surface(RIN * 2 + 2, RIN * 2 + 2, (ctx) => {
      for (let py = 0; py < RIN * 2 + 2; py++) {
        for (let px = 0; px < RIN * 2 + 2; px++) {
          const dx = px - RIN - 0.5;
          const dy = py - RIN - 0.5;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d > RIN - 1.5) continue;
          ctx.fillStyle = d > RIN - 3.5 ? (dx + dy < 0 ? "#4a4a6e" : "#2a2a40") : "#0e0e18";
          ctx.fillRect(px, py, 1, 1);
        }
      }
    });
    const ambient = COLORS.map((c) =>
      surface(PW, PH, (ctx) => {
        const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, 90);
        g.addColorStop(0, rgba(c, 0.24));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, PW, PH);
      }),
    );
    const spot = surface(44, 44, (ctx) => {
      const g = ctx.createRadialGradient(22, 22, 0, 22, 22, 22);
      g.addColorStop(0, "rgba(255,255,255,0.4)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 44, 44);
    });
    return { ...sch, dim, lit, bg, dial, ambient, spot };
  },

  draw(ctx, t, s) {
    const T = t % s.total;
    ctx.drawImage(s.bg, 0, 0);
    // which pads are lit, plus echo rings from recent presses
    const on = [0, 0, 0, 0];
    let lo = 0;
    let hi = s.evs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s.evs[mid].t <= T) lo = mid;
      else hi = mid - 1;
    }
    for (let k = lo; k >= 0 && k > lo - 8; k--) {
      const e = s.evs[k];
      const age = T - e.t;
      if (age < 0) continue;
      if (age < e.dur) on[e.pad] = Math.max(on[e.pad], 1 - age / e.dur * 0.3);
      if (age < 1.1) {
        const rr = R + 3 + age * 60;
        const a = (1 - age / 1.1) * 0.55;
        ctx.strokeStyle = rgba(COLORS[e.pad], a);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(CX, CY, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      if (!on[i]) continue;
      ctx.globalAlpha = on[i];
      ctx.drawImage(s.ambient[i], 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < 4; i++) {
      const lit = on[i] > 0;
      const dx = lit ? [0, 1, 0, -1][i] : 0;
      const dy = lit ? [-1, 0, 1, 0][i] : 0;
      ctx.drawImage(lit ? s.lit[i] : s.dim[i], CX - R - 1 + dx, CY - R - 1 + dy);
      if (lit) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = on[i];
        ctx.drawImage(s.spot, Math.round(CX + Math.cos(ANG[i]) * 27) - 22, Math.round(CY + Math.sin(ANG[i]) * 27) - 22);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
    ctx.drawImage(s.dial, CX - RIN - 1, CY - RIN - 1);

    // status from the last mark
    let m = s.marks[0];
    for (const mk of s.marks) {
      if (mk.t > T) break;
      m = mk;
    }
    const age = T - m.t;
    if (m.status === "OK") {
      text(ctx, "OK!", CX, CY - 4, "#5aff7a", 2, "center");
    } else if (m.status === "MISS") {
      text(ctx, Math.floor(t * 8) % 2 ? "MISS" : "", CX, CY - 3, "#ff4f6b", 1, "center");
    } else {
      text(ctx, String(m.round), CX, CY - 7, "#ffffff", 2, "center");
      text(ctx, m.status === "GO" ? "GO" : "WATCH", CX, CY + 5, m.status === "GO" ? "#5aff7a" : "#8a8ab0", 1, "center");
    }
    // progress dots around the dial
    const n = Math.min(m.round, 20);
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (k / n) * Math.PI * 2;
      const done = m.status === "OK" || (m.status === "GO" && k < m.step);
      rect(ctx, Math.round(CX + Math.cos(a) * 11.5), Math.round(CY + Math.sin(a) * 11.5), 1, 1, done ? "#ffffff" : "#3a3a5a");
    }
    if (m.status === "OK" && age < 0.4) glow(ctx, CX, CY, 20, "#5aff7a", 0.5 * (1 - age / 0.4));

    // HUD
    text(ctx, String(m.round), 4, 29, "#ffffff", 2);
    text(ctx, String(m.score).padStart(4, "0"), PW - 4, 11, "#ffe14d", 1, "right");
  },
});
