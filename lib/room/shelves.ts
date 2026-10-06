/**
 * The display shelves along the side walls: the figure collection on the west
 * (left) wall (public/models/shelf.glb) and the trophy cabinets on the east
 * (right) wall (cabinet.glb), both built by blender/build_collectibles.py.
 * Shared by the WebGL room (placement), the engine (shelf-view camera) and the
 * UI (names, navigation). The figures are baked into shelf.glb as fig_* nodes;
 * the app lifts them out and stands each in its niche per FIGURE_LAYOUT.
 *
 * Unit-local coordinates are Blender metres: x along the unit (+ = right as
 * you face it), y depth (front at -0.45), z up from the floor.
 */

export type ShelfKind = "figures" | "cabinet";

export interface ShelfUnit {
  id: string;
  kind: ShelfKind;
  name: string;
  /** -1 = west (left) wall, 1 = east (right) wall. */
  side: -1 | 1;
  /** Degrees beyond the end of the screen arc. */
  offsetDeg: number;
  /** Mirrored left-right (the east collection, so the two shelves differ). */
  mirror: boolean;
}

/**
 * West → east, the order you walk them in shelf view.
 *
 * A unit is 2.6 m wide on a 5 m room radius, so it spans ~32.5° of the circle
 * at its front corners: neighbours sit 33° apart, and the collection shelves
 * start 26° past the screens so they clear the pillars (a+4.5°). Closer
 * spacing makes the units interpenetrate (dividers through figures).
 */
export const SHELF_UNITS: ShelfUnit[] = [
  { id: "collection-machines", kind: "figures", name: "Machines & Treasures", side: -1, offsetDeg: 59, mirror: false },
  { id: "collection-heroes", kind: "figures", name: "Heroes & Legends", side: -1, offsetDeg: 26, mirror: false },
  { id: "cabinet-1", kind: "cabinet", name: "Trophy Cabinet", side: 1, offsetDeg: 26, mirror: false },
  { id: "cabinet-2", kind: "cabinet", name: "Trophy Cabinet II", side: 1, offsetDeg: 59, mirror: false },
];

/** Cabinet ids before the trophies moved to the east wall (saved placements are migrated). */
const LEGACY_CABINETS: Record<string, string> = { "cabinet-east": "cabinet-1", "cabinet-west": "cabinet-2" };

export function migrateSpotKey(key: string): string {
  const [unit, rest] = key.split(":");
  return LEGACY_CABINETS[unit] && rest ? `${LEGACY_CABINETS[unit]}:${rest}` : key;
}

/** Back face of each unit, × R from the room axis. */
export const SHELF_R = 0.985;
export const SHELF_DEPTH = 0.45;
export const SHELF_WIDTH = 2.6;
export const SHELF_HEIGHT = 4.8;
/** Display surface heights (counter + 4 shelves). */
export const SHELF_LEVELS = [0.9, 1.68, 2.44, 3.2, 3.96];
const NX = 0.83167; // niche centre spacing
const SPOT_DX = 0.2;
const SPOT_Y = -0.245;
const PLINTH_H = 0.045;

const DEG = Math.PI / 180;

/** Angle of a unit around the room axis (layout convention: + = right). */
export function unitTheta(u: ShelfUnit, arc: number): number {
  return u.side * (arc + u.offsetDeg * DEG);
}

export interface ShelfItem {
  /** Stable key: figure id or "<unit>:<level>-<niche>-<side>" for a cabinet spot. */
  key: string;
  level: number;
  /** Unit-local position of the item's floor point (Blender metres). */
  x: number;
  y: number;
  z: number;
  /** Lateral position as you face the unit (metres, + = right); differs from x when mirrored. */
  u: number;
  height: number;
}

export interface Figure {
  id: string;
  name: string;
  blurb: string;
  /** Depth of the figure's floor point in its niche (Blender y, from SHELF_ITEMS). */
  y: number;
  /** Height including any riser (m). */
  height: number;
}

