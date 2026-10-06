import { PW, glow, rect, rgba, scene, surface, text, type Rng } from "../engine.ts";

// Attract mode: a player with imperfect memory clears real Recall tables during
// setup. Every flip / match / miss is stored with its time so draw() can rebuild
// the table at any t: deal-in, 3D-ish flips, gold rims on found pairs.

const COLS = 6;
const ROWS = 3;
const CW = 19;
const CH = 23;
const GAP = 4;
const OX = Math.round((PW - (COLS * CW + (COLS - 1) * GAP)) / 2);
const OY = 13;
const FLIP = 0.18;
const NCARD = COLS * ROWS;

// Same pixel icons as the game (fill maps; outline generated).
const ICONS: { pal: Record<string, string>; rows: string[] }[] = [
  { pal: { r: "#ff5d6b", w: "#ffd0d4" }, rows: ["............", ".rr.....rr..", "rrrr...rrrr.", "rwrrr.rrrrr.", "rwrrrrrrrrr.", "rrrrrrrrrrr.", ".rrrrrrrrr..", "..rrrrrrr...", "...rrrrr....", "....rrr.....", ".....r......", "............"] },
  { pal: { y: "#ffd166", w: "#fff6d0", o: "#e9a93a" }, rows: [".....yy.....", ".....yy.....", "....yyyy....", "yyyyywyyyyyy", ".yyyyyyyyyy.", "..yyyyyyyy..", "...yyyyyy...", "...yyyyyy...", "..yyyooyyy..", "..yyo..oyy..", ".yyo....oyy.", ".yy......yy."] },
  { pal: { m: "#d7e6ff", d: "#9fb6e0", W: "#ffffff" }, rows: ["....mmm.....", "...mmm......", "..mmm.......", ".mmmm....W..", ".mmm....WWW.", ".mmm.....W..", ".mmm........", ".mmmd.......", "..mmmd....m.", "..mmmmddmmm.", "...mmmmmmm..", ".....mmm...."] },
  { pal: { s: "#ff9b45", w: "#ffd9a8", O: "#ffd166" }, rows: [".....OO.....", ".O...OO...O.", "..O......O..", "....ssss....", "...swssss...", "OO.ssssss.OO", "OO.ssssss.OO", "...ssssss...", "....ssss....", "..O......O..", ".O...OO...O.", ".....OO....."] },
  { pal: { g: "#ffc94a", d: "#d99a20", R: "#ff4f6b", B: "#4fc3ff" }, rows: ["............", "............", "g....gg....g", "gg...gg...gg", "ggg.gggg.ggg", "gggggggggggg", "gRgggBBgggRg", "gggggggggggg", "dddddddddddd", "gggggggggggg", "............", "............"] },
  { pal: { r: "#ff5a4f", w: "#ffffff", d: "#b8322a", s: "#f4e4c8" }, rows: ["....rrrr....", "..rrrwwrrr..", ".rrwwrrrrrr.", ".rwwrrrwwrr.", "rrrrrrrwwrrr", "rrwwrrrrrrrr", ".dddddddddd.", "....ssss....", "....ssss....", "....ssss....", "....ssss....", "............"] },
  { pal: { f: "#4fb4ff", t: "#2a7acc", w: "#c8e8ff", K: "#0d2a2e" }, rows: ["............", "............", "....ffff....", "..ffffffff.t", ".fKffffffftt", "ffffwwfffttt", "fffffffffftt", ".ffffffffftt", "..ffffffff.t", "....ffff....", "............", "............"] },
  { pal: { t: "#29d3c5", w: "#c8fff8", d: "#138a80" }, rows: ["............", "............", "...tttttt...", "..twwttddt..", ".twwtttdddt.", "tttttttttttt", ".tttttttdtt.", "..ttttttdt..", "...tttttd...", "....tttd....", ".....td.....", "............"] },
  { pal: { p: "#ff7ad9", y: "#ffd166", s: "#6fd86b" }, rows: ["....pppp....", "...pppppp...", ".pp.pppp.pp.", "pppp.pp.pppp", "ppppyyyypppp", ".ppyyyyyypp.", ".ppyyyyyypp.", "ppppyyyypppp", "pppp.pp.pppp", ".pp.pppp.pp.", "...pppppp...", "....pppp...."] },
];

