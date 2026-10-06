import { GAME_BY_ID } from "../games";
import { PH, PW, hash, rng, type Scene } from "../previews/engine";
import { placeholder } from "../previews/placeholder";
import { SCENES } from "../previews/registry";
import { Projector, lerpCamera, stageTransform, type Camera, type Projected } from "./camera";
import { CASE_FRAME_HEIGHT, CASE_MOUNT } from "./cases";
import { SHELF_DEPTH, SHELF_LEVELS, SHELF_R, SHELF_UNITS, SHELF_WIDTH, unitTheta } from "./shelves";
import type { FrameInfo } from "./scene3d";
import { ATLAS_COLS, ATLAS_ROWS, CELL_H, CELL_W, SCREEN_STRIDE } from "./reflection";
import type { Viewport } from "./config";
import type { Slot, WallLayout } from "./layout";

/**
 * The room's imperative core. React renders the DOM once; this engine drives
 * everything that changes per frame from a single requestAnimationFrame loop:
 * camera, screen focus springs, preview animation (time-budgeted), the bloom
 * and floor-reflection canvases, the gamer billboard, the focus card, the
 * cursor, dust, and the cinematic launch / exit timeline.
 */

export type Phase = "intro" | "room" | "launching" | "playing" | "exiting" | "rig" | "shelf";

/** What the shelf view is looking at: a unit (index into SHELF_UNITS), a level and a lateral position (m). */
export interface ShelfTarget {
  unit: number;
  level: number;
  u: number;
}

export interface EngineDom {
  scene: HTMLElement;
  stage: HTMLElement;
  bloom: HTMLCanvasElement;
  reflect: HTMLCanvasElement;
  reflectSoft: HTMLCanvasElement;
  dust: HTMLCanvasElement;
  foreground: HTMLElement;
  gamer: HTMLElement;
  card: HTMLElement;
  cursor: HTMLElement;
  portal: HTMLElement;
  portalCanvas: HTMLCanvasElement;
  dim: HTMLElement;
}

export interface EngineOptions {
  reducedMotion: boolean;
  onPhase?: (phase: Phase) => void;
  /** Called at the end of every room frame (drives the WebGL room). */
  afterFrame?: (info: FrameInfo) => void;
  /** Gamer artwork size (CSS px) and the floor contact point inside it. */
  gamerBox: { w: number; h: number; footX: number; footY: number; figureH: number };
}

interface Scr {
  id: string;
  slot: Slot;
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  shade: HTMLElement | null;
  scene: Scene<unknown>;
  state: unknown;
  ready: boolean;
  offset: number;
  lastDraw: number;
  lift: number;
  liftV: number;
  rotBlend: number;
  dim: number;
  power: number;
  powerAt: number;
  ok: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Projected top edge, left corner to right corner (it slants on the curved wall). */
  tx0: number;
  ty0: number;
  tx1: number;
  ty1: number;
  mok: boolean;
  mx0: number;
  my0: number;
  mx1: number;
  my1: number;
  visible: boolean;
  sT: string;
  sShade: number;
  sCanvas: string;
  sFocus: boolean;
}

interface Transition {
  kind: "launch" | "exit";
  id: string;
  p: number;
  dur: number;
  from: Camera;
  to: Camera;
  resolve: () => void;
}

/** Camera glide between the room and a close-up view (the rig or a shelf). */
interface ViewMove {
  to: "view" | "rest";
  p: number;
  from: Camera;
  resolve: () => void;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vy: number;
  sway: number;
  phase: number;
}

// Focus animation constants (× R where relevant).
const LIFT = 0.055;
const SCALE_UP = 0.13;
const FACE = 0.45;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const DEG = Math.PI / 180;

export class RoomEngine {
  phase: Phase = "intro";

  private dom: EngineDom;
  private opts: EngineOptions;
  private vp!: Viewport;
  private layout!: WallLayout;
  private screens: Scr[] = [];
  private byId = new Map<string, Scr>();
  private proj = new Projector();
  private P: Projected = { x: 0, y: 0, s: 1, d: 1 };
  private cam: Camera = { x: 0, y: 0, z: 0, yaw: 0 };
  private target: Camera = { x: 0, y: 0, z: 0, yaw: 0 };
  private raf = 0;
  private last = 0;
  private time = 0;
  private introAt = 0;
  private introEnd = 2.6;
  /** The loading splash is up: keep the intro (power-on, camera dolly) at its first frame. */
  private introHeld = false;
  private focusId: string | null = null;
  private focusGentle = false;
  private matches: Set<string> | null = null;
  private searching = false;
  private pointer = { x: -100, y: -100, nx: 0, ny: 0, active: false, cx: -100, cy: -100 };
  private browseYaw = 0;
  private browseVel = 0;
  private dragging = false;
  private trans: Transition | null = null;
  private viewMove: ViewMove | null = null;
  /** 0..1: how far into the rig or shelf view (dims the wall, drives the WebGL lights). */
  private viewAmt = 0;
  private shelfTarget: ShelfTarget = { unit: 0, level: 1, u: 0 };
  private rigOrbit = 0;
  private rigOrbitTarget = 0;
  private rigPoseCam: Camera = { x: 0, y: 0, z: 0, yaw: 0 };
  private rigRestCam: Camera = { x: 0, y: 0, z: 0, yaw: 0 };
  private motes: Mote[] = [];
  private hooks = new Set<(dt: number) => void>();
  private bctx: CanvasRenderingContext2D | null = null;
  private rctx: CanvasRenderingContext2D | null = null;
  private sctx: CanvasRenderingContext2D | null = null;
  private dctx: CanvasRenderingContext2D | null = null;
  private pctx: CanvasRenderingContext2D | null = null;
  private gamerImg: CanvasImageSource | null = null;
  private sStage = "";
  private sRoom = -1;
  private sGamer = "";
  private sGamerOpacity = -1;
  private sCard = "";
  private sCursor = "";
  private sDim = -1;
  private sPortal = "";
  private cardSize = { w: 220, h: 90 };
  private floorTop = 0;
  private dustClock = 0;
  private budgetMs = 5;
  private mobile = false;
  private lightArr = new Float32Array(64);
  private screenArr = new Float32Array(64 * SCREEN_STRIDE);
  private atlas: HTMLCanvasElement | null = null;
  private atlasCtx: CanvasRenderingContext2D | null = null;
  private atlasDirty = false;
  private reflection2D = true;
  private frameInfo: FrameInfo = {
    cam: this.cam,
    light: this.lightArr,
    room: 1,
    fg: 1,
    focusId: null,
    screens: this.screenArr,
    screenCount: 0,
    atlas: null,
    atlasDirty: false,
    rig: 0,
    shelf: 0,
  };