/** The collectibles in shelf.glb (fig_* nodes, built by SHELF_ITEMS in build_collectibles.py). */
export const FIGURES: Figure[] = [
  { id: "fig_treasure_chest", name: "Treasure Chest", blurb: "Iron-banded, always one coin short of full.", y: -0.25, height: 0.33 },
  { id: "fig_mech", name: "Sentinel Mech", blurb: "Twin cannons, one pilot, zero retreat.", y: -0.235, height: 0.6 },
  { id: "fig_crystal", name: "Void Crystal", blurb: "Hums in a key nobody can name.", y: -0.255, height: 0.54 },
  { id: "fig_mushroom", name: "Spore Cap", blurb: "Eat at your own risk. Or reward.", y: -0.25, height: 0.36 },
  { id: "fig_potion", name: "Health Potion", blurb: "Restores one heart. Tastes like cherries.", y: -0.27, height: 0.34 },
  { id: "fig_knight", name: "Knight Errant", blurb: "Bronze-cast hero of a thousand side quests.", y: -0.24, height: 0.64 },
  { id: "fig_controller", name: "First Pad", blurb: "The controller that started it all.", y: -0.28, height: 0.22 },
  { id: "fig_arcade", name: "Mini Cabinet", blurb: "Insert coin. Then insert another.", y: -0.23, height: 0.54 },
  { id: "fig_sword_rack", name: "Sword Rack", blurb: "Three blades, three legends, one rack.", y: -0.23, height: 0.38 },
  { id: "fig_robot", name: "Tin Robot", blurb: "Wind-up companion, never misses a beat.", y: -0.25, height: 0.6 },
  { id: "fig_alien", name: "The Visitor", blurb: "Came for the high scores. Stayed.", y: -0.27, height: 0.67 },
  { id: "fig_wizard", name: "Archmage", blurb: "Spends most turns charging one big spell.", y: -0.27, height: 0.66 },
  { id: "fig_dragon", name: "Ember Dragon", blurb: "Final boss of the top shelf.", y: -0.23, height: 0.65 },
  { id: "fig_trophy", name: "Founders' Cup", blurb: "Awarded to whoever built this room.", y: -0.27, height: 0.56 },
  { id: "fig_shield", name: "Crest Shield", blurb: "Dented exactly where it counts.", y: -0.27, height: 0.62 },
  { id: "fig_helmet_bust", name: "Vanguard Helm", blurb: "Worn by the statue's stunt double.", y: -0.27, height: 0.62 },
  { id: "fig_starfighter", name: "Starfighter", blurb: "Last ship standing in level 99.", y: -0.25, height: 0.61 },
];

export const FIGURE_BY_ID: Record<string, Figure> = Object.fromEntries(FIGURES.map((f) => [f.id, f]));

/**
 * Which figure stands in which niche (niche 0..2 left → right), one per niche
 * on the three lower levels: the ones the room camera and shelf view see best.
 */
export const FIGURE_LAYOUT: Record<string, { id: string; level: number; niche: number }[]> = {
  "collection-heroes": [
    { id: "fig_potion", level: 0, niche: 0 },
    { id: "fig_trophy", level: 0, niche: 1 },
    { id: "fig_mushroom", level: 0, niche: 2 },
    { id: "fig_sword_rack", level: 1, niche: 0 },
    { id: "fig_knight", level: 1, niche: 1 },
    { id: "fig_shield", level: 1, niche: 2 },
    { id: "fig_wizard", level: 2, niche: 0 },
    { id: "fig_dragon", level: 2, niche: 1 },
    { id: "fig_helmet_bust", level: 2, niche: 2 },
  ],
  "collection-machines": [
    { id: "fig_treasure_chest", level: 0, niche: 0 },
    { id: "fig_crystal", level: 0, niche: 1 },
    { id: "fig_controller", level: 0, niche: 2 },
    { id: "fig_arcade", level: 1, niche: 0 },
    { id: "fig_mech", level: 1, niche: 1 },
    { id: "fig_robot", level: 1, niche: 2 },
    { id: "fig_alien", level: 2, niche: 0 },
    { id: "fig_starfighter", level: 2, niche: 1 },
  ],
};

/** Cabinet spot id for a unit (matches the "spot_<level>_<niche>_<side>" empties in cabinet.glb). */
export const spotKey = (unitId: string, level: number, niche: number, side: number) => `${unitId}:${level}-${niche}-${side}`;

export function cabinetSpots(unitId: string): ShelfItem[] {
  const out: ShelfItem[] = [];
  SHELF_LEVELS.forEach((z, level) => {
    for (let niche = 0; niche < 3; niche++) {
      for (let side = 0; side < 2; side++) {
        const x = (niche - 1) * NX + (side === 0 ? -SPOT_DX : SPOT_DX);
        out.push({ key: spotKey(unitId, level, niche, side), level, x, y: SPOT_Y, z: z + PLINTH_H, u: x, height: 0.36 });
      }
    }
  });
  return out;
}

/** Everything on a unit, sorted by level then left → right as you face it. */
export function unitItems(u: ShelfUnit): ShelfItem[] {
  const items =
    u.kind === "cabinet"
      ? cabinetSpots(u.id)
      : (FIGURE_LAYOUT[u.id] ?? []).map(({ id, level, niche }) => {
          const x = (niche - 1) * NX;
          return { key: id, level, x, y: FIGURE_BY_ID[id].y, z: SHELF_LEVELS[level], u: u.mirror ? -x : x, height: FIGURE_BY_ID[id].height };
        });
  return items.sort((a, b) => a.level - b.level || a.u - b.u);
}

export const ALL_CABINET_SPOTS: string[] = SHELF_UNITS.filter((u) => u.kind === "cabinet").flatMap((u) =>
  cabinetSpots(u.id).map((s) => s.key),
);