function iconSurface(ic: { pal: Record<string, string>; rows: string[] }) {
  return surface(14, 14, (ctx) => {
    const solid = (x: number, y: number) => {
      if (y < 0 || y >= 12 || x < 0 || x >= 12) return false;
      const ch = ic.rows[y][x];
      return ch !== "." && ch === ch.toLowerCase();
    };
    for (let y = -1; y <= 12; y++) {
      for (let x = -1; x <= 12; x++) {
        const ch = y >= 0 && y < 12 && x >= 0 && x < 12 ? ic.rows[y][x] : ".";
        if (ch === ".") {
          if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) rect(ctx, x + 1, y + 1, 1, 1, "#0d2a2e");
          continue;
        }
        rect(ctx, x + 1, y + 1, 1, 1, ic.pal[ch] ?? ic.pal[ch.toLowerCase()] ?? "#ff00ff");
      }
    }
  });
}

interface Round {
  start: number;
  end: number;
  icons: number[];
  toggles: number[][]; // per card: times it changed face (up, down, up, ...)
  matchAt: number[];
  missAt: number[];
  cursor: number[]; // time, card pairs
  doneAt: number;
}

function playRound(r: Rng, start: number): Round {
  const deck: number[] = [];
  for (let i = 0; i < NCARD / 2; i++) deck.push(i, i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const toggles: number[][] = deck.map(() => []);
  const matchAt = deck.map(() => 1e9);
  const missAt = deck.map(() => 1e9);
  const cursor: number[] = [];
  const mem = new Map<number, number>(); // card → icon remembered
  const matched = new Uint8Array(NCARD);
  let t = 1.0; // after the deal
  let found = 0;
  const pick = (exclude: number, want: number): number => {
    if (want >= 0) for (const [c, ic] of mem) if (c !== exclude && !matched[c] && ic === want && r() < 0.8) return c;
    if (want < 0) {
      const seen = new Map<number, number>();
      for (const [c, ic] of mem) {
        if (matched[c]) continue;
        if (seen.has(ic) && r() < 0.8) return seen.get(ic) as number;
        seen.set(ic, c);
      }
    }
    const pool: number[] = [];
    for (let c = 0; c < NCARD; c++) if (!matched[c] && c !== exclude && !mem.has(c)) pool.push(c);
    if (!pool.length) for (let c = 0; c < NCARD; c++) if (!matched[c] && c !== exclude) pool.push(c);
    return pool[Math.floor(r() * pool.length)];
  };
  while (found < NCARD / 2) {
    const a = pick(-1, -1);
    cursor.push(t, a);
    t += 0.38;
    toggles[a].push(t);
    mem.set(a, deck[a]);
    t += 0.3;
    const b = pick(a, mem.has(a) ? deck[a] : -1);
    cursor.push(t, b);
    t += 0.38;
    toggles[b].push(t);
    mem.set(b, deck[b]);
    t += FLIP + 0.05;
    if (deck[a] === deck[b]) {
      matched[a] = matched[b] = 1;
      matchAt[a] = matchAt[b] = t;
      found++;
      t += 0.35;
    } else {
      missAt[a] = missAt[b] = t;
      t += 0.75;
      toggles[a].push(t);
      toggles[b].push(t);
      t += FLIP + 0.1;
    }
  }
  const doneAt = t;
  return { start, end: start + t + 2.2, icons: deck, toggles, matchAt, missAt, cursor, doneAt };
}

export default scene({
  setup(r) {
    const rounds: Round[] = [];
    let t = 0;
    while (t < 120) {
      const rd = playRound(r, t);
      rounds.push(rd);
      t = rd.end;
    }
    const icons = ICONS.map(iconSurface);
    const back = surface(CW, CH, (ctx) => {
      rect(ctx, 1, 0, CW - 2, CH, "#a8463c");
      rect(ctx, 0, 1, CW, CH - 2, "#a8463c");
      rect(ctx, 1, 1, CW - 2, CH - 3, "#ff7a6b");
      for (let y = 3; y < CH - 3; y++) for (let x = 3; x < CW - 3; x++) if ((x + y) % 4 === 0 || (x - y + 100) % 4 === 0) rect(ctx, x, y, 1, 1, "#e8604f");
      const cx = Math.floor(CW / 2);
      const cy = Math.floor(CH / 2) - 1;
      for (let d = -3; d <= 3; d++) rect(ctx, cx - (3 - Math.abs(d)), cy + d, (3 - Math.abs(d)) * 2 + 1, 1, "#ffd166");
      rect(ctx, 2, 2, CW - 4, 1, "#ffd9cc");
    });
    const faces = icons.map((ic) =>
      surface(CW, CH, (ctx) => {
        rect(ctx, 1, 0, CW - 2, CH, "#b9b49a");
        rect(ctx, 0, 1, CW, CH - 2, "#b9b49a");
        rect(ctx, 1, 1, CW - 2, CH - 3, "#f4f1de");
        rect(ctx, 2, 2, CW - 4, 1, "rgba(41,211,197,0.45)");
        rect(ctx, 2, CH - 4, CW - 4, 1, "rgba(41,211,197,0.45)");
        ctx.drawImage(ic, Math.round((CW - 14) / 2), Math.round((CH - 1 - 14) / 2));
      }),
    );
    const bg = surface(160, 90, (ctx) => {
      rect(ctx, 0, 0, 160, 90, "#11505a");
      let s = 99;
      for (let i = 0; i < 1600; i++) {
        s = (s * 16807) % 2147483647;
        const x = s % 160;
        s = (s * 16807) % 2147483647;
        const y = s % 90;
        rect(ctx, x, y, 1, 1, i % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.1)");
      }
      const g = ctx.createRadialGradient(80, 48, 10, 80, 48, 100);
      g.addColorStop(0, "rgba(41,211,197,0.25)");
      g.addColorStop(1, "rgba(0,0,0,0.35)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 160, 90);
      for (let x = 3; x < 157; x += 5) {
        rect(ctx, x, 1, 3, 1, "rgba(244,241,222,0.18)");
        rect(ctx, x, 88, 3, 1, "rgba(244,241,222,0.18)");
      }
    });
    return { rounds, total: t, back, faces, bg };
  },

  draw(ctx, t, s) {
    const T = t % s.total;
    let rd = s.rounds[0];
    for (const x of s.rounds) if (T >= x.start && T < x.end) rd = x;
    const tl = T - rd.start;
    ctx.drawImage(s.bg, 0, 0);

    let found = 0;
    let moves = 0;
    for (let i = 0; i < NCARD; i++) if (rd.matchAt[i] <= tl) found++;
    found /= 2;
    for (let k = 0; k < rd.cursor.length; k += 2) if (rd.cursor[k] <= tl) moves++;
    moves = Math.floor(moves / 2);

    for (let i = 0; i < NCARD; i++) {
      let x = OX + (i % COLS) * (CW + GAP);
      let y = OY + Math.floor(i / COLS) * (CH + GAP);
      // deal in from the deck
      const dp = Math.min(1, Math.max(0, (tl - i * 0.035) / 0.3));
      if (dp <= 0) continue;
      const e = 1 - (1 - dp) * (1 - dp) * (1 - dp);
      x = Math.round(80 - CW / 2 + (x - (80 - CW / 2)) * e);
      y = Math.round(-CH + (y + CH) * e);
      // flip state
      const tg = rd.toggles[i];
      let up = false;
      let since = 99;
      for (const tt of tg) {
        if (tt > tl) break;
        up = !up;
        since = tl - tt;
      }
      let p = up ? Math.min(1, since / FLIP) : 1 - Math.min(1, since / FLIP);
      if (rd.doneAt <= tl) {
        // victory ripple: every card hops in a wave
        const w = Math.sin((tl - rd.doneAt) * 8 - (i % COLS) * 0.8 - Math.floor(i / COLS) * 0.6);
        y -= Math.round(Math.max(0, w) * 3);
        p = 1;
      }
      const lift = Math.round(Math.sin(p * Math.PI) * 3);
      const w = Math.max(1, Math.round(CW * Math.abs(Math.cos(p * Math.PI))));
      const miss = tl - rd.missAt[i];
      const shake = miss >= 0 && miss < 0.3 ? Math.round(Math.sin(miss * 60) * 1.5) : 0;
      const dx = x + Math.round((CW - w) / 2) + shake;
      rect(ctx, dx + 1 + lift, y + 2 + lift, w, CH, "rgba(0,0,0,0.3)");
      ctx.drawImage(p >= 0.5 ? s.faces[rd.icons[i]] : s.back, dx, y - lift, w, CH);
      const m = tl - rd.matchAt[i];
      if (m >= 0) {
        const a = m < 0.4 ? 1 : 0.7;
        rect(ctx, dx, y - lift - 1, w, 1, rgba("#ffd166", a));
        rect(ctx, dx, y - lift + CH, w, 1, rgba("#ffd166", a));
        rect(ctx, dx - 1, y - lift, 1, CH, rgba("#ffd166", a));
        rect(ctx, dx + w, y - lift, 1, CH, rgba("#ffd166", a));
        if (m < 0.45) {
          glow(ctx, dx + w / 2, y + CH / 2, 18, "#ffd166", 0.6 * (1 - m / 0.45));
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + i;
            const rr = 6 + m * 40;
            rect(ctx, dx + w / 2 + Math.cos(ang) * rr, y + CH / 2 + Math.sin(ang) * rr, 1, 1, rgba(k % 2 ? "#ffffff" : "#29d3c5", 1 - m / 0.45));
          }
        }
      }
      if (miss >= 0 && miss < 0.3) rect(ctx, dx, y - lift, w, CH, rgba("#ff7a6b", 0.35 * (1 - miss / 0.3)));
    }

    // cursor glides to the card about to be flipped
    if (tl < rd.doneAt) {
      let cx = -1;
      let cy = -1;
      for (let k = 0; k < rd.cursor.length; k += 2) {
        if (rd.cursor[k] > tl) break;
        const c = rd.cursor[k + 1];
        const prev = k >= 2 ? rd.cursor[k - 1] : c;
        const e = Math.min(1, (tl - rd.cursor[k]) / 0.25);
        const k2 = e * e * (3 - 2 * e);
        cx = (prev % COLS) + ((c % COLS) - (prev % COLS)) * k2;
        cy = Math.floor(prev / COLS) + (Math.floor(c / COLS) - Math.floor(prev / COLS)) * k2;
      }
      if (cx >= 0) {
        const px = Math.round(OX + cx * (CW + GAP)) - 2;
        const py = Math.round(OY + cy * (CH + GAP)) - 2;
        const c = "#ffd166";
        rect(ctx, px, py, 4, 1, c);
        rect(ctx, px, py, 1, 4, c);
        rect(ctx, px + CW, py, 4, 1, c);
        rect(ctx, px + CW + 3, py, 1, 4, c);
        rect(ctx, px, py + CH + 3, 4, 1, c);
        rect(ctx, px, py + CH, 1, 4, c);
        rect(ctx, px + CW, py + CH + 3, 4, 1, c);
        rect(ctx, px + CW + 3, py + CH, 1, 4, c);
      }
    }

    // HUD
    text(ctx, "PAIRS " + found + "/" + NCARD / 2, OX, 4, "#f4f1de");
    text(ctx, "MOVES " + moves, PW - OX, 4, "#7fd8cf", 1, "right");
    if (rd.doneAt <= tl && Math.floor(t * 5) % 2 === 0) text(ctx, "ALL PAIRS!", 80, 40, "#ffd166", 2, "center", "#06171a");
  },
});