  constructor(dom: EngineDom, opts: EngineOptions) {
    this.dom = dom;
    this.opts = opts;
    this.bctx = dom.bloom.getContext("2d");
    this.rctx = dom.reflect.getContext("2d");
    this.sctx = dom.reflectSoft.getContext("2d");
    this.dctx = dom.dust.getContext("2d");
    this.pctx = dom.portalCanvas.getContext("2d", { alpha: false });
    dom.portalCanvas.width = PW;
    dom.portalCanvas.height = PH;
  }

  // ------------------------------------------------------------------ setup

  configure(vp: Viewport, layout: WallLayout): void {
    const first = !this.vp;
    this.vp = vp;
    this.layout = layout;
    this.mobile = vp.preset.browse;
    this.budgetMs = this.mobile ? 3 : 5;
    const { scene, stage } = this.dom;
    scene.style.perspective = `${vp.F.toFixed(2)}px`;
    scene.style.perspectiveOrigin = `${vp.ox.toFixed(1)}px ${vp.oy.toFixed(1)}px`;
    stage.style.left = `${vp.ox.toFixed(1)}px`;
    stage.style.top = `${vp.oy.toFixed(1)}px`;

    // Bind DOM screens to layout slots.
    const els = stage.querySelectorAll<HTMLElement>("[data-screen]");
    const existing = new Map(this.screens.map((s) => [s.id, s]));
    this.screens = [];
    this.byId.clear();
    els.forEach((el) => {
      const id = el.dataset.screen!;
      const slot = layout.byId.get(id);
      if (!slot) {
        el.style.display = "none";
        return;
      }
      el.style.display = "";
      const prev = existing.get(id);
      const canvas = el.querySelector("canvas")!;
      const s: Scr = prev ?? {
        id,
        slot,
        el,
        canvas,
        ctx: null,
        shade: el.querySelector<HTMLElement>(".screen__shade"),
        scene: (SCENES[id] as Scene<unknown>) ?? (placeholder(id) as Scene<unknown>),
        state: undefined,
        ready: false,
        offset: (hash(id) % 9000) / 1000,
        lastDraw: -1,
        lift: 0,
        liftV: 0,
        rotBlend: 1,
        dim: 0,
        power: 0,
        powerAt: 0,
        ok: false,
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 0,
        tx0: 0,
        ty0: 0,
        tx1: 0,
        ty1: 0,
        mok: false,
        mx0: 0,
        my0: 0,
        mx1: 0,
        my1: 0,
        visible: true,
        sT: "",
        sShade: -1,
        sCanvas: "",
        sFocus: false,
      };
      s.slot = slot;
      s.el = el;
      s.sT = "";
      el.style.width = `${slot.w.toFixed(2)}px`;
      el.style.height = `${slot.h.toFixed(2)}px`;
      el.style.left = `${(-slot.w / 2).toFixed(2)}px`;
      el.style.top = `${(-slot.h / 2).toFixed(2)}px`;
      if (!s.ctx) {
        canvas.width = PW;
        canvas.height = PH;
        s.ctx = canvas.getContext("2d", { alpha: false });
        if (s.ctx) s.ctx.imageSmoothingEnabled = false;
      }
      this.screens.push(s);
      this.byId.set(id, s);
    });

    // Power-on order: from the middle of the wall outward.
    const midV = (layout.top + layout.bottom) / 2;
    const maxU = Math.max(...this.screens.map((s) => Math.abs(s.slot.u)), 1);
    for (const s of this.screens) {
      const d = Math.hypot(s.slot.u / maxU, ((s.slot.v - midV) / (layout.bottom - layout.top)) * 1.3);
      s.powerAt = this.opts.reducedMotion ? 0.15 : 0.35 + d * 1.25 + (hash(s.id + "p") % 100) / 1000;
    }
    this.introEnd = this.opts.reducedMotion ? 0.9 : Math.max(...this.screens.map((s) => s.powerAt)) + 0.6;

    // Canvas resolutions.
    const { W, H } = vp;
    this.dom.bloom.width = Math.max(64, Math.round(W / 5));
    this.dom.bloom.height = Math.max(36, Math.round(H / 5));
    this.dom.reflect.width = Math.max(64, Math.round(W / 2.5));
    this.dom.reflect.height = Math.max(36, Math.round(H / 2.5));
    this.dom.reflectSoft.width = Math.max(32, Math.round(W / 6));
    this.dom.reflectSoft.height = Math.max(18, Math.round(H / 6));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dom.dust.width = Math.round(W * Math.min(1, dpr));
    this.dom.dust.height = Math.round(H * Math.min(1, dpr));
    this.makeMotes();

    // Rest camera.
    const rest = this.restCamera();
    if (first) {
      Object.assign(this.cam, rest);
      this.cam.z += this.opts.reducedMotion ? 0 : vp.R * 0.24;
      this.cam.y += this.opts.reducedMotion ? 0 : vp.R * 0.035;
    }
    this.browseYaw = clamp(this.browseYaw, -this.maxBrowseYaw(), this.maxBrowseYaw());
    this.sStage = "";
    this.sRoom = -1;
    this.sGamer = "";
    this.sCard = "";
    // Where the floor meets the wall, for the reflection masks.
    this.proj.set(rest, vp);
    if (this.proj.project(0, vp.preset.floorY * vp.R, -vp.R, this.P)) this.floorTop = this.P.y;
    this.dom.reflect.parentElement?.style.setProperty("--floor-y", `${((this.floorTop / H) * 100).toFixed(2)}%`);
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.introAt = 0;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.tick(dt, now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.hooks.clear();
  }

  addFrameHook(fn: (dt: number) => void): () => void {
    this.hooks.add(fn);
    return () => this.hooks.delete(fn);
  }

  setGamerImage(img: CanvasImageSource): void {
    this.gamerImg = img;
  }

  /**
   * The WebGL room draws its own planar floor reflection: stop the 2D one and
   * start mirroring every preview into an atlas the reflection samples.
   */
  useGlReflection(): HTMLCanvasElement {
    this.reflection2D = false;
    if (!this.atlas) {
      this.atlas = document.createElement("canvas");
      this.atlas.width = ATLAS_COLS * CELL_W;
      this.atlas.height = ATLAS_ROWS * CELL_H;
      this.atlasCtx = this.atlas.getContext("2d", { alpha: false });
      if (this.atlasCtx) {
        this.atlasCtx.fillStyle = "#000";
        this.atlasCtx.fillRect(0, 0, this.atlas.width, this.atlas.height);
      }
      this.frameInfo.atlas = this.atlas;
      for (const s of this.screens) s.lastDraw = -1;
    }
    return this.atlas;
  }

  // ------------------------------------------------------------------ inputs

  setFocus(id: string | null, gentle = false): void {
    if (this.trans) return;
    this.focusId = id;
    this.focusGentle = gentle;
    this.sCard = "";
    if (id && this.mobile) this.ensureVisible(id);
  }

  getFocus(): string | null {
    return this.focusId;
  }

  setMatches(set: Set<string> | null): void {
    this.matches = set;
  }

  setSearching(on: boolean): void {
    this.searching = on;
  }

  setPointer(x: number, y: number, active = true): void {
    const p = this.pointer;
    if (!p.active && active) {
      p.cx = x;
      p.cy = y;
    }
    p.x = x;
    p.y = y;
    p.active = active;
    if (this.vp) {
      p.nx = clamp((x / this.vp.W) * 2 - 1, -1, 1);
      p.ny = clamp((y / this.vp.H) * 2 - 1, -1, 1);
    }
  }

  measureCard(): void {
    const inner = this.dom.card.firstElementChild as HTMLElement | null;
    if (inner) this.cardSize = { w: inner.offsetWidth || 220, h: inner.offsetHeight || 90 };
    this.sCard = "";
  }

  /** Viewport rect of a screen as currently rendered. */
  screenRect(id: string): { x: number; y: number; w: number; h: number } | null {
    const s = this.byId.get(id);
    if (!s || !s.ok) return null;
    return { x: s.x0, y: s.y0, w: s.x1 - s.x0, h: s.y1 - s.y0 };
  }

  // Look-around for narrow viewports.
  private maxBrowseYaw(): number {
    if (!this.vp || !this.vp.preset.browse) return 0;
    const halfFov = Math.atan(this.vp.W / 2 / this.vp.F);
    // Far enough to look at the collection shelves beyond the end of the screen wall.
    const shelves = Math.min(...SHELF_UNITS.map((u) => u.offsetDeg));
    return Math.max(0, (this.vp.preset.arc + shelves) * DEG - halfFov * 0.35);
  }

  beginDrag(): void {
    this.dragging = true;
    this.browseVel = 0;
  }

  dragBy(dxPx: number): void {
    if (!this.vp) return;
    const k = Math.atan(1 / this.vp.F) * 1.15;
    const m = this.maxBrowseYaw();
    let next = this.browseYaw - dxPx * k;
    if (next > m) next = m + (next - m) * 0.35;
    if (next < -m) next = -m + (next + m) * 0.35;
    this.browseYaw = next;
  }

  endDrag(vxPxPerSec: number): void {
    this.dragging = false;
    if (!this.vp) return;
    this.browseVel = -vxPxPerSec * Math.atan(1 / this.vp.F) * 1.15;
  }

  ensureVisible(id: string): void {
    const s = this.byId.get(id);
    if (!s || !this.vp?.preset.browse) return;
    const m = this.maxBrowseYaw();
    const halfFov = Math.atan(this.vp.W / 2 / this.vp.F) * 0.55;
    const th = s.slot.theta;
    if (th > this.browseYaw + halfFov) this.browseYaw = clamp(th - halfFov, -m, m);
    else if (th < this.browseYaw - halfFov) this.browseYaw = clamp(th + halfFov, -m, m);
    this.browseVel = 0;
  }

  /** Hold the intro at its first frame while the loading splash is up. */
  holdIntro(on: boolean): void {
    this.introHeld = on;
  }

  /** Jump to the end of the power-on intro (any input during the intro). */
  skipIntro(): void {
    if (this.phase !== "intro" || this.introHeld) return;
    this.introAt = Math.max(this.introAt, this.introEnd - 0.45);
    for (const s of this.screens) s.powerAt = Math.min(s.powerAt, this.introAt - 0.4);
  }

  // ------------------------------------------------------------------ launch / exit

  launch(id: string): Promise<void> {
    const s = this.byId.get(id);
    if (!s || this.trans) return Promise.resolve();
    this.focusId = id;
    const { R, F, W } = this.vp;
    const wEff = s.slot.w * (1 + SCALE_UP);
    const dEnd = (wEff * F) / (W * 1.2);
    const d = LIFT * R;
    const cx = s.slot.cx + s.slot.nx * d;
    const cz = s.slot.cz + s.slot.nz * d;
    const to: Camera = {
      x: cx + s.slot.nx * dEnd,
      y: s.slot.y,
      z: cz + s.slot.nz * dEnd,
      yaw: s.slot.theta,
    };
    this.phase = "launching";
    this.opts.onPhase?.("launching");
    this.dom.scene.style.visibility = "";
    return new Promise((resolve) => {
      this.trans = {
        kind: "launch",
        id,
        p: 0,
        dur: this.opts.reducedMotion ? 0.35 : 1.6,
        from: { ...this.cam },
        to,
        resolve,
      };
    });
  }

  exit(): Promise<void> {
    const id = this.focusId;
    if (!id || this.phase !== "playing") return Promise.resolve();
    const s = this.byId.get(id)!;
    this.phase = "exiting";
    this.opts.onPhase?.("exiting");
    this.dom.scene.style.visibility = "";
    this.dom.bloom.style.visibility = "";
    const from = this.restCamera();
    return new Promise((resolve) => {
      this.trans = {
        kind: "exit",
        id,
        p: 1,
        dur: this.opts.reducedMotion ? 0.3 : 1.25,
        from,
        to: { ...this.cam },
        resolve,
      };
      s.lift = 1;
      s.rotBlend = 0;
    });
  }

  // ------------------------------------------------------------------ rig (PC case picker)

  /** Glide down to the player's PC; resolves when the camera arrives. */
  openRig(): Promise<void> {
    this.rigOrbitTarget = 0;
    return this.openView("rig");
  }

  /** Glide to a shelf unit; later targets are followed with a damped move. */
  openShelf(target: ShelfTarget): Promise<void> {
    this.shelfTarget = { ...target };
    return this.openView("shelf");
  }

  setShelfTarget(target: ShelfTarget): void {
    this.shelfTarget = { ...target };
  }

  private openView(phase: "rig" | "shelf"): Promise<void> {
    if (this.phase !== "room" || this.trans || !this.vp) return Promise.resolve();
    this.focusId = null;
    this.sCard = "";
    this.phase = phase;
    this.opts.onPhase?.(phase);
    return new Promise((resolve) => {
      this.viewMove = { to: "view", p: 0, from: { ...this.cam }, resolve };
    });
  }

  /** Glide back to the room from the rig or shelf view; the phase returns to "room" on arrival. */
  closeView(): Promise<void> {
    if ((this.phase !== "rig" && this.phase !== "shelf") || this.viewMove?.to === "rest") return Promise.resolve();
    this.viewMove?.resolve();
    return new Promise((resolve) => {
      this.viewMove = { to: "rest", p: 0, from: { ...this.cam }, resolve };
    });
  }

  /** Drag to walk around the case while the picker is open. */
  orbitRig(dxPx: number): void {
    if (this.phase !== "rig" || !this.vp) return;
    this.rigOrbitTarget = clamp(this.rigOrbitTarget - dxPx / (this.vp.W * 0.45), -1, 1);
  }

  /**
   * The rig view: a low "product shot" in front of the case, a little toward
   * the chair. The camera can't pitch, so it drops to ~20 cm above the floor
   * and frames the case by distance; orbit swings it around the case.
   */
  private rigPose(out: Camera): Camera {
    const { R, F, W, H } = this.vp;
    const p = this.vp.preset;
    const s = R / 5; // px per metre (see METRES_PER_R in scene3d.ts)
    const cx = CASE_MOUNT.x * s;
    const cz = p.gamerZ * R - CASE_MOUNT.y * s;
    const narrow = W < H;
    let d = (CASE_FRAME_HEIGHT * s * F) / ((narrow ? 0.26 : 0.3) * H);
    d = Math.max(d, (0.55 * s * F) / (0.6 * W)); // keep the footprint inside narrow screens
    const reduced = this.opts.reducedMotion;
    let o = this.rigOrbit;
    if (!reduced && this.pointer.active && !this.mobile) o += this.pointer.nx * 0.16;
    o = clamp(o, -1, 1);
    const sway = reduced ? 0 : Math.sin(this.time * 0.32) * 3;
    const ang = (-9 + (o < 0 ? o * 18 : o * 30) + sway) * DEG;
    out.x = cx + Math.sin(ang) * d;
    out.z = cz + Math.cos(ang) * d;
    out.y = p.floorY * R - 0.2 * s;
    const aim = Math.atan2(cx - out.x, -(cz - out.z));
    // Wide screens: the case sits left of centre (the title is on the right), turning the chair out of frame.
    out.yaw = aim + (narrow ? 0 : Math.atan((0.09 * W) / F));
    return out;
  }

  /**
   * Shelf view: square on to the unit at the level's height (the camera can't
   * pitch, so it rides up and down like a lift). Wide screens frame the whole
   * level and lean toward the focused item; narrow ones centre it.
   */
  private shelfPose(out: Camera): Camera {
    const { R, F, W, H } = this.vp;
    const p = this.vp.preset;
    const s = R / 5; // px per metre
    const t = this.shelfTarget;
    const unit = SHELF_UNITS[clamp(t.unit, 0, SHELF_UNITS.length - 1)];
    const th = unitTheta(unit, this.layout.arc);
    const narrow = W < H;
    const D = narrow ? 1.55 : 1.12; // metres from the shelf front
    const rc = SHELF_R * R - (SHELF_DEPTH + D) * s;
    const half = (W / 2 / F) * (D + 0.25);
    const lim = Math.max(0, SHELF_WIDTH / 2 - half + 0.2);
    const u = narrow ? clamp(t.u, -1.05, 1.05) : clamp(t.u * 0.15, -Math.max(lim, 0.15), Math.max(lim, 0.15));
    out.x = rc * Math.sin(th) + u * s * Math.cos(th);
    out.z = -rc * Math.cos(th) + u * s * Math.sin(th);
    out.y = p.floorY * R - (SHELF_LEVELS[clamp(t.level, 0, SHELF_LEVELS.length - 1)] + 0.12) * s;
    out.yaw = th + Math.atan2((t.u - u) * s, (D + 0.25) * s) * (narrow ? 0.4 : 0.22);
    if (!this.opts.reducedMotion) {
      out.yaw += Math.sin(this.time * 0.21) * 0.25 * DEG;
      if (this.pointer.active && !this.mobile) out.yaw += this.pointer.nx * 1.2 * DEG;
    }
    return out;
  }

  /** Where the room camera rests (what the normal update would aim for, minus focus). */
  private restPose(out: Camera): Camera {
    Object.assign(out, this.restCamera());
    if (this.vp.preset.browse) out.yaw = this.browseYaw;
    if (!this.opts.reducedMotion) {
      out.yaw += Math.sin(this.time * 0.11) * 0.22 * DEG;
      out.y += Math.sin(this.time * 0.17 + 1.3) * 0.004 * this.vp.R;
      out.z += Math.sin(this.time * 0.07) * 0.008 * this.vp.R;
    }
    return out;
  }

  private updateViewCamera(dt: number): void {
    this.rigOrbit += (this.rigOrbitTarget - this.rigOrbit) * damp(5, dt);
    const pose = this.phase === "shelf" ? this.shelfPose(this.rigPoseCam) : this.rigPose(this.rigPoseCam);
    const mv = this.viewMove;
    if (!mv) {
      // Settled: follow orbit / shelf moves and sway.
      const k = damp(this.phase === "shelf" ? 3.2 : 4, dt);
      this.cam.x += (pose.x - this.cam.x) * k;
      this.cam.y += (pose.y - this.cam.y) * k;
      this.cam.z += (pose.z - this.cam.z) * k;
      this.cam.yaw += (pose.yaw - this.cam.yaw) * k;
      this.viewAmt = 1;
      this.applyStage();
      return;
    }
    const reduced = this.opts.reducedMotion;
    const inward = mv.to === "view";
    const far = this.phase === "shelf";
    mv.p = clamp(mv.p + dt / (reduced ? 0.35 : inward ? (far ? 1.95 : 1.75) : far ? 1.7 : 1.45), 0, 1);
    const to = inward ? pose : this.restPose(this.rigRestCam);
    const e = easeInOutCubic(mv.p);
    if (reduced) lerpCamera(mv.from, to, e, this.cam);
    else {
      // In: turn and push toward the target, then settle the height. Out: height first, then pull back.
      const ey = easeInOutCubic(inward ? clamp((mv.p - 0.18) / 0.82, 0, 1) : clamp(mv.p / 0.8, 0, 1));
      const eyaw = easeInOutCubic(inward ? clamp(mv.p / (far ? 0.7 : 0.85), 0, 1) : clamp((mv.p - 0.1) / 0.9, 0, 1));
      this.cam.x = lerp(mv.from.x, to.x, e);
      this.cam.z = lerp(mv.from.z, to.z, e);
      this.cam.y = lerp(mv.from.y, to.y, ey);
      this.cam.yaw = lerp(mv.from.yaw, to.yaw, eyaw);
    }
    this.viewAmt = inward ? e : 1 - e;
    this.applyStage();
    if (mv.p < 1) return;
    this.viewMove = null;
    if (!inward) {
      this.viewAmt = 0;
      this.phase = "room";
      this.opts.onPhase?.("room");
    }
    mv.resolve();
  }

  // ------------------------------------------------------------------ frame

  private tick(dt: number, now: number): void {
    for (const h of this.hooks) h(dt);
    if (!this.vp) return;
    this.time += dt;
    if (this.phase === "playing") return;

    if (this.phase === "intro" && !this.introHeld) {
      this.introAt += dt;
      if (this.introAt >= this.introEnd) {
        this.phase = "room";
        this.opts.onPhase?.("room");
      }
    }

    this.updateCamera(dt);
    this.proj.set(this.cam, this.vp);
    this.updateScreens(dt);
    this.renderPreviews(now);
    this.renderBloom();
    this.renderReflection();
    this.updateGamer();
    this.updateCard();
    this.updateCursor(dt);
    this.renderDust(dt);
    this.updateTransition(dt);
    if (this.opts.afterFrame && (this.phase as Phase) !== "playing") {
      const info = this.frameInfo;
      for (const s of this.screens) this.lightArr[s.slot.index] = this.brightness(s);
      info.cam = this.cam;
      info.room = this.sRoom < 0 ? 1 : this.sRoom;
      info.fg = this.foregroundOpacity;
      info.focusId = this.focusId;
      info.screenCount = this.layout ? this.layout.slots.length : 0;
      info.atlasDirty = this.atlasDirty;
      info.rig = this.phase === "rig" ? this.viewAmt : 0;
      info.shelf = this.phase === "shelf" ? this.viewAmt : 0;
      this.opts.afterFrame(info);
      this.atlasDirty = false;
    }
  }

  private restCamera(): Camera {
    const R = this.vp.R;
    return { x: 0, y: 0, z: this.vp.preset.camBack * R, yaw: 0 };
  }

  private updateCamera(dt: number): void {
    const tr = this.trans;
    if (tr) return; // the transition drives the camera directly
    if (this.phase === "rig" || this.phase === "shelf") {
      this.updateViewCamera(dt);
      return;
    }
    if (this.introHeld) {
      this.applyStage();
      return;
    }
    this.viewAmt = 0;
    const R = this.vp.R;
    const t = this.target;
    const rest = this.restCamera();
    t.x = rest.x;
    t.y = rest.y;
    t.z = rest.z;
    t.yaw = 0;
    const reduced = this.opts.reducedMotion;

    if (this.vp.preset.browse) {
      if (!this.dragging) {
        const m = this.maxBrowseYaw();
        this.browseYaw += this.browseVel * dt;
        this.browseVel *= Math.exp(-dt * 4.5);
        if (this.browseYaw > m) this.browseYaw += (m - this.browseYaw) * damp(10, dt);
        if (this.browseYaw < -m) this.browseYaw += (-m - this.browseYaw) * damp(10, dt);
      }
      t.yaw = this.browseYaw;
    } else if (!reduced && this.pointer.active) {
      t.yaw += this.pointer.nx * 1.7 * DEG;
      t.x += this.pointer.nx * 0.012 * R;
      t.y += this.pointer.ny * 0.014 * R;
    }

    const f = this.focusId ? this.byId.get(this.focusId) : null;
    if (f && !this.vp.preset.browse && !reduced) {
      const k = this.focusGentle ? 0.04 : 0.09;
      t.yaw += clamp(f.slot.theta * k, -3.5 * DEG, 3.5 * DEG);
      t.z -= (this.focusGentle ? 0.008 : 0.02) * R;
      t.y += (f.slot.y - (this.layout.top + this.layout.bottom) / 2) * 0.04;
    }

    if (!reduced) {
      t.yaw += Math.sin(this.time * 0.11) * 0.22 * DEG;
      t.y += Math.sin(this.time * 0.17 + 1.3) * 0.004 * R;
      t.z += Math.sin(this.time * 0.07) * 0.008 * R;
    }

    const k = damp(this.dragging ? 14 : this.phase === "intro" ? 0.9 : 2.4, dt);
    this.cam.x += (t.x - this.cam.x) * k;
    this.cam.y += (t.y - this.cam.y) * k;
    this.cam.z += (t.z - this.cam.z) * k;
    this.cam.yaw += (t.yaw - this.cam.yaw) * (this.vp.preset.browse ? damp(this.dragging ? 18 : 7, dt) : k);
    this.applyStage();
  }

  private applyStage(): void {
    const str = stageTransform(this.cam, this.vp.F);
    if (str !== this.sStage) {
      this.dom.stage.style.transform = str;
      this.sStage = str;
    }
  }

  private dimFor(s: Scr): number {
    let d = 0;
    if (this.matches) d = Math.max(d, this.matches.has(s.id) ? 0 : 0.88);
    else if (this.searching) d = Math.max(d, 0.3);
    const fid = this.focusId;
    if (fid && fid !== s.id && (this.phase === "room" || this.phase === "intro")) {
      const f = this.byId.get(fid);
      if (f) {
        const p = this.layout.pitch;
        const dist = Math.hypot((s.slot.u - f.slot.u) / (p * 1.7), (s.slot.v - f.slot.v) / p);
        d = Math.max(d, this.focusGentle ? (dist < 1.6 ? 0.2 : 0.12) : dist < 1.6 ? 0.46 : 0.3);
      }
    }
    const tr = this.trans;
    if (tr && s.id !== tr.id) d = Math.max(d, 0.96 * smooth(0, 0.35, tr.p));
    if (this.viewAmt > 0) d = Math.max(d, 0.5 * this.viewAmt);
    return d;
  }

  private updateScreens(dt: number): void {
    const intro = this.phase === "intro";
    const tr = this.trans;
    const R = this.vp.R;
    const floorY = this.vp.preset.floorY * R;
    const W = this.vp.W;
    const H = this.vp.H;
    const dimK = damp(7, dt);

    for (const s of this.screens) {
      // Power-on (intro).
      if (s.power < 1) {
        const p = clamp((this.introAt - s.powerAt) / 0.38, 0, 1);
        s.power = this.phase === "intro" ? p : 1;
      }

      // Focus spring (slight overshoot for a physical feel).
      const focused = this.focusId === s.id && !intro;
      const target = tr && tr.id === s.id ? 1 : focused && !tr ? 1 : 0;
      const stiff = 190;
      const dampC = 21;
      s.liftV += ((target - s.lift) * stiff - s.liftV * dampC) * dt;
      s.lift += s.liftV * dt;
      if (Math.abs(s.lift) < 1e-4 && Math.abs(s.liftV) < 1e-4 && target === 0) s.lift = s.liftV = 0;
      if (tr && tr.id === s.id) s.rotBlend = 1 - smooth(0, 0.4, tr.p);
      else s.rotBlend += (1 - s.rotBlend) * damp(6, dt);

      s.dim += (this.dimFor(s) - s.dim) * dimK;

      // Transform.
      const L = s.lift;
      const d = LIFT * R * L;
      const sc = 1 + SCALE_UP * L;
      const rot = s.slot.rot + (s.slot.rotCam - s.slot.rot) * FACE * L * s.rotBlend;
      const cx = s.slot.cx + s.slot.nx * d;
      const cz = s.slot.cz + s.slot.nz * d;
      const str = `translate3d(${cx.toFixed(2)}px, ${s.slot.y.toFixed(2)}px, ${cz.toFixed(2)}px) rotateY(${rot.toFixed(5)}rad) scale(${sc.toFixed(4)})`;
      if (str !== s.sT) {
        s.el.style.transform = str;
        s.sT = str;
      }

      // Shade = darkness; CRT turn-on line during the intro.
      const lit = s.power * (1 - s.dim);
      const shade = Math.round(clamp(1 - lit, 0, 1) * 1000) / 1000;
      if (shade !== s.sShade && s.shade) {
        s.shade.style.opacity = String(shade);
        s.sShade = shade;
      }
      let cv = "";
      if (s.power < 1) {
        const on = clamp(s.power / 0.32, 0, 1);
        cv = `scaleY(${(0.035 + 0.965 * easeOutCubic(on)).toFixed(3)})|brightness(${(1 + 2.4 * (1 - on)).toFixed(2)})`;
      } else if (L > 0.002) {
        cv = `|brightness(${(1 + 0.22 * L).toFixed(3)}) saturate(${(1 + 0.15 * L).toFixed(3)})`;
      }
      if (cv !== s.sCanvas) {
        const [tf, fl] = cv.split("|");
        s.canvas.style.transform = tf || "";
        s.canvas.style.filter = fl || "";
        s.sCanvas = cv;
      }
      // Same numbers as the CSS transform, for the WebGL floor reflection.
      if (this.atlas) {
        const o = s.slot.index * SCREEN_STRIDE;
        const on = s.power < 1 ? clamp(s.power / 0.32, 0, 1) : 1;
        const crtY = s.power < 1 ? 0.035 + 0.965 * easeOutCubic(on) : 1;
        const boost = (s.power < 1 ? 1 + 2.4 * (1 - on) : 1) * (1 + 0.22 * L);
        const arr = this.screenArr;
        arr[o] = cx;
        arr[o + 1] = s.slot.y;
        arr[o + 2] = cz;
        arr[o + 3] = rot;
        arr[o + 4] = s.slot.w * sc;
        arr[o + 5] = s.slot.h * sc * crtY;
        arr[o + 6] = s.power * (1 - s.dim) * (1 + 0.5 * L) * boost;
        arr[o + 7] = 0;
      }

      const isF = target > 0.5;
      if (isF !== s.sFocus) {
        s.el.classList.toggle("is-focused", isF);
        s.sFocus = isF;
      }

      // Projection (screen bbox + mirrored bbox for the floor).
      this.projectScreen(s, cx, cz, rot, sc, floorY);
      s.visible = s.ok && s.x1 > -W * 0.1 && s.x0 < W * 1.1 && s.y1 > -H * 0.1 && s.y0 < H * 1.1;
    }

    // Architecture dimming via an inherited custom property.
    let room = 1;
    if (this.searching) room = 0.55;
    if (tr) room = Math.min(room, 1 - 0.9 * smooth(0.05, 0.45, tr.p));
    if (this.viewAmt > 0) room = Math.min(room, 1 - 0.3 * this.viewAmt);
    if (this.phase === "intro" && !this.opts.reducedMotion) room *= smooth(0.2, 1.6, this.introAt);
    room = Math.round(room * 100) / 100;
    if (room !== this.sRoom) {
      this.dom.stage.style.setProperty("--room", String(room));
      this.sRoom = room;
    }
  }

  private projectScreen(s: Scr, cx: number, cz: number, rot: number, sc: number, floorY: number): void {
    const hw = (s.slot.w * sc) / 2;
    const hh = (s.slot.h * sc) / 2;
    const ax = Math.cos(rot) * hw;
    const az = -Math.sin(rot) * hw;
    const P = this.P;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let ok = true;
    let mx0 = Infinity;
    let my0 = Infinity;
    let mx1 = -Infinity;
    let my1 = -Infinity;
    let mok = true;
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1;
      const sy = i & 2 ? 1 : -1;
      const px = cx + sx * ax;
      const pz = cz + sx * az;
      const py = s.slot.y + sy * hh;
      if (ok && this.proj.project(px, py, pz, P)) {
        if (i === 0) {
          s.tx0 = P.x;
          s.ty0 = P.y;
        } else if (i === 1) {
          s.tx1 = P.x;
          s.ty1 = P.y;
        }
        if (P.x < x0) x0 = P.x;
        if (P.x > x1) x1 = P.x;
        if (P.y < y0) y0 = P.y;
        if (P.y > y1) y1 = P.y;
      } else ok = false;
      if (mok && this.proj.project(px, 2 * floorY - py, pz, P)) {
        if (P.x < mx0) mx0 = P.x;
        if (P.x > mx1) mx1 = P.x;
        if (P.y < my0) my0 = P.y;
        if (P.y > my1) my1 = P.y;
      } else mok = false;
    }
    s.ok = ok;
    s.x0 = x0;
    s.y0 = y0;
    s.x1 = x1;
    s.y1 = y1;
    s.mok = mok;
    s.mx0 = mx0;
    s.my0 = my0;
    s.mx1 = mx1;
    s.my1 = my1;
  }

