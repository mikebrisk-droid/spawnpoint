#!/usr/bin/env node
/**
 * Headless harness for the games in public/games/<id>/index.html.
 *
 * Runs the page's classic <script>s inside a fake DOM backed by a real 2D
 * canvas (@napi-rs/canvas), steps virtual frames at 60 fps, injects scripted
 * or fuzzed input, and saves screenshots so you can look at the result.
 *
 *   node scripts/game-harness.mjs <id> [options]
 *   node scripts/game-harness.mjs all --fuzz          smoke-test every game
 *
 * Options
 *   --frames N        frames to simulate (default 1200 = 20 s)
 *   --shots a,b,c     frames to screenshot (default: 1, 90, middle, last)
 *   --input SPEC      scripted input, comma separated:
 *                       30:Enter            tap a key (down at 30, up at 33)
 *                       90-150:ArrowLeft    hold a key from frame 90 to 150
 *                       200:click@160/90    click at logical game coords
 *                       210:rclick@40/40    right click
 *                       220:drag@10/10>200/100   drag over 12 frames
 *                       300:type@hello      type characters (one per frame)
 *                       400:pad@0           tap gamepad button 0 (A)
 *                       410-500:pad@14      hold gamepad button 14 (d-pad left)
 *   --fuzz            random keys / clicks / typing after the start
 *   --touch           pretend to be a touch device (coarse pointer)
 *   --size WxH        viewport size (default 1280x720)
 *   --seed N          Math.random seed (default 1)
 *   --out DIR         screenshot directory (default .render/games)
 *   --quiet           only print the summary line
 *
 * Exit code is 1 if any script throws.
 */
import { createCanvas } from "@napi-rs/canvas";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const GAMES_DIR = path.join(ROOT, "public", "games");

// ------------------------------------------------------------------ args
const argv = process.argv.slice(2);
const opts = { frames: 1200, shots: null, input: "", fuzz: false, touch: false, size: [1280, 720], seed: 1, out: ".render/games", quiet: false };
const ids = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--frames") opts.frames = parseInt(argv[++i], 10);
  else if (a === "--shots") opts.shots = argv[++i].split(",").map((x) => parseInt(x, 10));
  else if (a === "--input") opts.input = argv[++i];
  else if (a === "--fuzz") opts.fuzz = true;
  else if (a === "--touch") opts.touch = true;
  else if (a === "--size") opts.size = argv[++i].split("x").map((x) => parseInt(x, 10));
  else if (a === "--seed") opts.seed = parseInt(argv[++i], 10);
  else if (a === "--out") opts.out = argv[++i];
  else if (a === "--quiet") opts.quiet = true;
  else ids.push(a);
}
if (!ids.length) {
  console.log("usage: node scripts/game-harness.mjs <id|all> [--frames N] [--fuzz] [--input SPEC] [--shots a,b]");
  process.exit(2);
}
const list =
  ids[0] === "all"
    ? fs.readdirSync(GAMES_DIR).filter((d) => !d.startsWith("_") && fs.existsSync(path.join(GAMES_DIR, d, "index.html")))
    : ids;

// ------------------------------------------------------------------ helpers
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEY_NAMES = {
  ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight",
  Space: " ", Enter: "Enter", Escape: "Escape", Backspace: "Backspace", Tab: "Tab",
  ShiftLeft: "Shift", ShiftRight: "Shift",
};
function keyFor(code) {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  return code;
}
function codeFor(ch) {
  if (ch === " ") return "Space";
  if (/[a-z]/i.test(ch)) return "Key" + ch.toUpperCase();
  if (/[0-9]/.test(ch)) return "Digit" + ch;
  return "Unidentified";
}

