/**
 * Silver / Gold targets per game: a score (inclusive) or "win" (the run ends
 * with `win: true`). Calibrated from each game's scoring code; Bronze is just
 * finishing a run. Gold for the board games is winning on a harder
 * difficulty (they post `level` with the result).
 */
/** A score (inclusive), "win", or a win at a difficulty level or harder (games post `level`, 1-based). */
export type TrophyTarget = number | "win" | { winLevel: number; name: string };

export const TROPHY_TARGETS: Record<string, { silver: TrophyTarget; gold: TrophyTarget; note: string }> = {
  serpent: { silver: 300, gold: 750, note: "10/apple, 50/golden every 6th; speed ramps. Silver ~20 apples, gold ~45" },
  "neon-paddle": { silver: "win", gold: 3500, note: "First to 7; win bonus 1000+300 per CPU point short of 7. 3500 ≈ 7-2" },
  blockfall: { silver: 10000, gold: 50000, note: "Guideline scoring ×level (+10 lines/level). Silver ~30 lines, gold ~60 with quads" },
  "prism-breaker": { silver: 10000, gold: 30000, note: "~6000 per cleared layout incl. 1000+ clear bonus; gold ≈ 5 levels" },
  "star-vanguard": { silver: 30000, gold: 100000, note: "~10k per wave, boss every 4th worth 10k×n; gold ≈ beat second boss" },
  "void-drift": { silver: 10000, gold: 30000, note: "Big rock fully cleared ≈520, rocks per wave grow. Silver ≈ wave 4, gold ≈ 8" },
  "crystal-caverns": { silver: 2000, gold: 5000, note: "Clear + time bonus ~500–1000 per room; silver ≈ 3 rooms, gold ≈ 6" },
  "pixel-racer": { silver: 50000, gold: 125000, note: "Distance + car passes + 1000×checkpoint #; gold ≈ 9+ checkpoints" },
  "downtown-hoops": { silver: 50, gold: 100, note: "60s, ~27 shots; 2/3 pts, swish +1, fire doubles. Gold needs long fire streaks" },
  golazo: { silver: "win", gold: 4000, note: "Win = 3 shootouts (+1800 bonus); 4000 needs top-corner goals plus saves" },
  "flipper-fever": { silver: 100000, gold: 400000, note: "3 balls, multiplier resets per ball; fever jackpots decide gold" },
  "midnight-maze": { silver: 10000, gold: 30000, note: "~3000 pellets per level + ghosts/fruit; silver ≈ 2 levels, gold ≈ 6" },
  "ember-quest": { silver: "win", gold: 12000, note: "Win ≈ 9–13k incl. time bonus (6000−10/s); 12000 ≈ finish in ~5 min" },
  "neon-dash": { silver: 6000, gold: 20000, note: "Distance + clean-pass combo (≤200) + orbs; speed caps ~56s. Gold ≈ 2 min" },
  "steel-treads": { silver: 15000, gold: 40000, note: "Kills 100–400 plus big wave-clear bonus; silver ≈ 2–3 waves, gold ≈ 5" },
  gambit: { silver: "win", gold: { winLevel: 2, name: "Club" }, note: "Any win, then beat CLUB or MASTER" },
  recall: { silver: 1500, gold: 2500, note: "Every finish posts win:true. Pairs + streaks + par bonus; gold needs HARD board" },
  keystorm: { silver: 10000, gold: 35000, note: "len×10×combo mult (≤8); typos reset combo. Silver ≈ wave 5, gold ≈ 9" },
  merge: { silver: 5000, gold: "win", note: "2048 scoring; 5000 ≈ 512 tile. Win = 2048 tile (long session)" },
  "beat-lane": { silver: 50000, gold: 120000, note: "Scales with chart: Easy max ~45k, Normal ~90–110k, Hard ~165–190k" },
  "pixel-brawl": { silver: 10000, gold: "win", note: "Beating rival 1 ≈ 11k; win = all three rivals" },
  bastion: { silver: 10000, gold: "win", note: "20 waves, ~52k for a full clear; silver ≈ wave 9" },
  "last-light": { silver: 10000, gold: "win", note: "Dawn bonus 1000×night + fuel×10; silver ≈ 3 nights, win = 5" },
  "lunar-drop": { silver: 1000, gold: 4000, note: "100×pad mult, ×2 perfect; gold = chained 5× perfect landings" },
  "sky-hopper": { silver: 20, gold: 40, note: "1 per pipe, gap shrinks fast. Matches the in-game medals" },
  minefield: { silver: "win", gold: { winLevel: 2, name: "Medium" }, note: "Any clear, then MEDIUM or HARD" },
  "gem-cascade": { silver: 4000, gold: 10000, note: "90s timer; 10/gem × cascade chain; gold needs special combos" },
  "road-hopper": { silver: 3000, gold: 8000, note: "~370 per home + 1000 per 5 homes; silver ≈ level 1, gold ≈ 3 levels" },
  "city-shield": { silver: 10000, gold: 30000, note: "Multiplier rises every 2 waves (≤6); silver ≈ wave 5–6, gold ≈ wave 9" },
  starfall: { silver: 3000, gold: 7500, note: "~1400 per cleared wave incl. saucers; silver ≈ 2 waves, gold ≈ 5" },
  "air-puck": { silver: "win", gold: 2200, note: "First to 7; streak, slapshot, margin bonuses. 2200 ≈ 7-1 with slapshots" },
  fairway: { silver: "win", gold: 2200, note: "Strokes converted to points; win = par or better (≈1800). 2200 ≈ −4" },
  "strike-lanes": { silver: 150, gold: 200, note: "Real bowling total 0–300" },
  "deep-dive": { silver: 8000, gold: 25000, note: "All points ×wave number; silver ≈ 3 waves cleared, gold ≈ 5–6" },
  "cave-copter": { silver: 500, gold: 1500, note: "1 pt per metre + gems 25; gold ≈ 90s at max difficulty" },
  "drift-kings": { silver: 15000, gold: 40000, note: "Drift points × chain mult (≤5) dominate" },
  "turbo-karts": { silver: "win", gold: 8000, note: "1st = 6000 + 40×(110−secs); 8000 ≈ win in ≤60s" },
  "dune-rider": { silver: 10000, gold: 40000, note: "Clean flips 700×combo (≤5), doubles 2200×combo" },
  powder: { silver: 8000, gold: 25000, note: "Gates 50×combo (≤10); the beast ends runs after ~1100m" },
  siege: { silver: 7500, gold: 20000, note: "Keep damage + 1000×battle victory bonus; silver ≈ 2 wins, gold ≈ 4" },
  "drop-four": { silver: "win", gold: { winLevel: 2, name: "Medium" }, note: "Any win, then MEDIUM or HARD" },
  flipside: { silver: "win", gold: { winLevel: 2, name: "Medium" }, note: "Any win, then MEDIUM or HARD" },
  "dungeon-delve": { silver: 2500, gold: 8000, note: "XP×10 per kill + gold + 100 per floor; silver ≈ floor 4–5, gold ≈ 8" },
  baseline: { silver: "win", gold: 1200, note: "A win is always ≥ ~860 (set bonus 500); 1200 needs many perfect hits" },
  "grid-runner": { silver: 7500, gold: 30000, note: "Kills 500×round + 1500×round clear; silver ≈ round 2, gold ≈ round 4" },
  echo: { silver: 750, gold: 2000, note: "10×round per cleared round (×2 strict); silver ≈ 12 rounds, gold ≈ 20" },
  "aether-wing": { silver: 60000, gold: "win", note: "Bosses 20k/40k/60k; silver ≈ stage 1 plus part of 2, win = 3 stages" },
  "mole-patrol": { silver: 1000, gold: 2500, note: "60s, always posts win:true. 10–20 × combo mult (≤4)" },
};
