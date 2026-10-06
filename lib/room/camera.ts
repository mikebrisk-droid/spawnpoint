import type { Viewport } from "./config";

/**
 * A yaw-only pinhole camera that matches CSS `perspective`.
 *
 * The stage element sits at the perspective origin; its transform moves the
 * world so the camera ends up at the CSS eye point:
 *   translateZ(F) rotateY(yaw) translate3d(-x, -y, -z)
 * project() reproduces exactly what the browser renders, so canvases
 * (reflections, bloom) and 2D overlays line up with the 3D DOM.
 */
export interface Camera {
  x: number;
  y: number;
  z: number;
  /** Radians, positive looks right. */
  yaw: number;
}

export interface Projected {
  x: number;
  y: number;
  /** px per world px at this depth */
  s: number;
  /** distance in front of the camera */
  d: number;
}

export function stageTransform(cam: Camera, F: number): string {
  return `translateZ(${F.toFixed(2)}px) rotateY(${cam.yaw.toFixed(5)}rad) translate3d(${(-cam.x).toFixed(2)}px, ${(-cam.y).toFixed(2)}px, ${(-cam.z).toFixed(2)}px)`;
}

/** Precomputed camera basis for fast repeated projection. */
export class Projector {
  cam: Camera = { x: 0, y: 0, z: 0, yaw: 0 };
  vp!: Viewport;
  private c = 1;
  private s = 0;

  set(cam: Camera, vp: Viewport): void {
    this.cam = cam;
    this.vp = vp;
    this.c = Math.cos(cam.yaw);
    this.s = Math.sin(cam.yaw);
  }

  /** World → viewport px. Returns false when the point is behind the camera. */
  project(x: number, y: number, z: number, out: Projected): boolean {
    const dx = x - this.cam.x;
    const dy = y - this.cam.y;
    const dz = z - this.cam.z;
    const px = dx * this.c + dz * this.s;
    const pz = -dx * this.s + dz * this.c;
    const d = -pz;
    if (d < 1) return false;
    const k = this.vp.F / d;
    out.x = this.vp.ox + px * k;
    out.y = this.vp.oy + dy * k;
    out.s = k;
    out.d = d;
    return true;
  }
}

export function lerpCamera(a: Camera, b: Camera, t: number, out: Camera): Camera {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.yaw = a.yaw + (b.yaw - a.yaw) * t;
  return out;
}
