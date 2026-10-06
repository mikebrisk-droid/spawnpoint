/**
 * Trophies players earn by playing, displayed in the trophy cabinets.
 *
 * Every game awards Bronze (finish a run), Silver and Gold (score targets or a
 * win, see trophy-targets.ts). Room milestones award Platinum. Models come
 * from blender/build_trophies.py: one design per game category, recolored per
 * metal at runtime.
 */

import { GAMES, GAME_BY_ID, type Category } from "../games";
import { TROPHY_TARGETS } from "./trophy-targets";

export type Metal = "bronze" | "silver" | "gold" | "platinum";
export type TrophyShape = "cup" | "star" | "cube" | "laurel" | "wheel" | "king" | "joystick" | "obelisk";

export const TROPHY_SHAPES: TrophyShape[] = ["cup", "star", "cube", "laurel", "wheel", "king", "joystick", "obelisk"];

/** Linear RGB + roughness, same values as METALS in build_trophies.py. */
export const METALS: Record<Metal, { rgb: [number, number, number]; rough: number; label: string }> = {
  bronze: { rgb: [0.46, 0.16, 0.06], rough: 0.38, label: "Bronze" },
  silver: { rgb: [0.62, 0.63, 0.66], rough: 0.24, label: "Silver" },
  gold: { rgb: [0.92, 0.64, 0.16], rough: 0.2, label: "Gold" },
  platinum: { rgb: [0.86, 0.9, 0.98], rough: 0.3, label: "Platinum" },
};

const CATEGORY_SHAPE: Record<Category, TrophyShape> = {
  arcade: "cup",
  action: "star",
  puzzle: "cube",
  sports: "laurel",
  racing: "wheel",
  strategy: "king",
  retro: "joystick",
};

export interface TrophyDef {
  id: string;
  kind: "game" | "milestone";
  metal: Metal;
  shape: TrophyShape;
  /** Game title or milestone name. */
  title: string;
  /** How it is earned, e.g. "Score 2,500". */
  how: string;
  gameId?: string;
}

export const trophyThumb = (t: TrophyDef) => `/models/trophies/${t.shape}-${t.metal}.webp`;

type Tier = "bronze" | "silver" | "gold";
const TIERS: Tier[] = ["bronze", "silver", "gold"];

function tierHow(gameId: string, tier: Tier): string {
  if (tier === "bronze") return "Finish a run";
  const t = TROPHY_TARGETS[gameId]?.[tier];
  if (t === undefined) return "—";
  if (t === "win") return "Win a game";
  if (typeof t === "object") return `Win on ${t.name} or harder`;
  return `Score ${t.toLocaleString("en-US")}`;
}

function tierMet(gameId: string, tier: Tier, run: { score: number; win: boolean; level?: number }): boolean {
  if (tier === "bronze") return true;
  const t = TROPHY_TARGETS[gameId]?.[tier];
  if (t === undefined) return false;
  if (t === "win") return run.win;
  if (typeof t === "object") return run.win && (run.level ?? 0) >= t.winLevel;
  return run.score >= t;
}

interface MilestoneDef {
  id: string;
  title: string;
  how: string;
  shape: TrophyShape;
}

export const MILESTONES: MilestoneDef[] = [
  { id: "first-run", title: "First Steps", how: "Finish your first run", shape: "cup" },
  { id: "regular", title: "Regular", how: "Finish runs in 10 different games", shape: "star" },
  { id: "all-rounder", title: "All-Rounder", how: "Finish a run in every category", shape: "cube" },
  { id: "completionist", title: "Completionist", how: `Finish a run in all ${GAMES.length} games`, shape: "obelisk" },
  { id: "personal-best", title: "New Record", how: "Beat one of your own best scores", shape: "laurel" },
  { id: "champion", title: "Champion", how: "Win a game", shape: "king" },
  { id: "night-owl", title: "Night Owl", how: "Finish a run between midnight and 5 a.m.", shape: "star" },
  { id: "high-roller", title: "High Roller", how: "Play a game picked by Random Game", shape: "wheel" },
  { id: "fan-club", title: "Fan Club", how: "Favorite 5 games", shape: "laurel" },
  { id: "rig-builder", title: "Rig Builder", how: "Change your PC case", shape: "joystick" },
  { id: "gold-rush", title: "Gold Rush", how: "Earn 5 Gold trophies", shape: "cup" },
  { id: "collector", title: "Collector", how: "Earn 25 trophies", shape: "obelisk" },
];