  // ------------------------------------------------------------------ previews

  private renderPreviews(now: number): void {
    const t0 = performance.now();
    const fps = this.opts.reducedMotion ? 2 : this.mobile ? 20 : 30;
    const minGap = 1 / fps;
    const focus = this.focusId;
    const tr = this.trans;
    // Stalest first; the focused screen gets double rate.
    const order = this.screens
      .filter((s) => s.visible && (s.power > 0 || this.introAt > s.powerAt - 0.4) && s.dim < 0.985)
      .sort((a, b) => a.lastDraw - b.lastDraw);
    for (const s of order) {
      const gap = s.id === focus || (tr && tr.id === s.id) ? minGap / 2 : minGap;
      if (this.time - s.lastDraw < gap * 0.92) continue;
      if (performance.now() - t0 > this.budgetMs && s.ready) break;
      if (!s.ready) {
        this.setupScreen(s);
        if (performance.now() - t0 > this.budgetMs) break;
      }
      this.drawScreen(s);
    }
    // Keep warming up scenes that aren't visible yet (mobile look-around).
    if (performance.now() - t0 < this.budgetMs * 0.5) {
      for (const s of this.screens) {
        if (!s.ready) {
          this.setupScreen(s);
          if (performance.now() - t0 > this.budgetMs * 0.5) break;
        }
      }
    }
    void now;
  }

