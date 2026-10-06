/*!
 * Spawnpoint Arcade runtime — shared by every game in /public/games.
 *
 *   <script src="../_shared/arcade.js"></script>
 *   <script>
 *     Arcade.run({ id, title, width, height, init, start, update, draw, ... })
 *   </script>
 *
 * The runtime owns the canvas, scaling, the fixed-step loop, input (keyboard,
 * gamepad, mouse, touch), sound, title / pause / game-over screens, best
 * scores and the postMessage protocol with the Spawnpoint room.
 * Full reference: docs/GAME_SPEC.md
 */
(function (global) {
  "use strict";

  // ===================================================================== font
  // 5×7 bitmap font. Lowercase renders as uppercase. "@" is a heart.
  var GLYPHS = {
    A: "01110 10001 10001 11111 10001 10001 10001",
    B: "11110 10001 10001 11110 10001 10001 11110",
    C: "01110 10001 10000 10000 10000 10001 01110",
    D: "11110 10001 10001 10001 10001 10001 11110",
    E: "11111 10000 10000 11110 10000 10000 11111",
    F: "11111 10000 10000 11110 10000 10000 10000",
    G: "01110 10001 10000 10111 10001 10001 01111",
    H: "10001 10001 10001 11111 10001 10001 10001",
    I: "01110 00100 00100 00100 00100 00100 01110",
    J: "00111 00010 00010 00010 00010 10010 01100",
    K: "10001 10010 10100 11000 10100 10010 10001",
    L: "10000 10000 10000 10000 10000 10000 11111",
    M: "10001 11011 10101 10101 10001 10001 10001",
    N: "10001 10001 11001 10101 10011 10001 10001",
    O: "01110 10001 10001 10001 10001 10001 01110",
    P: "11110 10001 10001 11110 10000 10000 10000",
    Q: "01110 10001 10001 10001 10101 10010 01101",
    R: "11110 10001 10001 11110 10100 10010 10001",
    S: "01111 10000 10000 01110 00001 00001 11110",
    T: "11111 00100 00100 00100 00100 00100 00100",
    U: "10001 10001 10001 10001 10001 10001 01110",
    V: "10001 10001 10001 10001 10001 01010 00100",
    W: "10001 10001 10001 10101 10101 10101 01010",
    X: "10001 10001 01010 00100 01010 10001 10001",
    Y: "10001 10001 10001 01010 00100 00100 00100",
    Z: "11111 00001 00010 00100 01000 10000 11111",
    "0": "01110 10001 10011 10101 11001 10001 01110",
    "1": "00100 01100 00100 00100 00100 00100 01110",
    "2": "01110 10001 00001 00010 00100 01000 11111",
    "3": "11111 00010 00100 00010 00001 10001 01110",
    "4": "00010 00110 01010 10010 11111 00010 00010",
    "5": "11111 10000 11110 00001 00001 10001 01110",
    "6": "00110 01000 10000 11110 10001 10001 01110",
    "7": "11111 00001 00010 00100 01000 01000 01000",
    "8": "01110 10001 10001 01110 10001 10001 01110",
    "9": "01110 10001 10001 01111 00001 00010 01100",
    " ": "00000 00000 00000 00000 00000 00000 00000",
    ".": "00000 00000 00000 00000 00000 01100 01100",
    ",": "00000 00000 00000 00000 01100 00100 01000",
    ":": "00000 01100 01100 00000 01100 01100 00000",
    ";": "00000 01100 01100 00000 01100 00100 01000",
    "!": "00100 00100 00100 00100 00100 00000 00100",
    "?": "01110 10001 00001 00010 00100 00000 00100",
    "-": "00000 00000 00000 11111 00000 00000 00000",
    "+": "00000 00100 00100 11111 00100 00100 00000",
    "=": "00000 00000 11111 00000 11111 00000 00000",
    "/": "00001 00010 00010 00100 01000 01000 10000",
    "\\": "10000 01000 01000 00100 00010 00010 00001",
    "'": "00100 00100 01000 00000 00000 00000 00000",
    '"': "01010 01010 00000 00000 00000 00000 00000",
    "(": "00010 00100 01000 01000 01000 00100 00010",
    ")": "01000 00100 00010 00010 00010 00100 01000",
    "[": "01110 01000 01000 01000 01000 01000 01110",
    "]": "01110 00010 00010 00010 00010 00010 01110",
    "<": "00010 00100 01000 10000 01000 00100 00010",
    ">": "01000 00100 00010 00001 00010 00100 01000",
    "*": "00000 00100 10101 01110 10101 00100 00000",
    "#": "01010 01010 11111 01010 11111 01010 01010",
    "%": "11000 11001 00010 00100 01000 10011 00011",
    "&": "01100 10010 10100 01000 10101 10010 01101",
    _: "00000 00000 00000 00000 00000 00000 11111",
    "@": "00000 01010 11111 11111 01110 00100 00000",
    $: "00100 01111 10100 01110 00101 11110 00100",
    "|": "00100 00100 00100 00100 00100 00100 00100",
    "×": "00000 10001 01010 00100 01010 10001 00000",
    "↑": "00100 01110 10101 00100 00100 00100 00000",
    "↓": "00000 00100 00100 00100 10101 01110 00100",
    "←": "00000 00100 01000 11111 01000 00100 00000",
    "→": "00000 00100 00010 11111 00010 00100 00000",
    "•": "00000 00000 01110 01110 01110 00000 00000",
    "·": "00000 00000 00000 01100 01100 00000 00000",
    "°": "01100 10010 10010 01100 00000 00000 00000",
  };
  var FONT = {};
  Object.keys(GLYPHS).forEach(function (k) {
    var pts = [];
    GLYPHS[k].split(" ").forEach(function (row, y) {
      for (var x = 0; x < 5; x++) if (row[x] === "1") pts.push(x, y);
    });
    FONT[k] = pts;
  });
  var ADV = 6;
  var LINE = 9;

  function glyphFor(ch) {
    return FONT[ch] || FONT[ch.toUpperCase()] || FONT["?"];
  }
  function textWidth(str, scale) {
    scale = scale || 1;
    var lines = String(str).split("\n");
    var w = 0;
    for (var i = 0; i < lines.length; i++) w = Math.max(w, lines[i].length ? (lines[i].length * ADV - 1) * scale : 0);
    return w;
  }
  // Each glyph is rasterised once per color into a 5×7 image, then blitted.
  var glyphCache = {};
  var glyphCount = 0;
  function glyphImage(ch, color) {
    var key = color + "\u0000" + ch;
    var img = glyphCache[key];
    if (img) return img;
    if (glyphCount > 4000) {
      glyphCache = {};
      glyphCount = 0;
    }
    img = document.createElement("canvas");
    img.width = 5;
    img.height = 7;
    var gx = img.getContext("2d");
    gx.fillStyle = color;
    var pts = glyphFor(ch);
    for (var j = 0; j < pts.length; j += 2) gx.fillRect(pts[j], pts[j + 1], 1, 1);
    glyphCache[key] = img;
    glyphCount++;
    return img;
  }
  function paintGlyphs(ctx, line, x, y, scale, color) {
    var cached = typeof color === "string" && !ctx.imageSmoothingEnabled;
    if (!cached) ctx.fillStyle = color;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch !== " ") {
        if (cached) ctx.drawImage(glyphImage(ch, color), x, y, 5 * scale, 7 * scale);
        else {
          var pts = glyphFor(ch);
          for (var j = 0; j < pts.length; j += 2) ctx.fillRect(x + pts[j] * scale, y + pts[j + 1] * scale, scale, scale);
        }
      }
      x += ADV * scale;
    }
  }
  /**
   * Draw pixel text. Options: color, scale, align ("left"|"center"|"right"),
   * shadow (color), outline (color), alpha. y is the top of the text.
   */
  function drawText(ctx, str, x, y, o) {
    o = o || {};
    var scale = Math.max(1, Math.round(o.scale || 1));
    var lines = String(str).split("\n");
    var prevAlpha = ctx.globalAlpha;
    if (o.alpha != null) ctx.globalAlpha = prevAlpha * o.alpha;
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li];
      var w = line.length ? (line.length * ADV - 1) * scale : 0;
      var lx = Math.round(o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x);
      var ly = Math.round(y + li * LINE * scale);
      if (o.outline) {
        // Outline width: one font pixel by default, or o.outlineWidth logical px.
        var ow = Math.max(1, Math.round(o.outlineWidth || scale));
        paintGlyphs(ctx, line, lx - ow, ly, scale, o.outline);
        paintGlyphs(ctx, line, lx + ow, ly, scale, o.outline);
        paintGlyphs(ctx, line, lx, ly - ow, scale, o.outline);
        paintGlyphs(ctx, line, lx, ly + ow, scale, o.outline);
      }
      if (o.shadow) paintGlyphs(ctx, line, lx + scale, ly + scale, scale, o.shadow);
      paintGlyphs(ctx, line, lx, ly, scale, o.color || "#ffffff");
    }
    ctx.globalAlpha = prevAlpha;
  }

  // =================================================================== sprites
  var spriteCache = {};
  /** rows: array of strings; pal: { char: color }. "." or " " is transparent. */
  function makeSprite(rows, pal) {
    var key = rows.join("|") + JSON.stringify(pal);
    if (spriteCache[key]) return spriteCache[key];
    var h = rows.length;
    var w = 0;
    for (var i = 0; i < h; i++) w = Math.max(w, rows[i].length);
    var c = document.createElement("canvas");
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    var x = c.getContext("2d");
    for (var y = 0; y < h; y++) {
      for (var xx = 0; xx < rows[y].length; xx++) {
        var ch = rows[y][xx];
        if (ch === "." || ch === " " || !pal[ch]) continue;
        x.fillStyle = pal[ch];
        x.fillRect(xx, y, 1, 1);
      }
    }
    spriteCache[key] = c;
    return c;
  }
  function drawSprite(ctx, img, x, y, o) {
    o = o || {};
    var s = o.scale || 1;
    var w = img.width * s;
    var h = img.height * s;
    var ix = Math.round(x);
    var iy = Math.round(y);
    if (!o.flipX && !o.flipY && !o.rotate) {
      ctx.drawImage(img, ix, iy, w, h);
      return;
    }
    ctx.save();
    ctx.translate(ix + w / 2, iy + h / 2);
    if (o.rotate) ctx.rotate(o.rotate);
    ctx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // ===================================================================== sound
  var Sound = {
    ctx: null,
    master: null,
    muted: false,
    ensure: function () {
      try {
        if (!this.ctx) {
          var AC = global.AudioContext || global.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 0.22;
          this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") this.ctx.resume();
      } catch (e) {
        return null;
      }
      return this.ctx;
    },
    setMuted: function (m) {
      this.muted = m;
      if (this.master) this.master.gain.value = m ? 0 : 0.22;
    },
    /** tone({ freq, to, dur, type, vol, delay, attack }) */
    tone: function (o) {
      var ac = this.ctx;
      if (!ac || this.muted) return;
      o = o || {};
      var t = ac.currentTime + (o.delay || 0);
      var dur = o.dur || 0.1;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = o.type || "square";
      osc.frequency.setValueAtTime(o.freq || 440, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
      var vol = (o.vol == null ? 0.5 : o.vol) * 0.6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    },
    /** noise({ dur, vol, delay, filter, to }) — filtered white noise burst */
    noise: function (o) {
      var ac = this.ctx;
      if (!ac || this.muted) return;
      o = o || {};
      var t = ac.currentTime + (o.delay || 0);
      var dur = o.dur || 0.2;
      if (!this._noise) {
        var len = ac.sampleRate;
        var buf = ac.createBuffer(1, len, ac.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this._noise = buf;
      }
      var src = ac.createBufferSource();
      src.buffer = this._noise;
      var f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(o.filter || 2000, t);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t + dur);
      var g = ac.createGain();
      g.gain.setValueAtTime((o.vol == null ? 0.5 : o.vol) * 0.6, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.02);
    },
  };
  var SFX = {
    blip: function () { Sound.tone({ freq: 660, dur: 0.05, vol: 0.35 }); },
    select: function () { Sound.tone({ freq: 520, dur: 0.05, vol: 0.4 }); Sound.tone({ freq: 780, dur: 0.08, vol: 0.4, delay: 0.05 }); },
    coin: function () { Sound.tone({ freq: 988, dur: 0.06, vol: 0.4 }); Sound.tone({ freq: 1319, dur: 0.14, vol: 0.4, delay: 0.06 }); },
    jump: function () { Sound.tone({ freq: 280, to: 620, dur: 0.12, vol: 0.4 }); },
    shoot: function () { Sound.tone({ freq: 880, to: 260, dur: 0.08, vol: 0.25 }); },
    hit: function () { Sound.noise({ dur: 0.09, vol: 0.5, filter: 3000 }); Sound.tone({ freq: 220, to: 80, dur: 0.1, vol: 0.35 }); },
    explode: function () { Sound.noise({ dur: 0.45, vol: 0.7, filter: 1600, to: 120 }); },
    bounce: function () { Sound.tone({ freq: 330, dur: 0.04, vol: 0.35, type: "triangle" }); },
    tick: function () { Sound.tone({ freq: 1400, dur: 0.02, vol: 0.18 }); },
    power: function () { [523, 659, 784, 1047].forEach(function (f, i) { Sound.tone({ freq: f, dur: 0.08, vol: 0.35, delay: i * 0.06 }); }); },
    win: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { Sound.tone({ freq: f, dur: 0.14, vol: 0.4, delay: i * 0.09, type: "triangle" }); }); },
    lose: function () { Sound.tone({ freq: 440, to: 110, dur: 0.7, vol: 0.4, type: "triangle" }); },
    start: function () { Sound.tone({ freq: 392, dur: 0.08, vol: 0.4 }); Sound.tone({ freq: 784, dur: 0.16, vol: 0.4, delay: 0.08 }); },
    pause: function () { Sound.tone({ freq: 600, dur: 0.06, vol: 0.3 }); Sound.tone({ freq: 400, dur: 0.08, vol: 0.3, delay: 0.06 }); },
  };

  // ===================================================================== input
  var BUTTONS = ["up", "down", "left", "right", "a", "b", "c", "start"];
  var KEYS_ALL = {
    ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    Space: "a", KeyZ: "a", KeyJ: "a",
    KeyX: "b", KeyK: "b", ShiftLeft: "b", ShiftRight: "b",
    KeyC: "c", KeyL: "c",
    Enter: "start", NumpadEnter: "start",
  };
  var KEYS_TYPING = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    Enter: "start", NumpadEnter: "start",
  };

  function run(cfg) {
    if (!cfg || !cfg.id) throw new Error("Arcade.run: config.id is required");
    var W = cfg.width || 320;
    var H = cfg.height || 180;
    var PR = Math.max(1, Math.round(cfg.pixelRatio || 1));
    var STEP = 1 / 60;
    var inFrame = global.parent && global.parent !== global;
    var accent = cfg.accent || "#ffd23f";
    var store = safeStorage();

    // ---------------------------------------------------------------- DOM
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    document.title = cfg.title ? cfg.title + " — Spawnpoint" : "Spawnpoint";

    var stage = document.createElement("div");
    stage.className = "sp-stage";
    stage.style.background = cfg.bg || "#000";
    var ambient = document.createElement("canvas");
    ambient.className = "sp-ambient";
    ambient.width = 32;
    ambient.height = Math.max(1, Math.round((32 * H) / W));
    var actx = ambient.getContext("2d");
    var canvas = document.createElement("canvas");
    canvas.className = "sp-canvas" + (cfg.smooth ? " sp-smooth" : "");
    canvas.width = W * PR;
    canvas.height = H * PR;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", (cfg.title || cfg.id) + " game screen");
    canvas.tabIndex = 0;
    stage.appendChild(ambient);
    stage.appendChild(canvas);
    document.body.appendChild(stage);
    var ctx = canvas.getContext("2d");

    var isTouch =
      ("ontouchstart" in global || (global.navigator && navigator.maxTouchPoints > 0)) &&
      global.matchMedia && global.matchMedia("(pointer: coarse)").matches;

    // ------------------------------------------------------------ state
    var state = "title";
    var stateT = 0;
    var overInfo = { message: "GAME OVER", newBest: false, win: false };
    var particles = [];
    var shakeT = 0;
    var shakeAmt = 0;
    var flashT = 0;
    var flashDur = 0;
    var flashColor = "#fff";
    var flashAlpha = 0.6;
    var toastText = "";
    var toastT = 0;
    var padConnected = false;
    var ready = false;

    // ------------------------------------------------------------ input
    var keymap = Object.assign({}, cfg.typing ? KEYS_TYPING : KEYS_ALL, cfg.keys || {});
    var sources = {};
    BUTTONS.forEach(function (b) { sources[b] = {}; });
    var pendingPress = {};
    var pendingRelease = {};
    var pressedNow = {};
    var releasedNow = {};
    var pulses = [];
    var axis = { x: 0, y: 0, analog: false };

    function srcCount(b) {
      var n = 0;
      for (var k in sources[b]) if (sources[b][k]) n++;
      return n;
    }
    function setSource(btn, id, on) {
      if (!sources[btn]) return;
      var was = srcCount(btn) > 0;
      if (on) sources[btn][id] = true;
      else delete sources[btn][id];
      var is = srcCount(btn) > 0;
      if (!was && is) pendingPress[btn] = true;
      if (was && !is) pendingRelease[btn] = true;
    }
    function pulse(btn) {
      pendingPress[btn] = true;
      pulses.push(btn);
    }
    function held(btn) {
      return srcCount(btn) > 0;
    }

    var pointer = {
      x: W / 2, y: H / 2, down: false, inside: false, type: "mouse",
      pressed: false, released: false, tap: false, alt: false, moved: false,
      _p: false, _r: false, _tap: false, _alt: false, _moved: false,
    };

    var input = {
      held: held,
      pressed: function (b) { return !!pressedNow[b]; },
      released: function (b) { return !!releasedNow[b]; },
      get up() { return held("up"); },
      get down() { return held("down"); },
      get left() { return held("left"); },
      get right() { return held("right"); },
      get a() { return held("a"); },
      get b() { return held("b"); },
      get c() { return held("c"); },
      /** Combined horizontal axis −1..1 (analog stick or digital). */
      get x() { return axis.analog ? axis.x : (held("right") ? 1 : 0) - (held("left") ? 1 : 0); },
      get y() { return axis.analog ? axis.y : (held("down") ? 1 : 0) - (held("up") ? 1 : 0); },
      get any() { for (var k in pressedNow) if (pressedNow[k]) return true; return pointer.pressed; },
      keys: {},
    };

    function consumeInput() {
      pressedNow = pendingPress;
      releasedNow = pendingRelease;
      pendingPress = {};
      pendingRelease = {};
      for (var i = 0; i < pulses.length; i++) pendingRelease[pulses[i]] = true;
      pulses = [];
      pointer.pressed = pointer._p;
      pointer.released = pointer._r;
      pointer.tap = pointer._tap;
      pointer.alt = pointer._alt;
      pointer.moved = pointer._moved;
      pointer._p = pointer._r = pointer._tap = pointer._alt = pointer._moved = false;
    }

    global.addEventListener("keydown", function (e) {
      Sound.ensure();
      if (e.code === "Escape") {
        e.preventDefault();
        exit();
        return;
      }
      if (e.code === "KeyM" && !cfg.typing) {
        toggleMute();
        return;
      }
      if ((e.code === "KeyP" && !cfg.typing) || (cfg.typing && e.code === "Pause")) {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
      if (cfg.typing && isTouch && (e.key === "Unidentified" || e.target && e.target.className === "sp-typing")) {
        if (e.key === "Enter" && (state === "title" || (state === "over" && stateT > 0.8))) begin();
        return;
      }
      input.keys[e.code] = true;
      var btn = keymap[e.code];
      if (btn) {
        e.preventDefault();
        if (!e.repeat) setSource(btn, "k:" + e.code, true);
      }
      if (state === "pause" && !e.repeat && (btn === "start" || btn === "a")) {
        resume();
        return;
      }
      if (cfg.onKey && state === "play") cfg.onKey(g, { key: e.key, code: e.code, repeat: !!e.repeat });
      if (e.code === "Backspace" || e.code === "Tab") e.preventDefault();
    });
    global.addEventListener("keyup", function (e) {
      input.keys[e.code] = false;
      var btn = keymap[e.code];
      if (btn) setSource(btn, "k:" + e.code, false);
    });
    global.addEventListener("blur", function () {
      releaseAll();
      if (state === "play" && cfg.autoPause !== false) pause();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        releaseAll();
        if (state === "play" && cfg.autoPause !== false) pause();
      }
    });
    function releaseAll() {
      BUTTONS.forEach(function (b) {
        for (var k in sources[b]) setSource(b, k, false);
      });
      input.keys = {};
    }

    // Pointer (mouse + touch on the canvas).
    function toLogical(e) {
      var r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / Math.max(1, r.width)) * W,
        y: ((e.clientY - r.top) / Math.max(1, r.height)) * H,
      };
    }
    var touchStart = null;
    var longPressTimer = 0;
    function onPointerDown(e) {
      Sound.ensure();
      var p = toLogical(e);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.inside = p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;
      pointer.type = e.pointerType || "mouse";
      if (e.button === 2) {
        pointer._alt = true;
        return;
      }
      // A press that starts / restarts the game is consumed by that action.
      var starting = state === "title" || (state === "over" && stateT > 0.8);
      pointer.down = true;
      pointer._p = !starting;
      touchStart = { x: e.clientX, y: e.clientY, t: now(), long: false, starting: starting };
      if (pointer.type !== "mouse") {
        clearTimeout(longPressTimer);
        longPressTimer = setTimeout(function () {
          if (touchStart && !touchStart.moved) {
            touchStart.long = true;
            pointer._alt = true;
          }
        }, 450);
      }
      if (canvas.setPointerCapture && e.pointerId != null) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      if (starting) begin();
      if (cfg.touch === "tap") setSource("a", "tap", true);
    }
    function onPointerMove(e) {
      var p = toLogical(e);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.inside = p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;
      pointer._moved = true;
      if (touchStart) {
        var dx = e.clientX - touchStart.x;
        var dy = e.clientY - touchStart.y;
        if (Math.abs(dx) + Math.abs(dy) > 10) touchStart.moved = true;
        if (cfg.touch === "swipe" && pointer.down && !touchStart.swiped && Math.max(Math.abs(dx), Math.abs(dy)) > 22) {
          touchStart.swiped = true;
          pulse(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        }
      }
    }
    function onPointerUp(e) {
      if (e.button === 2) return;
      clearTimeout(longPressTimer);
      if (pointer.down) {
        pointer.down = false;
        var consumed = !!(touchStart && touchStart.starting);
        if (!consumed) pointer._r = true;
        if (touchStart && !consumed && !touchStart.moved && !touchStart.long) {
          pointer._tap = true;
          if (cfg.touch === "swipe" && state === "play") pulse("a");
        }
      }
      if (cfg.touch === "tap") setSource("a", "tap", false);
      touchStart = null;
    }
    canvas.addEventListener("pointerdown", onPointerDown);
    global.addEventListener("pointermove", onPointerMove);
    global.addEventListener("pointerup", onPointerUp);
    global.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    // Tap-to-start also works on the letterbox around the canvas.
    stage.addEventListener("pointerdown", function (e) {
      if (e.target !== stage && e.target !== ambient) return;
      Sound.ensure();
      if (state === "title" || (state === "over" && stateT > 0.8)) begin();
      if (cfg.touch === "tap") setSource("a", "tap", true);
    });

    // On-screen controls for touch devices.
    var touchUI = null;
    if (isTouch) touchUI = buildTouchUI();
    function buildTouchUI() {
      var mode = cfg.touch || "dpad";
      var root = document.createElement("div");
      root.className = "sp-touch";
      var pauseBtn = document.createElement("button");
      pauseBtn.className = "sp-pausebtn";
      pauseBtn.setAttribute("aria-label", "Pause");
      pauseBtn.innerHTML = "<span></span><span></span>";
      pauseBtn.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        togglePause();
      });
      root.appendChild(pauseBtn);
      if (mode === "dpad") {
        var pad = document.createElement("div");
        pad.className = "sp-dpad";
        pad.innerHTML = '<i class="u"></i><i class="r"></i><i class="d"></i><i class="l"></i><b></b>';
        var active = null;
        var updatePad = function (e) {
          var r = pad.getBoundingClientRect();
          var dx = e.clientX - (r.left + r.width / 2);
          var dy = e.clientY - (r.top + r.height / 2);
          var len = Math.hypot(dx, dy);
          var dead = r.width * 0.14;
          var on = { up: false, down: false, left: false, right: false };
          if (len > dead) {
            var a = Math.atan2(dy, dx);
            var oct = Math.round(a / (Math.PI / 4));
            if (cfg.dpad4) oct = Math.round(a / (Math.PI / 2)) * 2;
            if (oct === 0) on.right = true;
            else if (oct === 1) on.right = on.down = true;
            else if (oct === 2) on.down = true;
            else if (oct === 3) on.down = on.left = true;
            else if (oct === 4 || oct === -4) on.left = true;
            else if (oct === -3) on.left = on.up = true;
            else if (oct === -2) on.up = true;
            else if (oct === -1) on.up = on.right = true;
          }
          axis.analog = len > dead;
          var mag = Math.min(1, len / (r.width * 0.42));
          axis.x = len > dead ? (dx / len) * mag : 0;
          axis.y = len > dead ? (dy / len) * mag : 0;
          for (var k in on) setSource(k, "dpad", on[k]);
          pad.dataset.dir = (on.up ? "u" : "") + (on.down ? "d" : "") + (on.left ? "l" : "") + (on.right ? "r" : "");
        };
        pad.addEventListener("pointerdown", function (e) {
          e.preventDefault();
          e.stopPropagation();
          Sound.ensure();
          active = e.pointerId;
          try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          updatePad(e);
        });
        pad.addEventListener("pointermove", function (e) {
          if (e.pointerId === active) updatePad(e);
        });
        var endPad = function (e) {
          if (e.pointerId !== active) return;
          active = null;
          axis.analog = false;
          axis.x = axis.y = 0;
          ["up", "down", "left", "right"].forEach(function (k) { setSource(k, "dpad", false); });
          pad.dataset.dir = "";
        };
        pad.addEventListener("pointerup", endPad);
        pad.addEventListener("pointercancel", endPad);
        root.appendChild(pad);
      }
      if (mode === "dpad" || mode === "buttons") {
        var btns = document.createElement("div");
        btns.className = "sp-btns";
        var btnsLeft = document.createElement("div");
        btnsLeft.className = "sp-btns sp-left";
        (cfg.touchButtons || [{ id: "a", label: "A" }]).forEach(function (b) {
          var el = document.createElement("button");
          el.className = "sp-btn";
          el.textContent = b.label || b.id.toUpperCase();
          el.addEventListener("pointerdown", function (e) {
            e.preventDefault();
            e.stopPropagation();
            Sound.ensure();
            setSource(b.id, "t:" + b.id, true);
            el.classList.add("on");
            if (state === "title" || (state === "over" && stateT > 0.8)) begin();
          });
          var up = function () {
            setSource(b.id, "t:" + b.id, false);
            el.classList.remove("on");
          };
          el.addEventListener("pointerup", up);
          el.addEventListener("pointercancel", up);
          el.addEventListener("pointerleave", up);
          (b.side === "left" ? btnsLeft : btns).appendChild(el);
        });
        root.appendChild(btns);
        if (btnsLeft.childNodes.length) root.appendChild(btnsLeft);
      }
      if (cfg.typing) {
        // Soft keyboard bridge: a focused, invisible input forwards characters.
        var field = document.createElement("input");
        field.className = "sp-typing";
        field.setAttribute("autocomplete", "off");
        field.setAttribute("autocorrect", "off");
        field.setAttribute("autocapitalize", "off");
        field.setAttribute("spellcheck", "false");
        field.setAttribute("aria-label", "Type here");
        field.addEventListener("input", function (e) {
          if (state === "title" || (state === "over" && stateT > 0.8)) begin();
          if (e.inputType === "deleteContentBackward") {
            if (cfg.onKey) cfg.onKey(g, { key: "Backspace", code: "Backspace", repeat: false });
          } else {
            var txt = e.data || field.value || "";
            for (var i = 0; i < txt.length; i++) {
              var ch = txt[i];
              if (cfg.onKey && state === "play") cfg.onKey(g, { key: ch, code: "Key" + ch.toUpperCase(), repeat: false });
            }
          }
          field.value = "";
        });
        canvas.addEventListener("pointerdown", function () {
          try { field.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
        });
        root.appendChild(field);
      }
      document.body.appendChild(root);
      return root;
    }

    // Gamepads. A=a, X=b, Y=c, Start=pause/start, B=back (pause → exit).
    var padPrev = {};
    function pollPads() {
      var pads = (global.navigator && navigator.getGamepads && navigator.getGamepads()) || [];
      var cur = {};
      var ax = 0;
      var ay = 0;
      var any = false;
      for (var i = 0; i < pads.length; i++) {
        var p = pads[i];
        if (!p || !p.connected) continue;
        any = true;
        var b = function (n) {
          var x = p.buttons[n];
          return !!x && (x.pressed || x.value > 0.5);
        };
        var a0 = p.axes[0] || 0;
        var a1 = p.axes[1] || 0;
        cur.a = cur.a || b(0);
        cur.b = cur.b || b(2) || b(4);
        cur.c = cur.c || b(3) || b(5);
        cur.back = cur.back || (cfg.padB === "b" ? b(8) : b(1));
        if (cfg.padB === "b") cur.b = cur.b || b(1);
        cur.start = cur.start || b(9);
        cur.up = cur.up || b(12) || a1 < -0.5;
        cur.down = cur.down || b(13) || a1 > 0.5;
        cur.left = cur.left || b(14) || a0 < -0.5;
        cur.right = cur.right || b(15) || a0 > 0.5;
        if (Math.abs(a0) > 0.18) ax = a0;
        if (Math.abs(a1) > 0.18) ay = a1;
      }
      if (any !== padConnected) padConnected = any;
      if (!any && !Object.keys(padPrev).length) return;
      ["up", "down", "left", "right", "a", "b", "c"].forEach(function (k) {
        if (!!cur[k] !== !!padPrev[k]) setSource(k, "pad", !!cur[k]);
      });
      if (ax || ay) {
        axis.analog = true;
        axis.x = ax;
        axis.y = ay;
      } else if (axis.analog && !touchUI) {
        axis.analog = false;
        axis.x = axis.y = 0;
      }
      if (cur.start && !padPrev.start) {
        Sound.ensure();
        if (state === "play") pause();
        else if (state === "pause") resume();
        else pulse("start");
      }
      if (cur.a && !padPrev.a && state === "pause") resume();
      if (cur.back && !padPrev.back) {
        if (state === "play") pause();
        else exit();
      }
      padPrev = cur;
    }

    // ------------------------------------------------------------ helpers
    function now() {
      return global.performance ? performance.now() : Date.now();
    }
    function post(type, data) {
      if (!inFrame) return;
      try {
        global.parent.postMessage(Object.assign({ source: "spawnpoint-game", type: type, id: cfg.id }, data || {}), "*");
      } catch (e) {
        /* ignore */
      }
    }
    function exit() {
      if (state === "play") pause();
      if (inFrame) post("exit");
      else global.location.href = "/";
    }
    function pause() {
      if (state !== "play") return;
      state = "pause";
      stateT = 0;
      SFX.pause();
      if (cfg.onPause) cfg.onPause(g);
    }
    function resume() {
      if (state !== "pause") return;
      state = "play";
      stateT = 0;
      releaseAll();
      if (cfg.onResume) cfg.onResume(g);
    }
    function togglePause() {
      if (state === "play") pause();
      else if (state === "pause") resume();
    }
    function toggleMute() {
      Sound.ensure();
      Sound.setMuted(!Sound.muted);
      store.set("spawnpoint:muted", Sound.muted ? "1" : "0");
      toast(Sound.muted ? "SOUND OFF" : "SOUND ON");
    }
    function toast(t) {
      toastText = String(t);
      toastT = 1.6;
    }
    function begin() {
      if (state === "play") return;
      state = "play";
      stateT = 0;
      g.score = 0;
      g.time = 0;
      particles.length = 0;
      pendingPress = {};
      SFX.start();
      if (cfg.start) cfg.start(g);
      post("state", { state: "play" });
    }

    // ------------------------------------------------------------ the game object
    var rnd = Math.random;
    var g = {
      id: cfg.id,
      W: W,
      H: H,
      canvas: canvas,
      ctx: ctx,
      input: input,
      pointer: pointer,
      score: 0,
      best: parseInt(store.get("spawnpoint:best:" + cfg.id) || "0", 10) || 0,
      time: 0,
      clock: 0,
      frame: 0,
      isTouch: !!isTouch,
      get state() { return state; },
      get stateTime() { return stateT; },
      get gamepad() { return padConnected; },
      accent: accent,

      addScore: function (n) { g.score += n; },
      gameOver: function (o) {
        if (state !== "play") return;
        o = o || {};
        state = "over";
        stateT = 0;
        overInfo.win = !!o.win;
        overInfo.message = o.message || (o.win ? "YOU WIN!" : "GAME OVER");
        overInfo.sub = o.sub || "";
        overInfo.newBest = g.score > g.best && g.score > 0;
        if (overInfo.newBest) {
          g.best = g.score;
          store.set("spawnpoint:best:" + cfg.id, String(g.best));
        }
        if (!o.silent) (o.win ? SFX.win : SFX.lose)();
        post("score", { score: g.score, best: g.best, win: !!o.win, level: typeof o.level === "number" ? o.level : undefined });
      },
      pause: pause,
      resume: resume,
      exit: exit,
      toast: toast,

      text: function (str, x, y, o) { drawText(ctx, str, x, y, o); },
      textWidth: textWidth,
      sprite: makeSprite,
      drawSprite: function (img, x, y, o) { drawSprite(ctx, img, x, y, o); },

      sfx: function (name) { if (SFX[name]) SFX[name](); },
      tone: function (o) { Sound.tone(o); },
      noise: function (o) { Sound.noise(o); },
      get audio() { Sound.ensure(); return Sound.ctx ? { ctx: Sound.ctx, out: Sound.master } : null; },

      burst: function (x, y, o) {
        o = o || {};
        var n = o.n || 12;
        var colors = o.colors || [o.color || "#ffffff"];
        for (var i = 0; i < n; i++) {
          var a = (o.angle || 0) + (o.spread == null ? Math.PI * 2 : o.spread) * (rnd() - (o.spread == null ? 0 : 0.5));
          var sp = (o.speed || 60) * (0.35 + rnd() * 0.65);
          particles.push({
            x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: (o.life || 0.6) * (0.6 + rnd() * 0.4), max: o.life || 0.6,
            size: o.size || 1, color: colors[(rnd() * colors.length) | 0],
            g: o.gravity || 0, drag: o.drag == null ? 0.9 : o.drag,
          });
        }
        if (particles.length > 1500) particles.splice(0, particles.length - 1500);
      },
      shake: function (amount, time) {
        shakeAmt = Math.max(shakeAmt, amount == null ? 3 : amount);
        shakeT = Math.max(shakeT, time == null ? 0.25 : time);
      },
      flash: function (color, time, alpha) {
        flashColor = color || "#ffffff";
        flashDur = flashT = time || 0.15;
        flashAlpha = alpha == null ? 0.6 : alpha;
      },

      rand: function (a, b) { return a == null ? rnd() : b == null ? rnd() * a : a + rnd() * (b - a); },
      randInt: function (a, b) { return Math.floor(a + rnd() * (b - a + 1)); },
      pick: function (arr) { return arr[(rnd() * arr.length) | 0]; },
      chance: function (p) { return rnd() < p; },
      clamp: function (v, a, b) { return v < a ? a : v > b ? b : v; },
      lerp: function (a, b, t) { return a + (b - a) * t; },
      approach: function (v, target, d) { return v < target ? Math.min(target, v + d) : Math.max(target, v - d); },
      dist: function (x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); },
      overlap: function (a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; },
      save: function (k, v) { store.set("spawnpoint:" + cfg.id + ":" + k, JSON.stringify(v)); },
      load: function (k, d) {
        var v = store.get("spawnpoint:" + cfg.id + ":" + k);
        if (v == null) return d;
        try { return JSON.parse(v); } catch (e) { return d; }
      },
    };

    Sound.setMuted(store.get("spawnpoint:muted") === "1");

    // ------------------------------------------------------------ host messages
    global.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || d.source !== "spawnpoint-host") return;
      if (d.type === "pause") pause();
      else if (d.type === "focus") {
        try { global.focus(); canvas.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      } else if (d.type === "mute") Sound.setMuted(!!d.muted);
    });
    global.addEventListener("gamepadconnected", function () {
      padConnected = true;
    });

    // ------------------------------------------------------------ layout
    function layout() {
      var vw = global.innerWidth || W;
      var vh = global.innerHeight || H;
      var s = Math.min(vw / W, vh / H);
      if (cfg.integerScale && s >= 1) s = Math.floor(s);
      var cw = Math.round(W * s);
      var ch = Math.round(H * s);
      canvas.style.width = cw + "px";
      canvas.style.height = ch + "px";
      canvas.style.left = Math.round((vw - cw) / 2) + "px";
      canvas.style.top = Math.round((vh - ch) / 2) + "px";
      stage.classList.toggle("sp-letterbox", vw - cw > 8 || vh - ch > 8);
    }
    global.addEventListener("resize", layout);
    layout();

    // ------------------------------------------------------------ loop
    function updateParticles(dt) {
      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        var drag = Math.pow(p.drag, dt * 10);
        p.vx *= drag;
        p.vy = p.vy * drag + p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    function drawParticles() {
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        ctx.globalAlpha = Math.max(0, Math.min(1, (p.life / p.max) * 1.5));
        ctx.fillStyle = p.color;
        var s = p.size;
        ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
      }
      ctx.globalAlpha = 1;
    }

    function tick(dt) {
      consumeInput();
      g.clock += dt;
      g.frame++;
      stateT += dt;
      if (state === "title") {
        if (pressedNow.start || pressedNow.a) begin();
        else if (cfg.attract) cfg.attract(g, dt);
      } else if (state === "play") {
        g.time += dt;
        cfg.update(g, dt);
      } else if (state === "over") {
        if (stateT > 0.8 && (pressedNow.start || pressedNow.a)) begin();
        else if (cfg.overUpdate) cfg.overUpdate(g, dt);
      }
      if (state !== "pause") updateParticles(dt);
      if (shakeT > 0) shakeT -= dt;
      else shakeAmt = 0;
      if (flashT > 0) flashT -= dt;
      if (toastT > 0) toastT -= dt;
    }

    function render() {
      ctx.setTransform(PR, 0, 0, PR, 0, 0);
      ctx.imageSmoothingEnabled = !!cfg.smooth;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      // Clear first so screen shake never reveals last frame's pixels at the edges.
      ctx.fillStyle = cfg.bg || "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      if (shakeT > 0 && shakeAmt > 0) {
        var k = Math.min(1, shakeT * 4) * shakeAmt;
        ctx.translate(Math.round((rnd() * 2 - 1) * k), Math.round((rnd() * 2 - 1) * k));
      }
      cfg.draw(g, ctx);
      drawParticles();
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (flashT > 0) {
        ctx.globalAlpha = (flashT / flashDur) * flashAlpha;
        ctx.fillStyle = flashColor;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
      drawOverlay();
    }

    function promptText(kind) {
      if (padConnected) return kind === "start" ? "PRESS A TO START" : "PRESS A TO PLAY AGAIN";
      if (isTouch) return kind === "start" ? "TAP TO START" : "TAP TO PLAY AGAIN";
      return kind === "start" ? "PRESS ENTER TO START" : "PRESS ENTER TO PLAY AGAIN";
    }

    function dim(a) {
      ctx.fillStyle = "rgba(4,4,8," + a + ")";
      ctx.fillRect(0, 0, W, H);
    }

    function drawOverlay() {
      var blink = Math.floor(g.clock * 2.2) % 2 === 0;
      if (state === "title" && !cfg.customTitle) {
        dim(0.5);
        var title = (cfg.title || cfg.id).toUpperCase();
        var sc = Math.max(1, Math.min(5, Math.floor((W * 0.86) / textWidth(title, 1))));
        var ty = Math.round(H * 0.3 - (7 * sc) / 2);
        drawText(ctx, title, W / 2, ty, { scale: sc, align: "center", color: "#ffffff", shadow: accent });
        if (cfg.tagline) drawText(ctx, cfg.tagline.toUpperCase(), W / 2, ty + 7 * sc + 8, { align: "center", color: "#c8cbd6" });
        if (blink) drawText(ctx, promptText("start"), W / 2, Math.round(H * 0.6), { align: "center", color: accent });
        if (g.best > 0) drawText(ctx, "BEST " + g.best, W / 2, Math.round(H * 0.6) + 13, { align: "center", color: "#8b90a0" });
        if (cfg.controls && cfg.controls.length) {
          var parts = cfg.controls.map(function (c) { return c[0] + " " + c[1]; });
          var lines = [];
          var cur = "";
          parts.forEach(function (p) {
            var next = cur ? cur + "   " + p : p;
            if (textWidth(next) > W - 16 && cur) {
              lines.push(cur);
              cur = p;
            } else cur = next;
          });
          if (cur) lines.push(cur);
          var y0 = H - 6 - lines.length * 10;
          lines.forEach(function (l, i) {
            drawText(ctx, l.toUpperCase(), W / 2, y0 + i * 10, { align: "center", color: "#9aa0b4" });
          });
        }
      } else if (state === "pause") {
        dim(0.62);
        drawText(ctx, "PAUSED", W / 2, Math.round(H * 0.36), { scale: 3, align: "center", color: "#ffffff", shadow: accent });
        var hint = padConnected ? "A RESUME   B EXIT" : isTouch ? "TAP II TO RESUME" : "ENTER RESUME   ESC EXIT";
        drawText(ctx, hint, W / 2, Math.round(H * 0.36) + 34, { align: "center", color: "#c8cbd6" });
      } else if (state === "over" && !cfg.customOver) {
        var a = Math.min(1, stateT / 0.4);
        dim(0.55 * a);
        var drop = Math.round((1 - Math.min(1, stateT / 0.35)) * -10);
        var msg = overInfo.message.toUpperCase();
        var ms = Math.max(1, Math.min(4, Math.floor((W * 0.8) / textWidth(msg, 1))));
        var my = Math.round(H * 0.28) + drop;
        drawText(ctx, msg, W / 2, my, { scale: ms, align: "center", color: overInfo.win ? "#ffe066" : "#ffffff", shadow: accent, alpha: a });
        var y = my + 7 * ms + 10;
        if (overInfo.sub) {
          drawText(ctx, overInfo.sub.toUpperCase(), W / 2, y, { align: "center", color: "#c8cbd6", alpha: a });
          y += 12;
        }
        if (!cfg.hideScore) {
          drawText(ctx, "SCORE " + g.score, W / 2, y, { scale: 2, align: "center", color: "#ffffff", alpha: a });
          y += 20;
          if (overInfo.newBest) {
            if (blink) drawText(ctx, "NEW BEST!", W / 2, y, { align: "center", color: "#ffe066" });
          } else drawText(ctx, "BEST " + g.best, W / 2, y, { align: "center", color: "#8b90a0", alpha: a });
          y += 14;
        }
        if (stateT > 0.8 && blink) drawText(ctx, promptText("again"), W / 2, Math.max(y + 6, Math.round(H * 0.78)), { align: "center", color: accent });
      }
      if (toastT > 0) {
        var tw = textWidth(toastText) + 10;
        ctx.globalAlpha = Math.min(1, toastT * 3);
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillRect(Math.round(W / 2 - tw / 2), H - 19, tw, 13);
        drawText(ctx, toastText, W / 2, H - 16, { align: "center", color: "#ffffff" });
        ctx.globalAlpha = 1;
      }
    }

    var last = 0;
    var acc = 0;
    var ambientTick = 0;
    function frame(ts) {
      global.requestAnimationFrame(frame);
      if (!last) last = ts;
      var dt = Math.min(0.1, Math.max(0, (ts - last) / 1000));
      last = ts;
      pollPads();
      acc += dt;
      var steps = 0;
      while (acc >= STEP && steps < 6) {
        tick(STEP);
        acc -= STEP;
        steps++;
      }
      if (steps === 6) acc = 0;
      render();
      if (++ambientTick % 6 === 0) {
        try {
          actx.drawImage(canvas, 0, 0, ambient.width, ambient.height);
        } catch (e) {
          /* ignore */
        }
      }
      if (!ready) {
        ready = true;
        post("ready", { title: cfg.title });
      }
    }

    if (cfg.init) cfg.init(g);
    global.requestAnimationFrame(frame);
    try { canvas.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    global.__arcade = g;
    return g;
  }

  function safeStorage() {
    var mem = {};
    var ls = null;
    try {
      ls = global.localStorage;
      ls.setItem("spawnpoint:probe", "1");
      ls.removeItem("spawnpoint:probe");
    } catch (e) {
      ls = null;
    }
    return {
      get: function (k) {
        try { return ls ? ls.getItem(k) : k in mem ? mem[k] : null; } catch (e) { return null; }
      },
      set: function (k, v) {
        try { if (ls) ls.setItem(k, v); else mem[k] = v; } catch (e) { mem[k] = v; }
      },
    };
  }

  var CSS = [
    "html,body{margin:0;height:100%;background:#000;overflow:hidden;overscroll-behavior:none;}",
    "body{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;font-family:system-ui,sans-serif;}",
    ".sp-stage{position:fixed;inset:0;overflow:hidden;}",
    ".sp-ambient{position:absolute;left:-15%;top:-15%;width:130%;height:130%;filter:blur(56px) saturate(1.4) brightness(.42);opacity:0;transition:opacity .6s;}",
    ".sp-letterbox .sp-ambient{opacity:1;}",
    ".sp-canvas{position:absolute;outline:none;image-rendering:crisp-edges;image-rendering:pixelated;}",
    ".sp-canvas.sp-smooth{image-rendering:auto;}",
    ".sp-touch{position:fixed;inset:0;pointer-events:none;z-index:5;}",
    ".sp-touch button,.sp-dpad{pointer-events:auto;touch-action:none;}",
    ".sp-pausebtn{position:absolute;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));width:40px;height:40px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;gap:4px;padding:0;}",
    ".sp-pausebtn span{display:block;width:3px;height:12px;background:rgba(255,255,255,.8);border-radius:1px;}",
    ".sp-dpad{position:absolute;left:max(18px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));width:132px;height:132px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.06),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.18);}",
    ".sp-dpad i{position:absolute;width:0;height:0;border:7px solid transparent;opacity:.55;}",
    ".sp-dpad .u{left:59px;top:12px;border-bottom:9px solid #fff;border-top:0}",
    ".sp-dpad .d{left:59px;bottom:12px;border-top:9px solid #fff;border-bottom:0}",
    ".sp-dpad .l{top:59px;left:12px;border-right:9px solid #fff;border-left:0}",
    ".sp-dpad .r{top:59px;right:12px;border-left:9px solid #fff;border-right:0}",
    ".sp-dpad[data-dir*=u] .u,.sp-dpad[data-dir*=d] .d,.sp-dpad[data-dir*=l] .l,.sp-dpad[data-dir*=r] .r{opacity:1}",
    ".sp-dpad b{position:absolute;left:50%;top:50%;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);}",
    ".sp-btns{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(24px,env(safe-area-inset-bottom));display:flex;flex-direction:row-reverse;gap:14px;align-items:flex-end;}",
    ".sp-btn{width:68px;height:68px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.07);color:rgba(255,255,255,.85);font:600 15px/1 system-ui,sans-serif;letter-spacing:.06em;}",
    ".sp-btn:nth-child(2){margin-bottom:34px}",
    ".sp-btn.on{background:rgba(255,255,255,.28);}",
    ".sp-btns.sp-left{right:auto;left:max(18px,env(safe-area-inset-left));flex-direction:row;}",
    ".sp-btns.sp-left .sp-btn:nth-child(2){margin-bottom:34px}",
    ".sp-typing{position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;border:0;padding:0;font-size:16px;pointer-events:none;}",
  ].join("");

  global.Arcade = {
    run: run,
    text: drawText,
    textWidth: textWidth,
    sprite: makeSprite,
    drawSprite: drawSprite,
    version: 1,
  };
})(window);