export const gameTrophyId = (gameId: string, tier: Tier) => `${gameId}:${tier}`;
export const milestoneId = (id: string) => `m:${id}`;

export const ALL_TROPHIES: TrophyDef[] = [
  ...GAMES.flatMap((g) =>
    TIERS.map<TrophyDef>((tier) => ({
      id: gameTrophyId(g.id, tier),
      kind: "game",
      metal: tier,
      shape: CATEGORY_SHAPE[g.categories[0]] ?? "cup",
      title: g.title,
      how: tierHow(g.id, tier),
      gameId: g.id,
    })),
  ),
  ...MILESTONES.map<TrophyDef>((m) => ({
    id: milestoneId(m.id),
    kind: "milestone",
    metal: "platinum",
    shape: m.shape,
    title: m.title,
    how: m.how,
  })),
];

export const TROPHY_BY_ID: Record<string, TrophyDef> = Object.fromEntries(ALL_TROPHIES.map((t) => [t.id, t]));

/** Ordering for lists: newest first is the caller's job; this ranks metals. */
export const METAL_RANK: Record<Metal, number> = { platinum: 0, gold: 1, silver: 2, bronze: 3 };

// ------------------------------------------------------------------ awarding

export interface Progress {
  /** trophy id → when it was earned (ms). */
  earned: Record<string, number>;
  /** Games with at least one finished run. */
  played: string[];
}

export interface RunResult {
  gameId: string;
  score: number;
  win: boolean;
  /** Difficulty the run was played on (1-based), when the game reports one. */
  level?: number;
  /** Best score before this run (0 if never played). */
  prevBest: number;
  /** Launched by Random Game. */
  viaRandom: boolean;
  at: Date;
}

function award(p: Progress, out: string[], id: string): void {
  if (p.earned[id] || out.includes(id) || !TROPHY_BY_ID[id]) return;
  out.push(id);
}

/** Count-based milestones, checked after anything else is awarded. */
function countMilestones(p: Progress, out: string[]): void {
  const all = [...Object.keys(p.earned), ...out];
  if (all.filter((id) => TROPHY_BY_ID[id]?.metal === "gold" && TROPHY_BY_ID[id]?.kind === "game").length >= 5) {
    award(p, out, milestoneId("gold-rush"));
  }
  if (all.length >= 25) award(p, out, milestoneId("collector"));
}

/** Trophies newly earned by a finished run (lower tiers come with higher ones). */
export function awardsForRun(p: Progress, run: RunResult): { earned: string[]; played: string[] } {
  const out: string[] = [];
  const g = GAME_BY_ID[run.gameId];
  if (!g) return { earned: out, played: p.played };
  for (const tier of TIERS) if (tierMet(g.id, tier, run)) award(p, out, gameTrophyId(g.id, tier));

  const played = p.played.includes(g.id) ? p.played : [...p.played, g.id];
  award(p, out, milestoneId("first-run"));
  if (played.length >= 10) award(p, out, milestoneId("regular"));
  if (played.length >= GAMES.length) award(p, out, milestoneId("completionist"));
  const cats = new Set(played.flatMap((id) => GAME_BY_ID[id]?.categories ?? []));
  if (Object.keys(CATEGORY_SHAPE).every((c) => cats.has(c as Category))) award(p, out, milestoneId("all-rounder"));
  if (run.prevBest > 0 && run.score > run.prevBest) award(p, out, milestoneId("personal-best"));
  if (run.win) award(p, out, milestoneId("champion"));
  if (run.at.getHours() < 5) award(p, out, milestoneId("night-owl"));
  if (run.viaRandom) award(p, out, milestoneId("high-roller"));
  countMilestones(p, out);
  return { earned: out, played };
}

/** Milestones earned outside a game. */
export function awardsForEvent(p: Progress, event: { favorites?: number; rigChanged?: boolean }): string[] {
  const out: string[] = [];
  if ((event.favorites ?? 0) >= 5) award(p, out, milestoneId("fan-club"));
  if (event.rigChanged) award(p, out, milestoneId("rig-builder"));
  if (out.length) countMilestones(p, out);
  return out;
}

/** Best metal earned per game, for the focus card. */
export function gameTiers(earned: Record<string, number>, gameId: string): Tier[] {
  return TIERS.filter((t) => !!earned[gameTrophyId(gameId, t)]);
}
