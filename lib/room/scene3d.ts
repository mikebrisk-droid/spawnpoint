import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FloorReflection, LAYER_FLOOR, LAYER_NOREFL, type ReflectionParams } from "./reflection";
import { GAME_BY_ID } from "../games";
import { CASE_MOUNT, caseModelUrl } from "./cases";
import { SHELF_R, SHELF_UNITS, cabinetSpots, unitItems, unitTheta, type ShelfItem } from "./shelves";
import { METALS, TROPHY_BY_ID, TROPHY_SHAPES, type Metal } from "./trophies";
import { MOODS, type Mood } from "./moods";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Camera } from "./camera";
import type { Viewport } from "./config";
import type { WallLayout } from "./layout";

/**
 * The physical room, rendered with three.js in two transparent layers that
 * sandwich the DOM screen wall:
 *
 *   back canvas  — architecture behind/around the wall (shell, shelves, pillars)
 *   [DOM]        — the CSS 3D screens, bloom and floor reflection
 *   front canvas — things standing in the room (gamer, furniture)
 *
 * Both use a camera that reproduces the CSS perspective exactly (including the
 * off-centre perspective origin), so the WebGL room and the DOM screens stay
 * locked together through parallax, look-around and the launch push-in.
 * World units are CSS px; Blender models (metres) are scaled by R / 5.
 */

const BACK = 1;
const FRONT = 2;
const METRES_PER_R = 5;
const DEG = Math.PI / 180;

export interface FrameInfo {
  cam: Camera;
  /** Light output per wall slot index (0 = dark, ~1 = lit, >1 = focused). */
  light: Float32Array;
  room: number;
  fg: number;
  focusId: string | null;
  /** Per slot index, SCREEN_STRIDE floats (see reflection.ts), matching the CSS transforms this frame. */
  screens: Float32Array;
  screenCount: number;
  /** Preview atlas (8×8 cells of 160×90) and whether any cell changed this frame. */
  atlas: HTMLCanvasElement | null;
  atlasDirty: boolean;
  /** 0..1: how far the camera has moved into the rig (case picker) view. */
  rig: number;
  /** 0..1: how far the camera has moved into the shelf view. */
  shelf: number;
}

type PropName =
  | "gamer"
  | "couch"
  | "stairs"
  | "pillar"
  | "ring"
  | "console"
  | "speaker"
  | "lamp"
  | "plant"
  | "shelf"
  | "cabinet"
  | "statue";

interface Placement {
  name: PropName;
  layer: number;
  /** Polar placement on the floor (angle around the axis, radius × R)… */
  theta?: number;
  r?: number;
  /** …or explicit position (× R, CSS axes: z toward the viewer). */
  x?: number;
  z?: number;
  /** Height offset × R from the floor (or from the ceiling when `ceiling`). */
  dy?: number;
  ceiling?: boolean;
  /** Extra yaw (radians). With polar placement the prop faces the axis. */
  yaw?: number;
  facing?: "axis" | "wall" | "free";
  scale?: number;
  mirror?: boolean;
  /** Shelf unit id (lib/room/shelves.ts). */
  unit?: string;
}

function placements(arc: number, p: Viewport["preset"]): Placement[] {
  const a = arc;
  const list: Placement[] = [
    { name: "gamer", layer: FRONT, x: 0, z: p.gamerZ, facing: "free" },
    { name: "pillar", layer: BACK, theta: -(a + 4.5 * DEG), r: 0.965 },
    { name: "pillar", layer: BACK, theta: a + 4.5 * DEG, r: 0.965 },
    ...SHELF_UNITS.map<Placement>((u) => ({
      name: u.kind === "cabinet" ? "cabinet" : "shelf",
      layer: BACK,
      theta: unitTheta(u, a),
      r: SHELF_R,
      mirror: u.mirror,
      unit: u.id,
    })),
    { name: "ring", layer: BACK, x: 0, z: -0.5, ceiling: true, facing: "free", scale: 0.82 },
    { name: "console", layer: BACK, theta: -26 * DEG, r: 0.9 },
    { name: "console", layer: BACK, theta: 26 * DEG, r: 0.9 },
    // Floor-standing towers in front of the pillars, beyond the screens, facing the room.
    { name: "speaker", layer: FRONT, theta: -(a + 7.5 * DEG), r: 0.8, scale: 1.12 },
    { name: "speaker", layer: FRONT, theta: a + 7.5 * DEG, r: 0.8, scale: 1.12 },
    // Decor in front of the shelves, placed so nothing intersects a shelf, pillar or speaker
    // (footprints checked top-down for every preset; see SHELF_UNITS).
    { name: "statue", layer: FRONT, theta: -(a + 20 * DEG), r: 0.76, scale: 0.92 },
    { name: "couch", layer: FRONT, x: -0.88, z: -0.5, yaw: 0.42, facing: "free" },
    { name: "stairs", layer: FRONT, theta: a + 87 * DEG, r: 0.86, yaw: Math.PI / 2 },
    { name: "lamp", layer: FRONT, theta: a + 26 * DEG, r: 0.84, yaw: Math.PI },
    { name: "plant", layer: FRONT, theta: a + 38 * DEG, r: 0.72 },
  ];
  if (p.browse) {
    // Narrow viewports: keep the floor clear around the gamer.
    return list.filter((l) => l.name !== "couch" && l.name !== "lamp");
  }
  return list;
}

/** Props that never animate: merged per material at load to cut draw calls. */
const STATIC_PROPS = new Set<PropName>(["shelf", "cabinet", "statue", "console", "speaker", "pillar", "ring", "stairs", "couch", "plant", "lamp"]);

/** Props standing between the room and the shelves: they fade out in shelf view. */
const SHELF_OCCLUDERS = new Set<PropName>(["statue", "speaker", "plant", "lamp", "stairs", "couch"]);

/** Props whose warm LEDs ("led_warm") follow the lighting mood; "led_mood" (chair and speaker strips) does in any model. */
const GLOW_PROPS = new Set<PropName>(["shelf", "cabinet", "pillar", "lamp"]);

interface MoodLight {
  glow: THREE.Color;
  light: THREE.Color;
  strip: THREE.Color;
  sky: THREE.Color;
  rgb: THREE.Color;
  level: number;
  bulb: number;
}

const moodLight = (m: Mood): MoodLight => ({
  glow: new THREE.Color(m.glow),
  light: new THREE.Color(m.light),
  strip: new THREE.Color(m.strip),
  sky: new THREE.Color(m.sky),
  rgb: new THREE.Color(m.rgb),
  level: m.level ?? 1,
  bulb: m.bulb ?? 1,
});

/** The house strip color: the ceiling ring's LEDs are tinted by the mood's strip relative to it. */
const HOUSE_STRIP = new THREE.Color(MOODS[0].strip);

/** Speaker drivers stay separate so they can move with the music. */
const DRIVER = /(woofer_[ab]|mid)_(cone|cap)$|^subwoofer_cone$/;

