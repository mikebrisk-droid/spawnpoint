/**
 * Room geometry presets. Everything is expressed relative to the cylinder
 * radius R so the composition scales with the viewport.
 *
 * Coordinates (CSS 3D convention): x → right, y → down, z → toward the viewer.
 * The screen wall is the inside of a vertical cylinder whose axis passes
 * through x = 0, z = 0. y = 0 is the camera's eye level at rest.
 */

export type RoomKind = "desktop" | "ultrawide" | "tablet" | "mobile";

export interface RoomPreset {
  kind: RoomKind;
  /** Screens per row, top → bottom. Must sum to the number of games. */
  rows: number[];
  /** Half-angle of the arc covered by screens, degrees. */
  arc: number;
  /** Vertical field of view, degrees. */
  fovY: number;
  /** Eye level (perspective origin) as a fraction of viewport height. */
  horizon: number;
  /** Camera distance behind the cylinder axis, × R. */
  camBack: number;
  /** Bottom edge of the lowest screen row, × R (positive = below eye). */
  wallBottom: number;
  /** Floor height, × R below the eye. */
  floorY: number;
  /** Ceiling height, × R (negative). */
  ceilingY: number;
  /** Gap between screens, × R. */
  gap: number;
  /** Average screen aspect ratio (w / h). */
  aspect: number;
  /** The seated gamer: z position (× R; the axis is 0, the wall is −1) and height (× R). */
  gamerZ: number;
  gamerHeight: number;
  /** Drag / swipe to look around (narrow viewports). */
  browse: boolean;
  /** Extra angle of side architecture beyond the screens, degrees. */
  sideArc: number;
}

export const PRESETS: Record<RoomKind, RoomPreset> = {
  desktop: {
    kind: "desktop",
    rows: [7, 8, 9, 9, 8, 7],
    arc: 60,
    fovY: 78,
    horizon: 0.69,
    camBack: 0.48,
    wallBottom: 0.012,
    floorY: 0.085,
    ceilingY: -1.25,
    gap: 0.011,
    aspect: 1.62,
    gamerZ: -0.44,
    gamerHeight: 0.27,
    browse: false,
    sideArc: 34,
  },
  ultrawide: {
    kind: "ultrawide",
    rows: [10, 10, 10, 9, 9],
    arc: 64,
    fovY: 70,
    horizon: 0.7,
    camBack: 0.42,
    wallBottom: 0.012,
    floorY: 0.085,
    ceilingY: -1.05,
    gap: 0.01,
    aspect: 1.7,
    gamerZ: -0.52,
    gamerHeight: 0.27,
    browse: false,
    sideArc: 26,
  },
  tablet: {
    kind: "tablet",
    rows: [8, 8, 8, 8, 8, 8],
    arc: 72,
    fovY: 84,
    horizon: 0.66,
    camBack: 0.3,
    wallBottom: 0.025,
    floorY: 0.1,
    ceilingY: -0.95,
    gap: 0.012,
    aspect: 1.7,
    gamerZ: -0.66,
    gamerHeight: 0.27,
    browse: true,
    sideArc: 24,
  },
  mobile: {
    kind: "mobile",
    rows: [12, 12, 12, 12],
    arc: 82,
    fovY: 62,
    horizon: 0.6,
    camBack: 0.05,
    wallBottom: 0.025,
    floorY: 0.1,
    ceilingY: -0.85,
    gap: 0.014,
    aspect: 1.62,
    gamerZ: -0.72,
    gamerHeight: 0.2,
    browse: true,
    sideArc: 20,
  },
};

export function pickPreset(w: number, h: number): RoomPreset {
  const aspect = w / h;
  if (aspect >= 2.05) return PRESETS.ultrawide;
  if (aspect >= 1.25) return PRESETS.desktop;
  if (aspect >= 0.72 && Math.min(w, h) >= 600) return PRESETS.tablet;
  return PRESETS.mobile;
}

/** Concrete pixel geometry for a viewport. */
export interface Viewport {
  W: number;
  H: number;
  /** Focal length in px (CSS `perspective`). */
  F: number;
  /** Perspective origin (vanishing point) in viewport px. */
  ox: number;
  oy: number;
  /** Cylinder radius in px. */
  R: number;
  preset: RoomPreset;
}

export function resolveViewport(W: number, H: number, base = pickPreset(W, H)): Viewport {
  // Dev-only live tuning: window.__tune = { fovY: 60 }; dispatchEvent(new Event("resize"))
  const tune =
    process.env.NODE_ENV !== "production" && typeof window !== "undefined"
      ? (window as unknown as { __tune?: Partial<RoomPreset> }).__tune
      : undefined;
  const preset = tune ? { ...base, ...tune } : base;
  const F = H / 2 / Math.tan(((preset.fovY / 2) * Math.PI) / 180);
  // Size the world so that the centre of the wall renders at ~1:1 scale:
  // crisp rasterisation for the 3D layers.
  const R = F / (1 + preset.camBack);
  return { W, H, F, ox: W / 2, oy: H * preset.horizon, R, preset };
}
