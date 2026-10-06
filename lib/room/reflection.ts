import * as THREE from "three";

/**
 * Planar floor reflection for the WebGL room.
 *
 * The whole room (architecture, props, the gamer and the 48 screens as
 * instanced quads fed from the preview atlas) is rendered mirrored about the
 * floor plane, through the real camera, into a "band" target that covers
 * exactly the viewport rows below the horizon. A floor pixel therefore finds
 * its reflection at the same pixel of the target — no texture matrix, no
 * drift through parallax, look-around or the launch push-in.
 *
 * The floor composites the band with physically motivated gloss:
 *  - blur grows with the reflected point's height above the floor (contact
 *    sharp), from the target's depth;
 *  - at grazing angles the blur is vertical (σx = σy·sinβ): a vertical-only
 *    streak chain near the wall, a round chain toward the camera;
 *  - Schlick Fresnel with a tunable floor, polished tiles with antialiased
 *    seams, per-tile polish and slight tilt, low-frequency smudges.
 */

export const LAYER_SCREENS = 3;
export const LAYER_FLOOR = 4;
export const LAYER_NOREFL = 5;

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;
export const CELL_W = 160;
export const CELL_H = 90;

/** Per-screen floats written by the engine: cx, y (CSS, down), cz, rotY, width, height, light, pad. */
export const SCREEN_STRIDE = 8;

export interface ReflectionTier {
  /** Band target texels per CSS px. */
  rtScale: number;
  /** Extra blur taps toward the horizon (long tail). */
  tail: number;
  /** Minimum ms between preview-atlas uploads (≈ the preview frame rate). */
  atlasGapMs: number;
}

export interface ReflectionParams {
  f0: number;
  strength: number;
  sigma: number;
  saturation: number;
  tile: number;
  seam: number;
  wave: number;
}

