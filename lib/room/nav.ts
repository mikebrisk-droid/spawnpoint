import type { Slot, WallLayout } from "./layout";

export type Dir = "left" | "right" | "up" | "down";

/** Screen closest to the middle of the wall (optionally among allowed ids). */
export function centerSlot(layout: WallLayout, allowed?: (id: string) => boolean): Slot | null {
  const midV = (layout.top + layout.bottom) / 2;
  let best: Slot | null = null;
  let bestD = Infinity;
  for (const s of layout.slots) {
    if (allowed && !allowed(s.id)) continue;
    const d = Math.abs(s.u) + Math.abs(s.v - midV) * 1.4;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/**
 * Spatial navigation across the unrolled wall. Horizontal moves stay in the
 * row unless a filter leaves nothing there; vertical moves pick the closest
 * screen in the next row that has a candidate.
 */
export function navigate(
  layout: WallLayout,
  fromId: string | null,
  dir: Dir,
  allowed?: (id: string) => boolean,
): string | null {
  const from = fromId ? layout.byId.get(fromId) : null;
  if (!from) return centerSlot(layout, allowed)?.id ?? null;
  const pitch = layout.pitch;
  const horizontal = dir === "left" || dir === "right";

  const pick = (sameRowOnly: boolean): Slot | null => {
    let best: Slot | null = null;
    let bestCost = Infinity;
    for (const s of layout.slots) {
      if (s.id === from.id) continue;
      if (allowed && !allowed(s.id)) continue;
      const du = s.u - from.u;
      const dv = s.v - from.v;
      let primary: number;
      let ortho: number;
      if (dir === "right") [primary, ortho] = [du, dv];
      else if (dir === "left") [primary, ortho] = [-du, dv];
      else if (dir === "down") [primary, ortho] = [dv, du];
      else [primary, ortho] = [-dv, du];
      if (horizontal) {
        if (primary <= 1) continue;
        if (sameRowOnly && s.row !== from.row) continue;
      } else if (primary < pitch * 0.5) continue;
      const cost = horizontal ? primary + Math.abs(ortho) * 3 : primary * 1.6 + Math.abs(ortho);
      if (cost < bestCost) {
        bestCost = cost;
        best = s;
      }
    }
    return best;
  };

  const hit = horizontal ? (pick(true) ?? (allowed ? pick(false) : null)) : pick(false);
  return hit?.id ?? null;
}