  private setupScreen(s: Scr): void {
    try {
      s.state = s.scene.setup ? s.scene.setup(rng(hash(s.id))) : undefined;
    } catch (err) {
      console.warn(`[spawnpoint] preview setup failed for ${s.id}`, err);
      s.scene = placeholder(s.id) as Scene<unknown>;
      s.state = s.scene.setup?.(rng(hash(s.id)));
    }
    s.ready = true;
  }

  private drawScreen(s: Scr): void {
    if (!s.ctx) return;
    s.lastDraw = this.time;
    const t = this.opts.reducedMotion ? 1.5 + s.offset : this.time + s.offset;
    try {
      s.ctx.globalAlpha = 1;
      s.ctx.globalCompositeOperation = "source-over";
      s.scene.draw(s.ctx, t, s.state);
      if (this.atlasCtx) {
        const i = s.slot.index;
        this.atlasCtx.drawImage(s.canvas, (i % ATLAS_COLS) * CELL_W, Math.floor(i / ATLAS_COLS) * CELL_H);
        this.atlasDirty = true;
      }
    } catch (err) {
      console.warn(`[spawnpoint] preview draw failed for ${s.id}`, err);
      s.scene = placeholder(s.id) as Scene<unknown>;
      s.state = s.scene.setup?.(rng(hash(s.id)));
    }
  }

