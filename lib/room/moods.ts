/**
 * Lighting moods, cycled by clicking the floor lamp. A mood recolors the
 * room's practical lights: the lamp globe and the warm LED strips on the
 * shelves and pillars (glow), the light the shelf practicals and the lamp
 * throw (light), the strip above the screens and the ceiling ring (strip),
 * the ambient fill from above (sky) and the RGB gear at rest (rgb: the PC
 * case, desk accents and the rim light on the player; focusing a game still
 * tints them with its accent). Colors are sRGB.
 */
export interface Mood {
  id: string;
  label: string;
  glow: string;
  light: string;
  strip: string;
  sky: string;
  rgb: string;
  /** Brightness of the glow and the thrown light (1 = full). */
  level?: number;
  /**
   * Bulb brightness relative to the build. Tone mapping washes very bright
   * emissives toward white, so colored moods run their bulbs lower to keep the hue.
   */
  bulb?: number;
}

export const MOODS: Mood[] = [
  // The room as built: warm bulbs, a cool ambient.
  { id: "warm", label: "Warm", glow: "#ffd8aa", light: "#ffb070", strip: "#fff1e2", sky: "#1d2133", rgb: "#8fa2ff" },
  { id: "sunset", label: "Sunset", glow: "#ff9d66", light: "#ff6a3d", strip: "#ffb48c", sky: "#2a1822", rgb: "#ff7a45", bulb: 0.45 },
  { id: "neon", label: "Neon", glow: "#ff66dd", light: "#c04dff", strip: "#ff8ae8", sky: "#22143a", rgb: "#ff4fd8", bulb: 0.45 },
  { id: "ocean", label: "Ocean", glow: "#6cc0ff", light: "#3d7dff", strip: "#a8d8ff", sky: "#0e1d38", rgb: "#4fa8ff", bulb: 0.45 },
  { id: "aurora", label: "Aurora", glow: "#6cffc8", light: "#2fd69c", strip: "#b4ffe4", sky: "#0e2620", rgb: "#4dffb8", bulb: 0.45 },
  // Lights down for a movie: everything dim, the screens carry the room.
  { id: "cinema", label: "Cinema", glow: "#ffb070", light: "#ff9550", strip: "#5a3e2c", sky: "#0c0b10", rgb: "#6a3a1e", level: 0.3 },
];

export const DEFAULT_MOOD = MOODS[0].id;

export const MOOD_BY_ID: Record<string, Mood> = Object.fromEntries(MOODS.map((m) => [m.id, m]));

export function nextMood(id: string): Mood {
  const i = MOODS.findIndex((m) => m.id === id);
  return MOODS[(i + 1) % MOODS.length];
}
