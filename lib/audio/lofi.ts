/**
 * "Spawnpoint After Hours": an original lo-fi soundtrack synthesized live
 * with Web Audio. No samples, no files.
 *
 * A shuffled record of eight songs, each pass slightly transposed and
 * re-tempoed. Every song has its own feel: a groove (boom-bap, half-time,
 * side-stick or a bouncing clap), keys (FM suitcase Rhodes, dusty piano or a
 * tape pad), a lead (muted pulse "cartridge", flute or bell), sub or walking
 * bass, and how dusty it sounds. Shared by all: vinyl crackle, tape
 * wow/flutter, room reverb and a dotted-8th ping-pong echo.
 *
 * Scheduling is bar-based with a short lookahead on AudioContext.currentTime,
 * so timing is sample accurate. Pausing (duck to 0, hidden tab) suspends the
 * context, so the record simply resumes where it was. Skipping fades out the
 * notes already scheduled and drops the needle on the next song.
 */

type Chord = { v: number[]; b: number };
type Bar = Chord[];

/** How the band plays a song. */
interface Feel {
  /** Base swing (0.5 = straight); each pass adds up to 0.04. */
  swing: number;
  groove: "boom" | "half" | "rim" | "bounce";
  keys: "rhodes" | "piano" | "pad";
  lead: "chip" | "flute" | "bell";
  bass: "sub" | "walk";
  /** keys: the chords alone, then a side-stick count-in. drums: the beat first. filter: the band behind a closed low-pass. */
  intro: "keys" | "drums" | "filter";
  /** Master low-pass in Hz. */
  tone: number;
  /** Tape wow depth, crackle level and reverb return, relative to the house mix. */
  wow: number;
  dust: number;
  space: number;
}

const FEEL: Feel = { swing: 0.56, groove: "boom", keys: "rhodes", lead: "chip", bass: "sub", intro: "keys", tone: 7800, wow: 1, dust: 1, space: 1 };

interface Song {
  name: string;
  bpm: number;
  /** Anything left out comes from FEEL. */
  feel?: Partial<Feel>;
  scale: number[];
  A: Bar[];
  B: Bar[];
  outro: Bar[];
}

const pc = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const c = (v: number[], b: number): Chord => ({ v, b });