// ------------------------------------------------------------------ fake DOM
function createEnv(id, { width, height, touch, seed }) {
  let vtime = 0;
  let rafQueue = [];
  let rafId = 0;
  const timers = [];
  let timerId = 0;
  const errors = [];
  const messages = [];
  const logs = [];
  const listeners = new Map();
  const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], id: "harness pad", index: 0, mapping: "standard" };

  function on(target, type, fn) {
    if (!listeners.has(target)) listeners.set(target, new Map());
    const m = listeners.get(target);
    if (!m.has(type)) m.set(type, []);
    m.get(type).push(fn);
  }
  function off(target, type, fn) {
    const arr = listeners.get(target)?.get(type);
    if (arr) {
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    }
  }
  function guard(fn, ...args) {
    try {
      return fn(...args);
    } catch (err) {
      errors.push(err);
      return undefined;
    }
  }
  function emitOn(target, type, ev) {
    const arr = listeners.get(target)?.get(type);
    if (!arr) return;
    for (const fn of [...arr]) {
      if (ev._stopped) break;
      guard(fn.handleEvent ? fn.handleEvent.bind(fn) : fn, ev);
    }
  }

  class ClassList {
    constructor(el) { this.el = el; }
    _get() { return new Set((this.el.className || "").split(/\s+/).filter(Boolean)); }
    _set(s) { this.el.className = [...s].join(" "); }
    add(...c) { const s = this._get(); c.forEach((x) => s.add(x)); this._set(s); }
    remove(...c) { const s = this._get(); c.forEach((x) => s.delete(x)); this._set(s); }
    toggle(c, force) { const s = this._get(); const want = force === undefined ? !s.has(c) : !!force; if (want) s.add(c); else s.delete(c); this._set(s); return want; }
    contains(c) { return this._get().has(c); }
  }

  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.nodeName = this.tagName;
      this.style = { setProperty() {}, removeProperty() {} };
      this.children = [];
      this.childNodes = this.children;
      this.parentNode = null;
      this.className = "";
      this.classList = new ClassList(this);
      this.dataset = {};
      this.attributes = {};
      this._text = "";
      this.value = "";
      this.tabIndex = -1;
    }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    append(...cs) { cs.forEach((c) => typeof c === "object" && this.appendChild(c)); }
    prepend(c) { this.children.unshift(c); c.parentNode = this; }
    insertBefore(c) { return this.appendChild(c); }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    remove() { this.parentNode?.removeChild(this); }
    addEventListener(t, fn) { on(this, t, fn); }
    removeEventListener(t, fn) { off(this, t, fn); }
    dispatchEvent(ev) { emitOn(this, ev.type, ev); return true; }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === "id") this.id = String(v); }
    getAttribute(k) { return this.attributes[k] ?? null; }
    removeAttribute(k) { delete this.attributes[k]; }
    hasAttribute(k) { return k in this.attributes; }
    getBoundingClientRect() {
      const l = parseFloat(this.style.left) || 0;
      const t = parseFloat(this.style.top) || 0;
      const w = parseFloat(this.style.width) || width;
      const h = parseFloat(this.style.height) || height;
      return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h, x: l, y: t };
    }
    get offsetWidth() { return this.getBoundingClientRect().width; }
    get offsetHeight() { return this.getBoundingClientRect().height; }
    get clientWidth() { return this.getBoundingClientRect().width; }
    get clientHeight() { return this.getBoundingClientRect().height; }
    focus() {}
    blur() {}
    click() { emitOn(this, "click", mkEvent("click", { target: this })); }
    setPointerCapture() {}
    releasePointerCapture() {}
    hasPointerCapture() { return false; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    getElementsByTagName() { return []; }
    contains(o) { return o === this; }
    set innerHTML(v) { this._html = String(v); }
    get innerHTML() { return this._html || ""; }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text; }
    set innerText(v) { this._text = String(v); }
    get innerText() { return this._text; }
  }

  class CanvasEl extends El {
    constructor() {
      super("canvas");
      this._c = createCanvas(300, 150);
      this._ctx = null;
    }
    get width() { return this._c.width; }
    set width(v) { this._c.width = Math.max(1, Math.floor(v)); }
    get height() { return this._c.height; }
    set height(v) { this._c.height = Math.max(1, Math.floor(v)); }
    getContext(type) {
      if (type !== "2d") return null;
      if (!this._ctx) {
        const ctx = this._c.getContext("2d");
        // Unwrap fake canvas elements before handing them to the native context.
        const unwrap = (img) => (img && img._c ? img._c : img);
        const drawImage = ctx.drawImage.bind(ctx);
        const createPattern = ctx.createPattern.bind(ctx);
        Object.defineProperty(ctx, "drawImage", { value: (img, ...rest) => drawImage(unwrap(img), ...rest) });
        Object.defineProperty(ctx, "createPattern", { value: (img, rep) => createPattern(unwrap(img), rep) });
        this._ctx = ctx;
      }
      return this._ctx;
    }
    toDataURL() { return this._c.toDataURL("image/png"); }
    toBuffer() { return this._c.toBuffer("image/png"); }
  }

  const html = new El("html");
  const head = new El("head");
  const body = new El("body");
  html.appendChild(head);
  html.appendChild(body);

  const allEls = [];
  const document = {
    documentElement: html,
    head,
    body,
    title: "",
    visibilityState: "visible",
    hidden: false,
    readyState: "complete",
    createElement(tag) {
      const el = String(tag).toLowerCase() === "canvas" ? new CanvasEl() : new El(tag);
      allEls.push(el);
      return el;
    },
    createElementNS(_ns, tag) { return this.createElement(tag); },
    createTextNode(t) { const e = new El("#text"); e.textContent = t; return e; },
    getElementById(id) { return allEls.find((e) => e.id === id) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(t, fn) { on(document, t, fn); },
    removeEventListener(t, fn) { off(document, t, fn); },
    hasFocus() { return true; },
    get activeElement() { return body; },
  };
  body.parentNode = html;
  html.parentNode = document;

  class Param {
    constructor(v = 0) { this.value = v; this.defaultValue = v; }
    setValueAtTime(v) { this.value = v; return this; }
    linearRampToValueAtTime(v) { this.value = v; return this; }
    exponentialRampToValueAtTime(v) { this.value = v; return this; }
    setTargetAtTime(v) { this.value = v; return this; }
    setValueCurveAtTime() { return this; }
    cancelScheduledValues() { return this; }
    cancelAndHoldAtTime() { return this; }
  }
  const PARAM_NAMES = new Set(["gain", "frequency", "detune", "Q", "pan", "delayTime", "playbackRate", "threshold", "knee", "ratio", "attack", "release", "offset"]);
  function audioNode() {
    const node = {
      connect(n) { return n; },
      disconnect() {},
      start() {},
      stop() {},
      addEventListener() {},
      removeEventListener() {},
      getByteFrequencyData() {},
      getFloatFrequencyData() {},
      getByteTimeDomainData() {},
      setPeriodicWave() {},
      onended: null,
      buffer: null,
      loop: false,
      type: "sine",
      fftSize: 2048,
      frequencyBinCount: 1024,
      curve: null,
    };
    return new Proxy(node, {
      get(t, k) {
        if (k in t) return t[k];
        if (PARAM_NAMES.has(k)) return (t[k] = new Param(1));
        return undefined;
      },
    });
  }
  class FakeAudioContext {
    constructor() {
      this.state = "running";
      this.sampleRate = 44100;
      this.destination = audioNode();
      this.listener = audioNode();
    }
    get currentTime() { return vtime / 1000; }
    resume() { this.state = "running"; return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBuffer(ch, len, rate) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { numberOfChannels: ch, length: len, sampleRate: rate, duration: len / rate, getChannelData: (i) => data[i] };
    }
    createPeriodicWave() { return {}; }
    decodeAudioData() { return Promise.resolve(this.createBuffer(1, 1, 44100)); }
  }
  for (const m of ["createGain", "createOscillator", "createBiquadFilter", "createBufferSource", "createDynamicsCompressor", "createDelay", "createStereoPanner", "createAnalyser", "createConvolver", "createWaveShaper", "createChannelMerger", "createChannelSplitter", "createConstantSource", "createIIRFilter", "createPanner"]) {
    FakeAudioContext.prototype[m] = function () { return audioNode(); };
  }

  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
    clear: () => storage.clear(),
    key: (i) => [...storage.keys()][i] ?? null,
    get length() { return storage.size; },
  };

  const rand = seeded(seed);
  const SeededMath = Object.create(Math);
  SeededMath.random = rand;

  const parentWin = { postMessage: (msg) => messages.push(msg) };
  const consoleProxy = {
    log: (...a) => logs.push(["log", a.join(" ")]),
    info: (...a) => logs.push(["info", a.join(" ")]),
    debug: () => {},
    warn: (...a) => logs.push(["warn", a.join(" ")]),
    error: (...a) => logs.push(["error", a.map((x) => (x && x.stack) || String(x)).join(" ")]),
  };

  const win = {
    document,
    navigator: {
      userAgent: "spawnpoint-harness",
      maxTouchPoints: touch ? 5 : 0,
      getGamepads: () => (pad.connected ? [pad, null, null, null] : [null, null, null, null]),
      vibrate: () => true,
      language: "en",
    },
    location: { href: `http://localhost/games/${id}/index.html`, pathname: `/games/${id}/index.html`, search: "", hash: "", reload() {} },
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    screen: { width, height },
    parent: parentWin,
    top: parentWin,
    console: consoleProxy,
    Math: SeededMath,
    localStorage,
    sessionStorage: localStorage,
    AudioContext: FakeAudioContext,
    webkitAudioContext: FakeAudioContext,
    performance: { now: () => vtime },
    requestAnimationFrame(fn) { rafQueue.push(fn); return ++rafId; },
    cancelAnimationFrame() {},
    setTimeout(fn, ms = 0, ...a) { const id = ++timerId; timers.push({ id, at: vtime + Math.max(0, ms), fn, a, every: 0 }); return id; },
    clearTimeout(id) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval(fn, ms = 0, ...a) { const id = ++timerId; timers.push({ id, at: vtime + Math.max(1, ms), fn, a, every: Math.max(1, ms) }); return id; },
    clearInterval(id) { win.clearTimeout(id); },
    queueMicrotask: (fn) => queueMicrotask(() => guard(fn)),
    matchMedia: (q) => ({ matches: touch ? /coarse|hover: none/.test(q) : /fine|hover: hover/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    addEventListener(t, fn) { on(win, t, fn); },
    removeEventListener(t, fn) { off(win, t, fn); },
    dispatchEvent(ev) { emitOn(win, ev.type, ev); return true; },
    focus() {},
    blur() {},
    scrollTo() {},
    alert: (m) => errors.push(new Error("alert() called: " + m)),
    confirm: () => { errors.push(new Error("confirm() called")); return false; },
    prompt: () => { errors.push(new Error("prompt() called")); return null; },
    Image: class {
      constructor() { this.width = 0; this.height = 0; this.complete = false; }
      set src(v) { this._src = v; win.setTimeout(() => { this.complete = true; if (this.onload) guard(this.onload); }, 1); }
      get src() { return this._src; }
      addEventListener(t, fn) { if (t === "load") this.onload = fn; }
    },
    Event: class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } preventDefault() {} stopPropagation() {} },
    KeyboardEvent: class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } preventDefault() {} stopPropagation() {} },
    PointerEvent: class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } preventDefault() {} stopPropagation() {} },
    Path2D: globalThis.Path2D,
    ImageData: globalThis.ImageData,
    OffscreenCanvas: class {
      constructor(w, h) { const c = new CanvasEl(); c.width = w; c.height = h; return c; }
    },
    HTMLCanvasElement: CanvasEl,
    HTMLElement: El,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
  };
  if (touch) win.ontouchstart = null;
  win.window = win;
  win.self = win;
  win.globalThis = win;
  const context = vm.createContext(win);

  // Event dispatch with simple bubbling target → ancestors → document → window.
  function mkEvent(type, extra) {
    const ev = {
      type,
      _stopped: false,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this._stopped = true; },
      stopImmediatePropagation() { this._stopped = true; },
      timeStamp: vtime,
      ...extra,
    };
    return ev;
  }
  function dispatch(target, type, extra) {
    const ev = mkEvent(type, { target, currentTarget: target, ...extra });
    let node = target;
    while (node && !ev._stopped) {
      emitOn(node, type, ev);
      node = node === document ? win : node === win ? null : node.parentNode || (node === html ? document : null);
      if (node === undefined) node = null;
    }
    return ev;
  }

  function findCanvas() {
    return allEls.find((e) => e instanceof CanvasEl && /sp-canvas/.test(e.className)) || allEls.find((e) => e instanceof CanvasEl);
  }
  function logicalToClient(x, y) {
    const c = findCanvas();
    const g = win.__arcade;
    const W = g ? g.W : c ? c.width : width;
    const H = g ? g.H : c ? c.height : height;
    const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width, height };
    return { clientX: r.left + (x / W) * r.width, clientY: r.top + (y / H) * r.height };
  }

  const held = new Set();
  const api = {
    get time() { return vtime; },
    errors,
    messages,
    logs,
    win,
    context,
    findCanvas,
    run(code, filename) {
      try {
        vm.runInContext(code, context, { filename });
      } catch (err) {
        errors.push(err);
      }
    },
    step(dt = 1000 / 60) {
      vtime += dt;
      timers.sort((a, b) => a.at - b.at);
      for (let guardN = 0; guardN < 1000 && timers.length && timers[0].at <= vtime; guardN++) {
        const t = timers.shift();
        if (t.every) timers.push({ ...t, at: t.at + t.every });
        guard(t.fn, ...t.a);
      }
      const q = rafQueue;
      rafQueue = [];
      for (const fn of q) guard(fn, vtime);
    },
    keyDown(code, key) {
      held.add(code);
      dispatch(body, "keydown", { code, key: key ?? keyFor(code), repeat: false, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
    },
    keyUp(code, key) {
      held.delete(code);
      dispatch(body, "keyup", { code, key: key ?? keyFor(code), repeat: false });
    },
    held,
    pointer(type, x, y, button = 0) {
      const c = findCanvas();
      const { clientX, clientY } = logicalToClient(x, y);
      const extra = { clientX, clientY, pageX: clientX, pageY: clientY, offsetX: x, offsetY: y, button, buttons: type === "pointerup" ? 0 : 1 << button, pointerId: 1, pointerType: touch ? "touch" : "mouse", isPrimary: true };
      dispatch(c || body, type, extra);
      if (type === "pointerdown") dispatch(c || body, "mousedown", extra);
      if (type === "pointerup") {
        dispatch(c || body, "mouseup", extra);
        dispatch(c || body, button === 2 ? "contextmenu" : "click", extra);
      }
      if (type === "pointermove") dispatch(c || body, "mousemove", extra);
    },
    padButton(i, on) {
      pad.connected = true;
      pad.buttons[i] = { pressed: on, value: on ? 1 : 0 };
    },
  };
  return api;
}

// ------------------------------------------------------------------ input plan
function parseInput(spec) {
  const events = []; // { frame, fn(env) }
  if (!spec) return events;
  for (const raw of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^(\d+)(?:-(\d+))?:(.+)$/);
    if (!m) {
      console.warn("bad --input item:", raw);
      continue;
    }
    const f0 = parseInt(m[1], 10);
    const f1 = m[2] ? parseInt(m[2], 10) : null;
    const act = m[3];
    let mm;
    if ((mm = act.match(/^(r?)click@([\d.]+)[/;]([\d.]+)$/))) {
      const btn = mm[1] ? 2 : 0;
      const x = +mm[2];
      const y = +mm[3];
      events.push({ frame: f0, fn: (e) => (e.pointer("pointermove", x, y), e.pointer("pointerdown", x, y, btn)) });
      events.push({ frame: (f1 ?? f0) + 2, fn: (e) => e.pointer("pointerup", x, y, btn) });
    } else if ((mm = act.match(/^drag@([\d.]+)\/([\d.]+)>([\d.]+)\/([\d.]+)$/))) {
      const [x0, y0, x1, y1] = mm.slice(1).map(Number);
      events.push({ frame: f0, fn: (e) => (e.pointer("pointermove", x0, y0), e.pointer("pointerdown", x0, y0)) });
      for (let k = 1; k <= 10; k++) {
        events.push({ frame: f0 + k, fn: (e) => e.pointer("pointermove", x0 + ((x1 - x0) * k) / 10, y0 + ((y1 - y0) * k) / 10) });
      }
      events.push({ frame: f0 + 12, fn: (e) => e.pointer("pointerup", x1, y1) });
    } else if ((mm = act.match(/^type@(.+)$/))) {
      [...mm[1]].forEach((ch, k) => {
        events.push({ frame: f0 + k * 2, fn: (e) => e.keyDown(codeFor(ch), ch) });
        events.push({ frame: f0 + k * 2 + 1, fn: (e) => e.keyUp(codeFor(ch), ch) });
      });
    } else if ((mm = act.match(/^pad@(\d+)$/))) {
      const b = parseInt(mm[1], 10);
      events.push({ frame: f0, fn: (e) => e.padButton(b, true) });
      events.push({ frame: f1 ?? f0 + 3, fn: (e) => e.padButton(b, false) });
    } else {
      events.push({ frame: f0, fn: (e) => e.keyDown(act) });
      events.push({ frame: f1 ?? f0 + 3, fn: (e) => e.keyUp(act) });
    }
  }
  return events;
}