function mergeStatic(root: THREE.Object3D): THREE.Object3D {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const kept: THREE.Object3D[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && DRIVER.test(m.name)) {
      const k = m.clone();
      new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld).decompose(k.position, k.quaternion, k.scale);
      kept.push(k);
      return;
    }
    if (!m.isMesh || Array.isArray(m.material)) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    // Only position + normal survive; materials here are untextured.
    for (const name of Object.keys(geo.attributes)) if (name !== "position" && name !== "normal") geo.deleteAttribute(name);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const g = geo.index ? geo.toNonIndexed() : geo;
    const key = m.material.uuid;
    if (!groups.has(key)) groups.set(key, { material: m.material, geos: [] });
    groups.get(key)!.geos.push(g);
  });
  const out = new THREE.Group();
  out.name = root.name;
  for (const { material, geos } of groups.values()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = (material.name || "part") + "_merged";
    out.add(mesh);
  }
  for (const k of kept) out.add(k);
  return out;
}

const easeOutBack = (t: number) => {
  const c1 = 1.1;
  const u = t - 1;
  return 1 + (c1 + 1) * u * u * u + c1 * u * u;
};
const smooth01 = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Accent LEDs of a case that has just been swapped in: dark, a flicker, then on. */
function bootPower(t: number): number {
  if (t < 0.32) return 0;
  if (t < 0.4) return 0.9;
  if (t < 0.47) return 0.12;
  return smooth01(0.47, 0.9, t);
}

function findMaterial(root: THREE.Object3D, name: string): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!found && m && !Array.isArray(m) && m.name === name) found = m;
  });
  return found;
}