const SONGS: Song[] = [
  {
    // F major, the house feel
    name: "Continue?",
    bpm: 78,
    scale: [5, 7, 9, 0, 2],
    A: [
      [c([53, 57, 60, 62], pc.Bb)],
      [c([55, 59, 60, 64], pc.A)],
      [c([57, 58, 62, 65], pc.G)],
      [c([57, 58, 61, 64], pc.C)],
      [c([55, 57, 60, 64], pc.F)],
      [c([53, 57, 60, 64], pc.D)],
      [c([53, 57, 58, 62], pc.G), c([52, 57, 58, 62], pc.C)],
      [c([55, 57, 60, 64], pc.F), c([55, 57, 62, 63], pc.F)],
    ],
    B: [
      [c([55, 57, 60, 64], pc.F)],
      [c([55, 60, 62, 64], pc.A)],
      [c([57, 60, 62, 65], pc.Bb)],
      [c([55, 58, 61, 65], pc.Bb)],
      [c([55, 57, 60, 64], pc.A)],
      [c([55, 58, 60, 63], pc.Ab)],
      [c([57, 58, 62, 65], pc.G)],
      [c([55, 58, 62, 65], pc.C), c([55, 58, 61, 64], pc.C)],
    ],
    outro: [[c([57, 60, 62, 65], pc.Bb)], [c([55, 60, 61, 65], pc.Bb)], [c([57, 60, 64, 67, 74], pc.F)], [c([57, 60, 64, 67, 74], pc.F)]],
  },
  {
    // C minor
    name: "Low Battery",
    bpm: 74,
    feel: { groove: "half", lead: "flute", intro: "filter", tone: 5000, wow: 1.8, dust: 1.5, space: 1.2 },
    scale: [0, 3, 5, 7, 10],
    A: [
      [c([58, 62, 63, 67], pc.C)],
      [c([57, 62, 63, 67], pc.F)],
      [c([58, 62, 63, 67], pc.C)],
      [c([57, 62, 63, 67], pc.F)],
      [c([58, 60, 63, 67], pc.Ab)],
      [c([56, 59, 63, 65], pc.G)],
      [c([58, 62, 63, 67], pc.C)],
      [c([56, 60, 62, 65], pc.D), c([56, 59, 63, 65], pc.G)],
    ],
    B: [
      [c([58, 60, 63, 67], pc.Ab)],
      [c([58, 60, 62, 65], pc.G)],
      [c([56, 60, 63, 67], pc.F)],
      [c([56, 60, 62, 67], pc.Bb)],
      [c([55, 58, 62, 65], pc.Eb)],
      [c([56, 60, 62, 65], pc.D)],
      [c([56, 59, 62, 65], pc.G)],
      [c([58, 62, 63, 67], pc.C)],
    ],
    outro: [[c([58, 60, 63, 67], pc.Ab)], [c([56, 59, 63, 65], pc.G)], [c([51, 55, 58, 62, 65], pc.C)], [c([51, 55, 58, 62, 65], pc.C)]],
  },
  {
    // Ab major
    name: "Attract Mode",
    bpm: 82,
    feel: { groove: "bounce", keys: "piano", lead: "bell", tone: 9500, wow: 0.6, dust: 0.8 },
    scale: [8, 10, 0, 3, 5],
    A: [
      [c([55, 58, 60, 63], pc.Ab)],
      [c([55, 58, 61, 65], pc.G), c([56, 58, 61, 64], pc.C)],
      [c([55, 56, 60, 63], pc.F)],
      [c([53, 56, 60, 61], pc.Bb), c([53, 55, 60, 61], pc.Eb)],
      [c([55, 58, 60, 63], pc.Ab)],
      [c([53, 56, 60, 63], pc.Db)],
      [c([51, 55, 58, 62], pc.C), c([51, 54, 57, 61], pc.F)],
      [c([53, 56, 60, 61], pc.Bb), c([53, 55, 60, 61], pc.Eb)],
    ],
    B: [
      [c([53, 56, 60, 63], pc.Db)],
      [c([52, 56, 58, 63], pc.Db)],
      [c([51, 55, 58, 62], pc.C)],
      [c([51, 56, 57, 61], pc.F)],
      [c([53, 56, 60, 61], pc.Bb)],
      [c([53, 56, 58, 61], pc.Eb)],
      [c([55, 58, 60, 63], pc.Ab)],
      [c([55, 58, 61, 64], pc.Eb)],
    ],
    outro: [[c([53, 56, 60, 63], pc.Db)], [c([52, 56, 58, 63], pc.Db)], [c([55, 58, 60, 63, 65], pc.Ab)], [c([55, 58, 60, 63, 65], pc.Ab)]],
  },
  {
    // D major: a slow diatonic climb, then down through the minor iv
    name: "Save Point",
    bpm: 72,
    feel: { swing: 0.58, groove: "rim", keys: "pad", lead: "flute", tone: 6500, wow: 1.2, space: 1.4 },
    scale: [2, 4, 6, 9, 11],
    A: [
      [c([54, 57, 61, 64], pc.D)],
      [c([55, 59, 62, 66], pc.E)],
      [c([57, 59, 61, 64], pc.Gb)],
      [c([57, 59, 62, 66], pc.G)],
      [c([57, 58, 62, 64], pc.G)],
      [c([57, 59, 61, 64], pc.Gb), c([55, 57, 61, 63], pc.B)],
      [c([54, 55, 59, 62], pc.E)],
      [c([55, 57, 59, 62], pc.A), c([55, 58, 61, 66], pc.A)],
    ],
    B: [
      [c([54, 57, 61, 62], pc.B)],
      [c([54, 57, 59, 61], pc.G)],
      [c([54, 55, 59, 62], pc.E)],
      [c([52, 55, 58, 62], pc.Gb)],
      [c([52, 57, 59, 62], pc.B)],
      [c([54, 55, 59, 62], pc.E), c([54, 55, 59, 61], pc.A)],
      [c([54, 57, 59, 62], pc.G), c([52, 55, 58, 62], pc.G)],
      [c([55, 57, 59, 62], pc.A), c([55, 58, 61, 66], pc.A)],
    ],
    outro: [[c([54, 55, 59, 62], pc.E)], [c([55, 58, 61, 66], pc.A)], [c([54, 57, 61, 64, 71], pc.D)], [c([54, 57, 61, 64, 71], pc.D)]],
  },
  {
    // A dorian: an Am9 / D9 vamp that drifts down to the relative major
    name: "Side Quest",
    bpm: 86,
    feel: { swing: 0.54, groove: "bounce", intro: "drums", space: 0.9 },
    scale: [9, 0, 2, 4, 7],
    A: [
      [c([55, 59, 60, 64], pc.A)],
      [c([54, 57, 60, 64], pc.D)],
      [c([55, 59, 60, 64], pc.A)],
      [c([54, 59, 60, 64], pc.D)],
      [c([55, 57, 60, 64], pc.F)],
      [c([55, 57, 59, 62], pc.E)],
      [c([53, 57, 60, 64], pc.D), c([53, 57, 59, 64], pc.G)],
      [c([55, 59, 60, 64], pc.C), c([56, 60, 62, 65], pc.E)],
    ],
    B: [
      [c([55, 57, 60, 64], pc.F)],
      [c([55, 57, 59, 64], pc.G)],
      [c([55, 57, 59, 62], pc.E)],
      [c([55, 59, 60, 64], pc.A)],
      [c([53, 57, 60, 64], pc.D)],
      [c([53, 57, 59, 64], pc.G)],
      [c([55, 59, 62, 64], pc.C)],
      [c([53, 57, 59, 62], pc.B), c([53, 56, 60, 62], pc.E)],
    ],
    outro: [[c([55, 57, 60, 64], pc.F)], [c([56, 60, 62, 65], pc.E)], [c([55, 60, 62, 64, 71], pc.A)], [c([55, 60, 62, 64, 71], pc.A)]],
  },
  {
    // Eb major: IV to iv with the backdoor Db9, home by way of Bb9sus
    name: "Pause Menu",
    bpm: 70,
    feel: { swing: 0.58, groove: "rim", keys: "piano", lead: "bell", bass: "walk", tone: 7000, dust: 1.2, space: 1.1 },
    scale: [3, 5, 7, 10, 0],
    A: [
      [c([55, 58, 62, 65], pc.Eb)],
      [c([55, 58, 63, 65], pc.C)],
      [c([55, 58, 60, 63], pc.Ab)],
      [c([53, 56, 59, 63], pc.Ab), c([53, 56, 59, 63], pc.Db)],
      [c([57, 58, 62, 65], pc.G)],
      [c([55, 58, 61, 64], pc.C)],
      [c([55, 56, 60, 63], pc.F)],
      [c([55, 56, 60, 63], pc.Bb), c([55, 56, 60, 62], pc.Bb)],
    ],
    B: [
      [c([55, 58, 60, 63], pc.Ab)],
      [c([53, 57, 58, 62], pc.G), c([52, 55, 58, 61], pc.C)],
      [c([51, 55, 56, 60], pc.F)],
      [c([50, 55, 56, 60], pc.Bb)],
      [c([51, 55, 58, 62], pc.C)],
      [c([53, 56, 60, 61], pc.Bb), c([53, 55, 58, 61], pc.Eb)],
      [c([55, 58, 60, 63], pc.Ab)],
      [c([53, 56, 59, 63], pc.Ab), c([53, 56, 59, 63], pc.Db)],
    ],
    outro: [[c([55, 58, 60, 63], pc.Ab)], [c([53, 56, 59, 63], pc.Db)], [c([55, 58, 62, 65, 72], pc.Eb)], [c([55, 58, 62, 65, 72], pc.Eb)]],
  },
  {
    // G major: I to III7, then a chain of ii-Vs
    name: "Couch Co-op",
    bpm: 80,
    feel: { lead: "flute", bass: "walk", intro: "filter" },
    scale: [7, 9, 11, 2, 4],
    A: [
      [c([54, 57, 59, 62], pc.G)],
      [c([55, 57, 61, 63], pc.B)],
      [c([54, 55, 59, 62], pc.E)],
      [c([53, 57, 60, 64], pc.D), c([53, 57, 59, 64], pc.G)],
      [c([52, 55, 59, 62], pc.C)],
      [c([51, 55, 57, 62], pc.C), c([51, 55, 57, 62], pc.F)],
      [c([52, 57, 59, 62], pc.B), c([53, 56, 59, 62], pc.E)],
      [c([52, 55, 59, 60], pc.A), c([52, 54, 59, 60], pc.D)],
    ],
    B: [
      [c([52, 55, 59, 62], pc.C)],
      [c([52, 57, 59, 62], pc.B)],
      [c([52, 55, 59, 60], pc.A)],
      [c([52, 55, 57, 60], pc.D)],
      [c([54, 55, 59, 62], pc.E)],
      [c([54, 55, 59, 61], pc.A)],
      [c([52, 55, 59, 62], pc.C), c([51, 55, 57, 62], pc.C)],
      [c([52, 55, 57, 60], pc.D), c([51, 54, 57, 60], pc.D)],
    ],
    outro: [[c([52, 55, 59, 62], pc.C)], [c([51, 55, 57, 62], pc.C)], [c([54, 57, 59, 64, 69], pc.G)], [c([54, 57, 59, 64, 69], pc.G)]],
  },
  {
    // C# minor: a lament bass (C#-B-A-G#), then iv to bVII7 into E
    name: "Water Level",
    bpm: 68,
    feel: { swing: 0.6, groove: "half", keys: "pad", lead: "bell", intro: "filter", tone: 2800, wow: 1.6, dust: 0.7, space: 1.6 },
    scale: [1, 4, 6, 8, 11],
    A: [
      [c([56, 59, 63, 64], pc.Db)],
      [c([56, 59, 61, 63], pc.B)],
      [c([56, 59, 61, 64], pc.A)],
      [c([54, 57, 60, 64], pc.Ab)],
      [c([56, 57, 61, 64], pc.Gb)],
      [c([56, 57, 61, 63], pc.B)],
      [c([54, 56, 59, 63], pc.E)],
      [c([56, 59, 61, 63], pc.A), c([54, 57, 60, 64], pc.Ab)],
    ],
    B: [
      [c([56, 59, 61, 64], pc.A)],
      [c([54, 59, 61, 63], pc.Ab)],
      [c([56, 57, 61, 64], pc.Gb)],
      [c([56, 57, 61, 63], pc.B)],
      [c([54, 56, 59, 63], pc.E)],
      [c([56, 59, 63, 64], pc.Db)],
      [c([56, 59, 61, 64], pc.A), c([54, 57, 60, 64], pc.A)],
      [c([54, 56, 61, 63], pc.Ab), c([54, 57, 60, 64], pc.Ab)],
    ],
    outro: [[c([56, 57, 61, 64], pc.Gb)], [c([56, 57, 61, 63], pc.B)], [c([52, 56, 59, 63, 66], pc.Db)], [c([52, 56, 59, 63, 66], pc.Db)]],
  },
];

/** Song titles in record order. */
export const TRACK_NAMES = SONGS.map((s) => s.name);