  // ------------------------------------------------------------------ light

  private brightness(s: Scr): number {
    return s.power * (1 - s.dim) * (1 + 0.5 * s.lift);
  }

  private renderBloom(): void {
    const ctx = this.bctx;
    if (!ctx) return;
    const cw = this.dom.bloom.width;
    const ch = this.dom.bloom.height;
    const k = cw / this.vp.W;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    for (const s of this.screens) {
      if (!s.visible) continue;
      // The focused screen's glow swells only a little: the lift already brightens it on the wall.
      const b = s.power * (1 - s.dim) * (1 + 0.2 * s.lift);
      if (b < 0.02) continue;
      const grow = 0.06 + 0.08 * s.lift;
      const w = (s.x1 - s.x0) * k;
      const h = (s.y1 - s.y0) * k;
      ctx.globalAlpha = clamp(b * 0.62, 0, 1);
      ctx.drawImage(s.canvas, s.x0 * k - w * grow, s.y0 * k - h * grow, w * (1 + grow * 2), h * (1 + grow * 2));
    }
    ctx.globalAlpha = 1;
    // Keep it off the ceiling: erase everything above each top-row screen's (slanted) top edge, feathered over the
    // top tenth of the screen so the CSS blur has little left to push back up past the edge.
    ctx.globalCompositeOperation = "destination-out";
    for (const s of this.screens) {
      if (!s.visible || !s.ok || s.slot.row !== 0) continue;
      const ax = s.tx0 * k;
      const ay = s.ty0 * k;
      const bx = s.tx1 * k;
      const by = s.ty1 * k;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const ex = (bx - ax) / len;
      const ey = (by - ay) / len;
      // Unit normal pointing down the screen (+y); overhang the corners a little to close the gaps between screens.
      const nx = ex >= 0 ? -ey : ey;
      const ny = ex >= 0 ? ex : -ex;
      const feather = (s.y1 - s.y0) * k * 0.1;
      const pad = len * 0.04;
      const lx = ax - ex * pad;
      const ly = ay - ey * pad;
      const rx = bx + ex * pad;
      const ry = by + ey * pad;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const fade = ctx.createLinearGradient(mx, my, mx + nx * feather, my + ny * feather);
      fade.addColorStop(0, "#000");
      fade.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fade;
      ctx.beginPath();
      ctx.moveTo(lx + nx * feather, ly + ny * feather);
      ctx.lineTo(rx + nx * feather, ry + ny * feather);
      ctx.lineTo(rx, -1);
      ctx.lineTo(lx, -1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private renderReflection(): void {
    if (!this.reflection2D) return;
    const ctx = this.rctx;
    const soft = this.sctx;
    if (!ctx || !soft) return;
    const cw = this.dom.reflect.width;
    const ch = this.dom.reflect.height;
    const k = cw / this.vp.W;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    let top = ch;
    for (const s of this.screens) {
      if (!s.mok || !s.visible) continue;
      const b = this.brightness(s);
      if (b < 0.02) continue;
      const x = s.mx0 * k;
      const y0 = s.my0 * k;
      const w = (s.mx1 - s.mx0) * k;
      const h = (s.my1 - s.my0) * k;
      if (y0 > ch || x > cw || x + w < 0) continue;
      top = Math.min(top, y0);
      ctx.globalAlpha = clamp(b * 0.9, 0, 1);
      ctx.save();
      ctx.translate(x, y0 + h);
      ctx.scale(1, -1);
      ctx.drawImage(s.canvas, 0, 0, w, h);
      ctx.restore();
    }
    // The gamer blocks the reflections behind them.
    const g = this.gamerProj;
    if (this.gamerImg && g.ok) {
      const box = this.opts.gamerBox;
      const sc = g.scale * k;
      ctx.globalAlpha = 0.92 * this.foregroundOpacity;
      ctx.globalCompositeOperation = "destination-out";
      ctx.save();
      ctx.translate(g.x * k, g.y * k);
      ctx.scale(sc, -sc * 0.92);
      ctx.drawImage(this.gamerImg, -box.footX, -box.footY, box.w, box.h);
      ctx.restore();
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;

    // Soft, rippled copy: blurrier and wavier toward the camera.
    const sw = this.dom.reflectSoft.width;
    const sh = this.dom.reflectSoft.height;
    soft.clearRect(0, 0, sw, sh);
    soft.imageSmoothingEnabled = true;
    const sk = sw / cw;
    const start = Math.max(0, Math.floor(top * sk) - 2);
    const strips = 22;
    const stripH = Math.max(1, (sh - start) / strips);
    for (let i = 0; i < strips; i++) {
      const y = start + i * stripH;
      const depth = i / strips;
      const off = this.opts.reducedMotion ? 0 : Math.sin(i * 1.7 + this.time * 1.1) * depth * depth * 3.2;
      soft.drawImage(this.dom.reflect, 0, y / sk, cw, stripH / sk, off, y, sw, stripH + 0.5);
    }
  }

  // ------------------------------------------------------------------ foreground

  private gamerProj = { ok: false, x: 0, y: 0, scale: 1 };
  private foregroundOpacity = 1;

  private updateGamer(): void {
    const p = this.vp.preset;
    const R = this.vp.R;
    const box = this.opts.gamerBox;
    const P = this.P;
    const ok = this.proj.project(0, p.floorY * R, p.gamerZ * R, P);
    this.gamerProj.ok = ok;
    if (ok) {
      const scale = (p.gamerHeight * R * P.s) / box.figureH;
      this.gamerProj.x = P.x;
      this.gamerProj.y = P.y;
      this.gamerProj.scale = scale;
      const str = `translate3d(${(P.x - box.footX).toFixed(2)}px, ${(P.y - box.footY).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      if (str !== this.sGamer) {
        this.dom.gamer.style.transform = str;
        this.sGamer = str;
      }
    }
    let op = 1;
    if (this.trans) op = 1 - smooth(0, 0.4, this.trans.p);
    if (this.phase === "intro" && !this.opts.reducedMotion) op *= smooth(0.1, 1.4, this.introAt);
    this.foregroundOpacity = op;
    const r = Math.round(op * 100) / 100;
    if (r !== this.sGamerOpacity) {
      this.dom.foreground.style.opacity = String(r);
      this.sGamerOpacity = r;
    }
  }

  private updateCard(): void {
    const id = this.focusId;
    const s = id ? this.byId.get(id) : null;
    if (!s || !s.ok || this.trans || this.phase === "playing") return;
    const { W, H } = this.vp;
    const { w, h } = this.cardSize;
    const gap = 12;
    const cx = clamp((s.x0 + s.x1) / 2, w / 2 + 16, W - w / 2 - 16);
    const below = s.y1 + gap + h < H - 84;
    const y = below ? s.y1 + gap : s.y0 - gap - h;
    const str = `translate3d(${cx.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (str !== this.sCard) {
      this.dom.card.style.transform = str;
      this.dom.card.dataset.place = below ? "below" : "above";
      this.sCard = str;
    }
  }

  private updateCursor(dt: number): void {
    const p = this.pointer;
    if (!p.active) return;
    const k = this.opts.reducedMotion ? 1 : damp(26, dt);
    p.cx += (p.x - p.cx) * k;
    p.cy += (p.y - p.cy) * k;
    const str = `translate3d(${p.cx.toFixed(1)}px, ${p.cy.toFixed(1)}px, 0)`;
    if (str !== this.sCursor) {
      this.dom.cursor.style.transform = str;
      this.sCursor = str;
    }
  }

  private makeMotes(): void {
    const r = rng(7);
    const n = this.opts.reducedMotion ? 0 : this.mobile ? 26 : 56;
    const { W, H } = this.vp;
    this.motes = Array.from({ length: n }, () => ({
      x: r() * W,
      y: r() * H,
      r: 0.5 + Math.pow(r(), 3) * 2.4,
      vy: 4 + r() * 9,
      sway: 4 + r() * 10,
      phase: r() * Math.PI * 2,
    }));
  }

  private renderDust(dt: number): void {
    const ctx = this.dctx;
    if (!ctx || !this.motes.length) return;
    this.dustClock += dt;
    if (this.dustClock < 1 / 30) return;
    const step = this.dustClock;
    this.dustClock = 0;
    const cw = this.dom.dust.width;
    const ch = this.dom.dust.height;
    const sx = cw / this.vp.W;
    const sy = ch / this.vp.H;
    ctx.clearRect(0, 0, cw, ch);
    const midY = this.vp.oy * 0.7;
    const t = this.time;
    for (const m of this.motes) {
      m.y -= m.vy * step;
      m.x += Math.sin(t * 0.3 + m.phase) * m.sway * step;
      if (m.y < -10) {
        m.y = this.vp.H + 10;
        m.x = Math.random() * this.vp.W;
      }
      const lit = Math.exp(-Math.pow((m.y - midY) / (this.vp.H * 0.55), 2));
      const tw = 0.55 + 0.45 * Math.sin(t * 0.9 + m.phase * 3);
      const a = (0.1 + 0.5 * lit) * tw * (m.r > 1.6 ? 0.45 : 1);
      if (a < 0.02) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ffe9d2";
      ctx.beginPath();
      ctx.arc(m.x * sx, m.y * sy, m.r * sx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ transition

  private updateTransition(dt: number): void {
    const tr = this.trans;
    const portal = this.dom.portal;
    if (!tr) {
      if (this.sPortal !== "hidden") {
        portal.style.visibility = "hidden";
        this.sPortal = "hidden";
      }
      if (this.sDim !== 0) {
        this.dom.dim.style.opacity = "0";
        this.sDim = 0;
      }
      return;
    }
    const dir = tr.kind === "launch" ? 1 : -1;
    tr.p = clamp(tr.p + (dir * dt) / tr.dur, 0, 1);
    const p = tr.p;
    const reduced = this.opts.reducedMotion;

    // Camera: turn to face the screen first, then push in.
    if (!reduced) {
      const a = easeInOutCubic(clamp(p / 0.55, 0, 1));
      const b = easeInOutCubic(clamp((p - 0.04) / 0.96, 0, 1));
      this.cam.yaw = lerp(tr.from.yaw, tr.to.yaw, a);
      this.cam.x = lerp(tr.from.x, tr.to.x, b);
      this.cam.y = lerp(tr.from.y, tr.to.y, b);
      this.cam.z = lerp(tr.from.z, tr.to.z, b);
      this.applyStage();
    }

    // Portal: glued to the (now frontal) screen, then expands to the viewport.
    const s = this.byId.get(tr.id);
    const { W, H } = this.vp;
    const detach = reduced ? 0 : 0.58;
    if (s && p > detach && s.ok) {
      const u = reduced ? easeInOutCubic(p) : easeInOutCubic((p - detach) / (1 - detach));
      const x = lerp(s.x0, 0, u);
      const y = lerp(s.y0, 0, u);
      const w = lerp(s.x1 - s.x0, W, u);
      const h = lerp(s.y1 - s.y0, H, u);
      const radius = lerp(3, 0, u);
      const str = `${x.toFixed(1)},${y.toFixed(1)},${w.toFixed(1)},${h.toFixed(1)}`;
      if (str !== this.sPortal) {
        portal.style.visibility = "visible";
        portal.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
        portal.style.width = `${w.toFixed(2)}px`;
        portal.style.height = `${h.toFixed(2)}px`;
        portal.style.borderRadius = `${radius.toFixed(2)}px`;
        this.sPortal = str;
      }
      if (this.pctx) {
        this.pctx.imageSmoothingEnabled = false;
        this.pctx.drawImage(s.canvas, 0, 0);
      }
    } else if (this.sPortal !== "hidden") {
      portal.style.visibility = "hidden";
      this.sPortal = "hidden";
    }

    const dim = Math.round((reduced ? smooth(0.3, 0.9, p) : smooth(0.6, 0.95, p)) * 100) / 100;
    if (dim !== this.sDim) {
      this.dom.dim.style.opacity = String(dim);
      this.sDim = dim;
    }

    const done = (dir > 0 && p >= 1) || (dir < 0 && p <= 0);
    if (!done) return;
    this.trans = null;
    if (tr.kind === "launch") {
      this.phase = "playing";
      this.dom.scene.style.visibility = "hidden";
      this.dom.bloom.style.visibility = "hidden";
      // Keep the portal up (full-screen preview) until the game fades in.
      portal.style.visibility = "visible";
      this.sPortal = "full";
      this.opts.onPhase?.("playing");
    } else {
      this.phase = "room";
      Object.assign(this.cam, tr.from);
      this.applyStage();
      this.opts.onPhase?.("room");
    }
    tr.resolve();
  }
}

export function gameAccent(id: string | null): string {
  return (id && GAME_BY_ID[id]?.accent) || "#9fb4ff";
}
