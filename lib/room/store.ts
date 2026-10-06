/** Favorites, recently played and best scores — all in localStorage. */

import { CASE_BY_ID, DEFAULT_CASE } from "./cases";
import { DEFAULT_MOOD, MOOD_BY_ID } from "./moods";

const FAV = "spawnpoint:favorites";
const RECENT = "spawnpoint:recent";
const MUTED = "spawnpoint:muted";

export interface RecentEntry {
  id: string;
  at: number;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode, quota) */
  }
}

export function loadFavorites(): string[] {
  const v = read<unknown>(FAV, []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function saveFavorites(ids: string[]): void {
  write(FAV, ids);
}

export function loadRecent(): RecentEntry[] {
  const v = read<unknown>(RECENT, []);
  return Array.isArray(v)
    ? v.filter((x): x is RecentEntry => !!x && typeof x.id === "string" && typeof x.at === "number")
    : [];
}

export function pushRecent(id: string): RecentEntry[] {
  const next = [{ id, at: Date.now() }, ...loadRecent().filter((r) => r.id !== id)].slice(0, 12);
  write(RECENT, next);
  return next;
}

/** Best score saved by the game runtime (public/games/_shared/arcade.js). */
export function readBest(id: string): number {
  try {
    return parseInt(window.localStorage.getItem(`spawnpoint:best:${id}`) || "0", 10) || 0;
  } catch {
    return 0;
  }
}

export function loadMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED) === "1";
  } catch {
    return false;
  }
}

export function saveMuted(m: boolean): void {
  try {
    window.localStorage.setItem(MUTED, m ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const MUSIC = "spawnpoint:lofi";

export function loadMusic(): boolean {
  try {
    return window.localStorage.getItem(MUSIC) === "1";
  } catch {
    return false;
  }
}

export function saveMusic(on: boolean): void {
  try {
    window.localStorage.setItem(MUSIC, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const CASE = "spawnpoint:case";

export function loadCase(): string {
  try {
    const id = window.localStorage.getItem(CASE);
    return id && CASE_BY_ID[id] ? id : DEFAULT_CASE;
  } catch {
    return DEFAULT_CASE;
  }
}

export function saveCase(id: string): void {
  try {
    window.localStorage.setItem(CASE, id);
  } catch {
    /* ignore */
  }
}

const MOOD = "spawnpoint:mood";

export function loadMood(): string {
  try {
    const id = window.localStorage.getItem(MOOD);
    return id && MOOD_BY_ID[id] ? id : DEFAULT_MOOD;
  } catch {
    return DEFAULT_MOOD;
  }
}

export function saveMood(id: string): void {
  try {
    window.localStorage.setItem(MOOD, id);
  } catch {
    /* ignore */
  }
}

// ------------------------------------------------------------------ trophies

const TROPHIES = "spawnpoint:trophies";
const PLAYED = "spawnpoint:played";
const CABINET = "spawnpoint:cabinet";

/** trophy id → when it was earned. */
export function loadTrophies(): Record<string, number> {
  const v = read<unknown>(TROPHIES, {});
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, t]) => typeof t === "number")) as Record<string, number>;
}

export function saveTrophies(t: Record<string, number>): void {
  write(TROPHIES, t);
}

/** Games with at least one finished run. */
export function loadPlayed(): string[] {
  const v = read<unknown>(PLAYED, []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function savePlayed(ids: string[]): void {
  write(PLAYED, ids);
}

/** Cabinet spot key → trophy id. */
export function loadCabinet(): Record<string, string> {
  const v = read<unknown>(CABINET, {});
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, t]) => typeof t === "string")) as Record<string, string>;
}

export function saveCabinet(c: Record<string, string>): void {
  write(CABINET, c);
}