type Section = "intro" | "A" | "A2" | "B" | "A3" | "outro" | "gap";
type Bus = "rhodes" | "bass" | "drum" | "snare" | "hat" | "rim" | "lead" | "echo" | "fx";
interface PlannedBar {
  section: Section;
  index: number;
  length: number;
  chords: Bar;
  next: Bar | null;
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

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

function softClipCurve(drive: number, n = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

export interface LofiOptions {
  volume?: number;
  /** Supply a context (e.g. OfflineAudioContext) instead of creating one. */
  context?: BaseAudioContext;
}

export class LofiPlayer {
  private ctx: BaseAudioContext | null = null;
  private volume: number;
  private duckLevel = 1;
  private wanted = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rand = seeded(0x53504157);
  private external: BaseAudioContext | null;

  // graph
  private master!: GainNode;
  private rhodesSC!: GainNode;
  private bassSC!: GainNode;
  private noise!: AudioBuffer;
  // per-song knobs (see setFeel)
  private toneLP!: BiquadFilterNode;
  private wowAmt!: GainNode;
  private dust!: GainNode;
  private space!: GainNode;
  private keysLP!: BiquadFilterNode;
  private leadLP!: BiquadFilterNode;
  private trem!: { osc: OscillatorNode; depth: GainNode };
  /** Each bus's input, and the current song's gate in front of it (see `cut`). */
  private busIn!: Record<Bus, AudioNode>;
  private gate!: Record<Bus, GainNode>;
  private bassTap!: AnalyserNode;
  private midTap!: AnalyserNode;
  private tapBuf = new Float32Array(new ArrayBuffer(256 * 4));
  private openHat: GainNode | null = null;
  private lastBass: { osc: OscillatorNode[]; amp: GainNode } | null = null;

  // song state
  private song!: Song;
  private songIndex = -1;
  private order: number[] = [];
  private history: number[] = [];
  private listeners = new Set<(name: string) => void>();
  private transpose = 0;
  private bpm = 78;
  private swing = 0.58;
  private feel: Feel = FEEL;
  private plan: PlannedBar[] = [];
  private barTime = 0;
  private rhodesHistory: string[] = [];
  private bassPattern = "B1";
  private kickVariant = "d";

  constructor(opts: LofiOptions = {}) {
    this.volume = opts.volume ?? 0.6;
    this.external = opts.context ?? null;
  }

  get playing(): boolean {
    return this.wanted;
  }

  /** Title of the song on the platter; null until the first one is cued. */
  get track(): string | null {
    return this.songIndex < 0 ? null : this.song.name;
  }

  /** Called with the title whenever a new song starts. Returns an unsubscribe. */
  onTrack(fn: (name: string) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Skip to the next song in the shuffle. */
  next(): void {
    this.cut();
  }

  /** Back to the previous song, or the top of this one if it was the first. */
  prev(): void {
    if (!this.ctx || !this.history.length) return;
    const cur = this.history.pop()!;
    const back = this.history.pop();
    const replay = back === undefined ? [cur] : [back, cur];
    this.order = [...replay, ...this.order.filter((i) => !replay.includes(i))];
    this.cut();
  }

  /** Must first be called from a user gesture (autoplay policy). */
  async start(): Promise<void> {
    this.wanted = true;
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx instanceof AudioContext && ctx.state !== "running") {
      try {
        await ctx.resume();
      } catch {
        /* resumes on the next gesture */
      }
    }
    if (!this.timer && ctx instanceof AudioContext) {
      this.timer = setInterval(() => this.tick(), 50);
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
    }
    this.applyGain(1.6);
    this.tick();
  }

  stop(fadeSec = 1.2): void {
    this.wanted = false;
    this.applyGain(fadeSec);
    const ctx = this.ctx;
    if (ctx instanceof AudioContext) {
      setTimeout(() => {
        if (!this.wanted && ctx.state === "running") void ctx.suspend();
      }, fadeSec * 1000 + 120);
    }
  }

  /** 0 = silent (e.g. while a game plays), 1 = normal. */
  duck(level: number, sec: number): void {
    this.duckLevel = Math.max(0, Math.min(1, level));
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext)) return;
    if (this.duckLevel > 0 && this.wanted && ctx.state !== "running") void ctx.resume();
    this.applyGain(sec);
    if (this.duckLevel === 0) {
      setTimeout(() => {
        if (this.duckLevel === 0 && ctx.state === "running") void ctx.suspend();
      }, sec * 1000 + 120);
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyGain(0.3);
  }

  /** Live 0..1 energy of the low end (kick/bass) and the mids — for visuals. */
  levels(): { bass: number; mid: number } {
    if (!this.ctx || !this.wanted || !(this.ctx instanceof AudioContext) || this.ctx.state !== "running") return { bass: 0, mid: 0 };
    // Gain + floor tuned so kicks hit ~1 while sustained bass sits low: visible pumping.
    return { bass: this.shape(this.rms(this.bassTap, 5), 0.2), mid: this.shape(this.rms(this.midTap, 5), 0.12) };
  }

  private shape(v: number, floor: number): number {
    return Math.max(0, Math.min(1, (v - floor) / (1 - floor)));
  }

  dispose(): void {
    this.wanted = false;
    this.listeners.clear();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx instanceof AudioContext) void ctx.close();
  }

  /** Offline rendering support: schedule everything up to `until` seconds. */
  scheduleOffline(until: number): void {
    if (!this.ctx) this.build();
    this.wanted = true;
    this.applyGain(0.01);
    this.schedule(until);
  }

  // ------------------------------------------------------------------ internals