export const DEFAULT_PARAMS: ReflectionParams = {
  f0: 0.07,
  strength: 1.2,
  sigma: 0.022,
  saturation: 1.12,
  tile: 0.19,
  seam: 0.0016,
  wave: 0.0028,
};

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Vertical-only halving with binomial weights: streaks.
const DOWN_V_FRAG = /* glsl */ `
uniform sampler2D src;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(src, vUv + vec2(0.0, -1.5 * texel.y)).rgb
         + texture2D(src, vUv + vec2(0.0, -0.5 * texel.y)).rgb * 3.0
         + texture2D(src, vUv + vec2(0.0,  0.5 * texel.y)).rgb * 3.0
         + texture2D(src, vUv + vec2(0.0,  1.5 * texel.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

// Isotropic halving (dual-filter style): round blur.
const DOWN_D_FRAG = /* glsl */ `
uniform sampler2D src;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(src, vUv).rgb * 4.0
         + texture2D(src, vUv + vec2( texel.x,  texel.y)).rgb
         + texture2D(src, vUv + vec2(-texel.x,  texel.y)).rgb
         + texture2D(src, vUv + vec2( texel.x, -texel.y)).rgb
         + texture2D(src, vUv + vec2(-texel.x, -texel.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D src;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(src, vUv).rgb, uOpacity);
}`;

const SCREEN_VERT = /* glsl */ `
attribute vec4 aData; // atlas col, atlas row, light, unused
varying vec2 vUv;
varying vec2 vLocal;
varying float vLit;
void main() {
  vec3 p = position;
  vLocal = uv;
  vec2 cell = aData.xy;
  vec2 inCell = clamp(uv, vec2(0.004), vec2(0.996));
  vUv = vec2((cell.x + inCell.x) / ${ATLAS_COLS}.0, 1.0 - (cell.y + 1.0 - inCell.y) / ${ATLAS_ROWS}.0);
  vLit = aData.z;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;

const SCREEN_FRAG = /* glsl */ `
uniform sampler2D tAtlas;
varying vec2 vUv;
varying vec2 vLocal;
varying float vLit;
void main() {
  vec3 c = texture2D(tAtlas, vUv).rgb;
  vec2 q = (vLocal - 0.5) / vec2(0.66, 0.6);
  float vig = 1.0 - 0.4 * smoothstep(0.6, 1.0, length(q));
  gl_FragColor = vec4(c * vLit * vig * 1.2, 1.0);
}`;

const COMPOSITE_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vView;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const COMPOSITE_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tL0;
uniform sampler2D tS1;
uniform sampler2D tS2;
uniform sampler2D tS3;
uniform sampler2D tS4;
uniform sampler2D tD1;
uniform sampler2D tD2;
uniform sampler2D tD3;
uniform sampler2D tD4;
uniform sampler2D tDepth;
uniform sampler2D tNoise;
uniform vec2 uBuf;
uniform float uBandFrac;
uniform vec2 uBandCss;
uniform float uRt;
uniform float uF;
uniform float uNear;
uniform float uFar;
uniform float uR;
uniform float uF0;
uniform float uStrength;
uniform float uSigma;
uniform float uSat;
uniform float uTile;
uniform float uSeam;
uniform float uWave;
uniform float uTail;
varying vec3 vWorld;
varying vec3 vView;

vec3 sampleS(float n, vec2 uv) {
  if (n < 0.5) return textureLod(tL0, uv, 0.0).rgb;
  if (n < 1.5) return textureLod(tS1, uv, 0.0).rgb;
  if (n < 2.5) return textureLod(tS2, uv, 0.0).rgb;
  if (n < 3.5) return textureLod(tS3, uv, 0.0).rgb;
  return textureLod(tS4, uv, 0.0).rgb;
}
vec3 sampleD(float n, vec2 uv) {
  if (n < 0.5) return textureLod(tL0, uv, 0.0).rgb;
  if (n < 1.5) return textureLod(tD1, uv, 0.0).rgb;
  if (n < 2.5) return textureLod(tD2, uv, 0.0).rgb;
  if (n < 3.5) return textureLod(tD3, uv, 0.0).rgb;
  return textureLod(tD4, uv, 0.0).rgb;
}
vec3 gloss(float lod, vec2 uv, float aniso) {
  float n0 = floor(lod);
  float f = lod - n0;
  vec3 s = mix(sampleS(n0, uv), sampleS(min(n0 + 1.0, 4.0), uv), f);
  vec3 d = mix(sampleD(n0, uv), sampleD(min(n0 + 1.0, 4.0), uv), f);
  return mix(d, s, aniso);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

void main() {
  vec2 uvB = vec2(gl_FragCoord.x / uBuf.x, gl_FragCoord.y / (uBuf.y * uBandFrac));
  if (uvB.y > 1.0) discard;

  // Geometry of the view: sinB = cos(angle between view ray and the floor normal).
  vec3 V = normalize(-vView);
  vec3 N = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float sinB = clamp(dot(V, N), 0.02, 1.0);

  // World-anchored surface: tiles, waviness, smudges.
  vec2 xz = vWorld.xz / uR;
  vec4 n1 = texture2D(tNoise, xz * 1.7);
  vec4 n2 = texture2D(tNoise, xz * 6.3 + 0.37);
  vec2 tileId = floor(xz / uTile);
  vec2 th = hash22(tileId);
  vec2 slopeW = (n1.rg - 0.5) * uWave * 1.4 + (n2.rg - 0.5) * uWave * 0.6 + (th - 0.5) * 0.004;
  vec2 az = normalize(vWorld.xz - cameraPosition.xz + 1e-4);
  vec2 slope = vec2(dot(slopeW, vec2(az.y, -az.x)), dot(slopeW, az));
  float rough = mix(0.65, 1.9, n1.b);

  // Contact factor: 0 where the reflected point touches the floor, -> 1 far above it.
  float dQ = -vView.z;
  float dc = textureLod(tDepth, uvB, 0.0).r;
  float dR = -perspectiveDepthToViewZ(dc, uNear, uFar);
  float k = clamp(1.0 - dQ / max(dR, dQ + 1e-3), 0.0, 1.0);

  // First-order mirror math: tilt shifts the reflection by 2*slope.
  vec2 offPx = uF * 2.0 * k * vec2(slope.x * sinB, slope.y);
  vec2 uv = uvB + offPx / uBandCss;

  // Glossy spread in CSS px: vertical σy, lateral σy*sinB.
  float sy = min(uF * 2.0 * uSigma * rough * k + 0.6, 48.0);
  float lod = clamp(log2(max(sy * uRt, 1.0)), 0.0, 3.99);
  float aniso = 1.0 - smoothstep(0.1, 0.5, sinB);

  vec3 c = gloss(lod, uv, aniso);
  // Long tail toward the viewer: gather from above (toward the horizon).
  float wsum = 1.0;
  for (int i = 1; i <= 3; i++) {
    if (float(i) > uTail) break;
    float fi = float(i);
    float w = exp(-0.9 * fi);
    vec2 t = vec2(uv.x, min(uv.y + fi * 1.6 * sy / uBandCss.y, 0.999));
    c += gloss(min(lod + 0.5, 3.99), t, aniso) * w;
    wsum += w;
  }
  c /= wsum;

  // Fresnel (Schlick) with an artistic floor so the near floor stays vivid.
  float F = uF0 + (1.0 - uF0) * pow(1.0 - sinB, 5.0);

  // Tile seams (antialiased, fade out when sub-pixel) and per-tile polish.
  vec2 g = abs(fract(xz / uTile) - 0.5) * uTile;
  float dSeam = 0.5 * uTile - max(g.x, g.y);
  float aa = fwidth(dSeam);
  float seam = smoothstep(uSeam - aa, uSeam + aa, dSeam);
  seam = mix(seam, 1.0, smoothstep(uSeam, uSeam * 5.0, aa));
  float polish = mix(0.86, 1.0, th.x);
  float smudge = mix(1.0, 0.7, smoothstep(0.55, 0.85, n1.a));

  vec3 refl = c * F * uStrength * mix(0.35, 1.0, seam) * polish * smudge;
  float l = dot(refl, vec3(0.2126, 0.7152, 0.0722));
  refl = max(mix(vec3(l), refl, uSat), 0.0);
  refl = refl / (1.0 + max(refl - 0.75, 0.0));
  // Interleaved gradient noise dither against banding in dark gradients.
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(refl, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (ign - 0.5) / 255.0;
}`;

function makeNoise(size = 256): THREE.DataTexture {
  // Tileable smooth value noise, 4 independent channels.
  const data = new Uint8Array(size * size * 4);
  const grids = [8, 8, 4, 6].map((g, ch) => {
    let s = 1337 + ch * 7919;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    return { g, v: Array.from({ length: g * g }, rand) };
  });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let ch = 0; ch < 4; ch++) {
        const { g, v } = grids[ch];
        const fx = (x / size) * g;
        const fy = (y / size) * g;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const at = (i: number, j: number) => v[((j % g) + g) % g * g + (((i % g) + g) % g)];
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        data[(y * size + x) * 4 + ch] = Math.round((a + (b - a) * sy) * 255);
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function target(w: number, h: number, depth = false): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: depth,
    stencilBuffer: false,
  });
  if (depth) {
    rt.depthTexture = new THREE.DepthTexture(Math.max(1, w), Math.max(1, h));
    rt.depthTexture.type = THREE.UnsignedIntType;
  }
  rt.texture.generateMipmaps = false;
  return rt;
}

export interface MirrorView {
  W: number;
  H: number;
  oy: number;
  ox: number;
  F: number;
  R: number;
  floor: number;
}

export class FloorReflection {
  readonly screens: THREE.InstancedMesh;
  readonly overlay: THREE.Mesh;
  readonly overlayScene = new THREE.Scene();
  params: ReflectionParams = { ...DEFAULT_PARAMS };

  private tier: ReflectionTier;
  private atlasTex: THREE.CanvasTexture | null = null;
  private l0: THREE.WebGLRenderTarget | null = null;
  private sChain: THREE.WebGLRenderTarget[] = [];
  private dChain: THREE.WebGLRenderTarget[] = [];
  private fsScene = new THREE.Scene();
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsMesh: THREE.Mesh;
  private downV: THREE.ShaderMaterial;
  private downD: THREE.ShaderMaterial;
  private dimScene = new THREE.Scene();
  private dimMat: THREE.ShaderMaterial;
  private copyMat: THREE.ShaderMaterial;
  private blendMat: THREE.ShaderMaterial;
  private scratch: THREE.WebGLRenderTarget | null = null;
  private atlasPending = false;
  private atlasLast = -Infinity;
  private composite: THREE.ShaderMaterial;
  private mirror = new THREE.Matrix4();
  private savedProj = new THREE.Matrix4();
  private savedProjInv = new THREE.Matrix4();
  private aData: THREE.InstancedBufferAttribute;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private buf = new THREE.Vector2();
  private view?: MirrorView;

  constructor(tier: ReflectionTier, capacity = 64) {
    this.tier = tier;

    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.downV = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DOWN_V_FRAG,
      uniforms: { src: { value: null }, texel: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });
    this.downD = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DOWN_D_FRAG,
      uniforms: { src: { value: null }, texel: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });
    this.fsMesh = new THREE.Mesh(tri, this.downV);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);

    // rgb = rgb * room + bg * (1 - room), alpha preserved: the room dim without CSS opacity.
    this.dimMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader:
        "uniform float uAlpha; uniform vec3 uBg; void main() { gl_FragColor = vec4(uBg * (1.0 - uAlpha), uAlpha); }",
      uniforms: { uAlpha: { value: 1 }, uBg: { value: new THREE.Color(0, 0, 0) } },
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.copyMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COPY_FRAG,
      uniforms: { src: { value: null }, uOpacity: { value: 1 } },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.blendMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COPY_FRAG,
      uniforms: { src: { value: null }, uOpacity: { value: 1 } },
      transparent: true,
      blending: THREE.NormalBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const dimMesh = new THREE.Mesh(tri, this.dimMat);
    dimMesh.frustumCulled = false;
    this.dimScene.add(dimMesh);

    // Screens as instanced quads (mirror pass only).
    const plane = new THREE.PlaneGeometry(1, 1);
    this.aData = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.aData.setUsage(THREE.DynamicDrawUsage);
    plane.setAttribute("aData", this.aData);
    const screenMat = new THREE.ShaderMaterial({
      vertexShader: SCREEN_VERT,
      fragmentShader: SCREEN_FRAG,
      uniforms: { tAtlas: { value: null } },
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.screens = new THREE.InstancedMesh(plane, screenMat, capacity);
    this.screens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.screens.frustumCulled = false;
    this.screens.count = 0;
    this.screens.layers.set(LAYER_SCREENS);

    this.composite = new THREE.ShaderMaterial({
      vertexShader: COMPOSITE_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tL0: { value: null },
        tS1: { value: null },
        tS2: { value: null },
        tS3: { value: null },
        tS4: { value: null },
        tD1: { value: null },
        tD2: { value: null },
        tD3: { value: null },
        tD4: { value: null },
        tDepth: { value: null },
        tNoise: { value: makeNoise() },
        uBuf: { value: new THREE.Vector2(1, 1) },
        uBandFrac: { value: 0.3 },
        uBandCss: { value: new THREE.Vector2(1, 1) },
        uRt: { value: tier.rtScale },
        uF: { value: 600 },
        uNear: { value: 2 },
        uFar: { value: 1000 },
        uR: { value: 500 },
        uF0: { value: DEFAULT_PARAMS.f0 },
        uStrength: { value: DEFAULT_PARAMS.strength },
        uSigma: { value: DEFAULT_PARAMS.sigma },
        uSat: { value: DEFAULT_PARAMS.saturation },
        uTile: { value: DEFAULT_PARAMS.tile },
        uSeam: { value: DEFAULT_PARAMS.seam },
        uWave: { value: DEFAULT_PARAMS.wave },
        uTail: { value: tier.tail },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
      toneMapped: false,
    });
    this.overlay = new THREE.Mesh(new THREE.BufferGeometry(), this.composite);
    this.overlay.frustumCulled = false;
    this.overlay.layers.set(LAYER_FLOOR);
    this.overlayScene.add(this.overlay);
  }

  /** The band target (null until configured); bound while warming mirror-pass shaders. */
  get target(): THREE.WebGLRenderTarget | null {
    return this.l0;
  }

  setAtlas(canvas: HTMLCanvasElement): void {
    this.atlasTex = new THREE.CanvasTexture(canvas);
    this.atlasTex.colorSpace = THREE.SRGBColorSpace;
    this.atlasTex.minFilter = THREE.LinearFilter;
    this.atlasTex.magFilter = THREE.LinearFilter;
    this.atlasTex.generateMipmaps = false;
    (this.screens.material as THREE.ShaderMaterial).uniforms.tAtlas.value = this.atlasTex;
  }

  /** (Re)size targets and bind the floor geometry for a viewport. */
  configure(view: MirrorView, floorGeometry: THREE.BufferGeometry, floorMatrix: THREE.Matrix4, renderer: THREE.WebGLRenderer): void {
    this.view = view;
    const s = this.tier.rtScale;
    const w = Math.round(view.W * s);
    const h = Math.round((view.H - view.oy) * s);
    this.disposeTargets();
    this.l0 = target(w, h, true);
    this.scratch = target(w, h);
    for (let i = 1; i <= 4; i++) this.sChain.push(target(w, Math.max(1, h >> i)));
    for (let i = 1; i <= 4; i++) this.dChain.push(target(Math.max(1, w >> i), Math.max(1, h >> i)));
    const u = this.composite.uniforms;
    u.tL0.value = this.l0.texture;
    u.tDepth.value = this.l0.depthTexture;
    ["tS1", "tS2", "tS3", "tS4"].forEach((k, i) => (u[k].value = this.sChain[i].texture));
    ["tD1", "tD2", "tD3", "tD4"].forEach((k, i) => (u[k].value = this.dChain[i].texture));
    u.uBandCss.value.set(view.W, view.H - view.oy);
    u.uBandFrac.value = (view.H - view.oy) / view.H;
    u.uF.value = view.F;
    u.uR.value = view.R;
    u.uNear.value = 2;
    u.uFar.value = view.R * 14;
    renderer.getDrawingBufferSize(this.buf);
    u.uBuf.value.copy(this.buf);

    this.overlay.geometry = floorGeometry;
    this.overlay.matrixAutoUpdate = false;
    this.overlay.matrix.copy(floorMatrix);
    this.overlay.matrixWorldNeedsUpdate = true;

    // Mirror about the plane y = floor (three coordinates).
    const f = view.floor;
    this.mirror.set(1, 0, 0, 0, 0, -1, 0, 2 * f, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  /** Write instance transforms from the engine's per-screen data. */
  updateScreens(data: Float32Array, count: number, atlasDirty: boolean): void {
    const n = Math.min(count, this.screens.instanceMatrix.count);
    this.screens.count = n;
    const arr = this.aData.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const o = i * SCREEN_STRIDE;
      this.tmpP.set(data[o], -data[o + 1], data[o + 2]);
      this.tmpQ.setFromAxisAngle(this.up, data[o + 3]);
      this.tmpS.set(Math.max(1e-3, data[o + 4]), Math.max(1e-3, data[o + 5]), 1);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.screens.setMatrixAt(i, this.tmpM);
      arr[i * 4] = i % ATLAS_COLS;
      arr[i * 4 + 1] = Math.floor(i / ATLAS_COLS);
      arr[i * 4 + 2] = data[o + 6];
      arr[i * 4 + 3] = 1;
    }
    this.screens.instanceMatrix.needsUpdate = true;
    this.aData.needsUpdate = true;
    // Upload at the preview rate, not the display rate.
    this.atlasPending ||= atlasDirty;
    const now = performance.now();
    if (this.atlasPending && this.atlasTex && now - this.atlasLast >= this.tier.atlasGapMs) {
      this.atlasTex.needsUpdate = true;
      this.atlasPending = false;
      this.atlasLast = now;
    }
  }

  /** Mirror passes into the band target, then the blur chains. */
  renderMirror(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    backLayers: number[],
    frontLayers: number[],
    rectLights: THREE.RectAreaLight[],
    room: number,
    fg: number,
  ): void {
    const view = this.view;
    const l0 = this.l0;
    if (!view || !l0) return;
    const near = 2;
    const far = view.R * 14;
    const k = near / view.F;
    this.savedProj.copy(camera.projectionMatrix);
    this.savedProjInv.copy(camera.projectionMatrixInverse);
    camera.projectionMatrix.makePerspective(-view.ox * k, (view.W - view.ox) * k, 0, -(view.H - view.oy) * k, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    scene.matrix.copy(this.mirror);
    scene.matrixWorldNeedsUpdate = true;
    // RectAreaLight shading is one-sided; mirroring flips its winding.
    for (const l of rectLights) l.height = -l.height;

    const prevAuto = renderer.autoClear;
    const prevLayers = camera.layers.mask;
    renderer.setRenderTarget(l0);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.autoClear = false;

    // Architecture, dimmed with the room (display-space curve: the band is linear).
    camera.layers.disableAll();
    for (const l of backLayers) camera.layers.enable(l);
    renderer.render(scene, camera);
    if (room < 0.999) {
      this.dimMat.uniforms.uAlpha.value = Math.pow(Math.max(0, room), 2.2);
      (this.dimMat.uniforms.uBg.value as THREE.Color).setRGB(0, 0, 0);
      renderer.render(this.dimScene, this.fsCam);
    }
    // Screens keep their own brightness.
    camera.layers.set(LAYER_SCREENS);
    renderer.render(scene, camera);
    // People and furniture fade with the foreground, exactly like the front canvas.
    if (fg > 0.001 && frontLayers.length) {
      const partial = fg < 0.999 && this.scratch;
      if (partial) {
        this.copyMat.uniforms.src.value = l0.texture;
        this.fsMesh.material = this.copyMat;
        renderer.setRenderTarget(this.scratch);
        renderer.render(this.fsScene, this.fsCam);
        renderer.setRenderTarget(l0);
      }
      camera.layers.disableAll();
      for (const l of frontLayers) camera.layers.enable(l);
      renderer.render(scene, camera);
      if (partial && this.scratch) {
        this.blendMat.uniforms.src.value = this.scratch.texture;
        this.blendMat.uniforms.uOpacity.value = 1 - fg;
        this.fsMesh.material = this.blendMat;
        renderer.render(this.fsScene, this.fsCam);
      }
    }

    camera.layers.mask = prevLayers;
    scene.matrix.identity();
    scene.matrixWorldNeedsUpdate = true;
    for (const l of rectLights) l.height = -l.height;
    camera.projectionMatrix.copy(this.savedProj);
    camera.projectionMatrixInverse.copy(this.savedProjInv);

    // Blur chains: S halves height only (streaks), D halves both (round).
    let src: THREE.WebGLRenderTarget = l0;
    this.fsMesh.material = this.downV;
    for (const rt of this.sChain) {
      this.downV.uniforms.src.value = src.texture;
      this.downV.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      renderer.setRenderTarget(rt);
      renderer.render(this.fsScene, this.fsCam);
      src = rt;
    }
    src = l0;
    this.fsMesh.material = this.downD;
    for (const rt of this.dChain) {
      this.downD.uniforms.src.value = src.texture;
      this.downD.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      renderer.setRenderTarget(rt);
      renderer.render(this.fsScene, this.fsCam);
      src = rt;
    }

    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = prevAuto;
  }

  /**
   * Fade the current framebuffer toward the room background by `room`
   * (sRGB-space, alpha preserved) — what CSS opacity over .room__bg did.
   */
  renderDim(renderer: THREE.WebGLRenderer, room: number): void {
    if (room >= 0.999) return;
    this.dimMat.uniforms.uAlpha.value = Math.max(0, room);
    (this.dimMat.uniforms.uBg.value as THREE.Color).setRGB(8 / 255, 8 / 255, 11 / 255);
    renderer.render(this.dimScene, this.fsCam);
  }

  /** Additive floor composite into the current framebuffer (depth-tested). */
  renderComposite(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const u = this.composite.uniforms;
    const p = this.params;
    u.uF0.value = p.f0;
    u.uStrength.value = p.strength;
    u.uSigma.value = p.sigma;
    u.uSat.value = p.saturation;
    u.uTile.value = p.tile;
    u.uSeam.value = p.seam;
    u.uWave.value = p.wave;
    renderer.getDrawingBufferSize(this.buf);
    u.uBuf.value.copy(this.buf);
    renderer.render(this.overlayScene, camera);
  }

  private disposeTargets(): void {
    this.l0?.depthTexture?.dispose();
    this.l0?.dispose();
    this.scratch?.dispose();
    this.scratch = null;
    for (const rt of [...this.sChain, ...this.dChain]) rt.dispose();
    this.l0 = null;
    this.sChain = [];
    this.dChain = [];
  }

  dispose(): void {
    this.disposeTargets();
    this.atlasTex?.dispose();
    (this.composite.uniforms.tNoise.value as THREE.Texture).dispose();
    this.composite.dispose();
    this.downV.dispose();
    this.downD.dispose();
    this.dimMat.dispose();
    this.copyMat.dispose();
    this.blendMat.dispose();
    (this.screens.material as THREE.Material).dispose();
    this.screens.geometry.dispose();
  }
}
