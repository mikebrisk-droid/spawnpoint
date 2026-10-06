"""
Spawnpoint: the lone gamer, seen from behind.

A person in a hoodie and over-ear headset, seated in a high-back racing chair,
facing the screen wall (+Y). Beside the chair stands the player's PC case,
built separately by build_cases.py and placed by the app at T_POS / T_YAW
(lib/room/cases.ts CASE_MOUNT). Also here: a compact cylindrical subwoofer and
a controller cable snaking across the floor from the case's cable anchor.
A round "spawn pad" rug (object `rug`) sits underneath.

Origin = chair base hub centre on the floor (z = 0).

    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_gamer.py

Optional env vars: GAMER_SHOTS=1 renders extra close-up inspection shots,
GAMER_TRIS=1 prints per-part triangle counts, GAMER_VIEWS=room,side picks the
preview views.

Exported nodes (children of the root `gamer`): rug, chair_base, chair (origin
at the seat swivel), gamer_body, gamer_head (origin at the neck pivot, for idle
motion), subwoofer, subwoofer_cone, cable. Material `led_accent` is used by the
headset ear-cup rings; `led_mood` by the light strip around the back of the
backrest, recolored live by the app to the lighting mood (the lamp's color).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

R = math.radians
V = Vector


# =============================================================== helpers

def smoothstep(f):
    return f * f * (3 - 2 * f)


def table(tab, s):
    """Smooth piecewise interpolation of a [(s, value), ...] table."""
    if s <= tab[0][0]:
        return tab[0][1]
    for (s0, v0), (s1, v1) in zip(tab, tab[1:]):
        if s <= s1:
            return v0 + (v1 - v0) * smoothstep((s - s0) / (s1 - s0))
    return tab[-1][1]


def finish(obj, material=None, subdiv=0, par=None):
    if material is not None:
        lib.assign(obj, material)
    if subdiv:
        m = obj.modifiers.new("subsurf", "SUBSURF")
        m.levels = m.render_levels = subdiv
    if par is not None:
        obj.parent = par
    return obj


def bm_object(name, bm, material=None, subdiv=0, par=None, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, me)
    lib.link(obj)
    return finish(obj, material, subdiv, par)


def loft(name, rings, material=None, segs=24, subdiv=1, caps=(True, True), par=None):
    """Loft superellipse cross-sections along a path.
    Each ring: c (centre), t (path tangent), s (side hint), a (half-size along side),
    b / b2 (half-size along +normal / -normal, normal = t x side), n (superellipse
    exponent: 2 = ellipse, 4+ = rounded rectangle), bend (offset along +normal that
    grows toward the sides, for bucket shapes), bp (bend power)."""
    bm = bmesh.new()
    loops = []
    for r in rings:
        c = V(r["c"])
        t = V(r.get("t", (0, 0, 1))).normalized()
        hint = V(r.get("s", (1, 0, 0)))
        side = (hint - t * hint.dot(t)).normalized()
        nrm = t.cross(side).normalized()
        a, b = r["a"], r["b"]
        b2 = r.get("b2", b)
        e = 2.0 / r.get("n", 2.0)
        bend, bpw = r.get("bend", 0.0), r.get("bp", 2.0)
        ring = []
        for i in range(segs):
            th = 2 * math.pi * i / segs
            ct, st = math.cos(th), math.sin(th)
            x = a * math.copysign(abs(ct) ** e, ct)
            yy = math.copysign(abs(st) ** e, st)
            y = yy * (b if yy >= 0 else b2) + (bend * (abs(x) / a) ** bpw if a > 0 else 0)
            ring.append(bm.verts.new(c + side * x + nrm * y))
        loops.append(ring)
    for k in range(len(loops) - 1):
        A, B = loops[k], loops[k + 1]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((A[i], A[j], B[j], B[i]))
    if caps[0]:
        bm.faces.new(loops[0])
    if caps[1]:
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm_object(name, bm, material, subdiv, par)


def ellipsoid(name, center, radii, material=None, segs=24, rings=14, par=None, displace=None, subdiv=0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    c = V(center)
    for v in bm.verts:
        d = v.co.copy()
        p = V((d.x * radii[0], d.y * radii[1], d.z * radii[2]))
        if displace:
            p += d.normalized() * displace(d)
        v.co = c + p
    return bm_object(name, bm, material, subdiv, par)


def rbox(name, size, loc=(0, 0, 0), material=None, bevel=0.0, segments=2, rot=(0, 0, 0), par=None):
    o = lib.box(name, size, loc, material, bevel=bevel, segments=segments, rot=rot)
    lib.shade_smooth(o, 35)
    if bevel:
        o.modifiers["bevel"].harden_normals = False
    return finish(o, par=par)


def cyl(name, r, depth, loc=(0, 0, 0), material=None, verts=24, rot=(0, 0, 0), bevel=0.0, par=None, scale=(1, 1, 1)):
    o = lib.cylinder(name, r, depth, loc, material, verts=verts, rot=rot, bevel=bevel)
    o.scale = scale
    return finish(o, par=par)


def ring(name, major, minor, loc=(0, 0, 0), material=None, rot=(0, 0, 0), seg=32, mseg=8, par=None, scale=(1, 1, 1)):
    o = lib.torus(name, major, minor, loc, material, rot=rot, major_seg=seg, minor_seg=mseg)
    o.scale = scale
    return finish(o, par=par)


def skin(name, pts, radii, material, subdiv=2, par=None, edges=None):
    edges = edges or [(i, i + 1) for i in range(len(pts) - 1)]
    o = lib.skin(name, [tuple(p) for p in pts], edges, radii, material, subdiv=subdiv)
    return finish(o, par=par)


def tube(name, pts, radius, material, cyclic=False, res=6, bevel_res=2, par=None):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = res
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(pts) - 1)
    for b, p in zip(sp.bezier_points, pts):
        b.co = tuple(p)
        b.handle_left_type = b.handle_right_type = "AUTO"
    sp.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, cu)
    lib.link(obj)
    cu.materials.append(material)
    return finish(obj, par=par)


def rig(name, matrix):
    e = bpy.data.objects.new(name, None)
    lib.link(e)
    e.matrix_world = matrix
    return e


def join(objs, name, origin=(0, 0, 0)):
    """Bake (modifiers + transforms) and merge objects into one multi-material mesh."""
    deps = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    mats = []
    org = V(origin)
    for o in objs:
        if o.type not in {"MESH", "CURVE"}:
            continue
        ev = o.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
        me.transform(Matrix.Translation(-org) @ o.matrix_world)
        remap = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        nf = len(bm.faces)
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[nf:]:
            f.material_index = remap[f.material_index] if remap else 0
        bpy.data.meshes.remove(me)
    for layer in list(bm.loops.layers.uv):
        bm.loops.layers.uv.remove(layer)
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    for m in mats:
        out.materials.append(m)
    obj = bpy.data.objects.new(name, out)
    lib.link(obj)
    obj.location = org
    for o in objs:
        for ch in list(o.children_recursive):
            if ch not in objs:
                bpy.data.objects.remove(ch)
    for o in objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o)
    return obj


class Group:
    """Collects objects that will be merged into one exported node."""

    def __init__(self):
        self.items = []

    def __call__(self, obj):
        self.items.append(obj)
        return obj


# =============================================================== setup

lib.reset()
P = lib.palette()
M = dict(P)
M["led_accent"] = lib.mat("led_accent", (0.3, 0.75, 1.0), emission=(0.25, 0.7, 1.0), strength=9.0)
M["stitch"] = lib.mat("chair_stitch", (0.34, 0.17, 0.06), rough=0.6)
M["piping"] = lib.mat("chair_piping", (0.045, 0.042, 0.045), rough=0.22, coat=0.6)
M["led_mood"] = lib.mat("led_mood", (1.0, 0.72, 0.45), emission=(1.0, 0.68, 0.4), strength=6.0)
M["sneaker"] = lib.mat("sneaker", (0.02, 0.02, 0.022), rough=0.55)
M["sole"] = lib.mat("sneaker_sole", (0.32, 0.32, 0.33), rough=0.7)
M["pants"] = lib.mat("pants", (0.013, 0.013, 0.016), rough=0.85, sheen=0.4)
M["rug"] = lib.mat("rug", (0.008, 0.008, 0.01), rough=0.97, sheen=0.5)
M["rug_border"] = lib.mat("rug_border", (0.022, 0.021, 0.024), rough=0.75, sheen=0.6)
M["case_glossy"] = lib.mat("case_glossy", (0.01, 0.01, 0.012), rough=0.12, coat=0.8)

ROOT = lib.empty("gamer")

# =============================================================== chair

REC = R(12)                                         # backrest recline
U = V((0, -math.sin(REC), math.cos(REC)))           # up along the backrest
N = V((0, math.cos(REC), math.sin(REC)))            # backrest forward normal
X = V((1, 0, 0))
HINGE = V((0, -0.255, 0.43))


def bp(s, x=0.0, d=0.0):
    """Point in backrest space: s up the back, x across, d forward."""
    return HINGE + U * s + X * x + N * d


# racing-chair outline (half width) and forward wrap of the sides
BACK_TOP = 0.705
BACK_W = [(0.0, 0.232), (0.10, 0.222), (0.2, 0.222), (0.3, 0.24), (0.38, 0.264), (0.44, 0.272),
          (0.48, 0.264), (0.515, 0.232), (0.55, 0.185), (0.58, 0.163), (0.64, 0.156), (0.68, 0.146),
          (BACK_TOP, 0.112)]
BACK_BEND = [(0.0, 0.03), (0.28, 0.045), (0.4, 0.075), (0.48, 0.075), (0.55, 0.03), (0.75, 0.02)]
BACK_B, BACK_B2, BACK_N = 0.048, 0.055, 4.5
SEAT_Y, SEAT_BOTTOM = 0.012, 0.395


def back_w(s):
    return table(BACK_W, s)


def back_bend(s):
    return table(BACK_BEND, s)


def back_rear_d(s, x):
    """d of the backrest's rear surface at (s, x), matching the loft's superellipse."""
    a = back_w(s)
    f = min(abs(x) / a, 0.999)
    e = 2.0 / BACK_N
    c = f ** (1.0 / e)
    sn = math.sqrt(max(0.0, 1 - c * c))
    return -BACK_B2 * sn ** e + back_bend(s) * f ** 3


chair = Group()
base = Group()

# --- backrest shell
S_BACK = [0.035, 0.05, 0.1, 0.18, 0.26, 0.33, 0.39, 0.44, 0.48, 0.515, 0.55, 0.58, 0.62,
          0.66, 0.685, 0.703, 0.715]
rings = []
for s in S_BACK:
    a, b, b2 = back_w(s), BACK_B, BACK_B2
    if s < 0.04:
        a, b, b2 = a - 0.025, b - 0.022, b2 - 0.022
    if s > BACK_TOP + 0.005:
        a, b, b2 = a - 0.03, b - 0.02, b2 - 0.02
    rings.append(dict(c=bp(s), t=U, a=a, b=b, b2=b2, n=BACK_N, bend=back_bend(s), bp=3))
chair(loft("chair_back", rings, M["leather"], segs=28, subdiv=1))

# --- side bolsters (bucket wings)
for sx, tag in ((-1, "L"), (1, "R")):
    ss = [0.05, 0.13, 0.22, 0.3, 0.37, 0.43, 0.48, 0.52]
    pts = [bp(s, sx * (back_w(s) - 0.052), BACK_B + back_bend(s) * 0.55 + 0.012) for s in ss]
    rad = [0.032, 0.042, 0.044, 0.047, 0.05, 0.05, 0.042, 0.026]
    chair(skin(f"chair_bolster_{tag}", pts, rad, M["leather"], subdiv=1))
    # contrast stitching along the inner bolster seam
    seam = [bp(s, sx * (back_w(s) - 0.098), BACK_B + back_bend(s) * 0.3 + 0.004) for s in ss[1:-1]]
    chair(tube(f"chair_seam_{tag}", seam, 0.0022, M["stitch"], res=5, bevel_res=1))

# --- rear piping + a light strip inside it (the side the viewer sees)
def rear_outline(inset, lift, s0=0.06, s1=BACK_TOP - 0.012, n=16):
    pts = []
    for i in range(n + 1):  # up the right side
        s = s0 + (s1 - s0) * i / n
        x = back_w(s) - inset
        pts.append(bp(s, x, back_rear_d(s, x) - lift))
    for i in range(1, 4):   # across the top
        x = (back_w(s1) - inset) * (1 - 2 * i / 4)
        pts.append(bp(s1 + 0.004 * math.sin(math.pi * i / 4), x, back_rear_d(s1, x) - lift))
    for i in range(n + 1):  # down the left side
        s = s1 - (s1 - s0) * i / n
        x = -(back_w(s) - inset)
        pts.append(bp(s, x, back_rear_d(s, x) - lift))
    for i in range(1, 4):   # across the bottom
        x = -(back_w(s0) - inset) * (1 - 2 * i / 4)
        pts.append(bp(s0, x, back_rear_d(s0, x) - lift))
    return pts


chair(tube("chair_piping", rear_outline(0.016, 0.002), 0.0045, M["piping"], cyclic=True, res=2, bevel_res=1))
# Sits half-sunk in the leather like a channel strip; thick enough to read from the room camera.
chair(tube("chair_rear_light", rear_outline(0.042, 0.0015), 0.0045, M["led_mood"], cyclic=True, res=2, bevel_res=1))

# --- headrest + lumbar pillows with straps around the backrest
def pillow(name, s, half_w, half_h, half_d, d, subdiv=1):
    rr = []
    for x, k in ((-1.0, 0.45), (-0.93, 0.85), (-0.6, 1.0), (0.0, 1.06), (0.6, 1.0), (0.93, 0.85), (1.0, 0.45)):
        rr.append(dict(c=bp(s, x * half_w, d), t=X, s=U, a=half_h * k, b=half_d * k, n=3.0))
    return loft(name, rr, M["leather"], segs=16, subdiv=subdiv)


def strap(name, s, width=0.03):
    rr = []
    for ds, grow in ((-width / 2, 0.001), (-width / 2 + 0.003, 0.0055), (width / 2 - 0.003, 0.0055), (width / 2, 0.001)):
        sv = s + ds
        rr.append(dict(c=bp(sv), t=U, a=back_w(sv) + grow, b=BACK_B + grow, b2=BACK_B2 + grow, n=BACK_N,
                       bend=back_bend(sv), bp=3))
    return loft(name, rr, M["piping"], segs=32, subdiv=0, caps=(False, False))


chair(pillow("chair_headrest", 0.63, 0.125, 0.058, 0.04, BACK_B + 0.03))
chair(strap("chair_headrest_strap", 0.63))
chair(pillow("chair_lumbar", 0.17, 0.15, 0.07, 0.045, BACK_B + 0.03, subdiv=0))
chair(strap("chair_lumbar_strap", 0.17, 0.026))

# --- emblem on the rear
em_c = bp(0.47, 0, back_rear_d(0.47, 0) - 0.003)
emb = []
for i in range(4):
    ang = math.pi / 2 * i
    emb.append(V((math.cos(ang) * 0.028, 0, math.sin(ang) * 0.034)))
bm = bmesh.new()
vs = [bm.verts.new(p) for p in emb]
f = bm.faces.new(vs)
ext = bmesh.ops.extrude_face_region(bm, geom=[f])
for v in ext["geom"]:
    if isinstance(v, bmesh.types.BMVert):
        v.co.y -= 0.005
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
emblem = bm_object("chair_emblem", bm, M["brass"], smooth=False)
emblem.matrix_world = Matrix.Translation(em_c) @ Matrix.Rotation(REC, 4, "X")
bv = emblem.modifiers.new("bevel", "BEVEL")
bv.width, bv.segments = 0.0025, 2
chair(emblem)

# --- seat: one loft across X so the bolsters rise out of the cushion
SEAT = [(-0.272, 0.445, 0.22), (-0.262, 0.49, 0.252), (-0.235, 0.532, 0.265),
        (-0.2, 0.526, 0.265), (-0.16, 0.5, 0.262), (0.0, 0.488, 0.262)]
SEAT = SEAT + [(-x, t, a) for x, t, a in reversed(SEAT[:-1])]
rr = []
for x, top, a in SEAT:
    zc = (top + SEAT_BOTTOM) / 2
    rr.append(dict(c=(x, SEAT_Y, zc), t=X, s=(0, 1, 0), a=a, b=(top - SEAT_BOTTOM) / 2, n=4.0))
chair(loft("chair_seat", rr, M["leather"], segs=20, subdiv=1))
for sx, tag in ((-1, "L"), (1, "R")):
    chair(tube(f"chair_seat_seam_{tag}", [(sx * 0.168, SEAT_Y + y, 0.506 - 0.0) for y in (-0.2, -0.06, 0.08, 0.2)],
               0.0022, M["stitch"], res=4, bevel_res=1))
chair(rbox("chair_seat_pan", (0.46, 0.46, 0.03), (0, SEAT_Y, 0.385), M["black_plastic"], bevel=0.012))

# --- recline hinges
for sx in (-1, 1):
    chair(rbox(f"chair_hinge_plate_{sx}", (0.012, 0.16, 0.055), (sx * 0.272, -0.2, 0.43), M["dark_metal"],
               bevel=0.004, rot=(REC, 0, 0)))
    chair(cyl(f"chair_hinge_cap_{sx}", 0.034, 0.022, (sx * 0.282, -0.245, 0.43), M["black_plastic"],
              verts=24, rot=(0, R(90), 0), bevel=0.006))
    chair(cyl(f"chair_hinge_bolt_{sx}", 0.012, 0.006, (sx * 0.294, -0.245, 0.43), M["gunmetal"],
              verts=16, rot=(0, R(90), 0)))

# --- armrests
for sx in (-1, 1):
    chair(rbox(f"chair_arm_bracket_{sx}", (0.17, 0.05, 0.018), (sx * 0.225, 0.0, 0.372), M["dark_metal"], bevel=0.005))
    chair(rbox(f"chair_arm_post_{sx}", (0.042, 0.07, 0.31), (sx * 0.305, 0.0, 0.52), M["black_plastic"], bevel=0.012,
               segments=2))
    chair(rbox(f"chair_arm_post_cover_{sx}", (0.05, 0.08, 0.13), (sx * 0.305, 0.0, 0.43), M["matte_black"],
               bevel=0.014, segments=2))
    chair(rbox(f"chair_arm_pad_{sx}", (0.1, 0.275, 0.036), (sx * 0.305, 0.015, 0.698), M["leather"], bevel=0.015,
               segments=2))
    chair(rbox(f"chair_arm_trim_{sx}", (0.104, 0.24, 0.006), (sx * 0.305, 0.015, 0.678), M["gunmetal"], bevel=0.002))

# --- mechanism + gas lift + lever
base(rbox("chair_mech", (0.22, 0.24, 0.04), (0, 0.02, 0.352), M["dark_metal"], bevel=0.008))
base(tube("chair_lever", [(0.08, 0.03, 0.352), (0.2, 0.04, 0.35), (0.25, 0.07, 0.345)], 0.0065, M["dark_metal"],
          res=4, bevel_res=1))
base(ellipsoid("chair_lever_knob", (0.262, 0.078, 0.345), (0.016, 0.024, 0.013), M["black_plastic"], 16, 10))
lift = []
for z, r in ((0.135, 0.04), (0.15, 0.037), (0.205, 0.037), (0.207, 0.033), (0.255, 0.033), (0.257, 0.029),
             (0.285, 0.029), (0.287, 0.02)):
    lift.append(dict(c=(0, 0, z), a=r, b=r))
base(loft("chair_lift_cover", lift, M["black_plastic"], segs=24, subdiv=0))
base(cyl("chair_lift_piston", 0.0145, 0.07, (0, 0, 0.32), M["brushed_steel"], verts=20))

# --- 5-star base with twin-wheel casters
hub = []
for z, r in ((0.075, 0.03), (0.082, 0.05), (0.12, 0.058), (0.14, 0.05), (0.145, 0.03)):
    hub.append(dict(c=(0, 0, z), a=r, b=r))
base(loft("chair_hub", hub, M["dark_metal"], segs=20, subdiv=1))
caster_spin = [R(10), R(-25), R(40), R(-15), R(65)]
for k in range(5):
    ang = R(-90 + 72 * k)
    d = V((math.cos(ang), math.sin(ang), 0))
    side = V((-math.sin(ang), math.cos(ang), 0))
    prof = [(0.02, 0.118, 0.03, 0.028), (0.11, 0.11, 0.027, 0.024), (0.22, 0.098, 0.024, 0.019),
            (0.31, 0.092, 0.022, 0.016), (0.33, 0.092, 0.02, 0.0145), (0.338, 0.092, 0.014, 0.01)]
    rr = []
    for i, (rad, z, a, b) in enumerate(prof):
        t = d.copy() if i < len(prof) - 1 else d
        rr.append(dict(c=d * rad + V((0, 0, z)), t=t, s=side, a=a, b=b, b2=b * 0.7, n=3.0))
    base(loft(f"chair_leg_{k}", rr, M["dark_metal"], segs=16, subdiv=0))
    tip = d * 0.318
    base(cyl(f"chair_caster_stem_{k}", 0.008, 0.03, tip + V((0, 0, 0.068)), M["gunmetal"], verts=10))
    roll = ang + caster_spin[k]
    rd = V((math.cos(roll), math.sin(roll), 0))
    axle = V((-math.sin(roll), math.cos(roll), 0))
    cen = tip + rd * 0.018 + V((0, 0, 0.027))
    housing = rbox(f"chair_caster_hood_{k}", (0.03, 0.05, 0.034), cen + V((0, 0, 0.012)), M["black_plastic"],
                   bevel=0.011, segments=2, rot=(0, 0, roll + R(90)))
    base(housing)
    for w in (-1, 1):
        base(cyl(f"chair_wheel_{k}_{w}", 0.026, 0.015, cen + axle * (w * 0.022), M["black_plastic"], verts=16,
                 rot=(0, R(90), roll + R(90))))
        base(cyl(f"chair_wheel_hub_{k}_{w}", 0.012, 0.016, cen + axle * (w * 0.0225), M["gunmetal"], verts=12,
                 rot=(0, R(90), roll + R(90))))

# =============================================================== person

body = Group()
TREC = R(11)
TU = V((0, -math.sin(TREC), math.cos(TREC)))
TN = V((0, math.cos(TREC), math.sin(TREC)))
PELVIS = V((0, -0.07, 0.578))


def tp(s, x=0.0, d=0.0):
    return PELVIS + TU * s + X * x + TN * d


# torso: hoodie
TORSO = [(-0.085, 0.11, 0.06, 0.07), (-0.05, 0.15, 0.1, 0.1), (0.02, 0.168, 0.11, 0.108),
         (0.12, 0.162, 0.1, 0.098), (0.22, 0.178, 0.11, 0.103), (0.31, 0.198, 0.118, 0.106),
         (0.38, 0.212, 0.115, 0.102), (0.43, 0.218, 0.105, 0.094), (0.468, 0.21, 0.09, 0.084),
         (0.498, 0.17, 0.075, 0.074), (0.522, 0.115, 0.062, 0.062), (0.54, 0.07, 0.056, 0.054),
         (0.55, 0.058, 0.05, 0.048)]
rr = [dict(c=tp(s), t=TU, a=a, b=bf, b2=bb, n=2.5) for s, a, bf, bb in TORSO]
body(loft("hoodie_torso", rr, M["hoodie"], segs=24, subdiv=1))
# hem band and cuffs give the hoodie its read
body(loft("hoodie_hem", [dict(c=tp(s), t=TU, a=a, b=b, b2=b, n=2.5) for s, a, b in
                         ((-0.005, 0.17, 0.112), (0.0, 0.173, 0.115), (0.03, 0.172, 0.113), (0.035, 0.168, 0.11))],
          M["hoodie"], segs=28, subdiv=0, caps=(False, False)))
NECK_BASE = tp(0.535)
pocket = []
for s_, a_ in ((0.06, 0.12), (0.075, 0.13), (0.17, 0.115), (0.185, 0.1)):
    pocket.append(dict(c=tp(s_, 0, 0.0), t=TU, a=a_, b=0.113 if s_ < 0.1 else 0.108, b2=0.02, n=2.5))
body(loft("hoodie_pocket", pocket, M["hoodie"], segs=20, subdiv=0))
for sx in (-1, 1):
    top = tp(0.5, sx * 0.04, 0.072)
    body(tube(f"hoodie_string_{sx}", [top, tp(0.42, sx * 0.045, 0.112), tp(0.33, sx * 0.05, 0.121)], 0.003,
              M["fabric"], res=4, bevel_res=0))
    body(cyl(f"hoodie_aglet_{sx}", 0.0035, 0.02, tp(0.32, sx * 0.05, 0.122), M["gunmetal"], verts=8,
             rot=(REC, 0, 0)))
# hood lying behind the neck
hood = [NECK_BASE + X * -0.095 + TN * 0.02 - TU * 0.03,
        NECK_BASE + X * -0.085 - TN * 0.045 - TU * 0.005,
        NECK_BASE - TN * 0.078 + TU * 0.01,
        NECK_BASE + X * 0.085 - TN * 0.045 - TU * 0.005,
        NECK_BASE + X * 0.095 + TN * 0.02 - TU * 0.03]
body(skin("hoodie_hood", hood, [0.022, 0.034, 0.04, 0.034, 0.022], M["hoodie"], subdiv=1))
# shoulders (deltoids)
for sx in (-1, 1):
    body(ellipsoid(f"shoulder_{sx}", tp(0.438, sx * 0.205, -0.008), (0.07, 0.072, 0.066), M["hoodie"], 18, 10))

# arms holding a controller in the lap, elbows on the armrests
CTRL = V((0.0, 0.24, 0.735))
for sx, tag in ((-1, "L"), (1, "R")):
    sh = tp(0.43, sx * 0.215, -0.008)
    el = V((sx * 0.3, -0.06, 0.765))
    wr = V((sx * 0.125, 0.17, 0.738))
    pts = [sh, sh.lerp(el, 0.5) + V((sx * 0.012, 0, 0)), el, el.lerp(wr, 0.5), wr]
    body(skin(f"arm_{tag}", pts, [0.06, 0.056, 0.05, 0.047, 0.041], M["hoodie"]))
    body(ring(f"cuff_{tag}", 0.036, 0.009, wr - (wr - el).normalized() * 0.01, M["hoodie"],
              rot=(wr - el).to_track_quat("Z", "Y").to_euler(), seg=16, mseg=6))
    hand = wr + (CTRL + V((sx * 0.07, -0.01, 0.0)) - wr) * 1.0
    body(skin(f"hand_{tag}", [wr - (wr - el).normalized() * 0.005, wr.lerp(hand, 0.55), hand],
              [0.03, 0.033, 0.026], M["skin"], subdiv=1))
    body(skin(f"thumb_{tag}", [wr.lerp(hand, 0.4) + V((0, 0, 0.012)), CTRL + V((sx * 0.045, 0.012, 0.022))],
              [0.012, 0.009], M["skin"], subdiv=1))
# controller
cr = []
for x, a, b in ((-0.085, 0.012, 0.012), (-0.078, 0.03, 0.018), (-0.05, 0.034, 0.02), (0.0, 0.03, 0.018),
                (0.05, 0.034, 0.02), (0.078, 0.03, 0.018), (0.085, 0.012, 0.012)):
    cr.append(dict(c=CTRL + V((x, 0.012, 0)), t=X, s=(0, 1, 0), a=a, b=b, n=3.0))
body(loft("controller", cr, M["black_plastic"], segs=12, subdiv=0))
for sx in (-1, 1):
    body(skin(f"controller_grip_{sx}", [CTRL + V((sx * 0.06, 0.0, 0.0)), CTRL + V((sx * 0.072, -0.045, -0.02))],
              [0.022, 0.018], M["black_plastic"], subdiv=1))

# legs: right leg stretched forward, left tucked back
LEGS = {
    "R": (V((0.092, -0.05, 0.585)), V((0.13, 0.37, 0.565)), V((0.168, 0.5, 0.105)), V((0.168, 0.465, 0.0)),
          V((0.19, 0.735, 0.0))),
    "L": (V((-0.092, -0.05, 0.585)), V((-0.122, 0.37, 0.565)), V((-0.13, 0.255, 0.14)),
          V((-0.13, 0.215, 0.105)), V((-0.135, 0.47, 0.0))),
}
for tag, (hip, knee, ankle, heel, toe) in LEGS.items():
    pts = [hip, hip.lerp(knee, 0.5), knee, knee.lerp(ankle, 0.45), ankle]
    body(skin(f"leg_{tag}", pts, [0.082, 0.072, 0.056, 0.052, 0.04], M["pants"], subdiv=1))
    # sneaker: loft in a foot frame (origin at heel bottom, +Y toward the toe)
    fwd = (toe - heel)
    fwd.z = fwd.z if tag == "L" else 0
    L = fwd.length
    fwd.normalize()
    up = (V((0, 0, 1)) - fwd * fwd.z).normalized()
    sidev = fwd.cross(up)
    mat_foot = Matrix((sidev, fwd, up)).transposed().to_4x4()
    mat_foot.translation = heel
    shoe = []
    sole = []
    for f, a, h in ((0.0, 0.03, 0.07), (0.03, 0.04, 0.085), (0.1, 0.044, 0.09), (0.2, 0.048, 0.072),
                    (0.3, 0.05, 0.06), (0.36, 0.046, 0.052), (0.39, 0.038, 0.044), (0.4, 0.02, 0.03)):
        y = f * L / 0.4
        shoe.append(dict(c=(0, y, 0.016 + h / 2), t=(0, 1, 0), a=a, b=h / 2, n=3.0))
        sole.append(dict(c=(0, y, 0.012), t=(0, 1, 0), a=a + 0.004, b=0.012, n=4.0))
    s1 = loft(f"shoe_{tag}", shoe, M["sneaker"], segs=12, subdiv=1)
    s2 = loft(f"shoe_sole_{tag}", sole, M["sole"], segs=16, subdiv=0)
    for s in (s1, s2):
        s.matrix_world = mat_foot
        body(s)

# =============================================================== head + headset

head = Group()
HEAD_C = V((0.0, -0.15, 1.228))
HEAD_ROT = Euler((R(-3), R(2.5), R(-6)), "XYZ")
head_rig = rig("head_rig", Matrix.Translation(HEAD_C) @ HEAD_ROT.to_matrix().to_4x4())
NECK_PIVOT = V((0.0, -0.185, 1.11))

body(skin("neck", [NECK_BASE - TU * 0.03, HEAD_C + V((0, -0.035, -0.085))], [0.052, 0.05], M["skin"], subdiv=1))
head(ellipsoid("head_skull", (0, -0.006, 0.01), (0.08, 0.097, 0.102), M["skin"], 22, 14, par=head_rig))
head(ellipsoid("head_jaw", (0, 0.03, -0.047), (0.062, 0.072, 0.066), M["skin"], 16, 10, par=head_rig))
head(ellipsoid("head_nose", (0, 0.098, -0.02), (0.012, 0.018, 0.022), M["skin"], 10, 8, par=head_rig))


def hair_noise(d):
    n1 = noise.noise(d * 7.0 + V((3.1, 1.7, 0.4)))
    n2 = noise.noise(d * 19.0 + V((0.3, 5.1, 2.2)))
    top = max(0.0, d.z)
    # pull the shell inside the skull below the hairline (forehead, temples, face)
    h = d.y * 0.8 - d.z * 0.75
    cut = smoothstep(min(1.0, max(0.0, (h - 0.22) / 0.2)))
    return (0.0045 * n1 + 0.0022 * n2 + 0.005 * top) * (1 - cut) - 0.016 * cut


head(ellipsoid("head_hair", (0, -0.012, 0.018), (0.087, 0.103, 0.1), M["hair"], 32, 20, par=head_rig,
               displace=hair_noise))

# headset (head-local coordinates)
CUP_Y, CUP_Z = -0.004, -0.012
for sx, tag in ((-1, "L"), (1, "R")):
    # ear cushion
    head(ring(f"headset_cushion_{tag}", 0.036, 0.013, (sx * 0.096, CUP_Y, CUP_Z), M["leather"],
              rot=(0, R(90), 0), seg=24, mseg=8, par=head_rig, scale=(1.22, 1.0, 1.0)))
    cup = []
    for x, a, b, n in ((0.101, 0.04, 0.05, 2.6), (0.105, 0.044, 0.054, 2.6), (0.12, 0.044, 0.054, 2.6),
                       (0.129, 0.04, 0.05, 2.6), (0.134, 0.032, 0.04, 2.4), (0.136, 0.02, 0.026, 2.2)):
        cup.append(dict(c=(sx * x, CUP_Y, CUP_Z), t=(sx, 0, 0), s=(0, 1, 0), a=a, b=b, n=n))
    head(loft(f"headset_cup_{tag}", cup, M["black_plastic"], segs=20, subdiv=1, par=head_rig))
    head(ring(f"headset_led_{tag}", 0.034, 0.0028, (sx * 0.1305, CUP_Y, CUP_Z), M["led_accent"],
              rot=(0, R(90), 0), seg=32, mseg=6, par=head_rig, scale=(1.24, 1.0, 1.0)))
    head(ellipsoid(f"headset_plate_{tag}", (sx * 0.136, CUP_Y, CUP_Z), (0.006, 0.022, 0.028), M["gunmetal"], 16, 8,
                   par=head_rig))
    # yoke around the top of the cup
    yk = []
    for i in range(9):
        th = math.pi * i / 8
        yk.append(V((sx * 0.114, CUP_Y + math.cos(th) * 0.052, CUP_Z + math.sin(th) * 0.064)))
    head(tube(f"headset_yoke_{tag}", yk, 0.0042, M["gunmetal"], res=4, bevel_res=1, par=head_rig))
    head(rbox(f"headset_slider_{tag}", (0.008, 0.018, 0.034), (sx * 0.117, CUP_Y, 0.068), M["brushed_steel"],
              bevel=0.002, par=head_rig))

# headband arc + padded suspension strap
band = []
for i in range(25):
    th = math.pi * i / 24
    c = V((math.cos(th) * 0.121, CUP_Y, 0.075 + math.sin(th) * 0.081))
    t = V((-math.sin(th) * 0.121, 0, math.cos(th) * 0.081)).normalized()
    band.append(dict(c=c, t=t, s=(0, 1, 0), a=0.017, b=0.0065, n=4.0))
head(loft("headset_band", band, M["black_plastic"], segs=16, subdiv=0, par=head_rig))
pad = []
for i in range(19):
    th = R(22) + (math.pi - R(44)) * i / 18
    c = V((math.cos(th) * 0.104, CUP_Y, 0.06 + math.sin(th) * 0.07))
    t = V((-math.sin(th) * 0.104, 0, math.cos(th) * 0.07)).normalized()
    k = math.sin(math.pi * i / 18) ** 0.4
    pad.append(dict(c=c, t=t, s=(0, 1, 0), a=0.022 * k + 0.004, b=0.006 * k + 0.002, n=3.0))
head(loft("headset_pad", pad, M["leather"], segs=14, subdiv=0, par=head_rig))
# mic boom on the left cup
boom = [V((-0.13, 0.03, -0.04)), V((-0.118, 0.075, -0.062)), V((-0.085, 0.108, -0.075)), V((-0.045, 0.118, -0.074))]
head(tube("headset_mic_boom", boom, 0.0032, M["black_plastic"], res=6, bevel_res=1, par=head_rig))
head(ellipsoid("headset_mic_tip", (-0.04, 0.119, -0.074), (0.012, 0.011, 0.011), M["matte_black"], 12, 8,
               par=head_rig))

# =============================================================== PC case mount

# The case itself is chosen by the player (build_cases.py). Keep these in sync
# with CASE_MOUNT in lib/room/cases.ts; ANCHOR matches build_cases.py.
T_POS = V((0.84, 0.08, 0.008))
T_YAW = R(22)
CASE_ANCHOR = V((-0.07, 0.28, 0.0125))

# =============================================================== subwoofer

sub = Group()
S_POS = V((-0.8, 0.02, 0.008))
S_YAW = R(-24)
srig = rig("sub_rig", Matrix.Translation(S_POS) @ Matrix.Rotation(S_YAW, 4, "Z"))
SW, SH = 0.32, 0.33
sub(rbox("sub_cabinet", (SW, SW, SH), (0, 0, 0.018 + SH / 2), M["case_glossy"], bevel=0.022, segments=3, par=srig))
sub(rbox("sub_plinth", (SW - 0.04, SW - 0.04, 0.02), (0, 0, 0.01), M["matte_black"], bevel=0.004, par=srig))
# front-firing driver facing the viewer (-Y)
DZ = 0.018 + SH / 2
fy = -SW / 2
sub(ring("sub_trim", 0.122, 0.005, (0, fy - 0.001, DZ), M["gunmetal"], rot=(R(90), 0, 0), seg=36, mseg=4, par=srig))
sub(ring("sub_surround", 0.104, 0.013, (0, fy + 0.002, DZ), M["black_plastic"], rot=(R(90), 0, 0), seg=36, mseg=6,
         par=srig))
cone = []
for r, y in ((0.094, fy + 0.0), (0.07, fy + 0.018), (0.045, fy + 0.032), (0.03, fy + 0.036)):
    cone.append(dict(c=(0, y, DZ), t=(0, 1, 0), s=(1, 0, 0), a=r, b=r))
sub(loft("sub_cone", cone, M["matte_black"], segs=32, subdiv=0, caps=(False, True), par=srig))
sub(ellipsoid("sub_dustcap", (0, fy + 0.028, DZ), (0.038, 0.014, 0.038), M["black_plastic"], 20, 8, par=srig))
sub(cyl("sub_led", 0.0045, 0.004, (SW / 2 - 0.03, fy - 0.001, 0.018 + SH - 0.03), M["led_cool"], verts=10,
        rot=(R(90), 0, 0), par=srig))
for fx in (-1, 1):
    for fy2 in (-1, 1):
        sub(cyl(f"sub_foot_{fx}_{fy2}", 0.016, 0.012, (fx * (SW / 2 - 0.04), fy2 * (SW / 2 - 0.04), 0.006),
                M["gunmetal"], verts=12, par=srig))

# =============================================================== cable (case anchor -> controller)

cable = Group()
tw = Matrix.Translation(T_POS) @ Matrix.Rotation(T_YAW, 4, "Z")
cz = 0.0125
cpts = [tw @ CASE_ANCHOR,
        V((0.6, 0.48, cz)), V((0.47, 0.34, cz)), V((0.46, 0.16, cz)), V((0.36, 0.06, cz)), V((0.22, 0.12, cz)),
        V((0.12, 0.3, cz)), V((0.07, 0.45, cz + 0.004)), V((0.05, 0.47, 0.18)), V((0.035, 0.40, 0.48)),
        CTRL + V((0.01, 0.03, -0.012))]
cable(tube("cable_tube", cpts, 0.0045, M["black_plastic"], res=6, bevel_res=1))

# =============================================================== rug (spawn pad)

rugs = Group()
rugs(cyl("rug_base", 1.2, 0.008, (0, 0.05, 0.004), M["rug"], verts=96))
rugs(ring("rug_border", 1.18, 0.02, (0, 0.05, 0.008), M["rug_border"], seg=96, mseg=6, scale=(1, 1, 0.42)))
rugs(ring("rug_inlay", 0.98, 0.005, (0, 0.05, 0.008), M["rug_border"], seg=96, mseg=3, scale=(1, 1, 0.5)))

# =============================================================== merge, preview, export

if os.environ.get("GAMER_TRIS"):
    for g, gname in ((rugs, "rug"), (base, "base"), (chair, "chair"), (body, "body"), (head, "head"), (sub, "sub"), (cable, "cable")):
        cs = sorted(((lib.triangle_count([o]), o.name) for o in g.items), reverse=True)
        print(f"[tris] {gname}: " + ", ".join(f"{n}={c}" for c, n in cs[:8]))

nodes = []
nodes.append(join(rugs.items, "rug"))
nodes.append(join(base.items, "chair_base"))
nodes.append(join(chair.items, "chair", origin=(0, 0, 0.36)))
nodes.append(join(body.items, "gamer_body", origin=(0, -0.07, 0.578)))
nodes.append(join(head.items, "gamer_head", origin=NECK_PIVOT))
# The driver is its own node so the app can pump it with the music.
sub_driver = [o for o in sub.items if o.name.startswith(("sub_cone", "sub_dustcap"))]
nodes.append(join([o for o in sub.items if o not in sub_driver], "subwoofer", origin=S_POS))
nodes.append(join(sub_driver, "subwoofer_cone", origin=S_POS))
nodes.append(join(cable.items, "cable"))
for e in (head_rig, srig):
    bpy.data.objects.remove(e)
for n in nodes:
    n.parent = ROOT

print(f"[gamer] triangles: {lib.triangle_count()}")
for n in nodes:
    pts = [n.matrix_world @ V(c) for c in n.bound_box]
    print(f"[bounds] {n.name:12s} x {min(p.x for p in pts):+.3f}..{max(p.x for p in pts):+.3f}  "
          f"y {min(p.y for p in pts):+.3f}..{max(p.y for p in pts):+.3f}  z {min(p.z for p in pts):+.3f}..{max(p.z for p in pts):+.3f}")
for n in nodes:
    print(f"[gamer]   {n.name:12s} {lib.triangle_count([n])}")

views = os.environ.get("GAMER_VIEWS", "room,three_quarter,side").split(",")
lib.preview("gamer", views=tuple(views), target=(0, 0, 0.7), distance=4.9)

if os.environ.get("GAMER_SHOTS"):
    scene = bpy.context.scene
    cam = scene.camera
    lens0 = cam.data.lens
    shots = {
        "tele": ((0, -4.9, 0.45), (0.05, 0, 0.75), 50),
        "close": ((0, -2.2, 0.75), (0.0, 0, 1.0), 50),
        "head": ((-0.9, -1.3, 1.45), (0.0, -0.15, 1.2), 70),
        "front": ((0.6, 2.2, 1.1), (0.0, 0, 0.75), 35),
        "rear34": ((-1.7, -2.3, 1.15), (0.0, 0.0, 0.7), 40),
        "profile": ((-2.4, 0.15, 0.75), (0.0, 0.15, 0.65), 40),
    }
    for tag, (loc, tgt, lens) in shots.items():
        cam.location = loc
        lib.aim(cam, tgt)
        cam.data.lens = lens
        scene.render.filepath = os.path.join(lib.OUT_RENDERS, f"gamer-{tag}.png")
        bpy.ops.render.render(write_still=True)
    cam.data.lens = lens0

lib.export("gamer")