  private onVisibility = () => {
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext)) return;
    if (document.hidden) void ctx.suspend();
    else if (this.wanted && this.duckLevel > 0) void ctx.resume();
  };

  private rms(a: AnalyserNode, gain: number): number {
    a.getFloatTimeDomainData(this.tapBuf);
    let s = 0;
    for (let i = 0; i < this.tapBuf.length; i++) s += this.tapBuf[i] * this.tapBuf[i];
    return Math.min(1, Math.sqrt(s / this.tapBuf.length) * gain);
  }

  private applyGain(sec: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const target = this.wanted ? this.volume * this.duckLevel : 0;
    const g = this.master.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + Math.max(0.02, sec));
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.wanted) return;
    if (ctx instanceof AudioContext && ctx.state !== "running") return;
    this.schedule(ctx.currentTime + 0.3);
  }

  private schedule(until: number): void {
    const ctx = this.ctx!;
    if (this.barTime < ctx.currentTime) this.barTime = ctx.currentTime + 0.12;
    while (this.barTime < until) {
      if (!this.plan.length) this.nextSong();
      const bar = this.plan.shift()!;
      const dur = (60 / this.bpm) * 4;
      this.playBar(bar, this.barTime);
      this.barTime += dur;
    }
  }

  // ------------------------------------------------------------------ graph

  private build(): void {
    let ctx = this.external;
    if (!ctx) {
      const AC: typeof AudioContext | undefined =
        typeof window !== "undefined" ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;
      if (!AC) throw new Error("Web Audio unavailable");
      ctx = new AC({ latencyHint: "playback" });
    }
    this.ctx = ctx;
    const sr = ctx.sampleRate;

    // noise buffer (2 s), shared by every noise voice
    this.noise = ctx.createBuffer(1, sr * 2, sr);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // master: sum -> wow -> tone -> saturation -> compressor -> master -> out
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const sum = ctx.createGain();
    const wow = ctx.createDelay(0.2);
    wow.delayTime.value = 0.012;
    this.wowAmt = ctx.createGain();
    this.wowAmt.connect(wow.delayTime);
    this.lfo(0.33, 0.00095, this.wowAmt, "sine");
    this.lfo(6.1, 0.000015, this.wowAmt, "sine");
    this.lfo(0.11, 0.0006, this.wowAmt, "triangle");
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 7800;
    tone.Q.value = 0.5;
    this.toneLP = tone;
    const shelf = ctx.createBiquadFilter();
    shelf.type = "highshelf";
    shelf.frequency.value = 5000;
    shelf.gain.value = -3;
    const sat = ctx.createWaveShaper();
    sat.curve = softClipCurve(1.4);
    sat.oversample = "2x";
    const pre = ctx.createGain();
    pre.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.25;
    const post = ctx.createGain();
    post.gain.value = 1.0;
    sum.connect(wow);
    wow.connect(tone);
    tone.connect(shelf);
    shelf.connect(pre);
    pre.connect(sat);
    sat.connect(comp);
    comp.connect(post);
    post.connect(this.master);
    this.master.connect(ctx.destination);

    // analysis taps for visuals (post-master, so ducking and stop silence them)
    const lowF = ctx.createBiquadFilter();
    lowF.type = "lowpass";
    lowF.frequency.value = 140;
    this.bassTap = ctx.createAnalyser();
    this.bassTap.fftSize = 256;
    this.master.connect(lowF);
    lowF.connect(this.bassTap);
    const midF = ctx.createBiquadFilter();
    midF.type = "bandpass";
    midF.frequency.value = 700;
    midF.Q.value = 0.7;
    this.midTap = ctx.createAnalyser();
    this.midTap.fftSize = 256;
    this.master.connect(midF);
    midF.connect(this.midTap);

    // reverb (generated IR) and dotted-8th ping-pong echo
    const reverbIn = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = this.impulse(2.0, 1.7);
    const rvHP = this.filter("highpass", 220, 0.7);
    const rvLP = this.filter("lowpass", 4800, 0.7);
    const rvOut = ctx.createGain();
    rvOut.gain.value = 0.5;
    this.space = rvOut;
    reverbIn.connect(conv);
    conv.connect(rvHP);
    rvHP.connect(rvLP);
    rvLP.connect(rvOut);
    rvOut.connect(sum);

    const echoIn = ctx.createGain();
    const eHP = this.filter("highpass", 350, 0.7);
    const dL = ctx.createDelay(2);
    const dR = ctx.createDelay(2);
    const fb1 = ctx.createGain();
    const fb2 = ctx.createGain();
    fb1.gain.value = fb2.gain.value = 0.33;
    const eLP = this.filter("lowpass", 2400, 0.7);
    const pL = ctx.createStereoPanner();
    pL.pan.value = -0.5;
    const pR = ctx.createStereoPanner();
    pR.pan.value = 0.5;
    const eOut = ctx.createGain();
    eOut.gain.value = 0.38;
    echoIn.connect(eHP);
    eHP.connect(dL);
    dL.connect(pL);
    pL.connect(eOut);
    dL.connect(fb1);
    fb1.connect(dR);
    dR.connect(pR);
    pR.connect(eOut);
    dR.connect(eLP);
    eLP.connect(fb2);
    fb2.connect(dL);
    eOut.connect(sum);
    this.echoDelays = [dL, dR];

    // rhodes bus: HP -> LP -> tremolo -> autopan -> sidechain -> level
    const rhodesIn = ctx.createGain();
    const rHP = this.filter("highpass", 110, 0.7);
    const rLP = this.filter("lowpass", 2800, 0.6);
    this.keysLP = rLP;
    const trem = ctx.createGain();
    trem.gain.value = 0.88;
    this.trem = this.lfo(78 / 30, 0.1, trem.gain, "sine");
    const pan = ctx.createStereoPanner();
    this.lfo(0.17, 0.22, pan.pan, "sine");
    this.rhodesSC = ctx.createGain();
    const rLevel = ctx.createGain();
    rLevel.gain.value = 1.7;
    rhodesIn.connect(rHP);
    rHP.connect(rLP);
    rLP.connect(trem);
    trem.connect(pan);
    pan.connect(this.rhodesSC);
    this.rhodesSC.connect(rLevel);
    rLevel.connect(sum);
    const rSend = ctx.createGain();
    rSend.gain.value = 0.2;
    rLevel.connect(rSend);
    rSend.connect(reverbIn);

    // bass bus
    const bassIn = ctx.createGain();
    const bLP = this.filter("lowpass", 900, 0.6);
    const bHP = this.filter("highpass", 32, 0.7);
    this.bassSC = ctx.createGain();
    const bLevel = ctx.createGain();
    bLevel.gain.value = 0.5;
    bassIn.connect(bLP);
    bLP.connect(bHP);
    bHP.connect(this.bassSC);
    this.bassSC.connect(bLevel);
    bLevel.connect(sum);

    // drums
    const drumIn = ctx.createGain();
    const dLP = this.filter("lowpass", 8800, 0.4);
    const dShelf = ctx.createBiquadFilter();
    dShelf.type = "lowshelf";
    dShelf.frequency.value = 90;
    dShelf.gain.value = 2;
    const dLevel = ctx.createGain();
    dLevel.gain.value = 0.72;
    drumIn.connect(dLP);
    dLP.connect(dShelf);
    dShelf.connect(dLevel);
    dLevel.connect(sum);
    const sHP = this.filter("highpass", 700, 0.7);
    const sBP = this.filter("bandpass", 2000, 0.6);
    sHP.connect(sBP);
    sBP.connect(drumIn);
    const sSend = ctx.createGain();
    sSend.gain.value = 0.14;
    sBP.connect(sSend);
    sSend.connect(reverbIn);
    const hHP = this.filter("highpass", 6500, 0.5);
    const hLP = this.filter("lowpass", 10000, 0.5);
    const hPan = ctx.createStereoPanner();
    hPan.pan.value = 0.15;
    const hLevel = ctx.createGain();
    hLevel.gain.value = 1.6;
    hHP.connect(hLP);
    hLP.connect(hPan);
    hPan.connect(hLevel);
    hLevel.connect(drumIn);
    const rimBP = this.filter("bandpass", 2600, 2.2);
    rimBP.connect(drumIn);
    const rimSend = ctx.createGain();
    rimSend.gain.value = 0.22;
    rimBP.connect(rimSend);
    rimSend.connect(reverbIn);

    // cartridge lead: muted pulse -> LP -> level, sends to echo + reverb
    const leadIn = ctx.createGain();
    const lLP = this.filter("lowpass", 1700, 0.8);
    this.leadLP = lLP;
    const lLevel = ctx.createGain();
    lLevel.gain.value = 0.3;
    leadIn.connect(lLP);
    lLP.connect(lLevel);
    lLevel.connect(sum);
    const lEcho = ctx.createGain();
    lEcho.gain.value = 0.3;
    lLevel.connect(lEcho);
    lEcho.connect(echoIn);
    const lRev = ctx.createGain();
    lRev.gain.value = 0.25;
    lLevel.connect(lRev);
    lRev.connect(reverbIn);

    // vinyl crackle loop (post-wow so it doesn't warble)
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.crackleBuffer(4);
    crackle.loop = true;
    const cHP = this.filter("highpass", 900, 0.5);
    const cLevel = ctx.createGain();
    cLevel.gain.value = 0.11;
    this.dust = cLevel;
    crackle.connect(cHP);
    cHP.connect(cLevel);
    cLevel.connect(post);
    crackle.start();

    this.busIn = { rhodes: rhodesIn, bass: bassIn, drum: drumIn, snare: sHP, hat: hHP, rim: rimBP, lead: leadIn, echo: echoIn, fx: sum };
    this.openGates();
    this.order = [];
    // first downbeat 120 ms in, so humanized hits never land before t=0 (offline renders start there)
    this.barTime = ctx.currentTime + 0.12;
  }

  /** Fresh per-song inputs in front of every bus, so a skip can silence notes already scheduled. */
  private openGates(): void {
    const gate = {} as Record<Bus, GainNode>;
    for (const k of Object.keys(this.busIn) as Bus[]) {
      gate[k] = this.ctx!.createGain();
      gate[k].connect(this.busIn[k]);
    }
    this.gate = gate;
  }

  /** Fade out what's queued (reverb and echo tails ring on) and drop the needle on the next song. */
  private cut(): void {
    const ctx = this.ctx;
    if (!ctx || this.songIndex < 0) return;
    const now = ctx.currentTime;
    const old = Object.values(this.gate);
    for (const g of old) {
      g.gain.setValueAtTime(1, now);
      g.gain.linearRampToValueAtTime(0, now + 0.25);
    }
    setTimeout(() => old.forEach((g) => g.disconnect()), 1000);
    this.openGates();
    // drop the sidechain dips the old song's kicks had booked
    for (const p of [this.rhodesSC.gain, this.bassSC.gain]) {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(1, now, 0.02);
    }
    const lp = this.toneLP.frequency;
    const hz = lp.value;
    lp.cancelScheduledValues(now);
    lp.setValueAtTime(hz, now);
    this.lastBass = null;
    this.openHat = null;
    this.plan = [];
    this.barTime = now + 0.3;
    this.nextSong();
    this.tick();
  }

  private echoDelays: DelayNode[] = [];

  private filter(type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private lfo(rate: number, depth: number, target: AudioParam | AudioNode, type: OscillatorType): { osc: OscillatorNode; depth: GainNode } {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g);
    if (target instanceof AudioParam) g.connect(target);
    else g.connect(target);
    o.start();
    return { osc: o, depth: g };
  }

  private impulse(len: number, rt60: number): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const n = Math.floor(sr * len);
    const buf = ctx.createBuffer(2, n, sr);
    const taps = [
      [0.012, 0.5],
      [0.017, 0.42],
      [0.023, 0.35],
      [0.029, 0.3],
      [0.037, 0.25],
      [0.047, 0.2],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        if (t < 0.018) continue;
        const env = Math.exp(-((t - 0.018) * 6.91) / rt60) * (1 - Math.exp(-(t - 0.018) / 0.004));
        const fc = 1200 + 6800 * Math.exp(-t / 0.35);
        const a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
        y += a * ((Math.random() * 2 - 1) * env - y);
        d[i] = y;
      }
      for (const [tt, amp] of taps) {
        const i = Math.floor((tt + (Math.random() - 0.5) * 0.002) * sr);
        if (i < n) d[i] += amp * (Math.random() < 0.5 ? -1 : 1);
      }
    }
    return buf;
  }

  private crackleBuffer(len: number): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const n = Math.floor(sr * len);
    const buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      // faint hiss
      let h = 0;
      for (let i = 0; i < n; i++) {
        h += 0.08 * ((Math.random() * 2 - 1) - h);
        d[i] = h * 0.05;
      }
      // pops and ticks
      const pops = Math.floor(len * 7);
      for (let p = 0; p < pops; p++) {
        const at = Math.floor(Math.random() * (n - 400));
        const amp = (Math.random() < 0.12 ? 0.9 : 0.3) * (Math.random() * 0.6 + 0.4);
        const decay = 20 + Math.random() * 120;
        const sign = Math.random() < 0.5 ? -1 : 1;
        for (let k = 0; k < 300; k++) d[at + k] += sign * amp * Math.exp(-k / decay) * (k % 2 ? -0.6 : 1);
      }
    }
    return buf;
  }

  // ------------------------------------------------------------------ arrangement

  private nextSong(): void {
    if (!this.order.length) {
      const idx = SONGS.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [idx[i], idx[j]] = [idx[j], idx[i]];
      }
      // the record opens on its theme; later passes avoid an immediate repeat
      if (this.songIndex < 0) idx.unshift(...idx.splice(idx.indexOf(0), 1));
      else if (idx[0] === this.songIndex) idx.push(idx.shift()!);
      this.order = idx;
    }
    const first = this.songIndex < 0;
    this.songIndex = this.order.shift()!;
    this.song = SONGS[this.songIndex];
    this.history.push(this.songIndex);
    if (this.history.length > 32) this.history.shift();
    this.transpose = first ? 0 : Math.floor(this.rand() * 5) - 2;
    this.bpm = this.song.bpm + (first ? 0 : Math.floor(this.rand() * 5) - 2);
    this.feel = { ...FEEL, ...this.song.feel };
    this.swing = this.feel.swing + this.rand() * 0.04;
    const ctx = this.ctx!;
    const beat = 60 / this.bpm;
    const t0 = Math.max(ctx.currentTime, this.barTime);
    this.trem.osc.frequency.setValueAtTime(this.bpm / 30, t0);
    // glide (not jump) to the new tempo: after a skip the old echo tail is still ringing
    for (const d of this.echoDelays) d.delayTime.setTargetAtTime(beat * 0.75, t0, 0.06);
    this.setFeel(t0, beat * 16);

    const s = this.song;
    const sections: [Section, Bar[]][] = [
      ["intro", s.A.slice(0, 4)],
      ["A", s.A],
      ["A2", s.A],
      ["B", s.B],
      ["A3", s.A],
      ["outro", s.outro],
      ["gap", [[]]],
    ];
    const plan: PlannedBar[] = [];
    for (const [section, bars] of sections) {
      bars.forEach((chords, index) => plan.push({ section, index, length: bars.length, chords, next: null }));
    }
    for (let i = 0; i < plan.length - 1; i++) plan[i].next = plan[i + 1].chords.length ? plan[i + 1].chords : null;
    this.plan = plan;
    this.needleDrop(t0);
    for (const fn of this.listeners) fn(s.name);
  }

  /** Re-voice the band and the master for this song, from its needle drop at t. */
  private setFeel(t: number, introSec: number): void {
    const f = this.feel;
    const lp = this.toneLP.frequency;
    lp.cancelScheduledValues(t);
    if (f.intro === "filter") {
      lp.setValueAtTime(380, t);
      lp.exponentialRampToValueAtTime(f.tone, t + introSec);
    } else lp.setValueAtTime(f.tone, t);
    this.wowAmt.gain.setTargetAtTime(f.wow, t, 0.3);
    this.dust.gain.setTargetAtTime(0.11 * f.dust, t, 0.3);
    this.space.gain.setTargetAtTime(0.5 * f.space, t, 0.3);
    this.keysLP.frequency.setValueAtTime({ rhodes: 2800, piano: 4400, pad: 2000 }[f.keys], t);
    this.trem.depth.gain.setValueAtTime({ rhodes: 0.1, piano: 0, pad: 0.05 }[f.keys], t);
    this.leadLP.frequency.setValueAtTime({ chip: 1700, flute: 2400, bell: 4200 }[f.lead], t);
  }

  private pick<T>(weighted: [T, number][]): T {
    const total = weighted.reduce((a, [, w]) => a + w, 0);
    let r = this.rand() * total;
    for (const [v, w] of weighted) {
      r -= w;
      if (r <= 0) return v;
    }
    return weighted[weighted.length - 1][0];
  }

  private playBar(bar: PlannedBar, t0: number): void {
    if (bar.section === "gap" || !bar.chords.length) return;
    const s16 = 15 / this.bpm;
    const swingDelay = (this.swing - 0.5) * 2 * s16;
    const at = (step: number) => t0 + step * s16 + (step % 2 ? swingDelay : 0);
    const sec = bar.section;
    const intro = sec === "intro";
    const style = this.feel.intro;
    // a "drums" intro gives the beat two bars alone; a "filter" intro is the whole band behind the sweep
    const drums = sec === "A" || sec === "A2" || sec === "A3" || sec === "B" || (intro && style !== "keys");
    const keys = !(intro && style === "drums" && bar.index < 2);
    const bass = intro ? style === "filter" || (style === "drums" && bar.index >= 2) : !(sec === "outro" && bar.index > 1);
    const lastOfOutro = sec === "outro" && bar.index >= bar.length - 2;

    // ---- keys
    if (sec === "outro" && bar.index === bar.length - 1) {
      // held final chord continues from the previous bar
    } else if (lastOfOutro) {
      this.chord(bar.chords[0].v, at(0), at(0) + s16 * 30, 0.7, true);
    } else if (keys) {
      this.comp(bar, at, s16);
    }

    // ---- bass
    if (bass) this.bassBar(bar, at, s16);

    // ---- drums
    if (drums) this.drumBar(bar, at);
    else if (intro && bar.index >= 2) {
      // side-stick count-in
      for (const st of [4, 12]) this.rim(at(st), 0.42);
      for (let st = 0; st < 16; st += 2) this.hat(at(st) + (this.rand() - 0.5) * 0.006, st % 4 ? 0.18 : 0.26, false);
    }

    // ---- lead phrases in the later A sections
    if ((sec === "A2" || sec === "A3") && bar.index % 2 === 0 && this.rand() < 0.65) this.leadPhrase(bar, at);
  }

  private comp(bar: PlannedBar, at: (s: number) => number, s16: number): void {
    const sec = bar.section;
    const end = (s: number, d: number) => at(s) + d * s16 - 0.02;
    const arpeggiate = sec === "outro" || (sec === "intro" && this.feel.intro === "keys");
    if (this.feel.keys === "pad" && !arpeggiate) {
      // a pad breathes once per chord
      const len = 16 / bar.chords.length;
      bar.chords.forEach((ch, i) => this.chord(ch.v, at(i * len), end(i * len, len), 0.66));
      return;
    }
    if (bar.chords.length === 2) {
      const [x, y] = bar.chords;
      const pat = sec === "intro" || sec === "outro" ? "H1" : this.pick<string>([["H1", 0.6], ["H2", 0.4]]);
      if (pat === "H1") {
        this.chord(x.v, at(0), end(0, 7), 0.72);
        this.chord(y.v, at(8), end(8, 7), 0.68);
      } else {
        this.chord(x.v, at(0), end(0, 3), 0.72);
        this.chord(x.v, at(3), end(3, 3), 0.5);
        this.chord(y.v, at(6), end(6, 9), 0.68);
      }
      return;
    }
    const v = bar.chords[0].v;
    let options: [string, number][];
    if (arpeggiate) options = [["P4", 1]];
    else if (sec === "A" || sec === "intro") options = [["P1", 0.45], ["P2", 0.4], ["P3", 0.15]];
    else if (sec === "A2") options = [["P2", 0.5], ["P4", 0.25], ["P5", 0.25]];
    else if (sec === "B") options = [["P3", 0.5], ["P1", 0.3], ["P4", 0.2]];
    else options = [["P2", 0.4], ["P5", 0.35], ["P1", 0.25]];
    let pat = this.pick(options);
    const h = this.rhodesHistory;
    if (h.length >= 2 && h[h.length - 1] === pat && h[h.length - 2] === pat && options.length > 1) {
      pat = options.find(([p]) => p !== pat)![0];
    }
    h.push(pat);
    if (h.length > 4) h.shift();
    switch (pat) {
      case "P1":
        this.chord(v, at(0), end(0, 15), 0.72);
        break;
      case "P2":
        this.chord(v, at(0), end(0, 3), 0.74);
        this.chord(v, at(3), end(3, 4), 0.52);
        this.chord(v, at(10), end(10, 5), 0.62);
        break;
      case "P3":
        this.chord(v, at(0), end(0, 7), 0.7);
        this.chord(v.slice(1), at(8), end(8, 7), 0.5);
        break;
      case "P4":
        v.forEach((n, i) => this.keyNote(n, at(i * 2), end(0, 15), [0.55, 0.5, 0.55, 0.62, 0.6][i] ?? 0.55));
        break;
      case "P5":
        this.chord(v, at(2), end(2, 5), 0.6);
        this.chord(v, at(9), end(9, 6), 0.66);
        break;
    }
    // top-note echo throw at the end of 4-bar phrases
    if ((bar.index === 3 || bar.index === 7) && this.rand() < 0.5) {
      this.keyNote(v[v.length - 1], at(14), end(14, 2), 0.4, true);
    }
  }

  private chord(v: number[], t: number, tOff: number, vel: number, roll = false): void {
    const strum = roll ? 0.04 + this.rand() * 0.015 : 0.01 + this.rand() * 0.012;
    v.forEach((n, i) => {
      const pos = i === 0 ? 0.95 : i === v.length - 1 ? 1.06 : 0.88;
      this.keyNote(n, t + i * strum, tOff, Math.min(1, vel * pos * (0.94 + this.rand() * 0.12)));
    });
  }

  private keyNote(note: number, t: number, tOff: number, vel: number, throwEcho = false): void {
    if (this.feel.keys === "pad") this.pad(note, t, tOff, vel);
    else this.rhodes(note, t, tOff, vel, throwEcho);
  }

  /** FM suitcase Rhodes; as "piano", brighter and always fading, with a detuned second string and no tine. */
  private rhodes(note: number, t: number, tOff: number, vel: number, throwEcho = false): void {
    const ctx = this.ctx!;
    const piano = this.feel.keys === "piano";
    const n = note + this.transpose;
    const f = mtof(n);
    const k = Math.max(0.55, Math.min(1.25, 1.25 - (n - 48) / 40));
    const det = (this.rand() - 0.5) * 8;
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    mod.detune.value = det;
    const modGain = ctx.createGain();
    const i0 = piano ? Math.min(2.6, (1 + 1.3 * vel) * k) : Math.min(1.6, (0.5 + 0.7 * vel) * k);
    modGain.gain.setValueAtTime(f * i0, t);
    modGain.gain.setTargetAtTime(f * (piano ? 0.3 : 0.12) * k, t + 0.004, piano ? 0.1 : 0.25);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    car.detune.value = det;
    mod.connect(modGain);
    modGain.connect(car.frequency);
    const amp = ctx.createGain();
    const peak = (piano ? 0.055 : 0.08) * Math.pow(vel, 1.4);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.003);
    if (piano) amp.gain.setTargetAtTime(0.0001, t + 0.003, 1.1 * Math.pow(2, -(n - 48) / 24));
    else {
      amp.gain.setTargetAtTime(0.6 * peak, t + 0.003, 0.12);
      if (tOff > t + 0.35) amp.gain.setTargetAtTime(0.0001, t + 0.35, 2.4 * Math.pow(2, -(n - 48) / 24));
    }
    amp.gain.setTargetAtTime(0.0001, Math.max(tOff, t + 0.05), 0.09);
    car.connect(amp);
    let car2: OscillatorNode | null = null;
    if (piano) {
      car2 = ctx.createOscillator();
      car2.frequency.value = f;
      car2.detune.value = det + 7;
      modGain.connect(car2.frequency);
      car2.connect(amp);
    }
    let tine: OscillatorNode | null = null;
    const tf = n > 70 ? f * 2 : f * 4;
    if (!piano && tf < 6000) {
      tine = ctx.createOscillator();
      tine.frequency.value = tf;
      tine.detune.value = det + 3;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0, t);
      tg.gain.linearRampToValueAtTime(0.16 * vel, t + 0.002);
      tg.gain.setTargetAtTime(0.0001, t + 0.002, 0.05);
      tine.connect(tg);
      tg.connect(amp);
      tine.start(t);
      tine.stop(t + 0.35);
    }
    amp.connect(this.gate.rhodes);
    let send: GainNode | null = null;
    if (throwEcho) {
      send = ctx.createGain();
      send.gain.value = 0.35;
      amp.connect(send);
      send.connect(this.gate.echo);
    }
    const stopAt = Math.max(tOff, t + 0.05) + 0.6;
    mod.start(t);
    car.start(t);
    car2?.start(t);
    mod.stop(stopAt);
    car.stop(stopAt);
    car2?.stop(stopAt);
    car.onended = () => {
      amp.disconnect();
      modGain.disconnect();
      send?.disconnect();
      tine?.disconnect();
    };
  }

  /** Tape pad: two detuned saws behind a slowly opening low-pass, swelling in and out. */
  private pad(note: number, t: number, tOff: number, vel: number): void {
    const ctx = this.ctx!;
    const f = mtof(note + this.transpose);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(900 + 900 * vel, t + 0.8);
    const amp = ctx.createGain();
    const off = Math.max(tOff, t + 0.5);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.034 * Math.pow(vel, 1.2), t + 0.45);
    amp.gain.setTargetAtTime(0.0001, off, 0.35);
    const oscs = [-9, 7].map((d) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = d + (this.rand() - 0.5) * 4;
      o.connect(lp);
      o.start(t);
      o.stop(off + 2);
      return o;
    });
    lp.connect(amp);
    amp.connect(this.gate.rhodes);
    oscs[0].onended = () => amp.disconnect();
  }

  private bassBar(bar: PlannedBar, at: (s: number) => number, s16: number): void {
    const root = (ch: Chord) => 33 + ((ch.b - 9 + 12) % 12) + this.transpose;
    const ch = bar.chords[0];
    const R = root(ch);
    const five = R + 7 <= 45 + this.transpose ? R + 7 : R - 5;
    const nextBar = bar.next;
    const nextRoot = nextBar ? root(nextBar[0]) : R;
    const approach = nextRoot === R ? five : nextRoot + (nextRoot > R ? -1 : 1);
    const end = (s: number, d: number) => at(s) + d * s16 - 0.02;
    if (this.feel.bass === "walk") {
      // upright-style quarters: root, third, fifth, then a step into the next root
      const iv = ch.v.map((n) => (n - ch.b + 120) % 12);
      const third = R + (iv.includes(3) ? 3 : iv.includes(4) ? 4 : 5);
      const fifth = R + (iv.includes(6) && !iv.includes(7) ? 6 : 7);
      const line = bar.chords.length === 2 ? [R, fifth, root(bar.chords[1]), approach] : [R, third, fifth, approach];
      line.forEach((m, i) => this.bass(m, at(i * 4), end(i * 4, 3.3), i === 0 ? 0.9 : 0.74));
      return;
    }
    if (bar.chords.length === 2) {
      const R2 = root(bar.chords[1]);
      this.bass(R, at(0), end(0, 6), 0.88);
      if (this.rand() < 0.5) this.bass(five, at(6), end(6, 2), 0.62);
      this.bass(R2, at(8), end(8, 6), 0.85);
      this.bass(approach, at(14), end(14, 2), 0.66);
      return;
    }
    if (bar.index % 2 === 0) {
      const opts = bar.section === "B" ? ["B0", "B1", "B4"] : ["B1", "B2", "B3", "B4"];
      this.bassPattern = opts[Math.floor(this.rand() * opts.length)];
    }
    switch (this.bassPattern) {
      case "B0":
        this.bass(R, at(0), end(0, 15), 0.8);
        break;
      case "B1":
        this.bass(R, at(0), end(0, 10), 0.9);
        this.bass(R, at(10), end(10, 3), 0.62);
        this.bass(approach, at(14), end(14, 2), 0.7);
        break;
      case "B2":
        this.bass(R, at(0), end(0, 7), 0.9);
        this.bass(five, at(8), end(8, 5), 0.72);
        this.bass(approach, at(14), end(14, 2), 0.68);
        break;
      case "B3":
        this.bass(R, at(0), end(0, 4), 0.88);
        this.bass(R + (this.rand() < 0.5 ? 3 : 4), at(4), end(4, 4), 0.7);
        this.bass(five, at(8), end(8, 4), 0.74);
        this.bass(approach, at(12), end(12, 4), 0.7);
        break;
      default:
        this.bass(R, at(0), end(0, 6), 0.9);
        this.bass(R + 12, at(7), end(7, 1), 0.42);
        this.bass(five, at(10), end(10, 4), 0.7);
        this.bass(approach, at(14), end(14, 2), 0.66);
    }
  }

  private bass(m: number, t: number, tOff: number, vel: number): void {
    const ctx = this.ctx!;
    const f = mtof(m);
    if (this.lastBass) {
      this.lastBass.amp.gain.setTargetAtTime(0.0001, t, 0.015);
      for (const o of this.lastBass.osc) o.stop(t + 0.1);
    }
    const o1 = ctx.createOscillator();
    o1.type = "sine";
    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.detune.value = -4;
    for (const o of [o1, o2]) {
      o.frequency.setValueAtTime(f * 1.012, t);
      o.frequency.setTargetAtTime(f, t, 0.02);
    }
    const g1 = ctx.createGain();
    g1.gain.value = 0.3 * vel;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(950, t);
    lp.frequency.setTargetAtTime(260, t, 0.08);
    const g2 = ctx.createGain();
    g2.gain.value = 0.08 * vel;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.008);
    amp.gain.setTargetAtTime(0.72, t + 0.01, 0.25);
    amp.gain.setTargetAtTime(0.0001, Math.max(tOff, t + 0.05), 0.05);
    o1.connect(g1);
    o2.connect(lp);
    lp.connect(g2);
    g1.connect(amp);
    g2.connect(amp);
    amp.connect(this.gate.bass);
    const stopAt = Math.max(tOff, t + 0.05) + 0.3;
    o1.start(t);
    o2.start(t);
    o1.stop(stopAt);
    o2.stop(stopAt);
    o1.onended = () => amp.disconnect();
    this.lastBass = { osc: [o1, o2], amp };
  }

  private drumBar(bar: PlannedBar, at: (s: number) => number): void {
    const groove = this.feel.groove;
    if (groove === "rim") return this.rimBar(bar, at);
    // half-time songs open up to the full beat for the bridge; the rest drop to half-time there
    const half = groove === "half" ? bar.section !== "B" : bar.section === "B";
    if (!half && groove === "bounce") return this.bounceBar(bar, at);
    const r = () => this.rand();
    const hum = () => (r() - 0.5) * 0.006;
    if (!half) {
      if (bar.index % 2 === 0) this.kickVariant = this.pick<string>([["a", 0.3], ["b", 0.25], ["c", 0.2], ["d", 0.25]]);
      const variant = bar.index % 2 === 1 ? this.kickVariant : "d";
      this.kick(at(0), 1);
      if (variant === "c") this.kick(at(11), 0.8);
      else this.kick(at(10), 0.82);
      if (variant === "a") this.kick(at(7), 0.55);
      if (variant === "b") this.kick(at(15), 0.45);
      this.snare(at(4) + 0.012, 1);
      this.snare(at(12) + 0.012, 0.95);
      if (r() < 0.45) this.snare(at(7) + 0.004, 0.22, true);
      if (r() < 0.25) this.snare(at(9) + 0.004, 0.16, true);
      if (r() < 0.35) this.snare(at(15) + 0.004, 0.2, true);
      const vels = [0.5, 0.3, 0.46, 0.28, 0.5, 0.32, 0.46, 0.36];
      const open = bar.index === 3 || bar.index === 7;
      vels.forEach((v, i) => {
        const st = i * 2;
        if (r() < 0.06) return;
        if (open && st === 14) this.hat(at(st) + hum(), 0.28, true);
        else this.hat(at(st) + hum(), v, false);
      });
      for (const st of [3, 11, 13]) if (r() < 0.32) this.hat(at(st) + hum(), 0.16, false);
      // fill on the last bar of the section
      if (bar.index === bar.length - 1 && r() < 0.5) {
        this.snare(at(13), 0.3, true);
        this.snare(at(14), 0.38, true);
        this.snare(at(15), 0.48, true);
      }
    } else {
      this.kick(at(0), 1);
      this.kick(at(11), 0.7);
      if (r() < 0.5) this.kick(at(14), 0.5);
      this.snare(at(8) + 0.012, 1);
      if (r() < 0.5) this.rim(at(12), 0.35);
      if (r() < 0.5) this.snare(at(3), 0.18, true);
      if (r() < 0.5) this.snare(at(13), 0.2, true);
      for (let st = 0; st < 16; st++) {
        if (st % 2 === 1 && r() > 0.7) continue;
        const v = st === 0 || st === 8 ? 0.42 : st % 2 ? 0.2 : 0.34;
        this.hat(at(st) + hum(), v + (r() - 0.5) * 0.08, false);
      }
    }
  }

  /** Brushy jazz: soft kick, side-stick backbeat, ride-style "ding, ding-a ding" hats. */
  private rimBar(bar: PlannedBar, at: (s: number) => number): void {
    const r = () => this.rand();
    const hum = () => (r() - 0.5) * 0.008;
    this.kick(at(0), 0.85);
    if (r() < 0.55) this.kick(at(10), 0.62);
    else this.kick(at(11), 0.58);
    if (r() < 0.25) this.kick(at(7), 0.42);
    this.rim(at(4), 0.62);
    this.rim(at(12), 0.58);
    if (r() < 0.3) this.rim(at(15), 0.22);
    if (r() < 0.2) this.rim(at(9), 0.18);
    const ride: [number, number][] = [[0, 0.34], [4, 0.4], [6, 0.22], [8, 0.34], [12, 0.4], [14, 0.22]];
    for (const [st, v] of ride) this.hat(at(st) + hum(), v + (r() - 0.5) * 0.06, false);
    if (bar.index === bar.length - 1) this.hat(at(14) + hum(), 0.26, true);
  }

  /** Head-nod bounce: syncopated kick, clap on the backbeat, rolling 16th hats. */
  private bounceBar(bar: PlannedBar, at: (s: number) => number): void {
    const r = () => this.rand();
    const hum = () => (r() - 0.5) * 0.005;
    this.kick(at(0), 1);
    this.kick(at(7), 0.62);
    this.kick(at(10), 0.85);
    if (r() < 0.4) this.kick(at(14), 0.5);
    for (const st of [4, 12]) {
      this.snare(at(st) + 0.01, 0.5);
      this.clap(at(st) + 0.012, st === 4 ? 0.9 : 0.85);
    }
    if (r() < 0.3) this.snare(at(15) + 0.004, 0.18, true);
    const accent = [0.44, 0.16, 0.3, 0.2];
    for (let st = 0; st < 16; st++) {
      if (st % 4 === 3 && r() < 0.25) continue;
      if (st === 14 && bar.index % 4 === 3) this.hat(at(st) + hum(), 0.3, true);
      else this.hat(at(st) + hum(), accent[st % 4] + (r() - 0.5) * 0.06, false);
    }
  }

  private noiseVoice(t: number, dest: AudioNode, peak: number, attack: number, tau: number, dur: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0.0001, t + attack + 0.001, tau);
    src.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur);
    src.onended = () => g.disconnect();
  }

  private tone(type: OscillatorType, f0: number, f1: number, fTime: number, t: number, peak: number, tau: number, dur: number, dest: AudioNode): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + fTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(0.0001, t + 0.01, tau);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur);
    o.onended = () => g.disconnect();
  }

  private kick(t: number, v: number): void {
    const vv = Math.pow(v, 1.5);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.55 * vv, t + 0.003);
    g.gain.setTargetAtTime(0.0001, t + 0.02, 0.12);
    o.connect(g);
    g.connect(this.gate.drum);
    o.start(t);
    o.stop(t + 0.6);
    o.onended = () => g.disconnect();
    this.tone("triangle", 220, 90, 0.08, t, 0.1 * vv, 0.04, 0.25, this.gate.drum);
    if (v >= 0.5) {
      this.duckBus(this.bassSC, 0.6, t, 0.05, 0.08);
      this.duckBus(this.rhodesSC, 0.88, t, 0.05, 0.09);
    }
  }

  private duckBus(g: GainNode, dip: number, t: number, hold: number, tau: number): void {
    g.gain.setTargetAtTime(dip, t, 0.004);
    g.gain.setTargetAtTime(1, t + hold, tau);
  }

  private snare(t: number, v: number, ghost = false): void {
    const vv = Math.pow(v, 1.5);
    this.tone("triangle", 190, 165, 0.04, t, 0.14 * vv, 0.045, 0.3, this.gate.drum);
    this.noiseVoice(t, this.gate.snare, 0.32 * vv, 0.002, ghost || v < 0.35 ? 0.04 : 0.065, 0.45);
  }

  private clap(t: number, v: number): void {
    const vv = Math.pow(v, 1.5);
    for (const [dt, p] of [[0, 0.16], [0.011, 0.14], [0.022, 0.12]]) this.noiseVoice(t + dt, this.gate.snare, p * vv, 0.001, 0.007, 0.06);
    this.noiseVoice(t + 0.03, this.gate.snare, 0.26 * vv, 0.002, 0.07, 0.4);
  }

  private rim(t: number, v: number): void {
    this.tone("triangle", 560, 560, 0, t, 0.2 * v, 0.012, 0.1, this.gate.rim);
    this.noiseVoice(t, this.gate.rim, 0.16 * v, 0.001, 0.009, 0.08);
  }

  private hat(t: number, v: number, open: boolean): void {
    const vv = Math.pow(Math.max(0, v), 1.5);
    if (this.openHat) {
      this.openHat.gain.cancelScheduledValues(t);
      this.openHat.gain.setTargetAtTime(0.0001, t, 0.01);
      this.openHat = null;
    }
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const g = ctx.createGain();
    const peak = 0.3 * vv * (open ? 0.75 : 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.001);
    g.gain.setTargetAtTime(0.0001, t + 0.002, open ? 0.12 : 0.016 + 0.012 * v);
    src.connect(g);
    g.connect(this.gate.hat);
    src.start(t, Math.random() * 1.5);
    src.stop(t + (open ? 0.6 : 0.15));
    src.onended = () => g.disconnect();
    if (open) this.openHat = g;
  }

  private leadPhrase(bar: PlannedBar, at: (s: number) => number): void {
    const scale = this.song.scale;
    const chordTones = new Set(bar.chords[0].v.map((n) => n % 12));
    const pool: number[] = [];
    for (let m = 67; m <= 81; m++) if (scale.includes(m % 12)) pool.push(m);
    let idx = Math.floor(pool.length / 2 + (this.rand() - 0.5) * 4);
    const steps = [2, 3, 6, 8, 10, 11, 14];
    const count = 3 + Math.floor(this.rand() * 3);
    const chosen = steps.filter(() => this.rand() < 0.6).slice(0, count);
    const s16 = 15 / this.bpm;
    chosen.forEach((st, i) => {
      idx = Math.max(0, Math.min(pool.length - 1, idx + Math.floor((this.rand() - 0.45) * 3)));
      let m = pool[idx];
      // land phrase ends on a chord tone
      if (i === chosen.length - 1) {
        for (let d = 0; d < 3; d++) if (chordTones.has(pool[Math.min(pool.length - 1, idx + d)] % 12)) m = pool[Math.min(pool.length - 1, idx + d)];
      }
      const dur = (2 + Math.floor(this.rand() * 3)) * s16;
      this.lead(m, at(st), dur, 0.55 + this.rand() * 0.25);
    });
  }

  private lead(note: number, t: number, dur: number, vel: number): void {
    if (this.feel.lead === "flute") this.flute(note, t, dur, vel);
    else if (this.feel.lead === "bell") this.bell(note, t, vel);
    else this.chip(note, t, dur, vel);
  }

  /** Muted pulse "cartridge" lead. */
  private chip(note: number, t: number, dur: number, vel: number): void {
    const ctx = this.ctx!;
    const f = mtof(note + this.transpose);
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = f;
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.004, t + 0.25);
    vib.connect(vg);
    vg.connect(o.frequency);
    const g = ctx.createGain();
    const peak = 0.07 * vel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.setTargetAtTime(peak * 0.7, t + 0.02, 0.1);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
    o.connect(g);
    g.connect(this.gate.lead);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.4);
    vib.stop(t + dur + 0.4);
    o.onended = () => {
      g.disconnect();
      vg.disconnect();
    };
  }

  /** Breathy flute: triangle with a puff of air and delayed vibrato. */
  private flute(note: number, t: number, dur: number, vel: number): void {
    const ctx = this.ctx!;
    const f = mtof(note + this.transpose);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.8;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35);
    vib.connect(vg);
    vg.connect(o.frequency);
    const g = ctx.createGain();
    const peak = 0.11 * vel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.06);
    g.gain.setTargetAtTime(peak * 0.85, t + 0.07, 0.15);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.09);
    o.connect(g);
    g.connect(this.gate.lead);
    this.noiseVoice(t, this.gate.lead, 0.03 * vel, 0.012, 0.04, 0.2);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.5);
    vib.stop(t + dur + 0.5);
    o.onended = () => {
      g.disconnect();
      vg.disconnect();
    };
  }

  /** Music-box bell an octave up: inharmonic FM that rings out on its own. */
  private bell(note: number, t: number, vel: number): void {
    const ctx = this.ctx!;
    const f = mtof(note + 12 + this.transpose);
    const mod = ctx.createOscillator();
    mod.frequency.value = f * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.4, t);
    mg.gain.setTargetAtTime(f * 0.08, t, 0.12);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    mod.connect(mg);
    mg.connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.06 * vel, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.003, 0.5);
    car.connect(g);
    g.connect(this.gate.lead);
    mod.start(t);
    car.start(t);
    mod.stop(t + 2.5);
    car.stop(t + 2.5);
    car.onended = () => {
      g.disconnect();
      mg.disconnect();
    };
  }

  /** Needle drop + a little coin "glint" arpeggio at the start of each song. */
  private needleDrop(t: number): void {
    this.noiseVoice(t, this.gate.fx, 0.05, 0.002, 0.03, 0.12);
    this.tone("sine", 70, 45, 0.15, t, 0.06, 0.08, 0.3, this.gate.fx);
    const base = 72 + this.song.scale[0] + this.transpose;
    [0, 4, 7, 12].forEach((iv, i) => {
      const ctx = this.ctx!;
      const at = t + 0.35 + i * 0.09;
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = mtof(base + iv);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(0.035, at + 0.005);
      g.gain.setTargetAtTime(0.0001, at + 0.01, 0.12);
      o.connect(g);
      g.connect(this.gate.echo);
      g.connect(this.gate.fx);
      o.start(at);
      o.stop(at + 0.8);
      o.onended = () => g.disconnect();
    });
  }
}
