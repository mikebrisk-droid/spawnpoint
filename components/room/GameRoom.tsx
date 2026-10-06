"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FILTERS, GAMES, GAME_BY_ID, type FilterId, type Game } from "@/lib/games";
import { resolveViewport, type Viewport } from "@/lib/room/config";
import { RoomEngine, type Phase } from "@/lib/room/engine";
import { buildLayout, type WallLayout } from "@/lib/room/layout";
import { navigate, type Dir } from "@/lib/room/nav";
import { RoomScene3D } from "@/lib/room/scene3d";
import { LofiPlayer } from "@/lib/audio/lofi";
import { CASES, DEFAULT_CASE, stepCase } from "@/lib/room/cases";
import { DEFAULT_MOOD, MOOD_BY_ID, nextMood } from "@/lib/room/moods";
import { ALL_CABINET_SPOTS, FIGURES, FIGURE_BY_ID, SHELF_LEVELS, SHELF_UNITS, migrateSpotKey, unitItems, type ShelfItem } from "@/lib/room/shelves";
import { METALS, METAL_RANK, TROPHY_BY_ID, awardsForEvent, awardsForRun, gameTiers, type TrophyDef } from "@/lib/room/trophies";
import * as store from "@/lib/room/store";
import { Architecture } from "./Architecture";
import { FocusCard } from "./FocusCard";
import { GAMER_BOX, Gamer, gamerMaskSrc } from "./Gamer";
import { GameStage } from "./GameStage";
import { Hud, type InputMode, type ProfileStats } from "./Hud";
import { RigPicker } from "./RigPicker";
import { ShelfView, type ShelfFocusInfo } from "./ShelfView";
import { Splash, type SplashState } from "./Splash";
import { TrophyBook } from "./TrophyBook";
import { TrophyToast } from "./TrophyToast";
import { SearchOverlay } from "./SearchOverlay";
import { Wall, type WallHandlers } from "./Wall";

type FocusSource = "pointer" | "key" | "pad" | "touch" | "idle" | "search" | "random";

const IDLE_AFTER = 7000;

/** Items of every shelf unit, grouped by level (static). */
const UNIT_LEVELS: ShelfItem[][][] = SHELF_UNITS.map((u) => {
  const items = unitItems(u);
  return SHELF_LEVELS.map((_, lvl) => items.filter((i) => i.level === lvl));
});
const levelItems = (unit: number, level: number): ShelfItem[] => UNIT_LEVELS[unit]?.[level] ?? [];
const clampN = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Toasts: best game tier first, milestones after. */
const toastOrder = (ids: string[]) =>
  [...ids].sort((a, b) => {
    const ta = TROPHY_BY_ID[a];
    const tb = TROPHY_BY_ID[b];
    return (ta.kind === "milestone" ? 1 : 0) - (tb.kind === "milestone" ? 1 : 0) || METAL_RANK[ta.metal] - METAL_RANK[tb.metal];
  });
const IDLE_STEP = 4600;

function matchesQuery(g: Game, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const hay = [g.title, g.genre.join(" "), g.categories.join(" "), g.blurb, g.isNew ? "new" : ""].join(" ").toLowerCase();
  return s.split(/\s+/).every((term) => hay.includes(term));
}

function matchesFilter(g: Game, f: FilterId, favs: string[], recent: string[]): boolean {
  switch (f) {
    case "all":
      return true;
    case "new":
      return !!g.isNew;
    case "favorites":
      return favs.includes(g.id);
    case "recent":
      return recent.includes(g.id);
    default:
      return g.categories.includes(f);
  }
}

