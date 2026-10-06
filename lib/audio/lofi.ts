/**
 * "Spawnpoint After Hours": an original lo-fi soundtrack synthesized live
 * with Web Audio. No samples, no files.
 *
 * A shuffled record of three songs (F major 78, C minor 74, Ab major 82),
 * each pass slightly transposed and re-tempoed: FM suitcase Rhodes, round sub
 * bass, a swung boom-bap kit, a muted pulse "cartridge" lead, vinyl crackle,
 * tape wow/flutter, room reverb and a dotted-8th ping-pong echo.
 *
 * Scheduling is bar-based with a short lookahead on AudioContext.currentTime,
 * so timing is sample accurate. Pausing (duck to 0, hidden tab) suspends the
 * context, so the record simply resumes where it was.
 */

type Chord = { v: number[]; b: number };
type Bar = Chord[];
interface Song {
  name: string;
  bpm: number;
  scale: number[];
  A: Bar[];
  B: Bar[];
  outro: Bar[];
}

const pc = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const c = (v: number[], b: number): Chord => ({ v, b });

const SONGS: Song[] = [
  {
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
    name: "Low Battery",
    bpm: 74,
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
    name: "Attract Mode",
    bpm: 82,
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
];

type Section = "intro" | "A" | "A2" | "B" | "A3" | "outro" | "gap";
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
  private sum!: GainNode;
  private rhodesIn!: GainNode;
  private rhodesSC!: GainNode;
  private bassIn!: GainNode;
  private bassSC!: GainNode;
  private drumIn!: GainNode;
  private leadIn!: GainNode;
  private reverbIn!: GainNode;
  private echoIn!: GainNode;
  private noise!: AudioBuffer;
  private snareBus!: AudioNode;
  private hatBus!: AudioNode;
  private rimBus!: AudioNode;
  private bassTap!: AnalyserNode;
  private midTap!: AnalyserNode;
  private tapBuf = new Float32Array(new ArrayBuffer(256 * 4));
  private openHat: GainNode | null = null;
  private lastBass: { osc: OscillatorNode[]; amp: GainNode } | null = null;

  // song state
  private song!: Song;
  private songIndex = -1;
  private order: number[] = [];
  private transpose = 0;
  private bpm = 78;
  private swing = 0.58;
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
    this.sum = ctx.createGain();
    const wow = ctx.createDelay(0.2);
    wow.delayTime.value = 0.012;
    this.lfo(0.33, 0.00095, wow.delayTime, "sine");
    this.lfo(6.1, 0.000015, wow.delayTime, "sine");
    this.lfo(0.11, 0.0006, wow.delayTime, "triangle");
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 7800;
    tone.Q.value = 0.5;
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
    this.sum.connect(wow);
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
    this.reverbIn = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = this.impulse(2.0, 1.7);
    const rvHP = this.filter("highpass", 220, 0.7);
    const rvLP = this.filter("lowpass", 4800, 0.7);
    const rvOut = ctx.createGain();
    rvOut.gain.value = 0.5;
    this.reverbIn.connect(conv);
    conv.connect(rvHP);
    rvHP.connect(rvLP);
    rvLP.connect(rvOut);
    rvOut.connect(this.sum);

    this.echoIn = ctx.createGain();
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
    this.echoIn.connect(eHP);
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
    eOut.connect(this.sum);
    this.echoDelays = [dL, dR];

    // rhodes bus: HP -> LP -> tremolo -> autopan -> sidechain -> level
    this.rhodesIn = ctx.createGain();
    const rHP = this.filter("highpass", 110, 0.7);
    const rLP = this.filter("lowpass", 2800, 0.6);
    const trem = ctx.createGain();
    trem.gain.value = 0.88;
    this.tremLfo = this.lfo(78 / 30, 0.1, trem.gain, "sine");
    const pan = ctx.createStereoPanner();
    this.panLfo = this.lfo(0.17, 0.22, pan.pan, "sine");
    this.rhodesSC = ctx.createGain();
    const rLevel = ctx.createGain();
    rLevel.gain.value = 1.7;
    this.rhodesIn.connect(rHP);
    rHP.connect(rLP);
    rLP.connect(trem);
    trem.connect(pan);
    pan.connect(this.rhodesSC);
    this.rhodesSC.connect(rLevel);
    rLevel.connect(this.sum);
    const rSend = ctx.createGain();
    rSend.gain.value = 0.2;
    rLevel.connect(rSend);
    rSend.connect(this.reverbIn);

    // bass bus
    this.bassIn = ctx.createGain();
    const bLP = this.filter("lowpass", 900, 0.6);
    const bHP = this.filter("highpass", 32, 0.7);
    this.bassSC = ctx.createGain();
    const bLevel = ctx.createGain();
    bLevel.gain.value = 0.5;
    this.bassIn.connect(bLP);
    bLP.connect(bHP);
    bHP.connect(this.bassSC);
    this.bassSC.connect(bLevel);
    bLevel.connect(this.sum);

    // drums
    this.drumIn = ctx.createGain();
    const dLP = this.filter("lowpass", 8800, 0.4);
    const dShelf = ctx.createBiquadFilter();
    dShelf.type = "lowshelf";
    dShelf.frequency.value = 90;
    dShelf.gain.value = 2;
    const dLevel = ctx.createGain();
    dLevel.gain.value = 0.72;
    this.drumIn.connect(dLP);
    dLP.connect(dShelf);
    dShelf.connect(dLevel);
    dLevel.connect(this.sum);
    const sHP = this.filter("highpass", 700, 0.7);
    const sBP = this.filter("bandpass", 2000, 0.6);
    sHP.connect(sBP);
    sBP.connect(this.drumIn);
    const sSend = ctx.createGain();
    sSend.gain.value = 0.14;
    sBP.connect(sSend);
    sSend.connect(this.reverbIn);
    this.snareBus = sHP;
    const hHP = this.filter("highpass", 6500, 0.5);
    const hLP = this.filter("lowpass", 10000, 0.5);
    const hPan = ctx.createStereoPanner();
    hPan.pan.value = 0.15;
    const hLevel = ctx.createGain();
    hLevel.gain.value = 1.6;
    hHP.connect(hLP);
    hLP.connect(hPan);
    hPan.connect(hLevel);
    hLevel.connect(this.drumIn);
    this.hatBus = hHP;
    const rimBP = this.filter("bandpass", 2600, 2.2);
    rimBP.connect(this.drumIn);
    const rimSend = ctx.createGain();
    rimSend.gain.value = 0.22;
    rimBP.connect(rimSend);
    rimSend.connect(this.reverbIn);
    this.rimBus = rimBP;

    // cartridge lead: muted pulse -> LP -> level, sends to echo + reverb
    this.leadIn = ctx.createGain();
    const lLP = this.filter("lowpass", 1700, 0.8);
    const lLevel = ctx.createGain();
    lLevel.gain.value = 0.3;
    this.leadIn.connect(lLP);
    lLP.connect(lLevel);
    lLevel.connect(this.sum);
    const lEcho = ctx.createGain();
    lEcho.gain.value = 0.3;
    lLevel.connect(lEcho);
    lEcho.connect(this.echoIn);
    const lRev = ctx.createGain();
    lRev.gain.value = 0.25;
    lLevel.connect(lRev);
    lRev.connect(this.reverbIn);

    // vinyl crackle loop (post-wow so it doesn't warble)
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.crackleBuffer(4);
    crackle.loop = true;
    const cHP = this.filter("highpass", 900, 0.5);
    const cLevel = ctx.createGain();
    cLevel.gain.value = 0.11;
    crackle.connect(cHP);
    cHP.connect(cLevel);
    cLevel.connect(post);
    crackle.start();

    this.order = [];
  }

  private echoDelays: DelayNode[] = [];
  private tremLfo: OscillatorNode | null = null;
  private panLfo: OscillatorNode | null = null;

  private filter(type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private lfo(rate: number, depth: number, target: AudioParam, type: OscillatorType): OscillatorNode {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g);
    g.connect(target);
    o.start();
    return o;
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
      const idx = [0, 1, 2];
      if (this.songIndex >= 0) {
        // shuffle, avoiding an immediate repeat
        for (let i = idx.length - 1; i > 0; i--) {
          const j = Math.floor(this.rand() * (i + 1));
          [idx[i], idx[j]] = [idx[j], idx[i]];
        }
        if (idx[0] === this.songIndex) idx.push(idx.shift()!);
      }
      this.order = idx;
    }
    const first = this.songIndex < 0;
    this.songIndex = this.order.shift()!;
    this.song = SONGS[this.songIndex];
    this.transpose = first ? 0 : Math.floor(this.rand() * 5) - 2;
    this.bpm = this.song.bpm + (first ? 0 : Math.floor(this.rand() * 5) - 2);
    this.swing = 0.56 + this.rand() * 0.04;
    const ctx = this.ctx!;
    const beat = 60 / this.bpm;
    if (this.tremLfo) this.tremLfo.frequency.setValueAtTime(this.bpm / 30, Math.max(ctx.currentTime, this.barTime));
    for (const d of this.echoDelays) d.delayTime.setValueAtTime(beat * 0.75, Math.max(ctx.currentTime, this.barTime));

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
    this.needleDrop(Math.max(ctx.currentTime, this.barTime));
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
    const drums = sec === "A" || sec === "A2" || sec === "A3" || sec === "B";
    const intro = sec === "intro";
    const lastOfOutro = sec === "outro" && bar.index >= bar.length - 2;

    // ---- keys
    if (sec === "outro" && bar.index === bar.length - 1) {
      // held final chord continues from the previous bar
    } else if (lastOfOutro) {
      this.chord(bar.chords[0].v, at(0), at(0) + s16 * 30, 0.7, true);
    } else {
      this.comp(bar, at, s16);
    }

    // ---- bass
    if (!intro && !(sec === "outro" && bar.index > 1)) this.bassBar(bar, at, s16);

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
    if (sec === "intro" || sec === "outro") options = [["P4", 1]];
    else if (sec === "A") options = [["P1", 0.45], ["P2", 0.4], ["P3", 0.15]];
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
        v.forEach((n, i) => this.rhodes(n, at(i * 2), end(0, 15), [0.55, 0.5, 0.55, 0.62, 0.6][i] ?? 0.55));
        break;
      case "P5":
        this.chord(v, at(2), end(2, 5), 0.6);
        this.chord(v, at(9), end(9, 6), 0.66);
        break;
    }
    // top-note echo throw at the end of 4-bar phrases
    if ((bar.index === 3 || bar.index === 7) && this.rand() < 0.5) {
      this.rhodes(v[v.length - 1], at(14), end(14, 2), 0.4, true);
    }
  }

  private chord(v: number[], t: number, tOff: number, vel: number, roll = false): void {
    const strum = roll ? 0.04 + this.rand() * 0.015 : 0.01 + this.rand() * 0.012;
    v.forEach((n, i) => {
      const pos = i === 0 ? 0.95 : i === v.length - 1 ? 1.06 : 0.88;
      this.rhodes(n, t + i * strum, tOff, Math.min(1, vel * pos * (0.94 + this.rand() * 0.12)));
    });
  }

  private rhodes(note: number, t: number, tOff: number, vel: number, throwEcho = false): void {
    const ctx = this.ctx!;
    const n = note + this.transpose;
    const f = mtof(n);
    const k = Math.max(0.55, Math.min(1.25, 1.25 - (n - 48) / 40));
    const det = (this.rand() - 0.5) * 8;
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    mod.detune.value = det;
    const modGain = ctx.createGain();
    const i0 = Math.min(1.6, (0.5 + 0.7 * vel) * k);
    modGain.gain.setValueAtTime(f * i0, t);
    modGain.gain.setTargetAtTime(f * 0.12 * k, t + 0.004, 0.25);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    car.detune.value = det;
    mod.connect(modGain);
    modGain.connect(car.frequency);
    const amp = ctx.createGain();
    const peak = 0.08 * Math.pow(vel, 1.4);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + 0.003);
    amp.gain.setTargetAtTime(0.6 * peak, t + 0.003, 0.12);
    if (tOff > t + 0.35) amp.gain.setTargetAtTime(0.0001, t + 0.35, 2.4 * Math.pow(2, -(n - 48) / 24));
    amp.gain.setTargetAtTime(0.0001, Math.max(tOff, t + 0.05), 0.09);
    car.connect(amp);
    let tine: OscillatorNode | null = null;
    const tf = n > 70 ? f * 2 : f * 4;
    if (tf < 6000) {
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
    amp.connect(this.rhodesIn);
    let send: GainNode | null = null;
    if (throwEcho) {
      send = ctx.createGain();
      send.gain.value = 0.35;
      amp.connect(send);
      send.connect(this.echoIn);
    }
    const stopAt = Math.max(tOff, t + 0.05) + 0.6;
    mod.start(t);
    car.start(t);
    mod.stop(stopAt);
    car.stop(stopAt);
    car.onended = () => {
      amp.disconnect();
      modGain.disconnect();
      send?.disconnect();
      tine?.disconnect();
    };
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
    amp.connect(this.bassIn);
    const stopAt = Math.max(tOff, t + 0.05) + 0.3;
    o1.start(t);
    o2.start(t);
    o1.stop(stopAt);
    o2.stop(stopAt);
    o1.onended = () => amp.disconnect();
    this.lastBass = { osc: [o1, o2], amp };
  }

  private drumBar(bar: PlannedBar, at: (s: number) => number): void {
    const half = bar.section === "B";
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
    g.connect(this.drumIn);
    o.start(t);
    o.stop(t + 0.6);
    o.onended = () => g.disconnect();
    this.tone("triangle", 220, 90, 0.08, t, 0.1 * vv, 0.04, 0.25, this.drumIn);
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
    this.tone("triangle", 190, 165, 0.04, t, 0.14 * vv, 0.045, 0.3, this.drumIn);
    this.noiseVoice(t, this.snareBus, 0.32 * vv, 0.002, ghost || v < 0.35 ? 0.04 : 0.065, 0.45);
  }

  private rim(t: number, v: number): void {
    this.tone("triangle", 560, 560, 0, t, 0.2 * v, 0.012, 0.1, this.rimBus);
    this.noiseVoice(t, this.rimBus, 0.16 * v, 0.001, 0.009, 0.08);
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
    g.connect(this.hatBus);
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
    g.connect(this.leadIn);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.4);
    vib.stop(t + dur + 0.4);
    o.onended = () => {
      g.disconnect();
      vg.disconnect();
    };
  }

  /** Needle drop + a little coin "glint" arpeggio at the start of each song. */
  private needleDrop(t: number): void {
    this.noiseVoice(t, this.sum, 0.05, 0.002, 0.03, 0.12);
    this.tone("sine", 70, 45, 0.15, t, 0.06, 0.08, 0.3, this.sum);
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
      g.connect(this.echoIn);
      g.connect(this.sum);
      o.start(at);
      o.stop(at + 0.8);
      o.onended = () => g.disconnect();
    });
  }
}