// ------------------------------------------------------------------ run one game
async function runGame(id) {
  const dir = path.join(GAMES_DIR, id);
  const htmlPath = path.join(dir, "index.html");
  if (!fs.existsSync(htmlPath)) {
    console.log(`✗ ${id}: missing ${path.relative(ROOT, htmlPath)}`);
    return { id, ok: false };
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const env = createEnv(id, { width: opts.size[0], height: opts.size[1], touch: opts.touch, seed: opts.seed });

  // Execute <script> tags in document order.
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/type\s*=\s*["']?module/i.test(attrs)) {
      env.errors.push(new Error("type=module scripts are not supported; use classic scripts"));
      continue;
    }
    const src = attrs.match(/src\s*=\s*["']([^"']+)["']/i);
    if (src) {
      const file = src[1].startsWith("/") ? path.join(ROOT, "public", src[1]) : path.join(dir, src[1]);
      if (!fs.existsSync(file)) {
        env.errors.push(new Error(`script not found: ${src[1]}`));
        continue;
      }
      env.run(fs.readFileSync(file, "utf8"), path.relative(ROOT, file));
    } else if (m[2].trim()) {
      env.run(m[2], `${id}/index.html#script${++n}`);
    }
  }

  const frames = opts.frames;
  const shots = new Set(opts.shots ?? [1, 90, Math.floor(frames / 2), frames]);
  const plan = parseInput(opts.input);
  // Default: press Enter at frame 30 to leave the title screen.
  if (!opts.input) plan.push(...parseInput("30:Enter"));
  const byFrame = new Map();
  for (const ev of plan) {
    if (!byFrame.has(ev.frame)) byFrame.set(ev.frame, []);
    byFrame.get(ev.frame).push(ev.fn);
  }

  const rand = seeded(opts.seed * 7919 + 13);
  const fuzzKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyZ", "KeyX", "KeyC", "Enter", "KeyW", "KeyA", "KeyS", "KeyD"];
  const shotsOut = [];
  let maxMs = 0;
  let totalMs = 0;
  const states = new Map();

  for (let f = 1; f <= frames; f++) {
    for (const fn of byFrame.get(f) || []) fn(env);
    if (opts.fuzz && f > 40) {
      if (rand() < 0.18) {
        const k = fuzzKeys[Math.floor(rand() * fuzzKeys.length)];
        if (env.held.has(k)) env.keyUp(k);
        else env.keyDown(k);
      }
      const g = env.win.__arcade;
      if (g && rand() < 0.04) {
        const x = rand() * g.W;
        const y = rand() * g.H;
        const btn = rand() < 0.15 ? 2 : 0;
        env.pointer("pointermove", x, y);
        env.pointer("pointerdown", x, y, btn);
        env.pointer("pointerup", x + (rand() - 0.5) * 30, y + (rand() - 0.5) * 30, btn);
      }
      if (rand() < 0.03) {
        const ch = "abcdefghijklmnopqrstuvwxyz"[Math.floor(rand() * 26)];
        env.keyDown(codeFor(ch), ch);
        env.keyUp(codeFor(ch), ch);
      }
      if (g && g.state === "over" && rand() < 0.02) {
        env.keyDown("Enter");
        env.keyUp("Enter");
      }
      if (g && g.state === "pause" && rand() < 0.05) {
        env.keyDown("Enter");
        env.keyUp("Enter");
      }
    }
    const t0 = performance.now();
    env.step();
    const ms = performance.now() - t0;
    totalMs += ms;
    maxMs = Math.max(maxMs, ms);
    const g = env.win.__arcade;
    if (g) states.set(g.state, (states.get(g.state) || 0) + 1);
    if (shots.has(f)) {
      const c = env.findCanvas();
      if (c) shotsOut.push({ frame: f, png: c.toBuffer(), w: c.width, h: c.height, state: g?.state });
    }
    if (env.errors.length > 25) break;
  }

  // Contact sheet.
  const outDir = path.resolve(ROOT, opts.out);
  fs.mkdirSync(outDir, { recursive: true });
  let sheetPath = null;
  if (shotsOut.length) {
    const { loadImage } = await import("@napi-rs/canvas");
    const cellW = 480;
    const first = shotsOut[0];
    const cellH = Math.round((cellW * first.h) / first.w);
    const cols = Math.min(2, shotsOut.length);
    const rows = Math.ceil(shotsOut.length / cols);
    const sheet = createCanvas(cols * (cellW + 8) + 8, rows * (cellH + 22) + 8);
    const sx = sheet.getContext("2d");
    sx.fillStyle = "#0b0c10";
    sx.fillRect(0, 0, sheet.width, sheet.height);
    sx.imageSmoothingEnabled = false;
    for (let i = 0; i < shotsOut.length; i++) {
      const s = shotsOut[i];
      const img = await loadImage(s.png);
      const x = 8 + (i % cols) * (cellW + 8);
      const y = 8 + Math.floor(i / cols) * (cellH + 22);
      sx.drawImage(img, x, y + 14, cellW, cellH);
      sx.fillStyle = "#9aa0b4";
      sx.font = "11px sans-serif";
      sx.fillText(`frame ${s.frame} · ${s.state ?? "?"}`, x, y + 10);
    }
    sheetPath = path.join(outDir, `${id}.png`);
    fs.writeFileSync(sheetPath, sheet.toBuffer("image/png"));
  }

  const g = env.win.__arcade;
  const msgTypes = env.messages.map((x) => x.type);
  const problems = [];
  if (!g) problems.push("window.__arcade missing (Arcade.run never called?)");
  if (!msgTypes.includes("ready")) problems.push("no 'ready' message posted");
  const stateStr = [...states].map(([k, v]) => `${k}:${v}`).join(" ");
  const ok = env.errors.length === 0 && problems.length === 0;
  const line = `${ok ? "✓" : "✗"} ${id.padEnd(16)} ${frames}f  states[${stateStr}]  score=${g?.score ?? "-"} best=${g?.best ?? "-"}  frame avg ${(totalMs / frames).toFixed(2)}ms max ${maxMs.toFixed(1)}ms  msgs[${[...new Set(msgTypes)].join(",")}]`;
  console.log(line);
  if (!opts.quiet) {
    if (sheetPath) console.log(`  screenshots → ${path.relative(ROOT, sheetPath)}`);
    for (const [lvl, msg] of env.logs.filter(([l]) => l === "error" || l === "warn").slice(0, 10)) console.log(`  console.${lvl}: ${msg}`);
  }
  for (const p of problems) console.log(`  problem: ${p}`);
  for (const err of env.errors.slice(0, 8)) {
    console.log(`  error: ${(err && err.stack ? err.stack : String(err)).split("\n").slice(0, 4).join("\n         ")}`);
  }
  if (env.errors.length > 8) console.log(`  … ${env.errors.length - 8} more errors`);
  return { id, ok };
}

let failed = 0;
for (const id of list) {
  const r = await runGame(id);
  if (!r.ok) failed++;
}
if (list.length > 1) console.log(`\n${list.length - failed}/${list.length} games passed`);
process.exit(failed ? 1 : 0);