export function GameRoom() {
  // ------------------------------------------------------------ refs
  const sceneRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bloomRef = useRef<HTMLCanvasElement>(null);
  const reflectRef = useRef<HTMLCanvasElement>(null);
  const reflectSoftRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);
  const foregroundRef = useRef<HTMLDivElement>(null);
  const gamerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const portalCanvasRef = useRef<HTMLCanvasElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const glBackRef = useRef<HTMLCanvasElement>(null);
  const glFrontRef = useRef<HTMLCanvasElement>(null);
  const hotspotRef = useRef<HTMLButtonElement>(null);
  const lampRef = useRef<HTMLButtonElement>(null);
  const moodRef = useRef(DEFAULT_MOOD);
  const shelfHotRefs = useRef(new Map<string, HTMLElement>());
  const engineRef = useRef<RoomEngine | null>(null);
  const glRef = useRef<RoomScene3D | null>(null);
  const lofiRef = useRef<LofiPlayer | null>(null);

  // ------------------------------------------------------------ state
  const [vp, setVp] = useState<Viewport | null>(null);
  const [layout, setLayout] = useState<WallLayout | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusSource, setFocusSource] = useState<FocusSource>("pointer");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<store.RecentEntry[]>([]);
  const [activeGame, setActiveGame] = useState<string | null>(null);
  const [gameReady, setGameReady] = useState(false);
  const [gameExiting, setGameExiting] = useState(false);
  const [gameFailed, setGameFailed] = useState(false);
  const [inputMode, setInputMode] = useState<InputMode>("mouse");
  const [hudQuiet, setHudQuiet] = useState(false);
  const [cursorState, setCursorState] = useState<"default" | "play" | "ui" | "rig" | "lamp" | "shelf" | "cabinet" | "hidden">("hidden");
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const [padConnected, setPadConnected] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [bestTick, setBestTick] = useState(0);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [musicOn, setMusicOn] = useState(false);
  const [track, setTrack] = useState<string | null>(null);
  const [caseId, setCaseId] = useState(DEFAULT_CASE);
  const [mood, setMood] = useState(DEFAULT_MOOD);
  const [splash, setSplash] = useState<SplashState>("loading");
  const [loadProgress, setLoadProgress] = useState(0);
  const [trophies, setTrophies] = useState<Record<string, number>>({});
  const [cabinet, setCabinet] = useState<Record<string, string>>({});
  const [trophyQueue, setTrophyQueue] = useState<string[]>([]);
  const [shelf, setShelf] = useState({ unit: 0, level: 1, index: 0 });
  const [trayOpen, setTrayOpen] = useState(false);
  const [traySel, setTraySel] = useState(0);
  const [bookOpen, setBookOpen] = useState(false);

  // Mirrors for event handlers (avoid stale closures in stable callbacks).
  const phaseRef = useRef(phase);
  const focusRef = useRef<string | null>(null);
  const sourceRef = useRef<FocusSource>("pointer");
  const layoutRef = useRef<WallLayout | null>(null);
  const allowedRef = useRef<Set<string> | null>(null);
  const searchRef = useRef(false);
  const caseRef = useRef(DEFAULT_CASE);
  const trophiesRef = useRef<Record<string, number>>({});
  const playedRef = useRef<string[]>([]);
  const cabinetRef = useRef<Record<string, string>>({});
  const shelfRef = useRef({ unit: 0, level: 1, index: 0 });
  const trayRef = useRef(false);
  const traySelRef = useRef(0);
  const bookRef = useRef(false);
  const unplacedRef = useRef<TrophyDef[]>([]);
  /** The game being played: its best score at launch and whether Random Game picked it. */
  const runMeta = useRef<{ id: string; prevBest: number; viaRandom: boolean } | null>(null);
  const randomPick = useRef(false);
  const shelfSwipe = useRef<((dx: number, dy: number) => void) | null>(null);
  const shelfClick = useRef<((x: number, y: number) => void) | null>(null);
  const lastInput = useRef(0);
  const hoverTimer = useRef<number | undefined>(undefined);
  const leaveTimer = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const lastPointerType = useRef<string>("mouse");
  const randomTimers = useRef<number[]>([]);
  const failTimer = useRef<number | undefined>(undefined);
  const lastIdleStep = useRef(0);

  // ------------------------------------------------------------ derived
  const recentIds = useMemo(() => recent.map((r) => r.id), [recent]);
  const matchSet = useMemo(() => {
    const q = searchOpen ? query.trim() : "";
    if (!q && filter === "all") return null;
    return new Set(GAMES.filter((g) => matchesFilter(g, filter, favorites, recentIds) && matchesQuery(g, q)).map((g) => g.id));
  }, [searchOpen, query, filter, favorites, recentIds]);
  // Keep the mirrors current for stable event handlers.
  useLayoutEffect(() => {
    phaseRef.current = phase;
    layoutRef.current = layout;
    searchRef.current = searchOpen;
    allowedRef.current = matchSet;
  });

  const filterCount = useMemo(
    () => GAMES.filter((g) => matchesFilter(g, filter, favorites, recentIds)).length,
    [filter, favorites, recentIds],
  );

  const searchResults = useMemo(() => {
    if (!searchOpen || !query.trim() || !matchSet) return [];
    // Wall order (top-left → bottom-right) so arrow-stepping feels spatial.
    const order = layout?.slots ?? [];
    return order.filter((s) => matchSet.has(s.id)).map((s) => GAME_BY_ID[s.id]);
  }, [searchOpen, query, matchSet, layout]);

  const focusedGame = focusId ? GAME_BY_ID[focusId] : null;

  /** Earned trophies not on a plinth, newest first. */
  const unplaced = useMemo(() => {
    const placed = new Set(Object.values(cabinet));
    return Object.keys(trophies)
      .filter((id) => TROPHY_BY_ID[id] && !placed.has(id))
      .map((id) => TROPHY_BY_ID[id])
      .sort((a, b) => trophies[b.id] - trophies[a.id] || METAL_RANK[a.metal] - METAL_RANK[b.metal]);
  }, [trophies, cabinet]);
  const earnedCount = useMemo(() => Object.keys(trophies).filter((id) => TROPHY_BY_ID[id]).length, [trophies]);
  useLayoutEffect(() => {
    unplacedRef.current = unplaced;
    trayRef.current = trayOpen;
    traySelRef.current = traySel;
    bookRef.current = bookOpen;
  });

  const stats: ProfileStats = useMemo(() => {
    void bestTick;
    const top = typeof window === "undefined"
      ? []
      : GAMES.map((g) => ({ title: g.title, best: store.readBest(g.id) }))
          .filter((t) => t.best > 0)
          .sort((a, b) => b.best - a.best)
          .slice(0, 3);
    return { played: recent.length, favorites: favorites.length, top };
  }, [recent, favorites, bestTick]);

  // ------------------------------------------------------------ helpers
  const showToast = useCallback((text: string) => setToast({ text, key: Date.now() }), []);

  const touchInput = useCallback(() => {
    lastInput.current = performance.now();
    setHudQuiet(false);
  }, []);

  const screenEl = (id: string) =>
    stageRef.current?.querySelector<HTMLButtonElement>(`[data-screen="${CSS.escape(id)}"]`) ?? null;

  const applyFocus = useCallback((id: string | null, source: FocusSource) => {
    const prev = focusRef.current;
    focusRef.current = id;
    sourceRef.current = source;
    setFocusId(id);
    setFocusSource(source);
    engineRef.current?.setFocus(id, source === "idle");
    if (prev && prev !== id) {
      const el = screenEl(prev);
      if (el) el.tabIndex = -1;
    }
    if (id) {
      const el = screenEl(id);
      if (el) {
        el.tabIndex = 0;
        if (source === "key" || source === "pad") el.focus({ preventScroll: true });
      }
    }
  }, []);

  const allowed = useCallback((id: string) => !allowedRef.current || allowedRef.current.has(id), []);

  const move = useCallback(
    (dir: Dir, source: FocusSource) => {
      const l = layoutRef.current;
      if (!l || phaseRef.current !== "room") return;
      const next = navigate(l, focusRef.current, dir, allowed);
      if (next) applyFocus(next, source);
    },
    [allowed, applyFocus],
  );

  // ------------------------------------------------------------ lo-fi
  const lofi = useCallback(() => {
    if (!lofiRef.current) {
      lofiRef.current = new LofiPlayer({ volume: 0.55 });
      lofiRef.current.onTrack(setTrack);
    }
    return lofiRef.current;
  }, []);

  const skipSong = useCallback((dir: 1 | -1) => {
    const p = lofiRef.current;
    if (!p?.playing) return;
    if (dir > 0) p.next();
    else p.prev();
  }, []);

  const toggleMusic = useCallback(() => {
    setMusicOn((on) => {
      const next = !on;
      store.saveMusic(next);
      try {
        if (next) void lofi().start();
        else lofiRef.current?.stop(1.2);
      } catch {
        /* Web Audio unavailable */
      }
      return next;
    });
  }, [lofi]);

  // ------------------------------------------------------------ trophies
  const progress = () => ({ earned: trophiesRef.current, played: playedRef.current });

  const grant = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const now = Date.now();
    const next = { ...trophiesRef.current };
    for (const id of ids) next[id] = now;
    trophiesRef.current = next;
    setTrophies(next);
    store.saveTrophies(next);
    setTrophyQueue((q) => [...q, ...toastOrder(ids)]);
  }, []);

  const commitCabinet = useCallback((next: Record<string, string>) => {
    cabinetRef.current = next;
    setCabinet(next);
    store.saveCabinet(next);
    glRef.current?.setCabinet(next);
  }, []);

  // ------------------------------------------------------------ rig (PC case picker)
  const pickCase = useCallback(
    (id: string) => {
      if (id === caseRef.current) return;
      caseRef.current = id;
      setCaseId(id);
      store.saveCase(id);
      glRef.current?.setCase(id, true);
      grant(awardsForEvent(progress(), { rigChanged: true }));
    },
    [grant],
  );

  const stepRig = useCallback((delta: number) => pickCase(stepCase(caseRef.current, delta)), [pickCase]);

  const closeRig = useCallback(() => {
    void engineRef.current?.closeView().then(() => {
      if (engineRef.current?.phase === "room") hotspotRef.current?.focus({ preventScroll: true });
    });
  }, []);

  // ------------------------------------------------------------ launch / exit
  const launch = useCallback(
    (id: string) => {
      const engine = engineRef.current;
      if (!engine || phaseRef.current !== "room") return;
      randomTimers.current.forEach(clearTimeout);
      randomTimers.current = [];
      applyFocus(id, sourceRef.current === "idle" ? "key" : sourceRef.current);
      setSearchOpen(false);
      setFiltersOpen(false);
      setProfileOpen(false);
      setGameReady(false);
      setGameFailed(false);
      setGameExiting(false);
      setActiveGame(id);
      setRecent(store.pushRecent(id));
      runMeta.current = { id, prevBest: store.readBest(id), viaRandom: randomPick.current };
      randomPick.current = false;
      setCursorState("hidden");
      lofiRef.current?.duck(0, 0.9);
      void engine.launch(id);
    },
    [applyFocus],
  );

  const exitGame = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || phaseRef.current !== "playing") return;
    setGameExiting(true);
    clearTimeout(failTimer.current);
    try {
      frameRef.current?.contentWindow?.postMessage({ source: "spawnpoint-host", type: "pause" }, "*");
    } catch {
      /* ignore */
    }
    window.focus();
    window.setTimeout(() => {
      void engine.exit().then(() => {
        setActiveGame(null);
        setGameReady(false);
        setGameExiting(false);
        setGameFailed(false);
        setBestTick((n) => n + 1);
        lofiRef.current?.duck(1, 1.6);
        const id = focusRef.current;
        if (id) screenEl(id)?.focus({ preventScroll: true });
      });
    }, 240);
  }, []);

  const toggleFavorite = useCallback(
    (id: string | null) => {
      if (!id) return;
      setFavorites((prev) => {
        const on = !prev.includes(id);
        const next = on ? [...prev, id] : prev.filter((x) => x !== id);
        store.saveFavorites(next);
        showToast(on ? `${GAME_BY_ID[id].title} added to favorites` : `${GAME_BY_ID[id].title} removed from favorites`);
        grant(awardsForEvent(progress(), { favorites: next.length }));
        return next;
      });
    },
    [grant, showToast],
  );

  const random = useCallback(() => {
    const l = layoutRef.current;
    if (!l || phaseRef.current !== "room") return;
    randomTimers.current.forEach(clearTimeout);
    const pool = l.slots.filter((s) => allowed(s.id)).map((s) => s.id);
    if (!pool.length) return;
    setSearchOpen(false);
    setFiltersOpen(false);
    const hops = [70, 80, 95, 115, 140, 175, 220, 280];
    let t = 0;
    let last = focusRef.current;
    const timers: number[] = [];
    hops.forEach((h, i) => {
      t += h;
      timers.push(
        window.setTimeout(() => {
          let id = pool[Math.floor(Math.random() * pool.length)];
          if (pool.length > 1) while (id === last) id = pool[Math.floor(Math.random() * pool.length)];
          last = id;
          applyFocus(id, "random");
          if (i === hops.length - 1) {
            timers.push(
              window.setTimeout(() => {
                randomPick.current = true;
                launch(id);
              }, 650),
            );
          }
        }, t),
      );
    });
    randomTimers.current = timers;
  }, [allowed, applyFocus, launch]);

  const openSearch = useCallback(() => {
    if (phaseRef.current !== "room") return;
    setProfileOpen(false);
    setSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery("");
  }, []);

  const openRig = useCallback(() => {
    const engine = engineRef.current;
    const gl = glRef.current;
    if (!engine || !gl || phaseRef.current !== "room") return;
    randomTimers.current.forEach(clearTimeout);
    randomTimers.current = [];
    closeSearch();
    setFiltersOpen(false);
    setProfileOpen(false);
    applyFocus(null, "key");
    gl.setCaseHover(false);
    gl.preloadCases(CASES.map((c) => c.id));
    void engine.openRig();
  }, [applyFocus, closeSearch]);

  // ------------------------------------------------------------ lighting mood
  const cycleMood = useCallback(() => {
    const gl = glRef.current;
    if (!gl) return;
    const m = nextMood(moodRef.current);
    moodRef.current = m.id;
    setMood(m.id);
    store.saveMood(m.id);
    gl.setMood(m);
    showToast(`${m.label} mood`);
  }, [showToast]);

  // ------------------------------------------------------------ shelves & trophy cabinets
  const focusShelfItem = useCallback((unit: number, level: number, index: number, open = false) => {
    const items = levelItems(unit, level);
    if (!items.length) return;
    const i = clampN(index, 0, items.length - 1);
    const item = items[i];
    shelfRef.current = { unit, level, index: i };
    setShelf(shelfRef.current);
    const target = { unit, level, u: item.u };
    if (open) void engineRef.current?.openShelf(target);
    else engineRef.current?.setShelfTarget(target);
    glRef.current?.setShelfFocus(SHELF_UNITS[unit].id, item);
    if (SHELF_UNITS[unit].kind !== "cabinet") setTrayOpen(false);
  }, []);

  const openShelfView = useCallback(
    (unit: number) => {
      const engine = engineRef.current;
      if (!engine || !glRef.current || phaseRef.current !== "room") return;
      randomTimers.current.forEach(clearTimeout);
      randomTimers.current = [];
      closeSearch();
      setFiltersOpen(false);
      setProfileOpen(false);
      applyFocus(null, "key");
      const u = SHELF_UNITS[unit];
      let level = 1;
      let index = 1;
      if (u.kind === "cabinet") {
        // Waiting trophies: start at the first empty plinth; otherwise at the first trophy.
        const waiting = unplacedRef.current.length > 0;
        const spots = UNIT_LEVELS[unit].flat();
        const pick = spots.find((s) => (waiting ? !cabinetRef.current[s.key] : !!cabinetRef.current[s.key]));
        if (pick) {
          level = pick.level;
          index = levelItems(unit, level).indexOf(pick);
        } else index = 0;
        setTrayOpen(waiting);
        setTraySel(0);
      } else {
        index = Math.floor(levelItems(unit, level).length / 2);
        setTrayOpen(false);
      }
      focusShelfItem(unit, level, index, true);
    },
    [applyFocus, closeSearch, focusShelfItem],
  );

  /** The HUD button and T: a cabinet with room for waiting trophies (west first). */
  const openTrophies = useCallback(() => {
    const cabs = SHELF_UNITS.map((u, i) => ({ u, i })).filter((x) => x.u.kind === "cabinet");
    const free = cabs.find((x) => UNIT_LEVELS[x.i].flat().some((s) => !cabinetRef.current[s.key]));
    openShelfView((free ?? cabs[0]).i);
  }, [openShelfView]);

  const closeShelfView = useCallback(() => {
    setTrayOpen(false);
    setBookOpen(false);
    glRef.current?.setShelfFocus(null, null);
    void engineRef.current?.closeView();
  }, []);

  const stepShelf = useCallback(
    (dx: number) => {
      const { unit, level, index } = shelfRef.current;
      const ni = index + dx;
      if (ni >= 0 && ni < levelItems(unit, level).length) return focusShelfItem(unit, level, ni);
      const nu = unit + dx;
      if (nu < 0 || nu >= SHELF_UNITS.length) return;
      // Same level if the next unit shows something there, else the nearest level that does.
      const levels = SHELF_LEVELS.map((_, l) => l).filter((l) => levelItems(nu, l).length);
      if (!levels.length) return;
      const nl = levels.reduce((a, b) => (Math.abs(b - level) < Math.abs(a - level) ? b : a));
      focusShelfItem(nu, nl, dx > 0 ? 0 : levelItems(nu, nl).length - 1);
    },
    [focusShelfItem],
  );

  const levelShelf = useCallback(
    (dy: number) => {
      const { unit, level, index } = shelfRef.current;
      const nl = clampN(level + dy, 0, SHELF_LEVELS.length - 1);
      if (nl === level) return;
      const cur = levelItems(unit, level)[index];
      const items = levelItems(unit, nl);
      let best = 0;
      items.forEach((it, i) => {
        if (cur && Math.abs(it.u - cur.u) < Math.abs(items[best].u - cur.u)) best = i;
      });
      focusShelfItem(unit, nl, best);
    },
    [focusShelfItem],
  );

  const focusedSpot = () => {
    const { unit, level, index } = shelfRef.current;
    return SHELF_UNITS[unit].kind === "cabinet" ? levelItems(unit, level)[index] ?? null : null;
  };

  const placeTrophy = useCallback(
    (trophyId: string) => {
      const spot = focusedSpot();
      if (!spot || !TROPHY_BY_ID[trophyId]) return;
      const next = { ...cabinetRef.current };
      for (const [k, v] of Object.entries(next)) if (v === trophyId) delete next[k];
      next[spot.key] = trophyId;
      commitCabinet(next);
      setTrayOpen(false);
    },
    [commitCabinet],
  );

  const removeTrophy = useCallback(() => {
    const spot = focusedSpot();
    if (!spot || !cabinetRef.current[spot.key]) return;
    const next = { ...cabinetRef.current };
    delete next[spot.key];
    commitCabinet(next);
  }, [commitCabinet]);

  /** Fill every empty plinth (this cabinet first) with waiting trophies, best metals first. */
  const placeAll = useCallback(() => {
    const queue = [...unplacedRef.current].sort((a, b) => METAL_RANK[a.metal] - METAL_RANK[b.metal]);
    const cur = shelfRef.current.unit;
    const order = SHELF_UNITS.map((u, i) => ({ u, i }))
      .filter((x) => x.u.kind === "cabinet")
      .sort((a, b) => (a.i === cur ? -1 : b.i === cur ? 1 : 0));
    const next = { ...cabinetRef.current };
    for (const { i } of order) {
      for (const spot of UNIT_LEVELS[i].flat()) {
        if (!queue.length) break;
        if (!next[spot.key]) next[spot.key] = queue.shift()!.id;
      }
    }
    commitCabinet(next);
    setTrayOpen(false);
  }, [commitCabinet]);

  const toggleTray = useCallback(() => {
    if (!focusedSpot()) return;
    setTraySel(0);
    setTrayOpen((o) => !o);
  }, []);

  // Pointer gestures in shelf view (from the drag handler).
  useEffect(() => {
    shelfSwipe.current = (dx, dy) => {
      if (dx) stepShelf(dx);
      if (dy) levelShelf(dy);
    };
    shelfClick.current = (x, y) => {
      const { unit, level } = shelfRef.current;
      const near = [level - 1, level, level + 1].flatMap((l) => levelItems(unit, l));
      const hit = glRef.current?.pickShelfItem(SHELF_UNITS[unit].id, near, x, y);
      if (!hit) return;
      const cur = levelItems(unit, level)[shelfRef.current.index];
      if (cur && hit.key === cur.key) {
        if (SHELF_UNITS[unit].kind === "cabinet") toggleTray();
        return;
      }
      focusShelfItem(unit, hit.level, levelItems(unit, hit.level).indexOf(hit));
    };
  }, [focusShelfItem, levelShelf, stepShelf, toggleTray]);

  // Mouse wheel rides the shelf view up and down.
  useEffect(() => {
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (phaseRef.current !== "shelf" || bookRef.current) return;
      if ((e.target as HTMLElement).closest(".tray, .book")) return;
      const now = performance.now();
      if (now - last < 380 || Math.abs(e.deltaY) < 8) return;
      last = now;
      levelShelf(e.deltaY < 0 ? 1 : -1);
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [levelShelf]);

  const chooseFilter = useCallback(
    (f: FilterId) => {
      const next = filter === f && f !== "all" ? "all" : f;
      setFilter(next);
      if (next === "favorites" && favorites.length === 0) showToast("No favorites yet — press F on a game to keep it here");
      if (next === "recent" && recent.length === 0) showToast("Nothing played yet");
      if (next !== "all") {
        // Keep focus on something that is still lit.
        const id = focusRef.current;
        const visible = GAMES.filter((g) => matchesFilter(g, next, favorites, recentIds));
        if (id && !visible.some((g) => g.id === id)) applyFocus(null, "key");
      }
    },
    [filter, favorites, recent.length, recentIds, showToast, applyFocus],
  );

  // ------------------------------------------------------------ mount: engine
  // Browser-only state (storage, media queries, viewport) is hydrated after mount
  // so server and client markup match.
  /* eslint-disable react-hooks/set-state-in-effect */
  useLayoutEffect(() => {
    setFavorites(store.loadFavorites());
    setRecent(store.loadRecent());
    setMuted(store.loadMuted());
    const savedCase = store.loadCase();
    caseRef.current = savedCase;
    setCaseId(savedCase);
    const savedMood = store.loadMood();
    moodRef.current = savedMood;
    setMood(savedMood);
    const earned = store.loadTrophies();
    trophiesRef.current = earned;
    setTrophies(earned);
    playedRef.current = store.loadPlayed();
    // Only earned trophies can stand in a cabinet; placements from older layouts move with their cabinet.
    const rawCabinet = store.loadCabinet();
    const savedCabinet = Object.fromEntries(
      Object.entries(rawCabinet)
        .map(([k, id]) => [migrateSpotKey(k), id] as const)
        .filter(([k, id]) => ALL_CABINET_SPOTS.includes(k) && !!earned[id] && TROPHY_BY_ID[id]),
    );
    if (Object.keys(savedCabinet).some((k) => !(k in rawCabinet))) store.saveCabinet(savedCabinet);
    cabinetRef.current = savedCabinet;
    setCabinet(savedCabinet);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const isReduced = mq.matches;
    setReduced(isReduced);
    if (window.matchMedia("(pointer: coarse)").matches) setInputMode("touch");

    const v = resolveViewport(window.innerWidth, window.innerHeight);
    const l = buildLayout(v);
    setVp(v);
    setLayout(l);
    layoutRef.current = l;

    // The physical room (WebGL). Without it we fall back to CSS architecture.
    let gl: RoomScene3D | null = null;
    try {
      gl = new RoomScene3D(glBackRef.current!, glFrontRef.current!, { mobile: v.preset.browse, reducedMotion: isReduced });
      gl.setHotspot(hotspotRef.current);
      gl.setCase(savedCase, false);
      gl.setLampHotspot(lampRef.current);
      gl.setMood(MOOD_BY_ID[savedMood], false);
      gl.setShelfHotspots(shelfHotRefs.current);
      gl.setCabinet(savedCabinet);
      gl.load();
    } catch (err) {
      console.warn("[spawnpoint] WebGL room unavailable, using the CSS room", err);
      gl = null;
    }
    glRef.current = gl;
    setWebgl(!!gl);
    if (process.env.NODE_ENV !== "production") (window as unknown as { __gl?: RoomScene3D | null }).__gl = gl;

    const engine = new RoomEngine(
      {
        scene: sceneRef.current!,
        stage: stageRef.current!,
        bloom: bloomRef.current!,
        reflect: reflectRef.current!,
        reflectSoft: reflectSoftRef.current!,
        dust: dustRef.current!,
        foreground: foregroundRef.current!,
        gamer: gamerRef.current!,
        card: cardRef.current!,
        cursor: cursorRef.current!,
        portal: portalRef.current!,
        portalCanvas: portalCanvasRef.current!,
        dim: dimRef.current!,
      },
      {
        reducedMotion: isReduced,
        onPhase: (p) => setPhase(p),
        gamerBox: GAMER_BOX,
        afterFrame: gl ? (info) => gl.render(info) : undefined,
      },
    );
    engineRef.current = engine;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __room?: RoomEngine }).__room = engine;
      (window as unknown as { __Lofi?: typeof LofiPlayer }).__Lofi = LofiPlayer;
    }

    // Loading splash: hold the intro at its first frame until the room's models are in
    // (or a time limit), then let the logo fly in and dissolve as the wall powers on.
    engine.holdIntro(true);
    const splashAt = performance.now();
    const splashTimers: number[] = [];
    let splashDone = false;
    const leaveSplash = () => {
      if (splashDone) return;
      splashDone = true;
      const wait = Math.max(0, 1300 - (performance.now() - splashAt));
      splashTimers.push(
        window.setTimeout(() => {
          setSplash("leaving");
          splashTimers.push(window.setTimeout(() => engine.holdIntro(false), 120));
          splashTimers.push(window.setTimeout(() => setSplash("gone"), 1200));
        }, wait),
      );
    };
    if (gl) {
      gl.onLoadProgress((done, total) => {
        setLoadProgress(total ? done / total : 1);
        if (done >= total) leaveSplash();
      });
    } else leaveSplash();
    splashTimers.push(window.setTimeout(leaveSplash, 9000));

    if (gl) {
      // WebGL draws the planar floor reflection from the engine's preview atlas.
      gl.setAtlas(engine.useGlReflection());
    } else {
      const img = new Image();
      img.onload = () => engine.setGamerImage(img);
      img.src = gamerMaskSrc();
    }

    return () => {
      splashTimers.forEach(clearTimeout);
      gl?.onLoadProgress(null);
      engine.destroy();
      engineRef.current = null;
      gl?.dispose();
      glRef.current = null;
    };
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Configure after React has rendered the architecture for this layout.
  useLayoutEffect(() => {
    const engine = engineRef.current;
    if (!engine || !vp || !layout) return;
    glRef.current?.configure(vp, layout);
    engine.configure(vp, layout);
    engine.start();
  }, [vp, layout]);

  // Resize → new geometry.
  useEffect(() => {
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const v = resolveViewport(window.innerWidth, window.innerHeight);
        setVp(v);
        setLayout(buildLayout(v));
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setMatches(matchSet);
  }, [matchSet]);

  useEffect(() => {
    engineRef.current?.setSearching(searchOpen);
  }, [searchOpen]);

  useLayoutEffect(() => {
    engineRef.current?.measureCard();
  }, [focusId, favorites, bestTick]);

  // ------------------------------------------------------------ pointer
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      lastPointerType.current = e.pointerType;
      if (e.pointerType !== "mouse") return;
      engineRef.current?.setPointer(e.clientX, e.clientY, true);
      if (performance.now() - lastInput.current > 120) touchInput();
      setInputMode((m) => (m === "mouse" ? m : "mouse"));
      const t = e.target as HTMLElement | null;
      const overUi = !!t?.closest?.("button:not(.screen), a, [data-cursor='ui']");
      const overInput = !!t?.closest?.("input");
      const ph = phaseRef.current;
      const overCase = !!t?.closest?.(".case-hotspot");
      const overLamp = !!t?.closest?.(".lamp-hotspot");
      const shelfHot = t?.closest?.<HTMLElement>(".shelf-hotspot");
      setCursorState(
        ph === "playing" || ph === "launching" || overInput
          ? "hidden"
          : ph === "room" && overCase
            ? "rig"
            : ph === "room" && overLamp
              ? "lamp"
              : ph === "room" && shelfHot
              ? shelfHot.dataset.kind === "cabinet"
                ? "cabinet"
                : "shelf"
              : ph === "room" && t?.closest?.(".screen")
                ? "play"
                : overUi && !overCase && !overLamp && !shelfHot
                  ? "ui"
                  : "default",
      );
      if (sourceRef.current === "idle" && !t?.closest?.(".screen, .focus-card")) applyFocus(null, "pointer");
    };
    const onDown = (e: PointerEvent) => {
      lastPointerType.current = e.pointerType;
      touchInput();
      if (e.pointerType !== "mouse") {
        setInputMode("touch");
        setCursorState("hidden");
      }
    };
    const onLeaveWindow = () => setCursorState("hidden");
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeaveWindow);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeaveWindow);
    };
  }, [applyFocus, touchInput]);

  // Look-around drag for narrow viewports.
  useEffect(() => {
    const scene = sceneRef.current?.parentElement;
    if (!scene) return;
    let drag: { id: number; x: number; y: number; last: number; t: number; v: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => {
      const rig = phaseRef.current === "rig";
      const shelfView = phaseRef.current === "shelf";
      if (!rig && !shelfView && (!vp?.preset.browse || phaseRef.current !== "room")) return;
      if ((e.target as HTMLElement).closest(".hud, .focus-card, .search, .game-stage, .rig button, .case-hotspot, .lamp-hotspot, .shelfview button, .tray, .book")) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, t: performance.now(), v: 0, moved: false };
      if (!rig && !shelfView) engineRef.current?.beginDrag();
    };
    const moveH = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.last;
      const now = performance.now();
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
      if (phaseRef.current === "shelf") {
        // Swipes are handled on release.
      } else if (drag.moved && phaseRef.current === "rig") engineRef.current?.orbitRig(dx);
      else if (drag.moved) {
        engineRef.current?.dragBy(dx);
        const dt = Math.max(1, now - drag.t);
        drag.v = drag.v * 0.6 + ((dx / dt) * 1000) * 0.4;
      }
      drag.last = e.clientX;
      drag.t = now;
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (phaseRef.current === "shelf") {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (drag.moved && Math.max(Math.abs(dx), Math.abs(dy)) > 40) {
          // Swipe: drag the shelf like a page (left → next item, up → next level).
          if (Math.abs(dx) > Math.abs(dy)) shelfSwipe.current?.(dx < 0 ? 1 : -1, 0);
          else shelfSwipe.current?.(0, dy > 0 ? 1 : -1);
        } else if (!drag.moved) shelfClick.current?.(e.clientX, e.clientY);
        drag = null;
        return;
      }
      if (phaseRef.current !== "rig") engineRef.current?.endDrag(drag.moved ? drag.v : 0);
      if (drag.moved) {
        suppressClick.current = true;
        window.setTimeout(() => (suppressClick.current = false), 60);
      }
      drag = null;
    };
    scene.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", moveH);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      scene.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", moveH);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [vp]);

  // ------------------------------------------------------------ wall handlers (stable)
  const wallHandlers: WallHandlers = useMemo(
    () => ({
      onHover: (id) => {
        window.clearTimeout(leaveTimer.current);
        window.clearTimeout(hoverTimer.current);
        if (phaseRef.current !== "room") return;
        const allowedSet = allowedRef.current;
        if (allowedSet && !allowedSet.has(id)) return;
        randomTimers.current.forEach(clearTimeout);
        if (!focusRef.current || sourceRef.current !== "pointer") applyFocus(id, "pointer");
        else hoverTimer.current = window.setTimeout(() => applyFocus(id, "pointer"), 50);
      },
      onLeave: () => {
        window.clearTimeout(hoverTimer.current);
        window.clearTimeout(leaveTimer.current);
        leaveTimer.current = window.setTimeout(() => {
          if (sourceRef.current === "pointer") applyFocus(null, "pointer");
        }, 420);
      },
      onActivate: (id, viaPointer) => {
        if (suppressClick.current) return;
        if (phaseRef.current !== "room") return;
        const allowedSet = allowedRef.current;
        if (allowedSet && !allowedSet.has(id) && viaPointer) return;
        if (viaPointer && lastPointerType.current !== "mouse") {
          // Touch: first tap focuses, second tap plays.
          if (focusRef.current === id) launch(id);
          else applyFocus(id, "touch");
          return;
        }
        launch(id);
      },
      onFocusKey: (id) => {
        if (focusRef.current !== id && phaseRef.current === "room") applyFocus(id, "key");
      },
    }),
    [applyFocus, launch],
  );

  // ------------------------------------------------------------ keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      touchInput();
      const ph = phaseRef.current;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (searchRef.current) closeSearch();
        else openSearch();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (ph === "playing") {
        if (e.key === "Escape") {
          e.preventDefault();
          exitGame();
        }
        return;
      }
      if (ph === "intro") {
        engineRef.current?.skipIntro();
        return;
      }
      const target = e.target as HTMLElement | null;
      const onUiButton = !!target?.closest?.("button:not(.screen), a");
      if (ph === "shelf") {
        setInputMode("keyboard");
        if (bookRef.current) {
          if (e.key === "Escape") {
            e.preventDefault();
            setBookOpen(false);
          }
          return;
        }
        const k = e.key;
        if (trayRef.current && (k === "ArrowLeft" || k === "ArrowRight")) {
          e.preventDefault();
          const n = unplacedRef.current.length;
          setTraySel((i) => clampN(i + (k === "ArrowLeft" ? -1 : 1), 0, Math.max(0, n - 1)));
          return;
        }
        if (k === "ArrowLeft" || k === "a" || k === "A") {
          e.preventDefault();
          stepShelf(-1);
        } else if (k === "ArrowRight" || k === "d" || k === "D") {
          e.preventDefault();
          stepShelf(1);
        } else if (k === "ArrowUp" || k === "w" || k === "W") {
          e.preventDefault();
          levelShelf(1);
        } else if (k === "ArrowDown" || k === "s" || k === "S") {
          e.preventDefault();
          levelShelf(-1);
        } else if ((k === "Enter" || k === " ") && !onUiButton) {
          e.preventDefault();
          const t = unplacedRef.current[traySelRef.current];
          if (trayRef.current && t) placeTrophy(t.id);
          else toggleTray();
        } else if (k === "Delete" || k === "Backspace") {
          e.preventDefault();
          removeTrophy();
        } else if (k === "t" || k === "T") {
          setBookOpen(true);
        } else if (k === "Escape") {
          e.preventDefault();
          if (trayRef.current) setTrayOpen(false);
          else closeShelfView();
        }
        return;
      }
      if (ph === "rig") {
        setInputMode("keyboard");
        if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
          e.preventDefault();
          stepRig(-1);
        } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
          e.preventDefault();
          stepRig(1);
        } else if (e.key === "Escape" || (e.key === "Enter" && !onUiButton)) {
          e.preventDefault();
          closeRig();
        } else if (/^[1-9]$/.test(e.key) && CASES[+e.key - 1]) {
          pickCase(CASES[+e.key - 1].id);
        }
        return;
      }
      if (ph !== "room") return;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      setInputMode("keyboard");

      const dirs: Record<string, Dir> = {
        ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
        a: "left", d: "right", w: "up", s: "down", A: "left", D: "right", W: "up", S: "down",
      };
      const dir = dirs[e.key];
      if (dir) {
        e.preventDefault();
        setProfileOpen(false);
        move(dir, "key");
        return;
      }
      switch (e.key) {
        case "Enter":
        case " ":
          if (onUiButton) return;
          e.preventDefault();
          if (focusRef.current) launch(focusRef.current);
          else move("right", "key");
          return;
        case "/":
          e.preventDefault();
          openSearch();
          return;
        case "Escape":
          if (profileOpen) setProfileOpen(false);
          else if (filtersOpen) setFiltersOpen(false);
          else if (filter !== "all") setFilter("all");
          else applyFocus(null, "key");
          return;
        case "f":
        case "F":
          toggleFavorite(focusRef.current);
          return;
        case "r":
        case "R":
          random();
          return;
        case "c":
        case "C":
          openRig();
          return;
        case "t":
        case "T":
          openTrophies();
          return;
        case "n":
        case "N":
          skipSong(1);
          return;
        case "l":
        case "L":
          cycleMood();
          return;
        case "[":
        case "]": {
          const i = FILTERS.findIndex((f) => f.id === filter);
          const n = FILTERS.length;
          setFiltersOpen(true);
          chooseFilter(FILTERS[(i + (e.key === "]" ? 1 : -1) + n) % n].id);
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applyFocus, chooseFilter, closeRig, closeSearch, closeShelfView, cycleMood, exitGame, filter, filtersOpen, launch, levelShelf, move, openRig, openSearch, openTrophies, pickCase, placeTrophy, profileOpen, random, removeTrophy, skipSong, stepRig, stepShelf, toggleFavorite, toggleTray, touchInput]);

  // ------------------------------------------------------------ gamepad
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const prev: Record<number, boolean> = {};
    let held: Dir | null = null;
    let repeatAt = 0;
    const onConnect = () => {
      setPadConnected(true);
      showToast("Controller connected");
    };
    const onDisconnect = () => setPadConnected(false);
    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);
    const off = engine.addFrameHook(() => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let gp: Gamepad | null = null;
      for (const p of pads) if (p && p.connected) gp = gp ?? p;
      if (!gp) return;
      const b = (i: number) => !!gp!.buttons[i]?.pressed;
      const ax = gp.axes[0] ?? 0;
      const ay = gp.axes[1] ?? 0;
      const ph = phaseRef.current;
      const edge = (i: number) => b(i) && !prev[i];
      const snapshot = () => {
        for (let i = 0; i < gp!.buttons.length; i++) prev[i] = b(i);
      };
      if (ph === "shelf") {
        const h: Dir | null =
          b(12) || ay < -0.55 ? "up" : b(13) || ay > 0.55 ? "down" : b(14) || ax < -0.55 ? "left" : b(15) || ax > 0.55 ? "right" : null;
        const now = performance.now();
        if (h && !bookRef.current && (h !== held || now >= repeatAt)) {
          repeatAt = now + (h !== held ? 380 : 220);
          held = h;
          if (trayRef.current && (h === "left" || h === "right")) {
            const n = unplacedRef.current.length;
            setTraySel((i) => clampN(i + (h === "left" ? -1 : 1), 0, Math.max(0, n - 1)));
          } else if (h === "left" || h === "right") stepShelf(h === "left" ? -1 : 1);
          else levelShelf(h === "up" ? 1 : -1);
        } else if (!h) held = null;
        if (edge(0) && !bookRef.current) {
          const t = unplacedRef.current[traySelRef.current];
          if (trayRef.current && t) placeTrophy(t.id);
          else toggleTray();
        }
        if (edge(1)) {
          if (bookRef.current) setBookOpen(false);
          else if (trayRef.current) setTrayOpen(false);
          else closeShelfView();
        }
        if (edge(2)) removeTrophy();
        if (edge(3)) setBookOpen((o) => !o);
        if (h || gp.buttons.some((x) => x.pressed)) {
          lastInput.current = now;
          setInputMode((m) => (m === "gamepad" ? m : "gamepad"));
        }
        snapshot();
        return;
      }
      if (ph === "rig") {
        const h: Dir | null = b(14) || ax < -0.55 ? "left" : b(15) || ax > 0.55 ? "right" : null;
        const now = performance.now();
        if (h && (h !== held || now >= repeatAt)) {
          repeatAt = now + (h !== held ? 380 : 240);
          held = h;
          stepRig(h === "left" ? -1 : 1);
        } else if (!h) held = null;
        if (edge(4)) stepRig(-1);
        if (edge(5)) stepRig(1);
        if (edge(0) || edge(1)) closeRig();
        const rx = gp.axes[2] ?? 0;
        if (Math.abs(rx) > 0.2) engineRef.current?.orbitRig(-rx * 10);
        if (h || gp.buttons.some((x) => x.pressed) || Math.abs(rx) > 0.2) {
          lastInput.current = now;
          setInputMode((m) => (m === "gamepad" ? m : "gamepad"));
        }
        snapshot();
        return;
      }
      if (ph !== "room") {
        if (ph === "intro" && (edge(0) || edge(9))) engineRef.current?.skipIntro();
        snapshot();
        held = null;
        return;
      }
      const dir: Dir | null =
        b(12) || ay < -0.55 ? "up" : b(13) || ay > 0.55 ? "down" : b(14) || ax < -0.55 ? "left" : b(15) || ax > 0.55 ? "right" : null;
      const now = performance.now();
      let active = false;
      if (dir) {
        active = true;
        if (dir !== held) {
          move(dir, "pad");
          held = dir;
          repeatAt = now + 340;
        } else if (now >= repeatAt) {
          move(dir, "pad");
          repeatAt = now + 115;
        }
      } else held = null;
      if (edge(0)) {
        if (focusRef.current) launch(focusRef.current);
        else move("right", "pad");
      }
      if (edge(1)) {
        if (searchRef.current) closeSearch();
        else {
          setFiltersOpen(false);
          setProfileOpen(false);
          applyFocus(null, "pad");
        }
      }
      if (edge(2)) toggleFavorite(focusRef.current);
      if (edge(3)) {
        if (searchRef.current) closeSearch();
        else openSearch();
      }
      if (edge(4) || edge(5)) {
        setFiltersOpen(true);
        setFilter((f) => {
          const i = FILTERS.findIndex((x) => x.id === f);
          return FILTERS[(i + (edge(5) ? 1 : -1) + FILTERS.length) % FILTERS.length].id;
        });
      }
      if (edge(8)) setFiltersOpen((o) => !o);
      if (edge(9)) random();
      if (edge(11)) openRig();
      if (edge(10)) openTrophies();
      for (let i = 0; i < gp.buttons.length; i++) if (b(i)) active = true;
      if (active) {
        lastInput.current = now;
        setInputMode((m) => (m === "gamepad" ? m : "gamepad"));
        setHudQuiet(false);
      }
      snapshot();
    });
    return () => {
      off();
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
    };
  }, [applyFocus, closeRig, closeSearch, closeShelfView, launch, levelShelf, move, openRig, openSearch, openTrophies, placeTrophy, random, removeTrophy, showToast, stepRig, stepShelf, toggleFavorite, toggleTray, vp]);

  // Speakers pump with the music; the saved preference starts on the first gesture.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    let bass = 0;
    let mid = 0;
    const off = engine.addFrameHook((dt) => {
      const p = lofiRef.current;
      const lv = p && p.playing ? p.levels() : { bass: 0, mid: 0 };
      const rel = Math.exp(-dt * 9);
      bass = Math.max(lv.bass, bass * rel);
      mid = Math.max(lv.mid, mid * rel);
      glRef.current?.setMusicLevels(bass, mid);
    });
    return off;
  }, [vp]);

  // Restoring a saved preference from localStorage after mount (keeps SSR markup stable).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!store.loadMusic()) return;
    setMusicOn(true);
    const kick = () => {
      try {
        if (phaseRef.current !== "playing") void lofi().start();
        else lofi();
      } catch {
        /* Web Audio unavailable */
      }
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
    };
    window.addEventListener("pointerdown", kick);
    window.addEventListener("keydown", kick);
    return () => {
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
    };
  }, [lofi]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => () => lofiRef.current?.dispose(), []);

  // ------------------------------------------------------------ idle attract + quiet HUD
  useEffect(() => {
    lastInput.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const idle = now - lastInput.current;
      const open = searchRef.current || filtersOpen || profileOpen;
      setHudQuiet(idle > 4200 && !open);
      if (phaseRef.current !== "room" || open) return;
      const l = layoutRef.current;
      if (!l || idle < IDLE_AFTER) return;
      const sinceStep = sourceRef.current === "idle" ? now - (lastIdleStep.current || 0) : Infinity;
      if (sourceRef.current !== "idle" && focusRef.current) return;
      if (sinceStep < IDLE_STEP) return;
      const pool = l.slots.filter((s) => allowed(s.id) && s.id !== focusRef.current);
      const visible = pool.filter((s) => {
        const r = engineRef.current?.screenRect(s.id);
        return r && r.x > 40 && r.x + r.w < window.innerWidth - 40;
      });
      const pick = (visible.length ? visible : pool)[Math.floor(Math.random() * (visible.length || pool.length))];
      if (pick) {
        lastIdleStep.current = now;
        applyFocus(pick.id, "idle");
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [allowed, applyFocus, filtersOpen, profileOpen]);

  // ------------------------------------------------------------ game iframe protocol
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.source !== "spawnpoint-game") return;
      if (frameRef.current && e.source !== frameRef.current.contentWindow) return;
      if (d.type === "ready") {
        clearTimeout(failTimer.current);
        setGameReady(true);
        setGameFailed(false);
      } else if (d.type === "exit") exitGame();
      else if (d.type === "score") {
        setBestTick((n) => n + 1);
        const meta = runMeta.current;
        if (!meta) return;
        const score = Number(d.score) || 0;
        const res = awardsForRun(progress(), {
          gameId: meta.id,
          score,
          win: !!d.win,
          level: typeof d.level === "number" ? d.level : undefined,
          prevBest: meta.prevBest,
          viaRandom: meta.viaRandom,
          at: new Date(),
        });
        meta.prevBest = Math.max(meta.prevBest, score);
        if (res.played !== playedRef.current) {
          playedRef.current = res.played;
          store.savePlayed(res.played);
        }
        grant(res.earned);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [exitGame, grant]);

  const onFrameLoad = useCallback(() => {
    clearTimeout(failTimer.current);
    failTimer.current = window.setTimeout(() => setGameFailed(true), 4000);
  }, []);

  // Hand keyboard focus to the game once it is visible.
  useEffect(() => {
    if (phase !== "playing" || !gameReady || gameExiting) return;
    const w = frameRef.current?.contentWindow;
    if (!w) return;
    try {
      frameRef.current?.focus();
      w.focus();
      w.postMessage({ source: "spawnpoint-host", type: "focus" }, "*");
      w.postMessage({ source: "spawnpoint-host", type: "mute", muted }, "*");
    } catch {
      /* ignore */
    }
  }, [phase, gameReady, gameExiting, muted]);

  // Keep the active game's best score fresh in the card after playing.
  const best = useMemo(() => {
    void bestTick;
    return focusId && typeof window !== "undefined" ? store.readBest(focusId) : 0;
  }, [focusId, bestTick]);

  // Toast lifetime.
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const shiftTrophyQueue = useCallback(() => setTrophyQueue((q) => q.slice(1)), []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      store.saveMuted(!m);
      return !m;
    });
  }, []);

  // ------------------------------------------------------------ shelf view text
  const shelfInfo: ShelfFocusInfo | null = useMemo(() => {
    const u = SHELF_UNITS[shelf.unit];
    const item = levelItems(shelf.unit, shelf.level)[shelf.index];
    if (!item) return null;
    if (u.kind === "figures") {
      const f = FIGURE_BY_ID[item.key];
      return {
        eyebrow: `Collectible ${FIGURES.indexOf(f) + 1} of ${FIGURES.length}`,
        title: f.name,
        subtitle: f.blurb,
        trophy: null,
        plinth: false,
      };
    }
    const t = TROPHY_BY_ID[cabinet[item.key]];
    if (t) {
      const at = trophies[t.id];
      const when = at ? ` · earned ${new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
      return {
        eyebrow: `${METALS[t.metal].label} ${t.kind === "milestone" ? "milestone" : "trophy"}`,
        title: t.title,
        subtitle: `${t.how}${when}`,
        trophy: t,
        plinth: true,
      };
    }
    return {
      eyebrow: "Empty plinth",
      title: unplaced.length ? "Choose a trophy" : "Awaiting a trophy",
      subtitle: unplaced.length
        ? `${unplaced.length} earned ${unplaced.length === 1 ? "trophy" : "trophies"} to place`
        : "Finish runs and beat score targets to earn trophies",
      trophy: null,
      plinth: true,
    };
  }, [shelf, cabinet, trophies, unplaced]);

  // ------------------------------------------------------------ render
  const hudVisible = phase === "room";
  const cardVisible = phase === "room" && !!focusedGame && !searchOpen;
  const rim = focusedGame?.accent ?? "#8fa2ff";

  return (
    <MotionConfig reducedMotion="user">
      <main
        className="room"
        data-phase={phase}
        data-input={inputMode}
        data-search={searchOpen ? "true" : "false"}
        data-browse={vp?.preset.browse ? "true" : "false"}
        data-reduced={reduced ? "true" : "false"}
        data-webgl={webgl ? "true" : "false"}
      >
        <div className="room__bg" />
        <canvas className="room__gl room__gl--back" ref={glBackRef} aria-hidden="true" />
        <div className="room__scene-wrap">
          <div className="scene" ref={sceneRef}>
            <div className="stage" ref={stageRef}>
              {vp && layout && webgl === false && <Architecture vp={vp} layout={layout} />}
              <Wall handlers={wallHandlers} />
            </div>
          </div>
        </div>
        <canvas className="room__bloom" ref={bloomRef} aria-hidden="true" />
        <div className="room__floor" aria-hidden="true">
          <canvas className="room__reflect" ref={reflectRef} />
          <canvas className="room__reflect room__reflect--soft" ref={reflectSoftRef} />
        </div>
        <div className="room__foreground" ref={foregroundRef} aria-hidden="true">
          <canvas className="room__gl room__gl--front" ref={glFrontRef} />
          <div
            className="gamer"
            ref={gamerRef}
            style={{ ["--rim" as string]: rim, visibility: webgl === false ? undefined : "hidden" }}
            data-focus={focusedGame ? "true" : "false"}
          >
            <Gamer />
          </div>
        </div>
        <canvas className="room__dust" ref={dustRef} aria-hidden="true" />
        <div className="room__atmos" aria-hidden="true" />
        <div className="room__dim" ref={dimRef} aria-hidden="true" />

        <button
          type="button"
          className="case-hotspot"
          ref={hotspotRef}
          aria-label="Customize your PC case"
          tabIndex={phase === "room" && webgl ? 0 : -1}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") glRef.current?.setCaseHover(true);
          }}
          onPointerLeave={() => glRef.current?.setCaseHover(false)}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) glRef.current?.setCaseHover(true);
          }}
          onBlur={() => glRef.current?.setCaseHover(false)}
          onClick={() => {
            if (!suppressClick.current) openRig();
          }}
        />
        <button
          type="button"
          className="lamp-hotspot"
          ref={lampRef}
          aria-label={`Change the lighting mood (now ${MOOD_BY_ID[mood].label})`}
          tabIndex={phase === "room" && webgl ? 0 : -1}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") glRef.current?.setLampHover(true);
          }}
          onPointerLeave={() => glRef.current?.setLampHover(false)}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) glRef.current?.setLampHover(true);
          }}
          onBlur={() => glRef.current?.setLampHover(false)}
          onClick={() => {
            if (!suppressClick.current) cycleMood();
          }}
        />
        {SHELF_UNITS.map((u, i) => (
          <button
            key={u.id}
            type="button"
            className="shelf-hotspot"
            data-kind={u.kind}
            ref={(el) => {
              if (el) shelfHotRefs.current.set(u.id, el);
              else shelfHotRefs.current.delete(u.id);
            }}
            aria-label={u.kind === "cabinet" ? `View the ${u.name}` : `View the ${u.name} of figures`}
            tabIndex={phase === "room" && webgl ? 0 : -1}
            onClick={(e) => {
              if (suppressClick.current) return;
              // A screen peeking out from under the shelf outline keeps its click.
              const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList.contains("screen"));
              if (under && e.detail > 0) return (under as HTMLElement).click();
              openShelfView(i);
            }}
          />
        ))}

        <div className="focus-anchor" ref={cardRef} data-visible={cardVisible ? "true" : "false"}>
          <FocusCard
            game={cardVisible ? focusedGame : null}
            favorite={!!focusId && favorites.includes(focusId)}
            best={best}
            tiers={focusId ? gameTiers(trophies, focusId) : []}
            idle={focusSource === "idle"}
            onPlay={() => focusId && launch(focusId)}
            onToggleFavorite={() => toggleFavorite(focusId)}
            onPointerEnter={() => window.clearTimeout(leaveTimer.current)}
            onPointerLeave={() => wallHandlers.onLeave(focusId ?? "")}
          />
        </div>

        <Hud
          visible={hudVisible}
          quiet={hudQuiet}
          inputMode={inputMode}
          count={filterCount}
          filter={filter}
          filtersOpen={filtersOpen}
          searchOpen={searchOpen}
          profileOpen={profileOpen}
          muted={muted}
          stats={stats}
          padConnected={padConnected}
          onToggleFilters={() => setFiltersOpen((o) => !o)}
          onFilter={chooseFilter}
          onSearch={() => (searchOpen ? closeSearch() : openSearch())}
          onFavorites={() => {
            setFiltersOpen(true);
            chooseFilter("favorites");
          }}
          onRecent={() => {
            setFiltersOpen(true);
            chooseFilter("recent");
          }}
          onProfile={() => setProfileOpen((o) => !o)}
          onRandom={random}
          onToggleMute={toggleMute}
          musicOn={musicOn}
          onToggleMusic={toggleMusic}
          track={track}
          onPrevSong={() => skipSong(-1)}
          onNextSong={() => skipSong(1)}
          trophiesAvailable={webgl === true}
          trophyBadge={unplaced.length}
          onTrophies={openTrophies}
        />

        <AnimatePresence>
          {searchOpen && phase === "room" && (
            <SearchOverlay
              query={query}
              results={searchResults}
              focusId={focusId}
              onQuery={(q) => {
                setQuery(q);
                if (!q.trim()) return;
                const ok = (id: string) => matchesQuery(GAME_BY_ID[id], q) && matchesFilter(GAME_BY_ID[id], filter, favorites, recentIds);
                const cur = focusRef.current;
                if (cur && ok(cur)) return;
                const first = layoutRef.current?.slots.find((s) => ok(s.id));
                applyFocus(first?.id ?? null, "search");
              }}
              onClose={closeSearch}
              onStep={(delta) => {
                if (!searchResults.length) return;
                const i = searchResults.findIndex((g) => g.id === focusRef.current);
                const next = searchResults[(i + delta + searchResults.length) % searchResults.length];
                applyFocus(next.id, "search");
              }}
              onSubmit={() => {
                const id = focusRef.current && (!matchSet || matchSet.has(focusRef.current)) ? focusRef.current : searchResults[0]?.id;
                if (id) launch(id);
              }}
              onPick={(id) => launch(id)}
            />
          )}
        </AnimatePresence>

        <RigPicker open={phase === "rig"} caseId={caseId} inputMode={inputMode} onPick={pickCase} onStep={stepRig} onClose={closeRig} />

        <ShelfView
          open={phase === "shelf"}
          unit={SHELF_UNITS[shelf.unit]}
          unitIndex={shelf.unit}
          unitCount={SHELF_UNITS.length}
          level={shelf.level}
          info={shelfInfo}
          earnedCount={earnedCount}
          totalCount={Object.keys(TROPHY_BY_ID).length}
          unplaced={unplaced}
          trayOpen={trayOpen}
          traySel={Math.min(traySel, Math.max(0, unplaced.length - 1))}
          inputMode={inputMode}
          onStep={stepShelf}
          onLevel={levelShelf}
          onToggleTray={toggleTray}
          onPlace={placeTrophy}
          onPlaceAll={placeAll}
          onRemove={removeTrophy}
          onBook={() => setBookOpen(true)}
          onClose={closeShelfView}
        />
        <TrophyBook open={bookOpen} earned={trophies} onClose={() => setBookOpen(false)} />

        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.key}
              className="toast"
              role="status"
              initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: 4, transition: { duration: 0.2 } }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>

        <GameStage
          gameId={activeGame}
          phase={phase}
          ready={gameReady}
          exiting={gameExiting}
          failed={gameFailed}
          portalRef={portalRef}
          portalCanvasRef={portalCanvasRef}
          frameRef={frameRef}
          onBack={exitGame}
          onFrameLoad={onFrameLoad}
        />

        <TrophyToast queue={trophyQueue} onShown={shiftTrophyQueue} />

        <Splash state={splash} progress={loadProgress} />

        <div className="cursor" ref={cursorRef} data-state={cursorState} aria-hidden="true">
          <span className="cursor__ring" />
          <span className="cursor__label">
            {cursorState === "rig" ? "Customize" : cursorState === "lamp" ? "Mood" : cursorState === "shelf" ? "Collection" : cursorState === "cabinet" ? "Trophies" : "Play"}
          </span>
        </div>

        <p className="sr-only" aria-live="polite">
          {focusedGame && phase === "room" ? `${focusedGame.title}, ${focusedGame.genre.join(" ")}` : ""}
        </p>
      </main>
    </MotionConfig>
  );
}