function radialTexture(inner: string, outer: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RoomScene3D {
  private back: THREE.WebGLRenderer;
  private front: THREE.WebGLRenderer;
  private backCanvas: HTMLCanvasElement;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera();
  private shell = new THREE.Group();
  private props = new THREE.Group();
  private wallLights: THREE.RectAreaLight[] = [];
  private sectors: { a0: number; a1: number }[] = [];
  private rim: THREE.SpotLight;
  private shelfLights: THREE.PointLight[] = [];
  private templates = new Map<PropName, THREE.Object3D>();
  private accentMats: THREE.MeshStandardMaterial[] = [];
  private accent = new THREE.Color("#8fa2ff");
  private target = new THREE.Color();
  private gameColors: THREE.Color[] = [];
  private vp?: Viewport;
  private layout?: WallLayout;
  private sBackOpacity = -1;
  private tmp = new THREE.Color();
  private loader = new GLTFLoader();
  /** Debug: current head turn (radians). */
  get headTurn() {
    return { yaw: this.headYaw, pitch: this.headPitch, heads: this.heads.length };
  }
  private heads: { node: THREE.Object3D; rest: THREE.Quaternion; mirrored: boolean }[] = [];
  private drivers: {
    node: THREE.Object3D;
    base: THREE.Vector3;
    center: THREE.Vector3;
    dir: THREE.Vector3;
    travel: number;
    grow: number;
    band: "bass" | "mid";
  }[] = [];
  private tmpV = new THREE.Vector3();
  private music = { bass: 0, mid: 0 };
  private headYaw = 0;
  private headPitch = 0;
  private gamerPos = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler(0, 0, 0, "YXZ");
  private mobile = false;
  private disposed = false;
  private reflection: FloorReflection;
  private floorMesh: THREE.Mesh | null = null;
  private reduced = false;
  private lastFrame = 0;
  private loadsTotal = 0;
  private loadsDone = 0;
  private progress: ((done: number, total: number) => void) | null = null;

  // The player's PC case, standing on a mount inside the gamer set.
  private caseTpls = new Map<string, THREE.Object3D>();
  private caseBoxes = new Map<string, THREE.Box3>();
  private caseAccents = new Map<string, THREE.MeshStandardMaterial[]>();
  private caseLoading = new Set<string>();
  private caseId: string | null = null;
  private caseAnimate = false;
  private caseMount: THREE.Group | null = null;
  private caseCur: { obj: THREE.Object3D; id: string; t: number } | null = null;
  private caseOut: { obj: THREE.Object3D; id: string; t: number } | null = null;
  private caseKey: THREE.SpotLight;
  private caseHover = false;
  private caseHoverAmt = 0;
  private hotspot: HTMLElement | null = null;
  private sHotspot = "";
  private corner = new THREE.Vector3();

  // Shelves and trophy cabinets.
  private units = new Map<string, THREE.Object3D>();
  private fadeMats: THREE.Material[] = [];
  private fadeProps: THREE.Object3D[] = [];
  private trophyShapes = new Map<string, THREE.Object3D>();
  private trophyCombos = new Map<string, THREE.Object3D>();
  private tierMats = new Map<Metal, THREE.MeshStandardMaterial>();
  private cabinet: Record<string, string> = {};
  private trophyGroups: THREE.Object3D[] = [];
  private figureTpls = new Map<string, THREE.Object3D>();
  private figureGroups: THREE.Object3D[] = [];
  private shelfKey: THREE.SpotLight;
  private shelfFocus: { unit: string; item: ShelfItem } | null = null;
  private shelfKeyAmt = 0;
  private shelfHotspots = new Map<string, HTMLElement>();
  private shelfHotspot = new Map<string, string>();
  private tmpP = new THREE.Vector3();

  // Lighting mood, set by clicking the floor lamp (see moods.ts).
  private hemi: THREE.HemisphereLight;
  private lampLight: THREE.PointLight;
  private glowMats: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
  private ringMats: { mat: THREE.MeshStandardMaterial; emissive: THREE.Color; color: THREE.Color; base: number }[] = [];
  private lampMat: THREE.MeshStandardMaterial | null = null;
  private stripMat: THREE.MeshBasicMaterial | null = null;
  /** The globe in the lamp model's own space, and the placed lamp. */
  private lampGlobe: THREE.Box3 | null = null;
  private lampObj: THREE.Object3D | null = null;
  private lampHover = false;
  private lampHoverAmt = 0;
  private lampHotspot: HTMLElement | null = null;
  private sLampHotspot = "";
  private moodNow = moodLight(MOODS[0]);
  private moodTo = moodLight(MOODS[0]);
  private tmpBox = new THREE.Box3();

  constructor(back: HTMLCanvasElement, front: HTMLCanvasElement, opts: { mobile: boolean; reducedMotion?: boolean }) {
    this.mobile = opts.mobile;
    this.reduced = !!opts.reducedMotion;
    this.backCanvas = back;
    const common = { antialias: true, powerPreference: "high-performance" as const, alpha: true };
    this.back = new THREE.WebGLRenderer({ canvas: back, ...common });
    this.front = new THREE.WebGLRenderer({ canvas: front, ...common });
    for (const r of [this.back, this.front]) {
      r.setClearColor(0x000000, 0);
      r.toneMapping = THREE.AgXToneMapping;
      r.toneMappingExposure = 1.15;
      r.outputColorSpace = THREE.SRGBColorSpace;
    }
    RectAreaLightUniformsLib.init();

    // The scene matrix is the identity, except during the mirrored reflection pass.
    this.scene.matrixAutoUpdate = false;
    this.scene.matrix.identity();
    this.scene.add(this.shell, this.props);
    this.reflection = new FloorReflection(
      opts.mobile ? { rtScale: 0.5, tail: 1, atlasGapMs: 45 } : { rtScale: 0.75, tail: 3, atlasGapMs: 30 },
    );
    this.scene.add(this.reflection.screens);
    this.camera.matrixAutoUpdate = true;

    this.hemi = new THREE.HemisphereLight(0x1d2133, 0x050506, 0.6);
    this.hemi.layers.enableAll();
    this.scene.add(this.hemi);

    // The floor lamp's throw, in the mood's color. On every layer and never hidden (dark when there is no lamp).
    this.lampLight = new THREE.PointLight(0xffb070, 0, 0, 2);
    this.lampLight.layers.enableAll();
    this.scene.add(this.lampLight);

    this.rim = new THREE.SpotLight(0x8fa2ff, 0, 0, 0.17, 0.65, 0);
    this.rim.layers.set(FRONT);
    this.scene.add(this.rim, this.rim.target);

    // Spotlight on the focused shelf item. On every layer and never hidden, so each pass keeps its light set.
    this.shelfKey = new THREE.SpotLight(0xfff0dc, 0, 0, 0.2, 0.75, 0);
    this.shelfKey.layers.enableAll();
    this.scene.add(this.shelfKey, this.shelfKey.target);

    // Showroom key light on the PC case: up in the rig view and on hover.
    this.caseKey = new THREE.SpotLight(0xdfe6ff, 0, 0, 0.24, 0.9, 0);
    this.caseKey.layers.set(FRONT);
    this.scene.add(this.caseKey, this.caseKey.target);
  }

  /** Front-canvas-only lights; hidden in back passes so every pass keeps one light set. */
  private set frontLights(on: boolean) {
    this.rim.visible = on;
    this.caseKey.visible = on;
  }

  // ---------------------------------------------------------------- setup

  configure(vp: Viewport, layout: WallLayout): void {
    this.vp = vp;
    this.layout = layout;
    const dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 1.6);
    for (const r of [this.back, this.front]) {
      r.setPixelRatio(dpr);
      r.setSize(vp.W, vp.H, false);
    }
    this.gameColors = layout.slots.map((s) => {
      const g = GAME_BY_ID[s.id];
      const c = new THREE.Color(g.accent);
      // Screens read brighter and more mixed than their accent alone.
      const pal = g.palette.map((h) => new THREE.Color(h));
      const light = pal.reduce((best, x) => (x.getHSL({ h: 0, s: 0, l: 0 }).l > best.getHSL({ h: 0, s: 0, l: 0 }).l ? x : best), pal[0]);
      return c.lerp(light, 0.3);
    });
    this.buildShell();
    this.placeProps();
    if (this.floorMesh) {
      this.floorMesh.updateMatrixWorld(true);
      this.reflection.configure(
        { W: vp.W, H: vp.H, ox: vp.ox, oy: vp.oy, F: vp.F, R: vp.R, floor: -vp.preset.floorY * vp.R },
        this.floorMesh.geometry,
        this.floorMesh.matrixWorld,
        this.back,
      );
    }
  }

  /** Model loading progress (loaded and shader-warmed, or failed), for the loading splash. */
  onLoadProgress(cb: ((done: number, total: number) => void) | null): void {
    this.progress = cb;
  }

  private loadStarted(): void {
    this.loadsTotal++;
  }

  private loadFinished(): void {
    this.loadsDone++;
    if (!this.disposed) this.progress?.(this.loadsDone, this.loadsTotal);
  }

  /** Start feeding the reflection from the engine's preview atlas. */
  setAtlas(atlas: HTMLCanvasElement): void {
    this.reflection.setAtlas(atlas);
  }

  /** Live-tune the floor (dev): window.__gl.reflectionParams = { f0: 0.2 } */
  set reflectionParams(p: Partial<ReflectionParams>) {
    Object.assign(this.reflection.params, p);
  }

  get reflectionParams(): ReflectionParams {
    return this.reflection.params;
  }

  load(base = "/models"): void {
    const names: PropName[] = ["gamer", "couch", "stairs", "pillar", "ring", "console", "speaker", "lamp", "plant", "shelf", "cabinet", "statue"];
    for (const name of names) {
      this.loadStarted();
      this.loader.load(
        `${base}/${name}.glb`,
        (gltf) => {
          if (this.disposed) return;
          const root = gltf.scene;
          for (const m of this.prepareMaterials(root)) if (!this.accentMats.includes(m)) this.accentMats.push(m);
          this.collectGlow(root, name);
          if (name === "ring") this.collectRing(root);
          // The collectibles come out of the shelf; each collection shelf stands its own set.
          const figures = name === "shelf" ? this.extractFigures(root) : null;
          const tpl = STATIC_PROPS.has(name) ? mergeStatic(root) : root;
          if (SHELF_OCCLUDERS.has(name)) {
            // Transparent from the start (opacity 1) so fading never recompiles a program.
            tpl.traverse((o) => {
              const m = (o as THREE.Mesh).material as THREE.Material | undefined;
              if (!m || this.fadeMats.includes(m)) return;
              m.transparent = true;
              this.fadeMats.push(m);
            });
          }
          // Compile every shader variant off the main thread before the prop appears.
          void Promise.all([this.warm(tpl), figures && this.warm(figures)]).then(() => {
            if (this.disposed) return;
            this.templates.set(name, tpl);
            this.placeProps();
            this.loadFinished();
          });
        },
        undefined,
        () => {
          /* model not built yet — the room works without it */
          this.loadFinished();
        },
      );
    }
    this.loadTrophies(base);
  }

  // ---------------------------------------------------------------- trophies & shelves

  /** One model per design; metal materials per tier with a small studio reflection so they read as metal. */
  private loadTrophies(base: string): void {
    this.loadStarted();
    this.loader.load(
      `${base}/trophies.glb`,
      (gltf) => {
        if (this.disposed) return;
        this.prepareMaterials(gltf.scene);
        const metal = findMaterial(gltf.scene, "trophy_metal");
        if (!metal) return this.loadFinished();
        const pm = new THREE.PMREMGenerator(this.back);
        const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
        pm.dispose();
        for (const [name, def] of Object.entries(METALS) as [Metal, (typeof METALS)[Metal]][]) {
          const m = metal.clone();
          m.name = `trophy_${name}`;
          m.color.setRGB(...def.rgb);
          m.roughness = def.rough;
          m.metalness = 1;
          m.envMap = env;
          m.envMapIntensity = 0.55;
          this.tierMats.set(name, m);
        }
        const warmGroup = new THREE.Group();
        for (const shape of TROPHY_SHAPES) {
          const node = gltf.scene.getObjectByName(`trophy_${shape}`);
          if (!node) continue;
          const tpl = node.clone(true);
          tpl.position.set(0, 0, 0);
          this.trophyShapes.set(shape, tpl);
          warmGroup.add(this.trophyCombo(shape, "gold")!.clone(true));
        }
        warmGroup.traverse((o) => o.layers.set(BACK));
        void this.warm(warmGroup, true).then(() => {
          if (this.disposed) return;
          this.placeTrophies();
          this.loadFinished();
        });
      },
      undefined,
      () => {
        /* trophies not built yet */
        this.loadFinished();
      },
    );
  }

  private trophyCombo(shape: string, metal: Metal): THREE.Object3D | null {
    const key = `${shape}-${metal}`;
    const hit = this.trophyCombos.get(key);
    if (hit) return hit;
    const tpl = this.trophyShapes.get(shape);
    const mat = this.tierMats.get(metal);
    if (!tpl || !mat) return null;
    const obj = tpl.clone(true);
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === "trophy_metal") m.material = mat;
    });
    this.trophyCombos.set(key, obj);
    return obj;
  }

  /** Which trophy stands on which cabinet plinth (spot key → trophy id). */
  setCabinet(map: Record<string, string>): void {
    this.cabinet = { ...map };
    this.placeTrophies();
  }

  /** Detach the fig_* nodes from the shelf model as templates at the origin; returns them for warming. */
  private extractFigures(root: THREE.Object3D): THREE.Group {
    const nodes: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (o.name.startsWith("fig_") && !o.parent?.name.startsWith("fig_")) nodes.push(o);
    });
    const all = new THREE.Group();
    for (const n of nodes) {
      n.parent?.remove(n);
      const holder = new THREE.Group();
      const c = n.clone(true);
      c.position.set(0, 0, 0);
      holder.add(c);
      const tpl = mergeStatic(holder);
      this.figureTpls.set(n.name, tpl);
      all.add(tpl.clone(true));
    }
    all.traverse((o) => o.layers.set(BACK));
    return all;
  }

  /** Stand each collection shelf's figures in their niches, merged per material. */
  private placeFigures(): void {
    for (const g of this.figureGroups) g.parent?.remove(g);
    this.figureGroups = [];
    if (!this.figureTpls.size) return;
    for (const u of SHELF_UNITS) {
      if (u.kind !== "figures") continue;
      const unit = this.units.get(u.id);
      if (!unit) continue;
      const group = new THREE.Group();
      for (const it of unitItems(u)) {
        const tpl = this.figureTpls.get(it.key);
        if (!tpl) continue;
        const obj = tpl.clone(true);
        // Blender (x, y, z) → glTF (x, z, -y), in the unit's metres.
        obj.position.set(it.x, it.z, -it.y);
        group.add(obj);
      }
      if (!group.children.length) continue;
      const merged = mergeStatic(group);
      merged.name = "figures";
      merged.traverse((o) => o.layers.set(BACK));
      unit.add(merged);
      this.figureGroups.push(merged);
    }
  }

  /** Rebuild the trophies in each cabinet, merged per material (a few draw calls per cabinet). */
  private placeTrophies(): void {
    for (const g of this.trophyGroups) g.parent?.remove(g);
    this.trophyGroups = [];
    if (!this.trophyShapes.size) return;
    for (const u of SHELF_UNITS) {
      if (u.kind !== "cabinet") continue;
      const unit = this.units.get(u.id);
      if (!unit) continue;
      const group = new THREE.Group();
      for (const spot of cabinetSpots(u.id)) {
        const t = TROPHY_BY_ID[this.cabinet[spot.key]];
        const tpl = t && this.trophyCombo(t.shape, t.metal);
        if (!tpl) continue;
        const obj = tpl.clone(true);
        // Blender (x, y, z) → glTF (x, z, -y), in the unit's metres.
        obj.position.set(spot.x, spot.z, -spot.y);
        group.add(obj);
      }
      if (!group.children.length) continue;
      const merged = mergeStatic(group);
      merged.name = "trophies";
      merged.traverse((o) => o.layers.set(BACK));
      unit.add(merged);
      this.trophyGroups.push(merged);
    }
  }

  /** Spotlight the item being looked at in shelf view (null: none). */
  setShelfFocus(unitId: string | null, item: ShelfItem | null): void {
    this.shelfFocus = unitId && item ? { unit: unitId, item } : null;
  }

  /** Invisible buttons laid over each shelf unit (click to view it). */
  setShelfHotspots(els: Map<string, HTMLElement>): void {
    this.shelfHotspots = els;
    this.shelfHotspot.clear();
  }

  /** Unit-local Blender point → world (scratch vector). */
  private unitPoint(unit: THREE.Object3D, x: number, y: number, z: number, out = this.corner): THREE.Vector3 {
    return out.set(x, z, -y).applyMatrix4(unit.matrixWorld);
  }

  /** The item of `items` nearest a viewport point, if one is close enough (shelf view clicks). */
  pickShelfItem(unitId: string, items: ShelfItem[], px: number, py: number): ShelfItem | null {
    const unit = this.units.get(unitId);
    const vp = this.vp;
    if (!unit || !vp) return null;
    let best: ShelfItem | null = null;
    let bestD = Infinity;
    for (const it of items) {
      const c = this.unitPoint(unit, it.x, it.y, it.z + it.height * 0.5).project(this.camera);
      if (c.z > 1) continue;
      const sx = ((c.x + 1) / 2) * vp.W;
      const sy = ((1 - c.y) / 2) * vp.H;
      // Rough on-screen half-height of the item: accept clicks within it.
      const top = this.unitPoint(unit, it.x, it.y, it.z + it.height).project(this.camera);
      const reach = Math.max(36, Math.abs(((1 - top.y) / 2) * vp.H - sy) * 1.3);
      const d = Math.hypot(px - sx, py - sy);
      if (d < reach && d < bestD) {
        best = it;
        bestD = d;
      }
    }
    return best;
  }

  /** Lay each shelf hotspot over its unit's front face (clip-path follows the perspective). */
  private updateShelfHotspots(): void {
    const vp = this.vp;
    if (!vp) return;
    for (const [id, el] of this.shelfHotspots) {
      const unit = this.units.get(id);
      let str = "none";
      const pts: [number, number][] = [];
      if (unit) {
        for (const [x, z] of [[-1.3, 0.1], [1.3, 0.1], [1.3, 4.8], [-1.3, 4.8]]) {
          const c = this.unitPoint(unit, x, -0.45, z).project(this.camera);
          if (c.z > 1) {
            pts.length = 0;
            break;
          }
          pts.push([((c.x + 1) / 2) * vp.W, ((1 - c.y) / 2) * vp.H]);
        }
      }
      if (pts.length === 4) {
        const x0 = Math.max(0, Math.min(...pts.map((p) => p[0])));
        const y0 = Math.max(0, Math.min(...pts.map((p) => p[1])));
        const x1 = Math.min(vp.W, Math.max(...pts.map((p) => p[0])));
        const y1 = Math.min(vp.H, Math.max(...pts.map((p) => p[1])));
        if (x1 - x0 > 8 && y1 - y0 > 8) {
          const poly = pts.map(([x, y]) => `${(x - x0).toFixed(0)}px ${(y - y0).toFixed(0)}px`).join(",");
          str = `${x0.toFixed(0)},${y0.toFixed(0)},${(x1 - x0).toFixed(0)},${(y1 - y0).toFixed(0)}|${poly}`;
        }
      }
      if (str === this.shelfHotspot.get(id)) continue;
      this.shelfHotspot.set(id, str);
      if (str === "none") {
        el.style.visibility = "hidden";
        continue;
      }
      const [box, poly] = str.split("|");
      const [x, y, w, h] = box.split(",");
      el.style.visibility = "visible";
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.clipPath = `polygon(${poly})`;
    }
  }

  /** Occluders fade, the focus spotlight follows the item being looked at. */
  private updateShelfView(shelf: number, dt: number): void {
    const op = 1 - shelf;
    for (const m of this.fadeMats) m.opacity = op;
    for (const o of this.fadeProps) o.visible = op > 0.02;
    const f = this.shelfFocus;
    const unit = f ? this.units.get(f.unit) : undefined;
    this.shelfKeyAmt += ((unit ? shelf : 0) - this.shelfKeyAmt) * (1 - Math.exp(-dt * 5));
    this.shelfKey.intensity = 9 * this.shelfKeyAmt;
    if (!f || !unit) return;
    const it = f.item;
    const k = 1 - Math.exp(-dt * 8);
    const target = this.unitPoint(unit, it.x, it.y, it.z + it.height * 0.45, this.tmpV);
    this.shelfKey.target.position.lerp(target, this.shelfKeyAmt < 0.05 ? 1 : k);
    const pos = this.unitPoint(unit, it.x, it.y - 1.3, it.z + 1.1, this.tmpP);
    this.shelfKey.position.lerp(pos, this.shelfKeyAmt < 0.05 ? 1 : k);
    this.shelfKey.target.updateMatrixWorld();
  }

  /** Emissive tone rules for a loaded model; returns its live accent materials. */
  private prepareMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
    const accents: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.name === "led_accent") {
          if (!accents.includes(std)) accents.push(std);
          std.toneMapped = false;
          std.emissiveIntensity = Math.min(std.emissiveIntensity, 3);
        } else if (std.emissive && std.emissive.getHex() !== 0) {
          // Practical lights: bright but tone-mapped so they stay warm, not clipped white.
          std.emissiveIntensity = Math.min(std.emissiveIntensity, 3.5);
        }
      }
    });
    return accents;
  }

  // ---------------------------------------------------------------- lighting mood

  /** Recolor the room's practical lights (eased unless `animate` is false). */
  setMood(mood: Mood, animate = true): void {
    this.moodTo = moodLight(mood);
    if (!animate || this.reduced) {
      this.moodNow = moodLight(mood);
      this.accent.copy(this.moodTo.rgb);
    }
  }

  /** The invisible button laid over the lamp globe (click to change the mood). */
  setLampHotspot(el: HTMLElement | null): void {
    this.lampHotspot = el;
    this.sLampHotspot = "";
  }

  /** Pointer is over the lamp: it brightens a little. */
  setLampHover(on: boolean): void {
    this.lampHover = on;
  }

  /** Mood-following LED materials of a loaded prop, and for the lamp, where its globe hangs. */
  private collectGlow(root: THREE.Object3D, name: PropName): void {
    const warm = GLOW_PROPS.has(name);
    root.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat || Array.isArray(mat) || this.glowMats.some((g) => g.mat === mat)) return;
      if (mat.name !== "led_mood" && !(warm && mat.name === "led_warm")) return;
      this.glowMats.push({ mat, base: mat.emissiveIntensity });
      if (name === "lamp") this.lampMat = mat;
    });
    const globe = name === "lamp" ? root.getObjectByName("lamp_globe") : undefined;
    if (globe) {
      root.updateMatrixWorld(true);
      this.lampGlobe = new THREE.Box3().setFromObject(globe);
    }
  }

  /** The ceiling ring's white LEDs, with their built colors (the mood tints relative to these). */
  private collectRing(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat || Array.isArray(mat) || !mat.name.startsWith("led_white") || this.ringMats.some((r) => r.mat === mat)) return;
      this.ringMats.push({ mat, emissive: mat.emissive.clone(), color: mat.color.clone(), base: mat.emissiveIntensity });
    });
  }

  /** Ease toward the mood and push it into the materials (the lights follow in render). */
  private updateMood(dt: number): void {
    const k = this.lastFrame ? 1 - Math.exp(-dt * 4) : 1;
    const a = this.moodNow;
    const b = this.moodTo;
    a.glow.lerp(b.glow, k);
    a.light.lerp(b.light, k);
    a.strip.lerp(b.strip, k);
    a.sky.lerp(b.sky, k);
    a.level += (b.level - a.level) * k;
    a.bulb += (b.bulb - a.bulb) * k;
    this.lampHoverAmt += ((this.lampHover ? 1 : 0) - this.lampHoverAmt) * (1 - Math.exp(-dt * 10));
    for (const { mat, base } of this.glowMats) {
      const boost = mat === this.lampMat ? 1 + 0.6 * this.lampHoverAmt : 1;
      mat.emissive.copy(a.glow);
      mat.color.copy(a.glow);
      mat.emissiveIntensity = base * a.level * a.bulb * boost;
    }
    this.stripMat?.color.copy(a.strip);
    const tint = this.tmp.setRGB(a.strip.r / HOUSE_STRIP.r, a.strip.g / HOUSE_STRIP.g, a.strip.b / HOUSE_STRIP.b);
    for (const r of this.ringMats) {
      r.mat.emissive.copy(r.emissive).multiply(tint);
      r.mat.color.copy(r.color).multiply(tint);
      r.mat.emissiveIntensity = r.base * a.bulb;
    }
    this.hemi.color.copy(a.sky);
  }

  // ---------------------------------------------------------------- PC case

  /** Stand this case beside the chair (fetched on first use). */
  setCase(id: string, animate = true): void {
    if (id === this.caseId) return;
    this.caseId = id;
    this.caseAnimate = animate;
    if (this.caseTpls.has(id)) this.swapCase();
    else this.loadCase(id);
  }

  /** Fetch every case in the background (the picker is opening). */
  preloadCases(ids: string[]): void {
    for (const id of ids) this.loadCase(id);
  }

  /** The invisible button laid over the case (click to customize). */
  setHotspot(el: HTMLElement | null): void {
    this.hotspot = el;
    this.sHotspot = "";
  }

  /** Pointer is over the case: light it up a little. */
  setCaseHover(on: boolean): void {
    this.caseHover = on;
  }

  private loadCase(id: string): void {
    if (this.caseTpls.has(id) || this.caseLoading.has(id)) return;
    this.caseLoading.add(id);
    this.loadStarted();
    this.loader.load(
      caseModelUrl(id),
      (gltf) => {
        if (this.disposed) return;
        const accents = this.prepareMaterials(gltf.scene);
        const tpl = mergeStatic(gltf.scene);
        void this.warm(tpl).then(() => {
          if (this.disposed) return;
          this.caseLoading.delete(id);
          this.caseTpls.set(id, tpl);
          this.caseBoxes.set(id, new THREE.Box3().setFromObject(tpl));
          this.caseAccents.set(id, accents);
          if (id === this.caseId) this.swapCase();
          this.loadFinished();
        });
      },
      undefined,
      () => {
        this.caseLoading.delete(id);
        this.loadFinished();
      },
    );
  }

  private swapCase(): void {
    const mount = this.caseMount;
    const id = this.caseId;
    const tpl = id ? this.caseTpls.get(id) : undefined;
    if (!mount || !id || !tpl || this.caseCur?.id === id) return;
    const anim = this.caseAnimate && !this.reduced && !!this.caseCur;
    if (this.caseOut) mount.remove(this.caseOut.obj);
    this.caseOut = null;
    if (this.caseCur) {
      if (anim) this.caseOut = { obj: this.caseCur.obj, id: this.caseCur.id, t: 0 };
      else mount.remove(this.caseCur.obj);
    }
    const obj = tpl.clone(true);
    obj.traverse((o) => o.layers.set(FRONT));
    if (anim) obj.scale.setScalar(1e-4);
    mount.add(obj);
    this.caseCur = { obj, id, t: anim ? 0 : 1 };
    this.sHotspot = "";
  }

  /** Old case shrinks away, then the new one pops up from the floor and boots. */
  private updateCase(dt: number): void {
    const out = this.caseOut;
    if (out) {
      out.t = Math.min(1, out.t + dt / 0.2);
      out.obj.scale.setScalar(Math.max(1e-4, 1 - out.t * out.t * out.t));
      if (out.t >= 1) {
        this.caseMount?.remove(out.obj);
        this.caseOut = null;
      }
    }
    const cur = this.caseCur;
    if (cur && cur.t < 1 && !this.caseOut) {
      cur.t = Math.min(1, cur.t + dt / 0.62);
      cur.obj.scale.setScalar(Math.max(1e-4, easeOutBack(cur.t)));
    }
    this.caseHoverAmt += ((this.caseHover ? 1 : 0) - this.caseHoverAmt) * (1 - Math.exp(-dt * 10));
  }

  private casePower(id: string): number {
    if (this.caseCur?.id === id) return this.caseCur.t < 1 ? bootPower(this.caseCur.t) : 1;
    if (this.caseOut?.id === id) return 1 - this.caseOut.t;
    return 1;
  }

  /** Lay the hotspot over the case's projected bounds. */
  private updateHotspot(): void {
    const cur = this.caseCur;
    const box = cur ? this.caseBoxes.get(cur.id) : undefined;
    const rect = this.caseMount && box ? this.screenRect(box, this.caseMount.matrixWorld) : null;
    this.sHotspot = this.layHotspot(this.hotspot, rect, this.sHotspot);
  }

  /** Lay the lamp hotspot over its globe, with a few centimetres to spare. */
  private updateLampHotspot(): void {
    const g = this.lampGlobe;
    const obj = this.lampObj;
    const rect = g && obj ? this.screenRect(this.tmpBox.copy(g).expandByScalar(0.03), obj.matrixWorld) : null;
    this.sLampHotspot = this.layHotspot(this.lampHotspot, rect, this.sLampHotspot);
  }

  /** Screen rect "x,y,w,h" of `box` under `m`, grown to at least a 44 px target; null if it's behind the camera. */
  private screenRect(box: THREE.Box3, m: THREE.Matrix4): string | null {
    const vp = this.vp;
    if (!vp) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const c = this.corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      c.applyMatrix4(m).project(this.camera);
      if (c.z > 1) return null;
      const px = ((c.x + 1) / 2) * vp.W;
      const py = ((1 - c.y) / 2) * vp.H;
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px);
      y1 = Math.max(y1, py);
    }
    const min = 44;
    if (x1 - x0 < min) {
      const cx = (x0 + x1) / 2;
      x0 = cx - min / 2;
      x1 = cx + min / 2;
    }
    if (y1 - y0 < min) {
      const cy = (y0 + y1) / 2;
      y0 = cy - min / 2;
      y1 = cy + min / 2;
    }
    return `${x0.toFixed(0)},${y0.toFixed(0)},${(x1 - x0).toFixed(0)},${(y1 - y0).toFixed(0)}`;
  }

  /** Show `el` over `rect`, or hide it; returns the new cached state. */
  private layHotspot(el: HTMLElement | null, rect: string | null, prev: string): string {
    const str = rect ?? "none";
    if (!el || str === prev) return prev;
    if (str === "none") {
      el.style.visibility = "hidden";
      return str;
    }
    const [x, y, w, h] = str.split(",");
    el.style.visibility = "visible";
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    return str;
  }

  /** Mount point for the case inside the (unrotated) gamer set, plus its key light. */
  private mountCase(gamer: THREE.Object3D, scale: number): void {
    const mount = new THREE.Group();
    mount.name = "pc_mount";
    // Blender Z-up → glTF Y-up: (x, y, z) → (x, z, -y); a yaw about Z becomes a yaw about Y.
    mount.position.set(CASE_MOUNT.x, CASE_MOUNT.z, -CASE_MOUNT.y);
    mount.rotation.y = CASE_MOUNT.yaw;
    gamer.add(mount);
    gamer.updateMatrixWorld(true);
    this.caseMount = mount;
    // Rebuilt on every layout: finish any swap in progress.
    this.caseOut = null;
    this.caseCur = null;
    this.caseAnimate = false;
    this.swapCase();
    const base = mount.getWorldPosition(new THREE.Vector3());
    this.caseKey.position.set(base.x - 0.75 * scale, base.y + 1.5 * scale, base.z + 1.1 * scale);
    this.caseKey.target.position.set(base.x, base.y + 0.26 * scale, base.z);
    this.caseKey.target.updateMatrixWorld();
  }

  /**
   * Pre-compile an object's programs for all three passes that will draw it:
   * the back canvas, the mirrored band (render-target variant) and the front
   * canvas. Uses KHR_parallel_shader_compile, so the intro never stalls.
   */
  private async warm(obj: THREE.Object3D, backOnly = false): Promise<void> {
    try {
      const c = this.camera;
      const mask = c.layers.mask;
      c.layers.enableAll();
      this.frontLights = false;
      const jobs: Promise<unknown>[] = [this.back.compileAsync(obj, c, this.scene)];
      const band = this.reflection.target;
      if (band) {
        const prev = this.back.getRenderTarget();
        this.back.setRenderTarget(band);
        jobs.push(this.back.compileAsync(obj, c, this.scene));
        this.back.setRenderTarget(prev);
      }
      this.frontLights = true;
      if (!backOnly) jobs.push(this.front.compileAsync(obj, c, this.scene));
      c.layers.mask = mask;
      await Promise.all(jobs);
    } catch {
      /* compile on first use instead */
    }
  }

  dispose(): void {
    this.disposed = true;
    this.reflection.dispose();
    this.back.dispose();
    this.front.dispose();
  }

  private material(color: number, rough: number, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.BackSide, ...extra });
  }

  /** Cylinder section on the wall, θ in layout convention (+ = right). */
  private band(radius: number, y0: number, y1: number, a0: number, a1: number, mat: THREE.Material, segs = 64) {
    const geo = new THREE.CylinderGeometry(radius, radius, y1 - y0, segs, 1, true, Math.PI - a1, a1 - a0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = (y0 + y1) / 2;
    mesh.layers.set(BACK);
    this.shell.add(mesh);
    return mesh;
  }

  private buildShell(): void {
    const vp = this.vp!;
    const layout = this.layout!;
    for (const child of [...this.shell.children]) {
      this.shell.remove(child);
      (child as THREE.Mesh).geometry?.dispose();
    }
    for (const l of this.wallLights) this.scene.remove(l);
    this.wallLights = [];
    for (const l of this.shelfLights) this.scene.remove(l);
    this.shelfLights = [];

    const R = vp.R;
    const p = vp.preset;
    const arc = layout.arc;
    const floor = -p.floorY * R;
    const ceil = -p.ceilingY * R;
    const top = -layout.top;
    const bottom = -layout.bottom;
    const wide = arc + 10 * DEG;

    // Floor: dark polished stone. Its sheen comes from the wall area lights.
    // The planar reflection (reflection.ts) is composited on top; this is the rough sheen.
    const floorMat = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.42, metalness: 0, specularIntensity: 0.28 });
    const floorMesh = new THREE.Mesh(new THREE.CircleGeometry(R * 1.6, 96), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = floor;
    floorMesh.layers.set(LAYER_FLOOR);
    this.shell.add(floorMesh);
    this.floorMesh = floorMesh;

    // Ceiling.
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.6, metalness: 0.3 });
    const ceilMesh = new THREE.Mesh(new THREE.CircleGeometry(R * 1.6, 96), ceilMat);
    ceilMesh.rotation.x = Math.PI / 2;
    ceilMesh.position.y = ceil;
    ceilMesh.layers.set(BACK);
    this.shell.add(ceilMesh);

    // Behind the screens, above them, below them, and the side walls.
    this.band(R + 6, floor, top + 0.04 * R, -arc - 3 * DEG, arc + 3 * DEG, this.material(0x0a0a0d, 0.7, 0.2), 96);
    this.band(R - 0.006 * R, top + 0.018 * R, ceil, -wide, wide, this.material(0x121318, 0.42, 0.65), 96);
    const ledMat = new THREE.MeshBasicMaterial({ color: this.moodNow.strip, side: THREE.BackSide, toneMapped: false });
    this.stripMat = ledMat;
    this.band(R - 0.008 * R, top + 0.018 * R, top + 0.022 * R, -wide, wide, ledMat, 96);
    const baseTop = bottom - 0.018 * R;
    this.band(R - 0.03 * R, floor, baseTop, -wide, wide, this.material(0x101116, 0.36, 0.55), 96);
    const cap = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.03 * R, R + 6, 96, 1, Math.PI / 2 - wide, wide * 2),
      new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide }),
    );
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = baseTop;
    cap.layers.set(BACK);
    this.shell.add(cap);
    const sideMat = this.material(0x0b0b0e, 0.55, 0.35);
    this.band(R, floor, ceil, wide, wide + 75 * DEG, sideMat, 48);
    this.band(R, floor, ceil, -wide - 75 * DEG, -wide, sideMat, 48);
    // Vertical panel seams on the side walls catch a little light.
    const seamMat = this.material(0x1b1c22, 0.3, 0.8);
    for (let k = 0; k < 10; k++) {
      const a = wide + (k + 1) * 7.5 * DEG;
      for (const s of [-1, 1]) this.band(R - 2, floor, ceil, s * a - 0.12 * DEG, s * a + 0.12 * DEG, seamMat, 1);
    }

    // The wall of screens as light: area lights colored live from the screens.
    const n = this.mobile ? 3 : 5;
    const wallH = top - bottom;
    this.sectors = [];
    for (let i = 0; i < n; i++) {
      const a0 = -arc + ((2 * arc) / n) * i;
      const a1 = a0 + (2 * arc) / n;
      const mid = (a0 + a1) / 2;
      const w = 2 * R * Math.sin((a1 - a0) / 2);
      const light = new THREE.RectAreaLight(0xffffff, 0, w, wallH);
      const rr = R - 0.04 * R;
      light.position.set(rr * Math.sin(mid), (top + bottom) / 2, -rr * Math.cos(mid));
      light.lookAt(0, (top + bottom) / 2, 0);
      light.layers.enableAll();
      this.scene.add(light);
      this.wallLights.push(light);
      this.sectors.push({ a0, a1 });
    }

    // Warm practicals for the display shelves.
    for (const u of SHELF_UNITS) {
      const th = unitTheta(u, arc);
      const pl = new THREE.PointLight(0xffb070, 0, R * 0.5, 2);
      const rr = R * 0.9;
      pl.position.set(rr * Math.sin(th), floor + 0.55 * R, -rr * Math.cos(th));
      pl.layers.enableAll();
      this.scene.add(pl);
      this.shelfLights.push(pl);
    }

    // Rim light for the gamer, from the middle of the wall.
    // Head height, straight ahead of the player: grazes head, headset and shoulders, misses the rug.
    this.rim.position.set(0, floor + 0.3 * R, -R * 0.9);
    this.rim.target.position.set(0, floor + 0.23 * R, p.gamerZ * R);
    this.rim.distance = 0;
  }

  private placeProps(): void {
    const vp = this.vp;
    const layout = this.layout;
    if (!vp || !layout) return;
    for (const child of [...this.props.children]) this.props.remove(child);
    this.heads = [];
    this.drivers = [];
    this.units.clear();
    this.fadeProps = [];
    this.lampObj = null;
    const R = vp.R;
    const scale = R / METRES_PER_R;
    const floor = -vp.preset.floorY * R;
    const ceil = -vp.preset.ceilingY * R;

    for (const pl of placements(layout.arc, vp.preset)) {
      const tpl = this.templates.get(pl.name);
      if (!tpl) continue;
      const obj = tpl.clone(true);
      let x = (pl.x ?? 0) * R;
      let z = (pl.z ?? 0) * R;
      let yaw = pl.yaw ?? 0;
      if (pl.theta !== undefined) {
        const rr = (pl.r ?? 1) * R;
        x = rr * Math.sin(pl.theta);
        z = -rr * Math.cos(pl.theta);
        if ((pl.facing ?? "axis") === "axis") yaw += -pl.theta;
      }
      const y = pl.ceiling ? ceil - (pl.dy ?? 0) * R : floor + (pl.dy ?? 0) * R;
      obj.position.set(x, y, z);
      obj.rotation.y = yaw;
      obj.scale.setScalar(scale * (pl.scale ?? 1));
      if (pl.mirror) obj.scale.x *= -1;
      obj.traverse((o) => o.layers.set(pl.layer));
      // Flat things lying on the floor must not appear in the mirror pass.
      obj.getObjectByName("rug")?.traverse((o) => o.layers.set(LAYER_NOREFL));
      this.props.add(obj);
      this.collectDrivers(obj);

      if (pl.name === "gamer") {
        this.gamerPos.set(x, floor + 1.2 * scale, z);
        this.addGamerExtras(obj, x, z, floor, scale);
        const head = obj.getObjectByName("gamer_head");
        if (head) this.heads.push({ node: head, rest: head.quaternion.clone(), mirrored: false });
        this.mountCase(obj, scale);
      }
      if (pl.unit) {
        this.units.set(pl.unit, obj);
        this.shelfHotspot.delete(pl.unit);
      }
      if (SHELF_OCCLUDERS.has(pl.name)) this.fadeProps.push(obj);
      if (pl.name === "lamp" && this.lampGlobe) {
        obj.updateMatrixWorld(true);
        this.lampObj = obj;
        this.lampGlobe.getCenter(this.lampLight.position).applyMatrix4(obj.matrixWorld);
        this.lampLight.distance = R * 0.8;
        this.sLampHotspot = "";
      }
    }
    this.placeFigures();
    this.placeTrophies();
  }

  /**
   * Speaker cones and dust caps pump along the driver axis and "breathe"
   * around their own centre. Real excursion is millimetres — invisible from
   * the camera — so the motion is exaggerated just enough to read.
   */
  private collectDrivers(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!DRIVER.test(o.name)) return;
      const mesh = o as THREE.Mesh;
      const sub = o.name === "subwoofer_cone";
      const mid = o.name.startsWith("speaker_mid");
      const cap = o.name.endsWith("_cap");
      // Blender -Y (front) is glTF +Z; the subwoofer is yawed -24° inside the gamer set.
      const dir = sub ? new THREE.Vector3(-0.407, 0, 0.914) : new THREE.Vector3(0, 0, 1);
      const travel = sub ? 0.045 : mid ? 0.012 : cap ? 0.036 : 0.028;
      const grow = sub ? 0.1 : mid ? 0.04 : 0.09;
      const center = new THREE.Vector3();
      if (mesh.geometry) {
        mesh.geometry.computeBoundingBox();
        mesh.geometry.boundingBox?.getCenter(center);
      }
      this.drivers.push({ node: o, base: o.position.clone(), center, dir, travel, grow, band: mid ? "mid" : "bass" });
    });
  }

  /** Live music levels (0..1) for the speakers; zero when the music is off. */
  setMusicLevels(bass: number, mid: number): void {
    this.music.bass = bass;
    this.music.mid = mid;
  }

  /** Soft contact shadow under the chair (the planar reflection supplies the gamer's reflection). */
  private addGamerExtras(_gamer: THREE.Object3D, x: number, z: number, floor: number, scale: number): void {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6 * scale, 2.2 * scale),
      new THREE.MeshBasicMaterial({
        map: radialTexture("rgba(0,0,0,0.85)", "rgba(0,0,0,0)"),
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, floor + 0.6, z);
    shadow.layers.set(LAYER_NOREFL);
    shadow.renderOrder = -1;
    this.props.add(shadow);
  }

  // ---------------------------------------------------------------- frame

  render(info: FrameInfo): void {
    const vp = this.vp;
    const layout = this.layout;
    if (!vp || !layout || this.disposed) return;

    // Camera that matches CSS perspective (off-centre origin included).
    const c = this.camera;
    c.position.set(info.cam.x, -info.cam.y, info.cam.z);
    c.rotation.set(0, -info.cam.yaw, 0);
    c.updateMatrixWorld();
    const near = 2;
    const far = vp.R * 14;
    const k = near / vp.F;
    c.projectionMatrix.makePerspective(-vp.ox * k, (vp.W - vp.ox) * k, vp.oy * k, -(vp.H - vp.oy) * k, near, far);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    // Wall light: average the lit screens in each sector.
    let total = 0;
    for (let i = 0; i < this.wallLights.length; i++) {
      const sec = this.sectors[i];
      const col = this.tmp.setRGB(0, 0, 0);
      let sum = 0;
      let count = 0;
      for (const s of layout.slots) {
        if (s.theta < sec.a0 || s.theta >= sec.a1) continue;
        const b = info.light[s.index] ?? 0;
        count++;
        if (b <= 0) continue;
        const gc = this.gameColors[s.index];
        col.r += gc.r * b;
        col.g += gc.g * b;
        col.b += gc.b * b;
        sum += b;
      }
      const light = this.wallLights[i];
      if (sum > 0) light.color.setRGB(col.r / sum, col.g / sum, col.b / sum);
      const level = count ? sum / count : 0;
      light.intensity = level * 1.25;
      total += level;
    }
    const avg = this.wallLights.length ? total / this.wallLights.length : 0;
    const shelves = this.templates.has("shelf") ? 1 : 0;
    const now = performance.now();
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0;
    this.updateMood(dt);
    this.lastFrame = now;
    const mood = this.moodNow;
    for (const pl of this.shelfLights) {
      pl.color.copy(mood.light);
      pl.intensity = shelves * 5e4 * mood.level * (0.35 + 0.65 * Math.min(1, avg)) * (vp.R / 600) ** 2;
    }
    // The lamp fades with the other props in shelf view, and its light with it.
    this.lampLight.color.copy(mood.light);
    this.lampLight.intensity = this.lampObj ? 4e4 * mood.level * (1 + 0.3 * this.lampHoverAmt) * (1 - info.shelf) * (vp.R / 600) ** 2 : 0;

    // Accent: rim light on the gamer and the PC's RGB strip follow the focused game, and the mood at rest.
    const game = info.focusId ? GAME_BY_ID[info.focusId] : undefined;
    if (game) this.target.set(game.accent);
    else this.target.copy(this.moodTo.rgb);
    this.accent.lerp(this.target, 0.08);
    this.rim.color.copy(this.accent);
    this.rim.intensity = (info.focusId ? 26 : 12) * avg;
    for (const m of this.accentMats) {
      m.emissive.copy(this.accent);
      m.color.copy(this.accent);
    }
    this.updateCase(dt);
    this.updateShelfView(info.shelf, dt);
    const glow = 1 + 0.7 * this.caseHoverAmt * (1 - info.rig);
    for (const [id, mats] of this.caseAccents) {
      const p = this.casePower(id) * glow;
      for (const m of mats) {
        m.emissive.copy(this.accent).multiplyScalar(p);
        m.color.copy(this.accent).multiplyScalar(Math.min(1, p));
      }
    }
    this.caseKey.intensity = (5 * info.rig + 3 * this.caseHoverAmt * (1 - info.rig)) * (0.5 + 0.5 * Math.min(1, avg + 0.3));

    // The player glances toward whatever screen is focused.
    let yaw = 0;
    let pitch = 0;
    const f = info.focusId ? layout.byId.get(info.focusId) : null;
    if (f && this.heads.length) {
      const dx = f.cx - this.gamerPos.x;
      const dz = f.cz - this.gamerPos.z;
      const dy = -f.y - this.gamerPos.y;
      yaw = THREE.MathUtils.clamp(Math.atan2(-dx, -dz), -0.42, 0.42);
      pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)) * 0.6, -0.08, 0.22);
    }
    // …and admires their PC while the picker is open.
    yaw += (-0.55 - yaw) * info.rig;
    pitch += (-0.12 - pitch) * info.rig;
    this.headYaw += (yaw - this.headYaw) * 0.06;
    this.headPitch += (pitch - this.headPitch) * 0.06;
    for (const h of this.heads) {
      this.tmpE.set(this.headPitch, this.headYaw, 0);
      this.tmpQ.setFromEuler(this.tmpE);
      h.node.quaternion.copy(h.rest).multiply(this.tmpQ);
    }

    // Speakers breathe with the music.
    for (const d of this.drivers) {
      const lv = d.band === "bass" ? this.music.bass : this.music.mid;
      const sc = 1 + d.grow * lv;
      // Scale about the driver's own centre, then push along its axis.
      this.tmpV.copy(d.center).multiplyScalar(1 - sc);
      d.node.scale.setScalar(sc);
      d.node.position.copy(d.base).add(this.tmpV).addScaledVector(d.dir, d.travel * lv);
    }

    if (this.sBackOpacity !== 1) {
      this.backCanvas.style.opacity = "1";
      this.sBackOpacity = 1;
    }

    // Floor reflection: mirrored room into the band target, then blur chains.
    const refl = this.reflection;
    const reflOn = !!info.atlas;
    // The rim and case spots belong to the front canvas; keeping them out of every back-renderer
    // pass keeps their light set identical (no per-frame shader re-resolution).
    this.frontLights = false;
    if (reflOn) {
      refl.updateScreens(info.screens, info.screenCount, info.atlasDirty);
      refl.renderMirror(this.back, this.scene, c, [BACK], [FRONT], this.wallLights, info.room, info.fg);
    }

    // Main back pass, the room dim (screens keep their own brightness), then the floor composite.
    c.layers.set(BACK);
    c.layers.enable(LAYER_FLOOR);
    this.back.autoClear = true;
    this.back.render(this.scene, c);
    this.back.autoClear = false;
    refl.renderDim(this.back, info.room);
    if (reflOn) refl.renderComposite(this.back, c);
    this.back.autoClear = true;

    this.frontLights = true;
    c.layers.set(FRONT);
    c.layers.enable(LAYER_NOREFL);
    this.front.render(this.scene, c);
    this.updateHotspot();
    this.updateLampHotspot();
    this.updateShelfHotspots();
  }
}
