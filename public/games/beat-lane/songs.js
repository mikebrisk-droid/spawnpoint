/*
 * Beat Lane — procedural songs. Each song is a chord progression, per-section
 * drum/bass/lead rhythm templates and a seeded melody generator. build()
 * returns the audio event list and the charts derived from the very same
 * events, so every note lands exactly on a sound.
 *
 * Times are in seconds from the first downbeat (bar 0).
 */
(function (root) {
  "use strict";

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var SONGS = [
    {
      id: "neon-drive",
      title: "NEON DRIVE",
      style: "SYNTHWAVE",
      bpm: 104,
      seed: 11,
      root: 45, // A2
      penta: [0, 3, 5, 7, 10],
      // Chords as semitone offsets of the root: Am F C G.
      prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
      structure: [["intro", 4], ["verse", 8], ["build", 4], ["drop", 8], ["break", 4], ["drop2", 8], ["outro", 4]],
      drums: {
        intro: { k: "x.......x.......", s: "................", h: "..x...x...x...x." },
        verse: { k: "x.......x.......", s: "....x.......x...", h: "x.x.x.x.x.x.x.x." },
        build: { k: "x...x...x...x...", s: "....x.......x...", h: "x.x.x.x.x.x.x.x.", roll: 1 },
        drop: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x.", o: 1 },
        drop2: { k: "x...x...x...x...", s: "....x.......x...", h: "x.xxx.xxx.xxx.xx", o: 1 },
        break: { k: "x...............", s: "................", h: "................" },
        outro: { k: "x.......x.......", s: "....x.......x...", h: "x.x.x.x.x.x.x.x." },
      },
      bass: {
        intro: "x...............", verse: "x.x.x.x.x.x.x.x.", build: "x.x.x.x.x.x.x.x.", drop: "x.x.x.x.x.x.x.x.",
        drop2: "x.x.x.x.x.x.x.x.", break: "x...............", outro: "x.......x.......",
      },
      octavePulse: true,
      lead: { verse: "x..x..x.x...x...", drop: "x.x..xx.x.x..x.x", drop2: "x.x..xx.x.x.xxx.", break: "x.......x......." },
      leadTone: "saw",
      pad: true,
    },
    {
      id: "pulse-runner",
      title: "PULSE RUNNER",
      style: "ELECTRO HOUSE",
      bpm: 122,
      seed: 29,
      root: 48, // C3
      penta: [0, 3, 5, 7, 10],
      // Cm Ab Eb Bb.
      prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
      structure: [["intro", 4], ["verse", 8], ["build", 4], ["drop", 8], ["break", 4], ["drop2", 8], ["outro", 4]],
      drums: {
        intro: { k: "x...x...x...x...", s: "................", h: "..x...x...x...x." },
        verse: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x.", c: 1 },
        build: { k: "x...x...x...x...", s: "....x...x...x...", h: "xxxxxxxxxxxxxxxx", roll: 1 },
        drop: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x.", o: 1, c: 1 },
        drop2: { k: "x...x...x...x..x", s: "....x.......x...", h: "..x...x...x...x.", o: 1, c: 1 },
        break: { k: "................", s: "................", h: "..x...x...x...x." },
        outro: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x." },
      },
      bass: {
        intro: "................", verse: "..x...x...x...x.", build: "x.x.x.x.x.x.x.x.", drop: "..x.x.x...x.x.x.",
        drop2: "..x.x.x...x.x.x.", break: "................", outro: "..x...x...x...x.",
      },
      lead: { verse: "x.x...x.x.x...x.", drop: "x.xx.x.xx.x.x.x.", drop2: "x.xx.xxxx.x.xx.x", break: "x...x...x...x..." },
      leadTone: "square",
      pad: true,
    },
    {
      id: "starfall",
      title: "STARFALL",
      style: "TRANCE",
      bpm: 136,
      seed: 7,
      root: 40, // E2
      penta: [0, 3, 5, 7, 10],
      // Em C G D.
      prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
      structure: [["intro", 4], ["verse", 8], ["build", 4], ["drop", 8], ["break", 4], ["drop2", 8], ["outro", 4]],
      drums: {
        intro: { k: "x...x...x...x...", s: "................", h: "..x...x...x...x." },
        verse: { k: "x...x...x...x...", s: "....x.......x...", h: "x.x.x.x.x.x.x.x." },
        build: { k: "x...x...x...x...", s: "x.x.x.x.x.x.x.x.", h: "..x...x...x...x.", roll: 1 },
        drop: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x.", o: 1 },
        drop2: { k: "x...x...x...x...", s: "....x.......x..x", h: "xxx.xxx.xxx.xxx.", o: 1 },
        break: { k: "................", s: "................", h: "x.......x......." },
        outro: { k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x." },
      },
      bass: {
        intro: "x.......x.......", verse: ".xx.xx.x.xx.xx.x", build: "x.x.x.x.x.x.x.x.", drop: ".xx.xx.x.xx.xx.x",
        drop2: ".xx.xx.x.xx.xx.x", break: "x...............", outro: "x...x...x...x...",
      },
      lead: { verse: "x..x..x...x.x...", drop: "x.x.xx.x.xx.x.x.", drop2: "xx.x.xx.xx.x.xxx", break: "x..x..x........." },
      leadTone: "saw",
      pad: true,
    },
  ];

  var DIFFS = ["EASY", "NORMAL", "HARD"];

  function nearest(list, target) {
    var best = list[0];
    for (var i = 1; i < list.length; i++) if (Math.abs(list[i] - target) < Math.abs(best - target)) best = list[i];
    return best;
  }

  // A 4-bar phrase over the progression: chord tones on strong steps,
  // pentatonic neighbours elsewhere. Deterministic per song + section.
  function makePhrase(def, rhythm, r, high) {
    var lo = def.root + 24 + (high ? 3 : 0);
    var hi = lo + 17;
    var scale = [];
    for (var m = lo - 12; m <= hi + 12; m++) {
      var pc = (((m - def.root) % 12) + 12) % 12;
      if (def.penta.indexOf(pc) >= 0 && m >= lo && m <= hi) scale.push(m);
    }
    var notes = [];
    var prev = lo + 7;
    for (var s = 0; s < 64; s++) {
      if (rhythm[s % 16] !== "x") continue;
      var chord = def.prog[Math.floor(s / 16) % def.prog.length];
      var cands;
      if (s % 4 === 0) {
        cands = [];
        for (var o = -12; o <= 24; o += 12) {
          for (var c = 0; c < chord.length; c++) {
            var mm = def.root + 24 + chord[c] + o;
            if (mm >= lo && mm <= hi) cands.push(mm);
          }
        }
      } else {
        cands = scale.filter(function (x) { return Math.abs(x - prev) <= 5 && x !== prev; });
      }
      if (!cands.length) cands = scale;
      var pick;
      if (r() < 0.55) pick = nearest(cands, prev + (r() < 0.5 ? -2 : 2));
      else pick = cands[Math.floor(r() * cands.length)];
      notes.push({ step: s, midi: pick });
      prev = pick;
    }
    // Resolve the last note to the root for a satisfying cadence.
    if (notes.length) notes[notes.length - 1].midi = nearest([def.root + 24, def.root + 36], notes[notes.length - 1].midi);
    for (var i = 0; i < notes.length; i++) notes[i].len = Math.min(4, (i + 1 < notes.length ? notes[i + 1].step : 64) - notes[i].step);
    return notes;
  }

  function build(def) {
    var r = rng(def.seed);
    var spb = 60 / def.bpm;
    var s16 = spb / 4;
    var events = [];
    var lead = [];
    var drums = [];
    var phrases = {};
    var bar = 0;
    var sections = [];
    def.structure.forEach(function (sec) {
      var kind = sec[0];
      var nb = sec[1];
      sections.push({ kind: kind, bar: bar, bars: nb, t: bar * 16 * s16 });
      var dp = def.drums[kind];
      var rh = def.lead[kind];
      if (rh && !phrases[kind]) phrases[kind] = makePhrase(def, rh, r, kind === "drop2" || kind === "drop");
      for (var b = 0; b < nb; b++, bar++) {
        var chord = def.prog[bar % def.prog.length];
        var base = bar * 16;
        var lastBarOfSection = b === nb - 1;
        for (var s = 0; s < 16; s++) {
          var t = (base + s) * s16;
          var step = base + s;
          if (dp.k[s] === "x") {
            events.push({ t: t, kind: "kick", vel: 1 });
            drums.push({ t: t, kind: "k", step: step });
          }
          var snareHit = dp.s[s] === "x";
          if (dp.roll && lastBarOfSection && s >= 8) snareHit = s % (s >= 12 ? 1 : 2) === 0;
          if (snareHit) {
            events.push({ t: t, kind: dp.c ? "clap" : "snare", vel: dp.roll && lastBarOfSection ? 0.5 + s / 32 : 1 });
            drums.push({ t: t, kind: "s", step: step });
          }
          if (dp.h[s] === "x") {
            events.push({ t: t, kind: dp.o && s % 4 === 2 ? "ohat" : "hat", vel: s % 4 === 0 ? 1 : 0.7 });
            drums.push({ t: t, kind: "h", step: step });
          }
          var bp = def.bass[kind];
          if (bp && bp[s] === "x") {
            var oct = def.octavePulse && s % 4 === 2 ? 12 : 0;
            events.push({ t: t, kind: "bass", midi: def.root + chord[0] + oct, dur: s16 * (def.octavePulse ? 1.8 : 1.6) });
          }
        }
        if (b === 0 && (kind === "drop" || kind === "drop2")) events.push({ t: base * s16, kind: "crash" });
        if (def.pad && kind !== "intro") events.push({ t: base * s16, kind: "pad", chord: chord, dur: spb * 4 });
        // Lead: the 4-bar phrase repeats across the section.
        var ph = phrases[kind];
        if (ph) {
          var off = (b % 4) * 16;
          for (var i = 0; i < ph.length; i++) {
            var n = ph[i];
            if (n.step < off || n.step >= off + 16) continue;
            var st = base + (n.step - off);
            var tt = st * s16;
            events.push({ t: tt, kind: "lead", midi: n.midi, dur: n.len * s16 * 0.9, tone: def.leadTone });
            lead.push({ t: tt, midi: n.midi, step: st, kind: kind, phraseStep: n.step });
          }
        }
      }
    });
    events.sort(function (a, b) { return a.t - b.t; });
    var length = bar * 16 * s16;
    var beats = [];
    for (var k = 0; k <= bar * 4; k++) beats.push({ t: k * spb, bar: k % 4 === 0 });
    return {
      def: def,
      events: events,
      length: length,
      spb: spb,
      beats: beats,
      sections: sections,
      charts: [chart(def, lead, drums, 0, spb), chart(def, lead, drums, 1, spb), chart(def, lead, drums, 2, spb)],
    };
  }

  // Charts: lead notes map to lanes by pitch inside their phrase; sections
  // without a lead are charted from the drums.
  function chart(def, lead, drums, diff, spb) {
    var notes = [];
    var minGap = [0.34, 0.17, 0.105][diff];
    var laneGap = [0.34, 0.22, 0.14][diff];
    var hasLead = {};
    lead.forEach(function (n) { hasLead[Math.floor(n.step / 16)] = true; });
    // Lead.
    var groups = {};
    lead.forEach(function (n) {
      var key = n.kind;
      (groups[key] = groups[key] || []).push(n.midi);
    });
    var range = {};
    Object.keys(groups).forEach(function (k) {
      var arr = groups[k];
      range[k] = [Math.min.apply(null, arr), Math.max.apply(null, arr)];
    });
    lead.forEach(function (n) {
      var s = n.step % 16;
      if (diff === 0 && s % 4 !== 0) return;
      if (diff === 1 && s % 2 !== 0) return;
      var rg = range[n.kind];
      var lane = rg[1] > rg[0] ? Math.min(3, Math.floor(((n.midi - rg[0]) / (rg[1] - rg[0] + 0.001)) * 4)) : 1;
      notes.push({ t: n.t, lane: lane, src: "lead" });
      if (diff === 2 && s === 0 && (n.kind === "drop" || n.kind === "drop2")) notes.push({ t: n.t, lane: lane >= 2 ? 0 : 3, src: "double" });
    });
    // Drums in bars without a lead.
    var flip = 0;
    drums.forEach(function (d) {
      var barN = Math.floor(d.step / 16);
      if (hasLead[barN]) return;
      var s = d.step % 16;
      if (d.kind === "k") {
        if (diff === 0 && s % 8 !== 0) return;
        notes.push({ t: d.t, lane: diff === 0 ? 1 + (flip++ % 2) : (flip++ % 2 ? 0 : 3), src: "kick" });
      } else if (d.kind === "s") {
        if (diff === 0) return;
        if (diff === 1 && s % 4 !== 0) return;
        notes.push({ t: d.t, lane: diff === 2 && s % 4 !== 0 ? (s % 2 ? 2 : 1) : (flip % 2 ? 1 : 2), src: "snare" });
      } else if (d.kind === "h" && diff === 2 && s % 4 === 2) {
        notes.push({ t: d.t, lane: flip % 2 ? 2 : 1, src: "hat" });
      }
    });
    notes.sort(function (a, b) { return a.t - b.t || a.lane - b.lane; });
    // Thin out notes that are too dense for the difficulty.
    var out = [];
    var lastAny = -9;
    var lastLane = [-9, -9, -9, -9];
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var same = out.length && Math.abs(out[out.length - 1].t - n.t) < 0.001;
      if (same) {
        if (diff < 2 || out[out.length - 1].lane === n.lane) continue;
      } else if (n.t - lastAny < minGap) continue;
      if (n.t - lastLane[n.lane] < laneGap) continue;
      out.push({ t: n.t, lane: n.lane, hit: 0, judged: false, dbl: same });
      lastAny = n.t;
      lastLane[n.lane] = n.t;
    }
    return out;
  }

  root.BeatSongs = { SONGS: SONGS, DIFFS: DIFFS, build: build };
})(typeof window !== "undefined" ? window : globalThis);
