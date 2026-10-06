import { GAMES } from "../games";
import { PRESETS, type Viewport } from "./config";

/**
 * Hand-arranged wall for the desktop preset (rows top → bottom). Neighbouring
 * screens alternate warm and cool palettes so the wall reads as one big,
 * evenly lit mosaic; flagship games sit in the middle.
 */
const DESKTOP_ROWS: string[][] = [
  ["sky-hopper", "void-drift", "golazo", "dune-rider", "aether-wing", "powder", "steel-treads"],
  ["turbo-karts", "deep-dive", "flipper-fever", "ember-quest", "starfall", "drift-kings", "recall", "siege"],
  ["lunar-drop", "neon-dash", "crystal-caverns", "prism-breaker", "pixel-racer", "star-vanguard", "downtown-hoops", "gem-cascade", "bastion"],
  ["city-shield", "air-puck", "beat-lane", "blockfall", "midnight-maze", "neon-paddle", "pixel-brawl", "grid-runner", "last-light"],
  ["keystorm", "fairway", "gambit", "serpent", "dungeon-delve", "baseline", "merge", "cave-copter"],
  ["minefield", "strike-lanes", "drop-four", "mole-patrol", "echo", "flipside", "road-hopper"],
];

export interface Slot {
  id: string;
  index: number;
  row: number;
  col: number;
  /** Centre angle on the cylinder, radians (positive = right). */
  theta: number;
  /** Distance of the screen plane from the axis. */
  r: number;
  /** Centre position. */
  cx: number;
  y: number;
  cz: number;
  w: number;
  h: number;
  /** Inward normal (toward the axis). */
  nx: number;
  nz: number;
  /** Element rotation at rest (rotateY), and the rotation that faces the camera. */
  rot: number;
  rotCam: number;
  /** Unrolled wall coordinates for spatial navigation. */
  u: number;
  v: number;
}

export interface WallLayout {
  slots: Slot[];
  byId: Map<string, Slot>;
  rows: Slot[][];
  top: number;
  bottom: number;
  arc: number;
  pitch: number;
}

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalised (x ∈ −1..1, y ∈ 0..1) cell centres for a row pattern. */
function cells(rows: number[]) {
  const out: { x: number; y: number; row: number; col: number }[] = [];
  rows.forEach((n, r) => {
    for (let i = 0; i < n; i++) out.push({ x: ((i + 0.5) / n) * 2 - 1, y: (r + 0.5) / rows.length, row: r, col: i });
  });
  return out;
}

const orderCache = new Map<string, string[][]>();

/**
 * Map the hand-arranged desktop wall onto another row pattern, keeping each
 * game near its desktop position (centre games stay central).
 */
export function arrangement(rows: number[]): string[][] {
  const key = rows.join(",");
  const hit = orderCache.get(key);
  if (hit) return hit;
  const desktop = PRESETS.desktop.rows;
  const flat = DESKTOP_ROWS.flat();
  const known = new Set(flat);
  for (const g of GAMES) if (!known.has(g.id)) flat.push(g.id);
  let result: string[][];
  if (rows.join(",") === desktop.join(",")) {
    result = DESKTOP_ROWS.map((r) => [...r]);
  } else {
    const src = cells(desktop).map((c, i) => ({ ...c, id: flat[i] }));
    const dst = cells(rows);
    const order = dst
      .map((c, i) => ({ c, i, d: c.x * c.x + (c.y - 0.5) * (c.y - 0.5) }))
      .sort((a, b) => a.d - b.d);
    const used = new Set<number>();
    const assigned: string[] = new Array(dst.length);
    for (const { c, i } of order) {
      let best = -1;
      let bestD = Infinity;
      for (let k = 0; k < src.length; k++) {
        if (used.has(k)) continue;
        const dx = (src[k].x - c.x) * 1.2;
        const dy = src[k].y - c.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      if (best >= 0) {
        used.add(best);
        assigned[i] = src[best].id;
      }
    }
    result = [];
    let k = 0;
    for (const n of rows) {
      result.push(assigned.slice(k, k + n).filter(Boolean));
      k += n;
    }
  }
  orderCache.set(key, result);
  return result;
}

export function buildLayout(vp: Viewport): WallLayout {
  const p = vp.preset;
  const R = vp.R;
  const arc = (p.arc * Math.PI) / 180;
  const total = arc * 2;
  const gap = p.gap * R;
  const nRows = p.rows.length;
  const avgCount = p.rows.reduce((a, b) => a + b, 0) / nRows;
  const avgChord = 2 * R * Math.sin(total / avgCount / 2);
  const screenH = (avgChord - gap) / p.aspect;
  const pitch = screenH + gap;
  const bottom = p.wallBottom * R;
  const top = bottom - pitch * nRows;
  const camZ = p.camBack * R;

  const grid = arrangement(p.rows);
  const slots: Slot[] = [];
  const rowsOut: Slot[][] = [];
  let index = 0;

  grid.forEach((ids, row) => {
    const rnd = seeded(1000 + row * 97 + ids.length);
    const weights = ids.map(() => 0.8 + rnd() * 0.45);
    const sum = weights.reduce((a, b) => a + b, 0);
    let start = -arc + (rnd() - 0.5) * 0.004;
    const rowY = top + pitch * (row + 0.5);
    const rowSlots: Slot[] = [];
    ids.forEach((id, col) => {
      const span = (total * weights[col]) / sum;
      const theta = start + span / 2;
      start += span;
      const edge = Math.abs(theta) / arc;
      const scale = 1 - 0.05 * edge * edge;
      const chord = 2 * R * Math.sin(span / 2) - gap;
      const w = chord * scale;
      const h = (pitch - gap) * (0.9 + rnd() * 0.1) * scale;
      const r = R * Math.cos(span / 2) - rnd() * 0.006 * R;
      const y = rowY + (rnd() - 0.5) * gap * 1.4;
      const cx = r * Math.sin(theta);
      const cz = -r * Math.cos(theta);
      const rot = -theta;
      // Rotation that would face the resting camera exactly.
      const rotCam = Math.atan2(-cx, camZ - cz);
      const slot: Slot = {
        id,
        index: index++,
        row,
        col,
        theta,
        r,
        cx,
        y,
        cz,
        w,
        h,
        nx: -Math.sin(theta),
        nz: Math.cos(theta),
        rot,
        rotCam,
        u: theta * R,
        v: y,
      };
      slots.push(slot);
      rowSlots.push(slot);
    });
    rowsOut.push(rowSlots);
  });

  return { slots, byId: new Map(slots.map((s) => [s.id, s])), rows: rowsOut, top, bottom, arc, pitch };
}
