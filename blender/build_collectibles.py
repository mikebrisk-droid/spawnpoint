"""
Spawnpoint museum props: a lit collectibles display wall and a life-size hero statue.

    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_collectibles.py
    ... -- shelf            build only the shelf
    ... -- statue           build only the statue
    ... -- noexport         previews only
    ... -- nopreview        export only

    ... -- cabinet          build only the trophy cabinet

Outputs public/models/shelf.glb, cabinet.glb and statue.glb.

shelf.glb  : 2.6 m wide x 0.45 m deep x 4.8 m tall display wall unit. Front faces -Y,
             origin = floor centre of the BACK face (back face at y = 0, front at y = -0.45).
             Five display levels (stone counter over a closed fluted cabinet + 4 floating
             shelves), split into a 3 x 5 grid of niches. Each level is lit by a warm LED strip
             (material led_warm, nodes "led_strip_<level>") under the front edge of the shelf
             above; node extras carry {"light": {...}} so the app can place a matching light.
             17 original collectibles, one node each ("fig_*"), translation = item floor point.
             The app lifts the fig_* nodes out and stands them across the two collection
             shelves itself (FIGURE_LAYOUT in lib/room/shelves.ts); SHELF_ITEMS here is
             the arrangement for the previews.
cabinet.glb: the same unit as a trophy cabinet: velvet back, no collectibles, 30 empty plinths
             (2 per niche). Empty nodes "spot_<level>_<niche>_<side>" mark each plinth top
             (side 0 = left, 1 = right); the app stands earned trophies there.
statue.glb : ~2.06 m armored hero (helm crest to sole) on a 0.5 m stone pedestal, 2.56 m
             overall. Faces -Y, origin = floor centre. Nodes "pedestal" and "hero".

Extra args: "closeups" renders one close view per shelf level. Previews add per-niche area
lights (preview_only) standing in for the LED strips.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DO_EXPORT = "noexport" not in ARGS
DO_PREVIEW = "nopreview" not in ARGS

# ======================================================================== helpers

PARTS = []  # parts of the item currently being built; consumed by finalize()


def _keep(o):
    PARTS.append(o)
    return o


def _smooth(o, angle=40):
    lib.shade_smooth(o, angle)
    return o


def _recalc(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def B(name, size, loc, m, bevel=0.0, rot=(0, 0, 0), seg=1):
    """Box; bevelled boxes get smooth, hardened normals so bevels catch light cleanly."""
    o = lib.box(name, size, loc, m, bevel=bevel, segments=seg, rot=rot)
    if bevel > 0:
        for p in o.data.polygons:
            p.use_smooth = True
        o.modifiers["bevel"].harden_normals = True
    return _keep(o)


def C(name, r, depth, loc, m, verts=24, rot=(0, 0, 0), bevel=0.0):
    o = lib.cylinder(name, r, depth, loc, m, verts=verts, rot=rot, bevel=bevel)
    if bevel > 0:
        o.modifiers["bevel"].segments = 1
    return _keep(o)


def TEXT(name, body, size, center, m, spacing=1.0, width=None, depth=0.0016):
    """Raised capitals in Blender's built-in font, facing -Y and centred on `center`
    (cap height ~0.73 x size); shrunk to `width` if wider."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.space_character = spacing
    cu.align_x, cu.align_y = "CENTER", "BOTTOM_BASELINE"
    cu.extrude = depth / 2
    cu.resolution_u = 4
    cu.materials.append(m)
    o = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.view_layer.update()
    k = min(1.0, width / o.dimensions.x) if width else 1.0
    o.scale = (k, k, 1.0)
    x, y, z = center
    o.location = (x, y - depth / 2, z - 0.365 * size * k)
    return _keep(o)


def S(name, r, loc, m, seg=16, rings=10, scale=(1, 1, 1), rot=(0, 0, 0)):
    o = lib.sphere(name, r, loc, m, segments=seg, rings=rings, scale=scale)
    o.rotation_euler = rot
    return _keep(o)


def SK(name, pts, edges, radii, m, subdiv=1):
    return _keep(lib.skin(name, pts, edges, radii, m, subdiv=subdiv))


def TUBE(name, pts, r, m, res=8, bres=2):
    return _keep(lib.curve_tube(name, pts, r, m, resolution=res, bevel_res=bres))


def mesh(name, verts, faces, m, smooth=None):
    o = lib.mesh_obj(name, verts, faces, m)
    _recalc(o)
    if smooth:
        _smooth(o, smooth)
    return _keep(o)


def lathe(name, prof, m, seg=24, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), sharp=40):
    """Surface of revolution around local Z. prof = [(r, z), ...] bottom to top; r=0 makes a pole."""
    verts, faces, rings = [], [], []
    for r, z in prof:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0, 0, z))
        else:
            idx = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                idx.append(len(verts))
                verts.append((r * math.cos(a), r * math.sin(a), z))
            rings.append(idx)
    for A, Bn in zip(rings[:-1], rings[1:]):
        if len(A) == 1 and len(Bn) == 1:
            continue
        if len(A) == 1:
            for i in range(seg):
                faces.append((A[0], Bn[(i + 1) % seg], Bn[i]))
        elif len(Bn) == 1:
            for i in range(seg):
                faces.append((A[i], A[(i + 1) % seg], Bn[0]))
        else:
            for i in range(seg):
                faces.append((A[i], A[(i + 1) % seg], Bn[(i + 1) % seg], Bn[i]))
    if len(rings[0]) > 1:
        faces.append(tuple(reversed(rings[0])))
    if len(rings[-1]) > 1:
        faces.append(tuple(rings[-1]))
    o = mesh(name, verts, faces, m)
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    return _smooth(o, sharp)


def extrude(name, pts, thick, m, plane="XZ", loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=2):
    """Extrude a 2D outline. XZ: outline in x/z, thickness along y. YZ: (y,z), along x. XY: (x,y), along z."""
    n = len(pts)
    verts = []
    for s in (-0.5, 0.5):
        for u, v in pts:
            if plane == "XZ":
                verts.append((u, s * thick, v))
            elif plane == "YZ":
                verts.append((s * thick, u, v))
            else:
                verts.append((u, v, s * thick))
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    o = mesh(name, verts, faces, m)
    o.location, o.rotation_euler = loc, rot
    if bevel > 0:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, seg, "ANGLE"
        b.harden_normals = True
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def tube_between(name, p1, p2, r1, r2, m, verts=12, cap=True):
    """Tapered tube from p1 (radius r1) to p2 (radius r2)."""
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    o = lathe(name, [(r1, 0), (r2, d.length)], m, seg=verts)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.location = p1
    return o


def frustum(name, bot, top, h, loc, m, bevel=0.0, shift=(0, 0), rot=(0, 0, 0)):
    """Box whose bottom is bot=(w,d) and top is top=(w,d), height h, base centred at loc."""
    (bw, bd), (tw, td) = bot, top
    sx, sy = shift
    v = [(-bw / 2, -bd / 2, 0), (bw / 2, -bd / 2, 0), (bw / 2, bd / 2, 0), (-bw / 2, bd / 2, 0),
         (-tw / 2 + sx, -td / 2 + sy, h), (tw / 2 + sx, -td / 2 + sy, h), (tw / 2 + sx, td / 2 + sy, h),
         (-tw / 2 + sx, td / 2 + sy, h)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh(name, v, f, m)
    o.location, o.rotation_euler = loc, rot
    if bevel > 0:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, 2, "ANGLE"
        b.harden_normals = True
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def cone(name, r1, r2, h, loc, m, verts=8, rot=(0, 0, 0)):
    """Cone/frustum standing on loc along local +Z."""
    prof = [(r1, 0), (r2, h)] if r2 > 0 else [(r1, 0), (0, h)]
    return lathe(name, prof, m, seg=verts, loc=loc, rot=rot, sharp=50)


def cap_plate(name, r, theta_deg, thick, center, axis, m, seg=18, rings=5, scale=(1, 1, 1), spin=0.0):
    """Spherical-cap armour plate: sphere of radius r around `center`, cap around `axis`, solidified."""
    verts, faces = [(0, 0, r)], []
    th = math.radians(theta_deg)
    for i in range(1, rings + 1):
        t = th * i / rings
        for j in range(seg):
            a = 2 * math.pi * j / seg
            verts.append((r * math.sin(t) * math.cos(a), r * math.sin(t) * math.sin(a), r * math.cos(t)))
    for j in range(seg):
        faces.append((0, 1 + j, 1 + (j + 1) % seg))
    for i in range(rings - 1):
        a0, a1 = 1 + i * seg, 1 + (i + 1) * seg
        for j in range(seg):
            faces.append((a0 + j, a1 + j, a1 + (j + 1) % seg, a0 + (j + 1) % seg))
    o = mesh(name, verts, faces, m)
    for p in o.data.polygons:
        p.use_smooth = True
    for v in o.data.vertices:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    sol = o.modifiers.new("solid", "SOLIDIFY")
    sol.thickness, sol.offset, sol.use_even_offset = thick, -1.0, True
    o.rotation_mode = "QUATERNION"
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    o.rotation_quaternion = q @ Quaternion((0, 0, 1), spin)
    o.location = center
    return o


def rock(name, r, loc, m, scale=(1, 1, 1), seed=1, subd=2, jitter=0.18):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subd, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    rnd = random.Random(seed)
    for v in o.data.vertices:
        v.co *= 1.0 + rnd.uniform(-jitter, jitter)
    o.scale = scale
    lib.assign(o, m)
    return _keep(o)


def xform(objs, M):
    bpy.context.view_layer.update()  # matrix_world is stale for objects placed via .location
    for o in objs:
        o.matrix_world = M @ o.matrix_world


def place(objs, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    M = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") \
        @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Scale(scale, 4)
    xform(objs, M)


def since(mark):
    return PARTS[mark:]


def finalize(name, loc=(0, 0, 0), rot_z=0.0, scale=1.0, keep_loc=True):
    """Apply modifiers, join PARTS into one mesh object `name`, then place it."""
    objs = list(PARTS)
    PARTS.clear()
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.rotation_euler = (0, 0, rot_z)
    ob.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if keep_loc:
        ob.location = loc
    else:
        ob.location = loc
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return ob


def mesh_tris(objs):
    total = 0
    for o in objs:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            total += len(o.data.loop_triangles)
    return total


def bounds(objs):
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in objs:
        if o.type != "MESH":
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def materials():
    P = lib.palette()
    P.update({
        "lacquer": lib.mat("lacquer_black", (0.008, 0.008, 0.009), rough=0.22, coat=0.6),
        "satin": lib.mat("satin_black", (0.012, 0.011, 0.011), rough=0.55),
        "wood_satin": lib.mat("wood_satin", (0.026, 0.016, 0.011), rough=0.68),
        "bronze": lib.mat("bronze", (0.3, 0.17, 0.08), rough=0.36, metal=1.0),
        "red": lib.mat("red_lacquer", (0.2, 0.014, 0.012), rough=0.3, coat=0.6),
        "ivory": lib.mat("ivory", (0.36, 0.32, 0.26), rough=0.42, coat=0.3),
        "ceramic": lib.mat("ceramic_pale", (0.28, 0.28, 0.29), rough=0.3, coat=0.4),
        "stone": lib.mat("stone_grey", (0.1, 0.097, 0.094), rough=0.72),
        "indigo": lib.mat("indigo_glaze", (0.025, 0.03, 0.1), rough=0.25, coat=0.6),
        "crystal": lib.mat("crystal_violet", (0.06, 0.04, 0.16), rough=0.08, coat=1.0,
                           emission=(0.35, 0.2, 1.0), strength=0.6),
        "potion": lib.mat("potion_glow", (0.8, 0.1, 0.35), emission=(1.0, 0.12, 0.4), strength=2.0),
        "black_glass": lib.mat("black_glass", (0.005, 0.005, 0.006), rough=0.05, coat=1.0),
        "armor": lib.mat("gunmetal_polished", (0.11, 0.11, 0.12), rough=0.2, metal=1.0),
        "screen": lib.mat("arcade_screen", (0.02, 0.04, 0.08), emission=(0.25, 0.5, 1.0), strength=1.2),
    })
    return P


def preview_only(o):
    o["preview_only"] = True
    return o


def area_light(name, loc, size, energy, color=(1.0, 0.72, 0.45), rot=(0, 0, 0)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size, ld.size_y = size
    ld.energy = energy
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    lo.location, lo.rotation_euler = loc, rot
    lib.link(lo)
    return preview_only(lo)


def render_view(name, view, cam_loc, target, lens=24, res=(720, 480)):
    scene = bpy.context.scene
    co = scene.camera
    co.location = cam_loc
    co.data.lens = lens
    lib.aim(co, target)
    scene.render.resolution_x, scene.render.resolution_y = res
    path = os.path.join(lib.OUT_RENDERS, f"{name}-{view}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    co.data.lens = 24
    print(f"[preview] {path}")


def report(name, objs):
    bpy.context.view_layer.update()
    lo, hi = bounds(objs)
    print(f"[{name}] bounds min {tuple(round(c, 3) for c in lo)} max {tuple(round(c, 3) for c in hi)}"
          f"  size {tuple(round(c, 3) for c in hi - lo)}  tris {mesh_tris(objs)}")


# ======================================================================== shared figure parts

FIG_EDGES = [("pelvis", "belly"), ("belly", "chest"), ("chest", "neck"), ("neck", "head"),
             ("chest", "shR"), ("shR", "elR"), ("elR", "wrR"), ("wrR", "haR"),
             ("chest", "shL"), ("shL", "elL"), ("elL", "wrL"), ("wrL", "haL"),
             ("pelvis", "hipR"), ("hipR", "knR"), ("knR", "anR"), ("anR", "toR"),
             ("pelvis", "hipL"), ("hipL", "knL"), ("knL", "anL"), ("anL", "toL")]


def body(name, J, R, m, subdiv=1, extra_edges=()):
    names = ["pelvis"] + [k for k in J if k != "pelvis"]
    idx = {k: i for i, k in enumerate(names)}
    edges = [(idx[a], idx[b]) for a, b in list(FIG_EDGES) + list(extra_edges) if a in idx and b in idx]
    return SK(name, [J[k] for k in names], edges, [R[k] for k in names], m, subdiv=subdiv)


def sword(name, length, blade_w, m_blade, m_guard, m_grip, guard_w=None, grip=None):
    """Sword pointing +Z, the guard at origin. Returns parts. Blade goes up from z=0."""
    mark = len(PARTS)
    t = blade_w * 0.22
    L = length
    v = [(-blade_w / 2, 0, 0), (0, -t, 0), (blade_w / 2, 0, 0), (0, t, 0),
         (-blade_w * 0.42, 0, L * 0.82), (0, -t * 0.9, L * 0.82), (blade_w * 0.42, 0, L * 0.82), (0, t * 0.9, L * 0.82),
         (0, 0, L)]
    f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
         (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8), (3, 2, 1, 0)]
    mesh(name + "_blade", v, f, m_blade, smooth=35)
    gw = guard_w or blade_w * 4.2
    B(name + "_guard", (gw, blade_w * 0.9, blade_w * 0.55), (0, 0, -blade_w * 0.2), m_guard, bevel=blade_w * 0.15)
    gl = grip or blade_w * 3.5
    C(name + "_grip", blade_w * 0.32, gl, (0, 0, -blade_w * 0.45 - gl / 2), m_grip, verts=10)
    S(name + "_pommel", blade_w * 0.55, (0, 0, -blade_w * 0.5 - gl - blade_w * 0.3), m_guard, seg=12, rings=8,
      scale=(1, 0.7, 1))
    return since(mark)


def heater_shield(name, w, h, thick, m_back, m_face, m_emblem, bulge=0.25):
    """Heater shield in the XZ plane facing -Y, centred at origin."""
    mark = len(PARTS)
    right = []
    for i in range(9):
        t = i / 8
        right.append((w / 2 * (1 - t ** 2.2) ** 0.55, h * 0.42 - h * t))
    top = [(w / 2 * (1 - 2 * i / 8), h * 0.42 + h * 0.04 * math.sin(math.pi * i / 8)) for i in range(1, 8)]
    left = [(-x, z) for x, z in right]
    # ordered loop: bottom point -> up the right side -> along the top -> down the left side
    loop = right[::-1] + top + left
    loop = [p for i, p in enumerate(loop) if i == 0 or (abs(p[0] - loop[i - 1][0]) + abs(p[1] - loop[i - 1][1])) > 1e-6]
    if abs(loop[0][0] - loop[-1][0]) + abs(loop[0][1] - loop[-1][1]) < 1e-6:
        loop.pop()
    back = extrude(name + "_back", loop, thick, m_back, "XZ", bevel=thick * 0.35, seg=1)
    inner = [(x * 0.84, z * 0.84 + h * 0.012) for x, z in loop]
    face = extrude(name + "_face", inner, thick * 0.5, m_face, "XZ", loc=(0, -thick * 0.55, 0), bevel=thick * 0.2,
                   seg=1)
    for o in (back, face):
        for v in o.data.vertices:
            v.co.y -= bulge * w * (1 - (v.co.x / (w / 2)) ** 2) * 0.35
    # emblem: four-point star + boss
    star = []
    for i in range(8):
        a = math.pi / 2 + i * math.pi / 4
        rr = (w * 0.3 if i % 2 == 0 else w * 0.07)
        star.append((rr * math.cos(a), rr * math.sin(a) * 1.15))
    em = extrude(name + "_star", star, thick * 0.5, m_emblem, "XZ", loc=(0, -thick * 0.9 - bulge * w * 0.35, h * 0.02),
                 bevel=thick * 0.15)
    S(name + "_boss", w * 0.06, (0, -thick * 1.1 - bulge * w * 0.35, h * 0.02), m_emblem, seg=12, rings=8,
      scale=(1, 0.6, 1))
    return since(mark)


# ======================================================================== collectibles
# Each builder works in item-local metres: base centre at origin, front facing -Y.

def round_base(M, r, h=0.025, m=None, ring=True):
    C("base", r, h, (0, 0, h / 2 + 0.004), m or M["lacquer"], verts=24, bevel=0.003)
    if ring:
        C("base_band", r + 0.004, 0.008, (0, 0, 0.004), M["brass"], verts=24)
    return h + 0.004


def square_base(M, w, d, h=0.03, m=None):
    B("base", (w, d, h), (0, 0, h / 2 + 0.004), m or M["lacquer"], bevel=0.004)
    B("base_band", (w + 0.008, d + 0.008, 0.008), (0, 0, 0.004), M["brass"])
    return h + 0.004


def build_knight(M):
    z0 = round_base(M, 0.11)
    mark = len(PARTS)
    J = dict(pelvis=(0, 0, 0.50), belly=(0, 0, 0.6), chest=(0, 0, 0.71), neck=(0, 0, 0.84),
             shR=(-0.13, 0, 0.8), elR=(-0.25, -0.04, 0.74), wrR=(-0.3, -0.1, 0.86), haR=(-0.31, -0.11, 0.89),
             shL=(0.13, 0, 0.8), elL=(0.19, -0.06, 0.66), wrL=(0.13, -0.15, 0.63), haL=(0.11, -0.17, 0.63),
             hipR=(-0.06, 0, 0.49), knR=(-0.11, -0.07, 0.28), anR=(-0.15, -0.03, 0.05), toR=(-0.16, -0.11, 0.02),
             hipL=(0.06, 0, 0.49), knL=(0.09, 0.05, 0.27), anL=(0.12, 0.08, 0.05), toL=(0.13, 0.01, 0.02))
    R = dict(pelvis=(0.08, 0.06), belly=(0.07, 0.054), chest=(0.098, 0.066), neck=0.038,
             shR=0.05, elR=0.036, wrR=0.03, haR=0.033, shL=0.05, elL=0.036, wrL=0.03, haL=0.033,
             hipR=0.056, knR=0.042, anR=0.033, toR=0.029, hipL=0.056, knL=0.042, anL=0.033, toL=0.029)
    body("knight_body", J, R, M["dark_metal"], subdiv=1)
    g = M["gunmetal"]
    # helmet
    C("helm", 0.064, 0.13, (0, 0, 0.92), g, verts=16, bevel=0.006)
    S("helm_dome", 0.064, (0, 0, 0.985), g, seg=16, rings=8, scale=(1, 1, 0.55))
    B("visor", (0.1, 0.012, 0.014), (0, -0.062, 0.93), M["led_cool"])
    B("brow", (0.12, 0.02, 0.012), (0, -0.064, 0.948), g, bevel=0.004)
    SK("plume", [(0, 0, 1.01), (0, 0.06, 1.06), (0, 0.14, 1.03), (0, 0.2, 0.93)], [(0, 1), (1, 2), (2, 3)],
       [0.025, 0.028, 0.02, 0.006], M["red"], subdiv=1)
    # armour
    for sx in (-1, 1):
        S("pauldron", 0.062, (sx * 0.14, 0, 0.83), g, seg=14, rings=8, scale=(1.15, 1.0, 0.72))
        S("couter", 0.034, J["elR" if sx < 0 else "elL"], g, seg=10, rings=6)
        S("poleyn", 0.042, J["knR" if sx < 0 else "knL"], g, seg=10, rings=6)
        S("gauntlet", 0.034, J["haR" if sx < 0 else "haL"], g, seg=10, rings=6)
        a, t = J["anR" if sx < 0 else "anL"], J["toR" if sx < 0 else "toL"]
        S("sabaton", 0.04, ((a[0] + t[0]) / 2, (a[1] + t[1]) / 2, 0.025), g, seg=10, rings=6, scale=(0.75, 1.5, 0.6))
    S("cuirass", 0.105, (0, -0.012, 0.7), g, seg=18, rings=10, scale=(1.0, 0.66, 1.05))
    lathe("skirt", [(0.104, 0.40), (0.078, 0.6)], g, seg=16, scale=(1, 0.75, 1))
    lathe("belt", [(0.083, 0.565), (0.083, 0.6)], M["brass"], seg=16, scale=(1, 0.75, 1))
    # sword (raised, diagonal)
    sw = sword("sword", 0.44, 0.045, M["brushed_steel"], M["brass"], M["leather"])
    d = Vector((-0.5, -0.12, 0.85)).normalized()
    q = Vector((0, 0, 1)).rotation_difference(d)
    xform(sw, Matrix.Translation(Vector(J["haR"]) + d * 0.03) @ q.to_matrix().to_4x4())
    # shield
    sh = heater_shield("shield", 0.24, 0.34, 0.02, g, M["red"], M["brass"])
    xform(sh, Matrix.Translation((0.12, -0.2, 0.6)) @ Matrix.Rotation(0.3, 4, "Z") @ Matrix.Rotation(-0.08, 4, "X"))
    xform(since(mark), Matrix.Translation((0, 0, z0)) @ Matrix.Scale(0.47, 4))


def build_mech(M):
    z0 = square_base(M, 0.34, 0.26)
    g, k, br = M["gunmetal"], M["black_plastic"], M["brass"]
    for sx in (-1, 1):
        x = sx * 0.075
        frustum("foot", (0.09, 0.14), (0.07, 0.1), 0.035, (x, -0.015, z0), g, bevel=0.006)
        frustum("shin", (0.07, 0.075), (0.09, 0.095), 0.12, (x, 0.0, z0 + 0.035), g, bevel=0.008)
        B("knee", (0.07, 0.05, 0.06), (x, -0.045, z0 + 0.165), g, bevel=0.01, rot=(0.4, 0, 0))
        C("thigh", 0.026, 0.09, (x, 0, z0 + 0.2), k, verts=12)
        B("hip_armor", (0.06, 0.09, 0.06), (sx * 0.1, -0.005, z0 + 0.235), g, bevel=0.008, rot=(0, sx * 0.25, 0))
        # shoulders + arms
        B("shoulder", (0.1, 0.13, 0.1), (sx * 0.19, 0, z0 + 0.44), g, bevel=0.014, rot=(0, -sx * 0.15, 0))
        B("shoulder_trim", (0.104, 0.134, 0.012), (sx * 0.19, 0, z0 + 0.405), br, rot=(0, -sx * 0.15, 0))
        C("upper_arm", 0.024, 0.09, (sx * 0.2, 0, z0 + 0.35), k, verts=12)
        B("forearm", (0.08, 0.1, 0.12), (sx * 0.21, -0.02, z0 + 0.26), g, bevel=0.012)
    # right arm cannon, left fist
    C("cannon", 0.022, 0.13, (-0.21, -0.1, z0 + 0.22), k, verts=14, rot=(math.pi / 2, 0, 0))
    C("cannon_muzzle", 0.026, 0.02, (-0.21, -0.16, z0 + 0.22), g, verts=14, rot=(math.pi / 2, 0, 0))
    C("cannon_bore", 0.012, 0.022, (-0.21, -0.165, z0 + 0.22), M["matte_black"], verts=10, rot=(math.pi / 2, 0, 0))
    B("fist", (0.07, 0.07, 0.065), (0.21, -0.05, z0 + 0.18), g, bevel=0.012)
    B("pelvis", (0.15, 0.1, 0.06), (0, 0, z0 + 0.24), k, bevel=0.01)
    # torso: big chest with forward-leaning cockpit
    frustum("torso", (0.18, 0.13), (0.26, 0.17), 0.16, (0, 0.005, z0 + 0.27), g, bevel=0.014)
    B("chest_plate", (0.2, 0.05, 0.08), (0, -0.075, z0 + 0.37), g, bevel=0.014, rot=(-0.35, 0, 0))
    B("visor", (0.13, 0.006, 0.014), (0, -0.1, z0 + 0.375), M["led_red"], rot=(-0.35, 0, 0))
    B("vent_l", (0.04, 0.01, 0.05), (-0.075, -0.085, z0 + 0.31), k)
    B("vent_r", (0.04, 0.01, 0.05), (0.075, -0.085, z0 + 0.31), k)
    B("head", (0.08, 0.07, 0.05), (0, -0.01, z0 + 0.46), g, bevel=0.012)
    B("eye", (0.05, 0.006, 0.008), (0, -0.046, z0 + 0.465), M["led_red"])
    C("antenna", 0.003, 0.1, (0.03, 0.02, z0 + 0.52), M["brushed_steel"], verts=6)
    for sx in (-1, 1):
        B("v_crest", (0.008, 0.01, 0.06), (sx * 0.018, -0.045, z0 + 0.495), M["brass"], rot=(0, sx * -0.9, 0))
        B("shoulder_panel", (0.012, 0.09, 0.06), (sx * 0.243, 0, z0 + 0.445), M["red"], rot=(0, -sx * 0.15, 0))
        B("knee_trim", (0.072, 0.008, 0.012), (sx * 0.075, -0.07, z0 + 0.17), M["brass"], rot=(0.4, 0, 0))
    B("chest_emblem", (0.03, 0.006, 0.03), (0, -0.098, z0 + 0.335), M["brass"], rot=(-0.35, 0, math.pi / 4))
    # shoulder missile pod
    B("pod", (0.1, 0.11, 0.07), (-0.19, 0.005, z0 + 0.53), g, bevel=0.01)
    for i in range(3):
        for j in range(2):
            C("tube", 0.011, 0.012, (-0.215 + i * 0.025, -0.05, z0 + 0.515 + j * 0.028), br, verts=8,
              rot=(math.pi / 2, 0, 0))
    # backpack thrusters
    B("pack", (0.16, 0.06, 0.13), (0, 0.11, z0 + 0.36), k, bevel=0.01)
    for sx in (-1, 1):
        cone("thruster", 0.022, 0.03, 0.05, (sx * 0.05, 0.13, z0 + 0.26), g, verts=12, rot=(math.pi, 0, 0))


def build_robot(M):
    z0 = round_base(M, 0.1)
    st, br, k = M["brushed_steel"], M["brass"], M["black_plastic"]
    for sx in (-1, 1):
        B("foot", (0.06, 0.09, 0.025), (sx * 0.045, -0.01, z0 + 0.0125), st, bevel=0.006)
        C("leg", 0.017, 0.085, (sx * 0.045, 0, z0 + 0.065), k, verts=12)
        for i in range(3):
            lathe("leg_ring", [(0.021, 0.0), (0.021, 0.008)], st, seg=12, loc=(sx * 0.045, 0, z0 + 0.04 + i * 0.022))
        SK("arm", [(sx * 0.085, 0, z0 + 0.25), (sx * 0.12, -0.01, z0 + 0.2), (sx * 0.125, -0.04, z0 + 0.15)],
           [(0, 1), (1, 2)], [0.014, 0.012, 0.012], k, subdiv=1)
        for cx in (-1, 1):
            B("claw", (0.008, 0.012, 0.035), (sx * 0.125 + cx * 0.01, -0.045, z0 + 0.125), st,
              rot=(0, cx * 0.35, 0))
        S("shoulder", 0.022, (sx * 0.088, 0, z0 + 0.255), br, seg=12, rings=8)
        C("ear", 0.022, 0.02, (sx * 0.074, 0, z0 + 0.335), br, verts=16, rot=(0, math.pi / 2, 0))
    B("torso", (0.16, 0.11, 0.15), (0, 0, z0 + 0.185), st, bevel=0.012)
    B("chest_panel", (0.1, 0.01, 0.075), (0, -0.056, z0 + 0.19), k, bevel=0.003)
    for i, x in enumerate((-0.028, 0, 0.028)):
        C("dial", 0.01, 0.008, (x, -0.062, z0 + 0.205), br if i != 1 else M["led_red"], verts=12,
          rot=(math.pi / 2, 0, 0))
    for i in range(3):
        B("grille", (0.07, 0.004, 0.004), (0, -0.062, z0 + 0.168 - i * 0.01), br)
    C("neck", 0.016, 0.03, (0, 0, z0 + 0.27), k, verts=12)
    B("head", (0.13, 0.1, 0.09), (0, 0, z0 + 0.33), st, bevel=0.012)
    for sx in (-1, 1):
        C("eye_ring", 0.02, 0.012, (sx * 0.03, -0.05, z0 + 0.34), br, verts=16, rot=(math.pi / 2, 0, 0))
        C("eye", 0.014, 0.006, (sx * 0.03, -0.056, z0 + 0.34), M["led_cool"], verts=16, rot=(math.pi / 2, 0, 0))
    for i in range(4):
        B("mouth", (0.005, 0.004, 0.02), (-0.018 + i * 0.012, -0.051, z0 + 0.305), k)
    C("antenna", 0.003, 0.06, (0, 0, z0 + 0.405), st, verts=6)
    S("antenna_tip", 0.01, (0, 0, z0 + 0.44), M["led_red"], seg=10, rings=6)


def build_alien(M):
    z0 = round_base(M, 0.085, m=M["stone_dark"])
    m = M["ceramic"]
    J = dict(pelvis=(0, 0.005, 0.3), belly=(0, 0.004, 0.36), chest=(0, 0, 0.43), neck=(0, 0.004, 0.5),
             shR=(-0.05, 0, 0.47), elR=(-0.075, 0.01, 0.34), wrR=(-0.08, -0.01, 0.21), haR=(-0.082, -0.02, 0.15),
             shL=(0.05, 0, 0.47), elL=(0.08, -0.03, 0.36), wrL=(0.06, -0.09, 0.42), haL=(0.04, -0.1, 0.46),
             hipR=(-0.03, 0.005, 0.29), knR=(-0.042, -0.012, 0.16), anR=(-0.05, 0.005, 0.03), toR=(-0.055, -0.03, 0.01),
             hipL=(0.03, 0.005, 0.29), knL=(0.038, -0.0, 0.16), anL=(0.045, 0.015, 0.03), toL=(0.05, -0.02, 0.01))
    R = dict(pelvis=(0.026, 0.02), belly=(0.021, 0.017), chest=(0.032, 0.022), neck=0.009,
             shR=0.012, elR=0.008, wrR=0.007, haR=0.005, shL=0.012, elL=0.008, wrL=0.007, haL=0.005,
             hipR=0.014, knR=0.01, anR=0.008, toR=0.007, hipL=0.014, knL=0.01, anL=0.008, toL=0.007)
    mark = len(PARTS)
    body("alien_body", J, R, m, subdiv=1)
    # long fingers
    for side, (hx, hy, hz) in (("R", J["haR"]), ("L", J["haL"])):
        for i, a in enumerate((-0.5, 0.0, 0.5)):
            if side == "R":
                tip = (hx + 0.01 * a, hy - 0.006 + 0.004 * abs(a), hz - 0.055)
            else:
                tip = (hx - 0.012 + 0.008 * a, hy - 0.028, hz + 0.04)
            tube_between("finger", (hx, hy, hz), tip, 0.0035, 0.0018, m, verts=6)
    # head: large inverted teardrop, tilted
    S("head", 0.05, (0, -0.006, 0.575), m, seg=18, rings=12, scale=(0.82, 0.9, 1.25), rot=(-0.25, 0, 0))
    S("jaw", 0.022, (0, -0.03, 0.525), m, seg=12, rings=8, scale=(1.0, 1.1, 1.0))
    for sx in (-1, 1):
        S("eye", 0.018, (sx * 0.022, -0.045, 0.578), M["black_glass"], seg=10, rings=6, scale=(1.4, 0.45, 0.8),
          rot=(0, sx * 0.45, 0))
    xform(since(mark), Matrix.Translation((0, 0, z0)))


def build_dragon(M):
    rk, bz = M["stone_dark"], M["bronze"]
    rock("rock_base", 0.11, (0, 0, 0.02), rk, scale=(1.25, 1.05, 0.45), seed=3)
    cone("rock_spire", 0.055, 0.018, 0.3, (0.0, 0.01, 0.02), rk, verts=7)
    # coiled body: helix from tail (bottom) up around the spire to the neck
    pts, radii = [], []
    n = 26
    for i in range(n):
        t = i / (n - 1)
        a = -math.pi * 0.5 + t * math.pi * 2 * 1.9
        rr = 0.085 - 0.02 * t
        pts.append((rr * math.cos(a), rr * math.sin(a), 0.05 + 0.25 * t))
        radii.append(0.006 + 0.026 * min(1.0, t * 1.6) - 0.004 * max(0.0, t - 0.7))
    # neck rises and the head looks forward (-Y)
    last = Vector(pts[-1])
    neck = [last + Vector((0.0, -0.01, 0.05)), Vector((0.0, -0.03, 0.4)), Vector((0.0, -0.06, 0.435))]
    for p, r in zip(neck, (0.024, 0.02, 0.018)):
        pts.append(tuple(p))
        radii.append(r)
    edges = [(i, i + 1) for i in range(len(pts) - 1)]
    SK("dragon_body", pts[::-1], edges, radii[::-1], bz, subdiv=1)
    # head
    hb = Vector((0.0, -0.06, 0.44))
    SK("dragon_head", [tuple(hb), tuple(hb + Vector((0, -0.05, -0.005))), tuple(hb + Vector((0, -0.085, -0.012)))],
       [(0, 1), (1, 2)], [(0.022, 0.02), (0.016, 0.014), (0.009, 0.008)], bz, subdiv=1)
    SK("dragon_jaw", [tuple(hb + Vector((0, -0.01, -0.012))), tuple(hb + Vector((0, -0.075, -0.04)))],
       [(0, 1)], [0.012, 0.006], bz, subdiv=1)
    for sx in (-1, 1):
        tube_between("horn", tuple(hb + Vector((sx * 0.012, 0.005, 0.012))),
                     tuple(hb + Vector((sx * 0.03, 0.06, 0.05))), 0.007, 0.001, bz, verts=6)
        S("eye", 0.0055, tuple(hb + Vector((sx * 0.014, -0.03, 0.006))), M["led_red"], seg=8, rings=6)
    # wings from the shoulders
    sh = Vector(pts[-3])
    for sx in (-1, 1):
        root = sh + Vector((sx * 0.02, 0.01, 0.0))
        tips = [(0.25, 0.25), (0.27, 0.12), (0.22, 0.0), (0.12, -0.05)]
        wrist = (0.13, 0.19)
        outline = [(0, 0), (0.05, 0.09), wrist, tips[0], (0.19, 0.16), tips[1], (0.17, 0.06), tips[2], (0.13, 0.03),
                   tips[3], (0.05, -0.03)]
        wpts = [(sx * x, z) for x, z in outline]
        if sx > 0:
            wpts = wpts[::-1]
        extrude("wing", wpts, 0.004, M["bronze"], "XZ", loc=tuple(root), rot=(0, 0, sx * 0.3))
        rz3 = Matrix.Rotation(sx * 0.3, 3, "Z")
        wp = lambda x, z: tuple(root + rz3 @ Vector((sx * x, -0.004, z)))
        tube_between("wing_arm", wp(0.0, 0.0), wp(*wrist), 0.008, 0.005, bz, verts=6)
        for tx, tz in tips:
            tube_between("wing_finger", wp(*wrist), wp(tx, tz), 0.004, 0.0012, bz, verts=5)
    # dorsal spines
    for i in range(8, n, 3):
        p = Vector(pts[i])
        out = Vector((p.x, p.y, 0)).normalized()
        cone("spine", 0.006, 0.0, 0.022, tuple(p + out * radii[i] * 0.6 + Vector((0, 0, radii[i] * 0.7))), bz,
             verts=5, rot=(0, 0, 0))


def build_helmet(M):
    """Warlord helm bust: layered shoulders + horned closed helm with a glowing T-visor."""
    g, br, k, iv = M["gunmetal"], M["brass"], M["lacquer"], M["ivory"]
    B("plinth", (0.17, 0.15, 0.07), (0, 0, 0.039), k, bevel=0.006)
    B("plinth_band", (0.174, 0.154, 0.008), (0, 0, 0.004), br)
    C("post", 0.016, 0.06, (0, 0, 0.1), br, verts=12)
    # bust: chest plate, gorget, layered pauldrons
    S("chest", 0.1, (0, 0.0, 0.19), g, seg=20, rings=10, scale=(1.2, 0.68, 0.72))
    B("chest_ridge", (0.014, 0.014, 0.1), (0, -0.066, 0.19), g, bevel=0.003, rot=(0.25, 0, math.pi / 4))
    lathe("gorget", [(0.058, 0.225), (0.054, 0.25), (0.044, 0.275)], g, seg=18, scale=(1, 0.85, 1))
    lathe("gorget_trim", [(0.06, 0.222), (0.06, 0.23)], br, seg=18, scale=(1, 0.85, 1))
    for sx in (-1, 1):
        for i, (r, th) in enumerate(((0.07, 60), (0.064, 45))):
            cap_plate("pauldron", r, th, 0.006, (sx * (0.085 + i * 0.012), 0, 0.2 - i * 0.022), (sx * 0.8, 0, 0.6), g,
                      seg=16, rings=4, scale=(1, 1.1, 1))
        cap_plate("pauldron_trim", 0.072, 61, 0.004, (sx * 0.085, 0, 0.198), (sx * 0.8, 0, 0.6), br, seg=16, rings=1,
                  scale=(1, 1.1, 1))
    # helm
    zc = 0.335
    S("dome", 0.08, (0, 0.006, zc), g, seg=20, rings=12, scale=(0.92, 1.02, 1.06))
    frustum("face", (0.065, 0.05), (0.115, 0.06), 0.1, (0, -0.045, zc - 0.095), g, bevel=0.008)
    B("ridge", (0.022, 0.022, 0.1), (0, -0.074, zc - 0.045), g, bevel=0.005, rot=(0.08, 0, math.pi / 4))
    B("brow", (0.135, 0.03, 0.016), (0, -0.07, zc + 0.016), br, bevel=0.005, rot=(0.25, 0, 0))
    B("visor_h", (0.11, 0.012, 0.012), (0, -0.081, zc - 0.002), M["led_cool"])
    B("visor_v", (0.012, 0.012, 0.045), (0, -0.088, zc - 0.03), M["led_cool"])
    for sx in (-1, 1):
        B("cheek", (0.018, 0.06, 0.08), (sx * 0.066, -0.035, zc - 0.055), g, bevel=0.006, rot=(0.15, 0, sx * 0.35))
        # swept horns, bone-white so they read against the dark niche
        hp = [(sx * 0.066, 0.0, zc + 0.03), (sx * 0.12, -0.012, zc + 0.05), (sx * 0.165, -0.008, zc + 0.1),
              (sx * 0.18, 0.012, zc + 0.165), (sx * 0.165, 0.035, zc + 0.215)]
        SK("horn", hp, [(0, 1), (1, 2), (2, 3), (3, 4)], [0.024, 0.02, 0.015, 0.009, 0.003], iv, subdiv=1)
        lathe("horn_ring", [(0.027, -0.006), (0.027, 0.006)], br, seg=14, loc=hp[0], rot=(0, math.pi / 2, 0))
    crest = [(-0.06, 0.06), (-0.03, 0.095), (0.02, 0.105), (0.08, 0.09), (0.11, 0.05), (0.07, 0.065), (0.02, 0.075),
             (-0.03, 0.07)]
    extrude("crest", [(y, z + zc) for y, z in crest], 0.01, br, "YZ", bevel=0.002)


def build_trophy(M):
    br, k = M["brass"], M["lacquer"]
    B("plinth", (0.15, 0.15, 0.07), (0, 0, 0.035), k, bevel=0.006)
    B("plaque", (0.09, 0.004, 0.03), (0, -0.076, 0.035), br, bevel=0.001)
    z = 0.07
    prof = [(0.06, 0), (0.06, 0.008), (0.05, 0.016), (0.02, 0.03), (0.013, 0.06), (0.024, 0.075), (0.024, 0.085),
            (0.013, 0.1), (0.016, 0.12), (0.035, 0.13), (0.06, 0.15), (0.08, 0.19), (0.088, 0.24), (0.092, 0.27),
            (0.098, 0.275), (0.096, 0.285), (0.085, 0.29), (0.06, 0.305), (0.03, 0.315), (0.014, 0.325),
            (0.022, 0.338), (0.0, 0.36)]
    lathe("cup", [(r, zz + z) for r, zz in prof], br, seg=24, sharp=50)
    for sx in (-1, 1):
        TUBE("handle", [(sx * 0.08, 0, z + 0.25), (sx * 0.14, 0, z + 0.25), (sx * 0.15, 0, z + 0.19),
                        (sx * 0.1, 0, z + 0.15), (sx * 0.065, 0, z + 0.155)], 0.008, br, res=5, bres=1)


def build_starfighter(M):
    k, g, st, br = M["lacquer"], M["gunmetal"], M["brushed_steel"], M["brass"]
    round_base(M, 0.09, h=0.02)
    tube_between("rod", (0, 0.0, 0.02), (0.0, 0.03, 0.235), 0.006, 0.005, br, verts=8)
    mark = len(PARTS)
    # arrowhead interceptor, nose along -X, wings along Y, up +Z
    hull = [(-0.25, 0.0), (-0.08, 0.045), (0.08, 0.2), (0.13, 0.2), (0.11, 0.07), (0.16, 0.05), (0.16, -0.05),
            (0.11, -0.07), (0.13, -0.2), (0.08, -0.2), (-0.08, -0.045)]
    extrude("hull", hull, 0.014, g, "XY", bevel=0.004, seg=1)
    SK("spine", [(0.15, 0, 0.004), (0.0, 0, 0.012), (-0.17, 0, 0.002)], [(0, 1), (1, 2)],
       [(0.035, 0.03), (0.032, 0.026), (0.008, 0.006)], g, subdiv=1)
    S("canopy", 0.022, (-0.06, 0, 0.026), M["black_glass"], seg=12, rings=8, scale=(2.2, 0.85, 0.6))
    for sy in (-1, 1):
        B("stripe", (0.09, 0.012, 0.004), (0.04, sy * 0.1, 0.007), M["red"], rot=(0, 0, sy * -0.95))
        B("edge_trim", (0.05, 0.008, 0.004), (0.105, sy * 0.2, 0.004), br)
        C("engine", 0.02, 0.1, (0.13, sy * 0.042, 0.004), st, verts=14, rot=(0, math.pi / 2, 0))
        C("nozzle", 0.016, 0.006, (0.182, sy * 0.042, 0.004), M["led_cool"], verts=14, rot=(0, math.pi / 2, 0))
        fin = [(0.08, 0.0), (0.17, 0.0), (0.17, 0.075), (0.14, 0.075)]
        extrude("fin", fin, 0.006, g, "XZ", loc=(0, sy * 0.05, 0.008), rot=(sy * -0.4, 0, 0), bevel=0.002, seg=1)
        C("cannon", 0.005, 0.11, (0.06, sy * 0.205, 0.0), st, verts=6, rot=(0, math.pi / 2, 0))
    xform(since(mark), Matrix.Translation((0.0, 0.03, 0.27)) @ Matrix.Rotation(math.radians(-12), 4, "Z")
          @ Matrix.Rotation(math.radians(22), 4, "Y") @ Matrix.Rotation(math.radians(48), 4, "X")
          @ Matrix.Scale(1.05, 4))


def build_sword_rack(M):
    br, k, wd = M["brass"], M["lacquer"], M["wood_dark"]
    B("rack_base", (0.58, 0.15, 0.035), (0, 0, 0.0215), k, bevel=0.006)
    B("rack_band", (0.586, 0.156, 0.008), (0, 0, 0.004), br)
    B("rack_plaque", (0.1, 0.004, 0.018), (0, -0.077, 0.022), br)
    for sx in (-1, 1):
        x = sx * 0.19
        B("upright", (0.036, 0.05, 0.28), (x, 0.012, 0.175), k, bevel=0.006)
        B("cap", (0.044, 0.058, 0.012), (x, 0.012, 0.318), br, bevel=0.003)
        for z in (0.185, 0.29):
            B("arm", (0.032, 0.075, 0.016), (x, -0.035, z - 0.014), wd, bevel=0.004)
            B("lip", (0.032, 0.012, 0.03), (x, -0.07, z - 0.002), br, bevel=0.003)
    sw = sword("longsword", 0.52, 0.05, M["brushed_steel"], br, M["leather"], guard_w=0.16, grip=0.12)
    for i in range(3):
        C("grip_ring", 0.018, 0.006, (0, 0, -0.04 - i * 0.04), br, verts=10)
        sw.append(PARTS[-1])
    xform(sw, Matrix.Translation((-0.13, -0.04, 0.3)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    # scabbard on the lower tier
    tube_between("scabbard", (-0.17, -0.04, 0.192), (0.36, -0.04, 0.192), 0.02, 0.015, M["leather"], verts=10)
    tube_between("scab_throat", (-0.18, -0.04, 0.192), (-0.13, -0.04, 0.192), 0.023, 0.022, br, verts=10)
    tube_between("scab_band", (0.08, -0.04, 0.192), (0.1, -0.04, 0.192), 0.02, 0.02, br, verts=10)
    tube_between("scab_chape", (0.33, -0.04, 0.192), (0.385, -0.04, 0.192), 0.018, 0.006, br, verts=10)


def build_controller(M):
    k, iv = M["lacquer"], M["ivory"]
    # easel stand
    B("stand_base", (0.2, 0.1, 0.02), (0, 0.0, 0.014), k, bevel=0.004)
    B("stand_band", (0.206, 0.106, 0.006), (0, 0.0, 0.003), M["brass"])
    B("stand_back", (0.05, 0.015, 0.15), (0, 0.03, 0.09), k, bevel=0.004, rot=(-0.3, 0, 0))
    B("stand_lip", (0.18, 0.03, 0.012), (0, -0.03, 0.03), k, bevel=0.004)
    mark = len(PARTS)
    # controller in XZ plane, face toward -Y
    B("ctrl_body", (0.15, 0.04, 0.075), (0, 0, 0.0), iv, bevel=0.018, seg=3)
    for sx in (-1, 1):
        S("grip", 0.04, (sx * 0.065, 0.002, -0.035), iv, seg=16, rings=10, scale=(0.85, 0.62, 1.2),
          rot=(0, sx * 0.45, 0))
        C("stick_base", 0.016, 0.01, (sx * 0.03, -0.022, -0.022), M["black_plastic"], verts=14, rot=(math.pi / 2, 0, 0))
        C("stick", 0.011, 0.012, (sx * 0.03, -0.03, -0.022), M["gunmetal"], verts=14, rot=(math.pi / 2, 0, 0))
    B("dpad_h", (0.032, 0.008, 0.01), (-0.05, -0.022, 0.012), M["black_plastic"], bevel=0.002)
    B("dpad_v", (0.01, 0.008, 0.032), (-0.05, -0.022, 0.012), M["black_plastic"], bevel=0.002)
    for i, (dx, dz) in enumerate(((0, 0.012), (0.012, 0), (0, -0.012), (-0.012, 0))):
        C("btn", 0.0055, 0.008, (0.05 + dx, -0.022, 0.012 + dz), M["red"] if i == 0 else M["black_plastic"],
          verts=10, rot=(math.pi / 2, 0, 0))
    B("light_bar", (0.04, 0.006, 0.005), (0, -0.021, 0.03), M["led_red"])
    for sx in (-1, 1):
        B("bumper", (0.045, 0.03, 0.012), (sx * 0.05, 0.002, 0.04), M["black_plastic"], bevel=0.004)
    xform(since(mark), Matrix.Translation((0, -0.005, 0.105)) @ Matrix.Rotation(-0.3, 4, "X") @ Matrix.Scale(1.3, 4))


def build_mushroom(M):
    z0 = round_base(M, 0.08, h=0.02)
    mark = len(PARTS)
    st, cap, iv = M["ivory"], M["red"], M["ivory"]
    for sx in (-1, 1):
        S("foot", 0.022, (sx * 0.03, -0.012, 0.01), st, seg=12, rings=8, scale=(1, 1.3, 0.6))
        SK("arm", [(sx * 0.045, -0.005, 0.085), (sx * 0.07, -0.015, 0.06)], [(0, 1)], [0.012, 0.009], st, subdiv=1)
    lathe("stem", [(0.0, 0.008), (0.04, 0.012), (0.052, 0.04), (0.054, 0.08), (0.048, 0.12), (0.04, 0.15),
                   (0.0, 0.155)], st, seg=20)
    lathe("cap", [(0.035, 0.14), (0.09, 0.135), (0.118, 0.148), (0.12, 0.162), (0.108, 0.19), (0.085, 0.222),
                  (0.05, 0.243), (0.0, 0.25)], cap, seg=28, sharp=60)
    rnd = random.Random(5)
    for i in range(7):
        a = i * 2.4 + 0.3
        el = rnd.uniform(0.35, 0.95)
        rr = 0.12 * math.cos(el) * 0.92
        zz = 0.16 + 0.085 * math.sin(el)
        p = Vector((rr * math.cos(a), rr * math.sin(a), zz))
        n = Vector((p.x, p.y, (zz - 0.13) * 1.6)).normalized()
        o = S("spot", 0.017 + 0.006 * rnd.random(), tuple(p), iv, seg=10, rings=4, scale=(1, 1, 0.3))
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(n)
    for sx in (-1, 1):
        S("eye", 0.009, (sx * 0.018, -0.049, 0.1), M["black_glass"], seg=10, rings=6, scale=(1, 0.6, 1.3))
    xform(since(mark), Matrix.Translation((0, 0, z0)))


def build_crystal(M):
    k, cr = M["lacquer"], M["crystal"]
    lathe("base", [(0.09, 0.0), (0.09, 0.03), (0.075, 0.045), (0.0, 0.045)], k, seg=6, sharp=30)
    lathe("base_band", [(0.093, 0.0), (0.093, 0.008)], M["brass"], seg=6, sharp=30)
    rock("rock", 0.07, (0, 0, 0.05), M["stone_dark"], scale=(1.0, 0.9, 0.45), seed=8, subd=1)
    spec = [(0.0, 0.0, 0.036, 0.29, 0.05, 0.0), (0.045, 0.0, 0.027, 0.2, 0.55, 0.1),
            (-0.045, -0.005, 0.029, 0.22, -0.6, -0.05), (0.015, -0.04, 0.02, 0.15, 0.25, -0.7),
            (-0.02, 0.035, 0.022, 0.17, -0.3, 0.6), (0.055, -0.03, 0.015, 0.1, 0.95, -0.4),
            (-0.06, -0.03, 0.016, 0.11, -0.9, -0.45)]
    for x, y, r, h, ry, rx in spec:
        lathe("crystal", [(r * 0.85, 0), (r, h * 0.15), (r, h), (0, h + r * 1.6)], cr, seg=6, sharp=20,
              loc=(x, y, 0.05), rot=(rx, ry, 0.3))


def build_chest(M):
    wd, br = M["wood_dark"], M["brass"]
    W, D, Hb = 0.32, 0.2, 0.13
    B("chest_body", (W, D, Hb), (0, 0, Hb / 2 + 0.012), wd, bevel=0.006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            B("foot", (0.032, 0.032, 0.014), (sx * (W / 2 - 0.016), sy * (D / 2 - 0.016), 0.007), br, bevel=0.003)
            B("corner", (0.03, 0.03, Hb + 0.004), (sx * (W / 2 - 0.012), sy * (D / 2 - 0.012), Hb / 2 + 0.012), br,
              bevel=0.003)
    for x in (-0.085, 0.085):
        B("band", (0.02, D + 0.006, Hb + 0.004), (x, 0, Hb / 2 + 0.012), br, bevel=0.002)
    B("rim", (W + 0.006, D + 0.006, 0.014), (0, 0, Hb + 0.006), br, bevel=0.002)
    # warm glow escaping from under the lid
    B("glow", (W - 0.03, D - 0.03, 0.004), (0, 0, Hb + 0.012), M["led_warm"])
    S("gold", 0.12, (0, 0, Hb - 0.005), br, seg=16, rings=8, scale=(1.15, 0.7, 0.28))
    # arched lid, cracked open around the back hinge
    mark = len(PARTS)
    prof = [(D / 2 * math.cos(math.pi * i / 10), 0.07 * math.sin(math.pi * i / 10)) for i in range(11)]
    extrude("lid", prof, W, wd, "YZ", bevel=0.004)
    for x in (-0.085, 0.085):
        extrude("lid_band", [(y * 1.03, z * 1.08) for y, z in prof], 0.02, br, "YZ", loc=(x, 0, 0))
    for sx in (-1, 1):
        extrude("lid_end", [(y * 1.03, z * 1.08) for y, z in prof], 0.012, br, "YZ", loc=(sx * (W / 2 - 0.004), 0, 0))
    B("lock", (0.044, 0.012, 0.05), (0, -D / 2 - 0.004, -0.006), br, bevel=0.003)
    C("keyhole", 0.006, 0.004, (0, -D / 2 - 0.011, -0.004), M["matte_black"], verts=8, rot=(math.pi / 2, 0, 0))
    xform(since(mark), Matrix.Translation((0, D / 2, Hb + 0.013)) @ Matrix.Rotation(math.radians(-14), 4, "X")
          @ Matrix.Translation((0, -D / 2, 0)))


def build_potion(M):
    z0 = round_base(M, 0.07, h=0.02, m=M["stone_dark"])
    mark = len(PARTS)
    prof = [(0.0, 0.0), (0.03, 0.002)]
    for i in range(1, 12):
        a = -math.pi / 2 + math.pi * i / 12
        prof.append((0.075 * math.cos(a), 0.075 + 0.075 * math.sin(a)))
    prof += [(0.022, 0.16), (0.018, 0.2), (0.018, 0.23), (0.026, 0.235), (0.026, 0.245), (0.017, 0.25)]
    lathe("flask", prof, M["glass"], seg=24, sharp=70)
    liq = [(0.0, 0.006)]
    for i in range(1, 8):
        a = -math.pi / 2 + math.pi * 0.62 * i / 8
        liq.append((0.068 * math.cos(a), 0.075 + 0.068 * math.sin(a)))
    liq.append((0.0, liq[-1][1]))
    lathe("liquid", liq, M["potion"], seg=20)
    lathe("cork", [(0.015, 0.235), (0.017, 0.27), (0.0, 0.272)], M["wood_dark"], seg=12)
    lathe("seal", [(0.028, 0.236), (0.028, 0.246)], M["red"], seg=16)
    TUBE("cord", [(0.022, -0.01, 0.2), (0.03, -0.03, 0.18), (0.035, -0.04, 0.15)], 0.0025, M["brass"], res=6, bres=1)
    xform(since(mark), Matrix.Translation((0, 0, z0)))


def build_arcade(M):
    red, k, br = M["red"], M["lacquer"], M["brass"]
    prof = [(-0.1, 0.0), (0.12, 0.0), (0.12, 0.43), (-0.07, 0.43), (-0.075, 0.39), (-0.035, 0.35),
            (-0.065, 0.22), (-0.115, 0.205), (-0.115, 0.18), (-0.1, 0.17)]
    for sx in (-1, 1):
        extrude("side", prof, 0.012, red, "YZ", loc=(sx * 0.085, 0, 0), bevel=0.003)
    inner = [(y * 0.97, z * 0.99) for y, z in prof]
    extrude("body", inner, 0.16, k, "YZ")
    # screen on the slope, marquee, control panel
    p0, p1 = Vector((-0.065, 0.225)), Vector((-0.037, 0.345))
    mid, d = (p0 + p1) / 2, (p1 - p0)
    nrm = Vector((-d.y, d.x)).normalized() * -1.0
    B("screen", (0.13, 0.004, d.length * 0.85), (0, mid.x * 0.97 + nrm.x * 0.002, mid.y * 0.99 + nrm.y * 0.002),
      M["screen"], rot=(-math.atan2(d.x, d.y), 0, 0))
    B("marquee", (0.14, 0.004, 0.022), (0, -0.074, 0.41), M["led_red"], rot=(0.1, 0, 0))
    B("panel", (0.16, 0.06, 0.012), (0, -0.09, 0.205), k, rot=(0.25, 0, 0))
    C("stick", 0.003, 0.025, (-0.03, -0.09, 0.22), M["brushed_steel"], verts=6)
    S("ball", 0.008, (-0.03, -0.09, 0.235), red, seg=8, rings=6)
    for i in range(3):
        C("btn", 0.006, 0.006, (0.0 + i * 0.018, -0.095, 0.214), br, verts=8, rot=(0.25, 0, 0))
    B("kick_trim", (0.17, 0.005, 0.012), (0, -0.103, 0.01), br)


def build_wizard(M):
    rb, br = M["indigo"], M["brass"]
    z0 = round_base(M, 0.09, h=0.02)
    mark = len(PARTS)
    lathe("robe", [(0.0, 0.0), (0.105, 0.0), (0.1, 0.02), (0.075, 0.12), (0.058, 0.25), (0.062, 0.32),
                   (0.055, 0.36), (0.03, 0.385), (0.0, 0.39)], rb, seg=24, scale=(1, 0.8, 1))
    S("head", 0.03, (0, -0.004, 0.41), M["stone"], seg=14, rings=10)
    SK("beard", [(0, -0.026, 0.405), (0, -0.04, 0.35), (0, -0.04, 0.29), (0, -0.03, 0.24)], [(0, 1), (1, 2), (2, 3)],
       [(0.024, 0.014), (0.022, 0.012), (0.014, 0.008), (0.003, 0.003)], M["stone"], subdiv=1)
    lathe("brim", [(0.0, 0.425), (0.075, 0.428), (0.078, 0.436), (0.035, 0.442)], rb, seg=24, sharp=60)
    hat = lathe("hat", [(0.04, 0.435), (0.034, 0.48), (0.024, 0.53), (0.014, 0.575), (0.006, 0.61), (0.0, 0.63)],
                rb, seg=16, sharp=60)
    for v in hat.data.vertices:
        if v.co.z > 0.5:
            t = (v.co.z - 0.5) / 0.13
            v.co.y += 0.05 * t * t
            v.co.x -= 0.012 * t * t
    lathe("hat_band", [(0.039, 0.44), (0.036, 0.455)], br, seg=16)
    # arms: right holds the staff, left sleeve hangs
    SK("arm_r", [(-0.045, 0, 0.35), (-0.075, -0.02, 0.28), (-0.085, -0.04, 0.33)], [(0, 1), (1, 2)],
       [0.02, 0.022, 0.016], rb, subdiv=1)
    SK("arm_l", [(0.045, 0, 0.35), (0.07, -0.01, 0.27), (0.075, -0.02, 0.2)], [(0, 1), (1, 2)],
       [0.02, 0.022, 0.026], rb, subdiv=1)
    S("hand", 0.012, (-0.088, -0.045, 0.335), M["stone"], seg=10, rings=6)
    tube_between("staff", (-0.09, -0.05, 0.0), (-0.092, -0.05, 0.52), 0.005, 0.004, M["wood_dark"], verts=8)
    S("orb", 0.017, (-0.092, -0.05, 0.54), M["led_cool"], seg=14, rings=10)
    TUBE("orb_claw", [(-0.105, -0.05, 0.52), (-0.11, -0.05, 0.545), (-0.092, -0.05, 0.565), (-0.075, -0.05, 0.545),
                      (-0.079, -0.05, 0.52)], 0.0025, br, res=6, bres=1)
    xform(since(mark), Matrix.Translation((0, 0, z0)))


def build_shield_display(M):
    wd, br = M["wood_dark"], M["brass"]
    B("easel_base", (0.24, 0.12, 0.02), (0, 0.02, 0.014), M["lacquer"], bevel=0.004)
    B("easel_band", (0.246, 0.126, 0.006), (0, 0.02, 0.003), br)
    for sx in (-1, 1):
        B("easel_leg", (0.016, 0.016, 0.34), (sx * 0.07, 0.04, 0.18), wd, bevel=0.004, rot=(-0.2, 0, sx * 0.05))
    B("easel_ledge", (0.2, 0.04, 0.012), (0, -0.01, 0.035), wd, bevel=0.003)
    sh = heater_shield("shield", 0.28, 0.38, 0.022, M["gunmetal"], M["red"], br)
    xform(sh, Matrix.Translation((0, 0.0, 0.25)) @ Matrix.Rotation(-0.2, 4, "X"))


# ======================================================================== shelf unit

SHELF_W, SHELF_D, SHELF_H = 2.6, 0.45, 4.8
T_SIDE = 0.07
IN_X = SHELF_W / 2 - T_SIDE
BACK_T = 0.025
SHELF_T = 0.04
LEVELS = [0.90, 1.68, 2.44, 3.20, 3.96]  # display surface heights (counter + 4 shelves)
CANOPY_Z = 4.70


def fluted(name, x0, x1, z0, z1, y_face, pitch, depth, m):
    """Vertical half-round flutes across [x0,x1], faces toward -Y starting at y_face."""
    n = max(1, int(round((x1 - x0) / pitch)))
    w = (x1 - x0) / n
    prof = []
    for i in range(n):
        for k in range(5 if i == n - 1 else 4):
            a = math.pi * k / 4
            prof.append((x0 + i * w + w / 2 * (1 - math.cos(a)), y_face - depth * math.sin(a)))
    verts = [(x, y, z0) for x, y in prof] + [(x, y, z1) for x, y in prof]
    m_ = len(prof)
    faces = [(i, i + 1, m_ + i + 1, m_ + i) for i in range(m_ - 1)]
    o = mesh(name, verts, faces, m)
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(60))
    return o


DIV_T = 0.035                         # niche divider thickness
NICHE_W = (2 * IN_X - 2 * DIV_T) / 3  # three niches per level
NX = NICHE_W + DIV_T                  # niche centre offset from the middle


def build_shelf_structure(M, back=None):
    lq, sa, br = M["lacquer"], M["wood_satin"], M["brass"]
    objs = []
    yb, yf = -BACK_T - 0.012, -SHELF_D + 0.01   # interior back (flute crests) / shelf front
    # --- carcass: side uprights with inner lining, crown
    for sx in (-1, 1):
        xc = sx * (SHELF_W / 2 - T_SIDE / 2)
        B("upright", (T_SIDE, SHELF_D, CANOPY_Z), (xc, -SHELF_D / 2, CANOPY_Z / 2), lq, bevel=0.008, seg=2)
        B("upright_inlay", (0.008, 0.004, CANOPY_Z - 0.2), (xc, -SHELF_D - 0.001, CANOPY_Z / 2 + 0.05), br)
        B("upright_lining", (0.004, SHELF_D - 0.03, CANOPY_Z - LEVELS[0]),
          (sx * (IN_X - 0.002), -SHELF_D / 2 - 0.005, (CANOPY_Z + LEVELS[0]) / 2), sa)
    B("crown", (SHELF_W, SHELF_D, 0.07), (0, -SHELF_D / 2, 4.765), lq, bevel=0.01, seg=2)
    B("crown_step", (SHELF_W - 0.03, SHELF_D - 0.02, 0.03), (0, -SHELF_D / 2 + 0.01, 4.715), lq, bevel=0.006)
    B("crown_inlay", (SHELF_W - 0.06, 0.004, 0.008), (0, -SHELF_D - 0.001, 4.765), br)
    B("canopy", (2 * IN_X, SHELF_D - 0.02, 0.006), (0, -SHELF_D / 2 - 0.01, CANOPY_Z + 0.003), sa)
    objs.append(finalize("frame"))
    # --- fluted wood back panel (lit by the strips: silhouettes read against it)
    B("back_panel", (2 * IN_X, BACK_T, CANOPY_Z - 0.07), (0, -BACK_T / 2, (CANOPY_Z + 0.07) / 2), back or M["wood_dark"])
    fluted("back_flutes", -IN_X, IN_X, LEVELS[0], CANOPY_Z, -BACK_T, 0.045, 0.012, back or M["wood_dark"])
    objs.append(finalize("back_panel"))
    # --- lower cabinet: fluted doors, brass pulls, recessed plinth with a toe-kick glow
    B("plinth", (2 * IN_X, SHELF_D - 0.07, 0.07), (0, -(SHELF_D - 0.07) / 2, 0.035), M["matte_black"])
    B("carcass", (2 * IN_X, SHELF_D - 0.03, 0.79), (0, -(SHELF_D - 0.03) / 2, 0.465), lq)
    nd, gap = 4, 0.005
    dw = (2 * IN_X - gap * (nd + 1)) / nd
    for i in range(nd):
        x = -IN_X + gap + dw / 2 + i * (dw + gap)
        B("door", (dw, 0.02, 0.775), (x, -SHELF_D + 0.02, 0.4625), lq, bevel=0.004, seg=2)
        fluted("door_flutes", x - dw / 2 + 0.04, x + dw / 2 - 0.04, 0.12, 0.805, -SHELF_D + 0.01, 0.03, 0.008, lq)
        hx = x + (dw / 2 - 0.022) * (1 if i % 2 == 0 else -1)
        B("pull", (0.012, 0.012, 0.26), (hx, -SHELF_D - 0.006, 0.62), br, bevel=0.003, seg=2)
        for dz in (-0.11, 0.11):
            C("pull_post", 0.004, 0.012, (hx, -SHELF_D + 0.004, 0.62 + dz), br, verts=8, rot=(math.pi / 2, 0, 0))
    objs.append(finalize("cabinet"))
    B("toe_glow", (2 * IN_X - 0.04, 0.012, 0.004), (0, -SHELF_D + 0.06, 0.071), M["led_warm"])
    objs.append(finalize("led_toe_kick"))
    B("counter", (2 * IN_X, SHELF_D + 0.01, 0.045), (0, -(SHELF_D + 0.01) / 2, LEVELS[0] - 0.0225), M["stone_dark"],
      bevel=0.006, seg=2)
    objs.append(finalize("counter"))
    # --- niche dividers (full height between counter and canopy) with brass inlay
    for sx in (-1, 1):
        x = sx * (NICHE_W / 2 + DIV_T / 2)
        B("divider", (DIV_T, yb - yf, CANOPY_Z - LEVELS[0]), (x, (yb + yf) / 2, (CANOPY_Z + LEVELS[0]) / 2), sa,
          bevel=0.004)
        B("divider_face", (DIV_T, 0.008, CANOPY_Z - LEVELS[0]), (x, yf - 0.002, (CANOPY_Z + LEVELS[0]) / 2), lq,
          bevel=0.003)
        B("divider_inlay", (0.006, 0.004, CANOPY_Z - LEVELS[0] - 0.02), (x, yf - 0.006, (CANOPY_Z + LEVELS[0]) / 2), br)
    objs.append(finalize("dividers"))
    # --- floating shelves: satin interior, lacquer front edge with a brass line
    for k in range(1, len(LEVELS)):
        z = LEVELS[k]
        B("shelf", (2 * IN_X, yb - yf, SHELF_T), (0, (yb + yf) / 2, z - SHELF_T / 2), sa, bevel=0.003)
        B("shelf_face", (2 * IN_X, 0.008, SHELF_T), (0, yf - 0.002, z - SHELF_T / 2), lq, bevel=0.003)
        B("shelf_edge", (2 * IN_X - 0.002, 0.004, 0.008), (0, yf - 0.006, z - 0.008), br)
        objs.append(finalize(f"shelf_{k}"))
    # --- LED strips: under the front edge of each shelf (and the canopy), lighting the level below
    for k in range(1, len(LEVELS) + 1):
        z = LEVELS[k] - SHELF_T if k < len(LEVELS) else CANOPY_Z
        B("led_channel", (2 * IN_X - 0.02, 0.026, 0.008), (0, -SHELF_D + 0.045, z - 0.004), M["dark_metal"])
        B("led", (2 * IN_X - 0.03, 0.014, 0.004), (0, -SHELF_D + 0.045, z - 0.009), M["led_warm"])
        o = finalize(f"led_strip_{k - 1}")
        o["light"] = {"type": "strip", "color": [1.0, 0.68, 0.4], "length": round(2 * IN_X - 0.03, 3),
                      "lights_level": k - 1, "faces": "down"}
        objs.append(o)
    return objs


def riser(M, w, d, h):
    B("riser", (w, d, h), (0, 0, h / 2), M["satin"], bevel=0.006)
    B("riser_band", (w + 0.004, d + 0.004, 0.006), (0, 0, h - 0.012), M["brass"])
    return h


SHELF_ITEMS = [
    # (name, builder, level, x, y, rot_z_deg, scale, riser (w, d, h) or None)
    ("fig_treasure_chest", build_chest, 0, -NX, -0.25, 12, 1.35, None),
    ("fig_mech", build_mech, 0, 0.0, -0.24, -6, 1.0, None),
    ("fig_crystal", build_crystal, 0, NX, -0.25, 0, 1.35, None),
    ("fig_mushroom", build_mushroom, 1, -NX - 0.15, -0.25, 15, 1.3, None),
    ("fig_potion", build_potion, 1, -NX + 0.2, -0.27, 0, 1.15, None),
    ("fig_knight", build_knight, 1, 0.05, -0.24, 6, 1.0, None),
    ("fig_arcade", build_arcade, 1, NX + 0.14, -0.23, -30, 1.25, None),
    ("fig_controller", build_controller, 1, NX - 0.2, -0.28, 12, 1.3, None),
    ("fig_sword_rack", build_sword_rack, 2, -NX, -0.23, 8, 1.0, None),
    ("fig_robot", build_robot, 2, 0.0, -0.25, -6, 1.25, None),
    ("fig_alien", build_alien, 2, NX, -0.25, -10, 1.0, None),
    ("fig_wizard", build_wizard, 3, -NX, -0.27, 14, 0.95, (0.3, 0.26, 0.04)),
    ("fig_dragon", build_dragon, 3, 0.0, -0.23, 20, 1.0, (0.4, 0.3, 0.05)),
    ("fig_trophy", build_trophy, 3, NX, -0.27, 0, 1.3, None),
    ("fig_shield", build_shield_display, 4, -NX, -0.27, 8, 1.3, (0.36, 0.26, 0.06)),
    ("fig_helmet_bust", build_helmet, 4, 0.0, -0.28, 0, 1.12, None),
    ("fig_starfighter", build_starfighter, 4, NX, -0.27, 0, 1.3, (0.3, 0.26, 0.06)),
]


def build_shelf():
    lib.reset()
    M = materials()
    root = lib.empty("shelf")
    objs = build_shelf_structure(M)
    for name, fn, lvl, x, y, rz, s, rs in SHELF_ITEMS:
        h = 0.0
        if rs:
            h = riser(M, rs[0] / s, rs[1] / s, rs[2] / s)
        mark = len(PARTS)
        fn(M)
        xform(since(mark), Matrix.Translation((0, 0, h)))
        o = finalize(name, rot_z=math.radians(rz), scale=s)
        o.location = (x, y, LEVELS[lvl])
        objs.append(o)
        report(name, [o])
    for o in objs:
        o.parent = root
    bpy.context.view_layer.update()
    report("shelf", objs)
    return root, objs


SPOT_DX = 0.2      # plinth offset from the niche centre (two per niche)
SPOT_Y = -0.245    # plinth centre depth
PLINTH = (0.17, 0.17, 0.045)


def build_cabinet():
    """Trophy cabinet: the shelf unit with a velvet back and an empty plinth per trophy spot."""
    lib.reset()
    M = materials()
    velvet = lib.mat("velvet_green", (0.006, 0.022, 0.016), rough=0.95, sheen=0.8)
    root = lib.empty("cabinet")
    objs = build_shelf_structure(M, back=velvet)
    w, d, h = PLINTH
    for lvl, z in enumerate(LEVELS):
        for c in (-1, 0, 1):
            for side in (0, 1):
                x = c * NX + (-SPOT_DX if side == 0 else SPOT_DX)
                B("plinth", (w, d, h), (x, SPOT_Y, z + h / 2), M["lacquer"], bevel=0.005, seg=2)
                B("plinth_band", (w + 0.006, d + 0.006, 0.008), (x, SPOT_Y, z + 0.004), M["brass"])
                B("plinth_placard", (0.07, 0.004, 0.016), (x, SPOT_Y - d / 2 - 0.002, z + h / 2), M["brass"],
                  bevel=0.001)
                e = lib.empty(f"spot_{lvl}_{c + 1}_{side}", (x, SPOT_Y, z + h))
                objs.append(e)
    objs.append(finalize("plinths"))
    for o in objs:
        o.parent = root
    bpy.context.view_layer.update()
    report("cabinet", [o for o in objs if o.type == "MESH"])
    return root, objs


def preview_shelf(root):
    scene = bpy.context.scene
    scene.eevee.taa_render_samples = 48
    # LED strips -> preview area lights (the app adds its own lights for the strips)
    # (one light per niche: EEVEE shadows a long area light from its centre, which the dividers would block)
    for k in range(1, len(LEVELS) + 1):
        z = (LEVELS[k] - SHELF_T if k < len(LEVELS) else CANOPY_Z) - 0.012
        for c in (-1, 0, 1):
            area_light(f"pv_led_{k}_{c}", (c * NX, -SHELF_D + 0.045, z), (NICHE_W - 0.03, 0.03), 16)
    lib.preview("shelf", views=("room", "three_quarter"), target=(0, -0.2, 2.4), distance=6.5)
    lib.preview("shelf", views=("front",), target=(0, -0.2, 2.4), distance=2.9)
    # closer views of the display levels
    render_view("shelf", "lower", (0.0, -3.2, 0.45), (0, -0.2, 1.45), lens=24, res=(960, 640))
    render_view("shelf", "upper", (0.0, -3.0, 1.6), (0, -0.2, 3.5), lens=24, res=(960, 640))
    if "closeups" in ARGS:
        for lvl, z in enumerate(LEVELS):
            render_view("shelf", f"level{lvl}", (0.0, -2.1, z + 0.32), (0, -0.25, z + 0.3), lens=30, res=(1200, 500))
    # in-room placement: unit on the right-hand side wall, facing the room centre
    root.rotation_euler = (0, 0, math.radians(-78))
    root.location = (3.3, 0.6, 0)
    area_light("pv_fill", (-3.5, 1.5, 3.0), (6.0, 4.0), 900, color=(0.6, 0.55, 1.0), rot=(0, math.radians(-90), 0))
    render_view("shelf", "room_side", (-0.6, -4.8, 0.45), (2.6, 0.6, 2.2), lens=24, res=(960, 640))
    root.rotation_euler = (0, 0, 0)
    root.location = (0, 0, 0)
    for o in [o for o in bpy.context.scene.objects if o.name.startswith("pv_fill")]:
        bpy.data.objects.remove(o)


# ======================================================================== statue

def shaped_tube(name, p1, p2, prof, m, verts=16):
    """Armour sleeve from p1 to p2; prof = [(radius, t)] with t in 0..1 along the segment."""
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    o = lathe(name, [(r, t * d.length) for r, t in prof], m, seg=verts)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.location = p1
    return o


def rim(name, major, minor, center, axis, m, scale=(1, 1, 1), seg=24):
    """Rolled armour edge: a flattened torus around `axis`."""
    o = _keep(lib.torus(name, major, minor, (0, 0, 0), m, major_seg=seg, minor_seg=6))
    for v in o.data.vertices:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    o.location = center
    return o


def arc_plate(name, radius, ang_deg, height, thick, m, n=8):
    """Cylindrical plate patch facing -Y, top edge at z=0 hanging down; centre of curvature at origin."""
    verts, faces = [], []
    a0 = math.radians(ang_deg)
    for j, z in enumerate((0.0, -height)):
        for i in range(n + 1):
            a = -a0 / 2 + a0 * i / n
            verts.append((radius * math.sin(a), -radius * math.cos(a), z))
    for i in range(n):
        faces.append((i, i + 1, n + 2 + i, n + 1 + i))
    o = mesh(name, verts, faces, m)
    for p in o.data.polygons:
        p.use_smooth = True
    sol = o.modifiers.new("solid", "SOLIDIFY")
    sol.thickness, sol.offset = thick, 1.0
    b = o.modifiers.new("bevel", "BEVEL")
    b.width, b.segments, b.limit_method = thick * 0.4, 1, "ANGLE"
    return o


def build_statue():
    lib.reset()
    M = materials()
    root = lib.empty("statue")
    g, bz, st, dm = M["armor"], M["bronze"], M["stone_dark"], M["dark_metal"]
    objs = []
    # ---------------- pedestal (0.5 m): plinth, die with bronze plaque, cap; bronze reveal under the cap
    B("ped_base", (1.16, 0.96, 0.1), (0, 0, 0.05), st, bevel=0.012, seg=2)
    B("ped_base_step", (1.06, 0.86, 0.03), (0, 0, 0.112), st, bevel=0.006, seg=2)
    B("ped_die", (0.96, 0.76, 0.27), (0, 0, 0.26), st, bevel=0.008, seg=2)
    B("ped_reveal", (0.975, 0.775, 0.014), (0, 0, 0.392), bz, bevel=0.002)
    B("ped_cap", (1.08, 0.88, 0.1), (0, 0, 0.45), st, bevel=0.014, seg=2)
    B("ped_plaque", (0.36, 0.008, 0.1), (0, -0.384, 0.26), bz, bevel=0.004, seg=2)
    # the hero's name, raised dark letters on the bronze (plaque face at y = -0.388)
    TEXT("ped_plaque_the", "THE", 0.02, (0, -0.3877, 0.284), dm, spacing=1.6)
    TEXT("ped_plaque_name", "BRISKINATOR", 0.042, (0, -0.3877, 0.244), dm, spacing=1.15, width=0.3)
    objs.append(finalize("pedestal"))

    # ---------------- figure, normalised units (1.0 = 2.0 m), scaled onto the pedestal at the end
    s, z0 = 2.0, 0.5
    J = dict(pelvis=(0, 0.0, 0.5), belly=(0, -0.002, 0.6), chest=(0, -0.004, 0.705), neck=(0, 0.004, 0.835),
             shR=(-0.128, 0.012, 0.795), elR=(-0.172, -0.03, 0.655), wrR=(-0.066, -0.142, 0.598),
             haR=(-0.03, -0.16, 0.594),
             shL=(0.128, 0.012, 0.795), elL=(0.172, -0.03, 0.66), wrL=(0.064, -0.142, 0.622), haL=(0.03, -0.16, 0.62),
             hipR=(-0.062, 0.0, 0.485), knR=(-0.105, -0.03, 0.272), anR=(-0.132, 0.0, 0.046), toR=(-0.152, -0.072, 0.014),
             hipL=(0.062, -0.004, 0.48), knL=(0.098, -0.065, 0.272), anL=(0.124, -0.04, 0.046),
             toL=(0.14, -0.115, 0.014))
    R = dict(pelvis=(0.07, 0.05), belly=(0.056, 0.045), chest=(0.094, 0.06), neck=0.032,
             shR=0.045, elR=0.032, wrR=0.025, haR=0.027, shL=0.045, elL=0.032, wrL=0.025, haL=0.027,
             hipR=0.05, knR=0.036, anR=0.026, toR=0.024, hipL=0.05, knL=0.036, anL=0.026, toL=0.024)
    body("statue_body", J, R, dm, subdiv=2)
    V = {k: Vector(v) for k, v in J.items()}

    # torso: cuirass, layered pectoral plates, sternum ridge, abdominal lames, belt, gorget
    cu = S("cuirass", 0.1, (0, 0.0, 0.0), g, seg=28, rings=16)
    for v in cu.data.vertices:  # chest wider at the top, keeled (V) front that catches a rim highlight
        x, y, z = v.co
        t = z / 0.1  # -1 bottom .. 1 top: broad chest tapering to the waist
        sx_ = 1.1 + 0.1 * t if t > 0 else 1.1 + 0.32 * t
        sy_ = 0.66 if t > -0.2 else 0.66 + 0.25 * (t + 0.2)
        x, y, z = x * sx_, y * sy_, z * (1.08 if t > 0 else 1.0)
        if y < 0:
            y -= 0.03 * max(0.0, 1.0 - abs(x) / 0.075) * (-y / 0.066) * (0.5 + 0.5 * (1 - abs(t)))
        v.co = (x, y, z)
    cu.location = (0, -0.008, 0.705)
    rim("neck_rim", 0.068, 0.005, (0, -0.004, 0.785), (0, 0.15, 1), bz, scale=(1.1, 0.78, 1))
    rim("waist_rim", 0.088, 0.005, (0, -0.006, 0.627), (0, 0, 1), bz, scale=(1.0, 0.74, 1))
    ridge = []
    for t in (-0.55, -0.3, 0.0, 0.3, 0.55, 0.75):
        sy_ = 0.66 if t > -0.2 else 0.66 + 0.25 * (t + 0.2)
        c = math.sqrt(1 - t * t)
        yf = -0.1 * sy_ * c - 0.03 * (sy_ / 0.66) * c * (0.5 + 0.5 * (1 - abs(t)))
        ridge.append((0, yf - 0.008 + 0.001, 0.705 + 0.1 * t * (1.08 if t > 0 else 1.0)))
    TUBE("medial_ridge", ridge, 0.0045, bz, res=6, bres=1)
    for i, (z, r) in enumerate(((0.622, 0.084), (0.594, 0.081), (0.566, 0.078))):
        lathe(f"lame_{i}", [(r - 0.005, z - 0.02), (r, z - 0.013), (r + 0.002, z), (r - 0.006, z + 0.012)], g, seg=28,
              scale=(1, 0.72, 1), loc=(0, -0.006, 0))
    lathe("belt", [(0.079, 0.518), (0.082, 0.531), (0.079, 0.544)], bz, seg=28, scale=(1, 0.74, 1))
    B("buckle", (0.044, 0.014, 0.036), (0, -0.064, 0.531), bz, bevel=0.005, seg=2)
    lathe("gorget", [(0.064, 0.77), (0.058, 0.79), (0.046, 0.815), (0.04, 0.83)], g, seg=24, scale=(1, 0.86, 1))
    rim("gorget_rim", 0.064, 0.005, (0, 0, 0.77), (0, 0, 1), bz, scale=(1, 0.86, 1))
    # tassets: two overlapping curved plates per side, hanging from the belt over the thighs
    for sx in (-1, 1):
        for row, (z, rad, h) in enumerate(((0.522, 0.07, 0.075), (0.468, 0.074, 0.07))):
            mk = len(PARTS)
            arc_plate("tasset", rad, 78, h, 0.006, g)
            xform(since(mk), Matrix.Translation((sx * 0.062, 0.0 - row * 0.004, z)) @ Matrix.Rotation(sx * 0.16, 4, "Y")
                  @ Matrix.Rotation(-0.12 - row * 0.05, 4, "X") @ Matrix.Rotation(-sx * 0.1, 4, "Z"))
            B("tasset_trim", (0.085 - row * 0.004, 0.008, 0.008),
              (sx * (0.064 + row * 0.006), -0.072 - row * 0.012, z - h + 0.006), bz, rot=(-0.1, sx * 0.16, 0))
    # pauldrons: closed dome, bronze rolled rim, two lames below, tilted outward
    for sx in (-1, 1):
        sh = V["shR" if sx < 0 else "shL"]
        axis = Vector((sx * 0.62, 0.0, 0.78)).normalized()
        dome_c = sh + Vector((sx * 0.014, 0.0, 0.014))
        S("pauldron", 0.07, tuple(dome_c), g, seg=22, rings=12, scale=(1.2, 1.12, 0.74), rot=(0, sx * 0.55, 0))
        mk = len(PARTS)
        arc_plate("haute_piece", 0.075, 64, 0.06, 0.006, g)
        n_arc = 10
        TUBE("haute_rim", [(0.075 * math.sin(math.radians(-32 + 64 * i / n_arc)),
                             -0.075 * math.cos(math.radians(-32 + 64 * i / n_arc)) + 0.003, 0.0)
                            for i in range(n_arc + 1)], 0.0045, bz, res=3, bres=1)
        # stand the plate up along the inner top edge of the pauldron, curving around the neck
        xform(since(mk), Matrix.Translation((sx * 0.1, 0.012, 0.9)) @ Matrix.Rotation(sx * -0.3, 4, "Y")
              @ Matrix.Rotation(sx * math.pi / 2, 4, "Z") @ Matrix.Translation((0, 0.075, 0)))
        rim("pauldron_rim", 0.075, 0.006, tuple(dome_c - axis * 0.012), tuple(axis), bz, scale=(1.12, 1.1, 1))
        for i in range(2):
            c = dome_c + Vector((sx * (0.016 + 0.014 * i), 0.0, -0.03 - 0.024 * i))
            cap_plate("pauldron_lame", 0.072 - 0.004 * i, 74, 0.006, tuple(c), tuple(axis), g, seg=22, rings=5,
                      scale=(1.12, 1.08, 0.82))
    # arms: rerebrace, couter with fan, flared vambrace, bronze cuff, gauntlet
    for sx, side in ((-1, "R"), (1, "L")):
        sh, el, wr, ha = V["sh" + side], V["el" + side], V["wr" + side], V["ha" + side]
        shaped_tube("rerebrace", sh, el, [(0.043, 0.28), (0.044, 0.5), (0.037, 0.92)], g, verts=16)
        back = ((el - sh).normalized() + (el - wr).normalized()).normalized()
        cap_plate("couter", 0.038, 70, 0.006, tuple(el - back * 0.004), tuple(back), g, seg=16, rings=5)
        cap_plate("couter_fan", 0.05, 50, 0.005, tuple(el), tuple(Vector((sx * 0.75, 0.5, 0.1))), bz, seg=16, rings=4)
        shaped_tube("vambrace", el, wr, [(0.033, 0.14), (0.036, 0.35), (0.03, 0.82), (0.038, 0.97)], g, verts=16)
        rim("cuff", 0.036, 0.0045, tuple(wr + (el - wr).normalized() * 0.008), tuple(el - wr), bz, seg=18)
        d = (ha - wr).normalized()
        mk = len(PARTS)
        B("gauntlet", (0.05, 0.064, 0.046), (0, 0, 0), g, bevel=0.009, seg=2)
        B("knuckles", (0.054, 0.016, 0.02), (0, -0.026, 0.012), g, bevel=0.004, seg=2)
        B("gauntlet_cuff", (0.06, 0.03, 0.05), (0, 0.032, 0.0), g, bevel=0.006, seg=2)
        q = Vector((0, -1, 0)).rotation_difference(d)
        xform(since(mk), Matrix.Translation(ha + d * 0.004) @ q.to_matrix().to_4x4())
    # legs: cuisse, poleyn with side fan, calf-shaped greave with flare, layered sabatons
    for sx, side in ((-1, "R"), (1, "L")):
        hp, kn, an, to = V["hip" + side], V["kn" + side], V["an" + side], V["to" + side]
        shaped_tube("cuisse", hp, kn, [(0.052, 0.18), (0.054, 0.45), (0.043, 0.9)], g, verts=18)
        cap_plate("poleyn", 0.042, 68, 0.006, tuple(kn + Vector((0, 0.004, 0.004))), (0, -1, 0.15), g, seg=18, rings=5,
                  scale=(1, 1, 1.15))
        cone("poleyn_point", 0.012, 0.0, 0.016, tuple(kn + Vector((0, -0.04, 0.008))), bz, verts=8,
             rot=(math.pi / 2 + 0.15, 0, 0))
        cap_plate("poleyn_fan", 0.05, 48, 0.005, tuple(kn), (sx * 0.85, -0.45, 0.05), bz, seg=16, rings=4)
        shaped_tube("greave", kn - Vector((0, 0, 0.03)), an,
                    [(0.042, 0.0), (0.043, 0.25), (0.037, 0.6), (0.03, 0.88), (0.035, 1.0)], g, verts=18)
        rim("greave_rim", 0.035, 0.0045, tuple(an + Vector((0, 0, 0.004))), (0, 0, 1), bz, seg=18)
        fd = Vector((to.x - an.x, to.y - an.y, 0)).normalized()
        yaw = math.atan2(fd.x, -fd.y)
        for i, (f, w, h, l) in enumerate(((0.0, 0.07, 0.05, 0.06), (0.45, 0.064, 0.038, 0.05),
                                           (0.8, 0.056, 0.028, 0.045))):
            p = an + (to - an) * f
            B("sabaton", (w, l, h), (p.x, p.y - 0.01, h / 2 + 0.002), g, bevel=0.008, seg=2, rot=(0.15, 0, -yaw))
        tip = to + fd * 0.03
        S("sabaton_toe", 0.026, (tip.x, tip.y - 0.006, 0.014), g, seg=14, rings=8, scale=(1, 1.3, 0.55))
    # helmet: closed helm with a prow visor, thin glowing eye slit, bronze brow, swept crest and cheek fins
    hc = Vector((0, 0.006, 0.905))
    S("helm", 0.062, tuple(hc + Vector((0, 0, 0.006))), g, seg=24, rings=16, scale=(0.88, 1.0, 1.2))
    # face: lower faceplate with a central ridge, a dark recessed band with the glowing slit, bronze brow plate
    mk = len(PARTS)
    fp = arc_plate("faceplate", 0.058, 130, 0.07, 0.007, g, n=12)
    for v in fp.data.vertices:  # taper toward a prowed chin
        k = -v.co.z / 0.07
        v.co.x *= 1.0 - 0.3 * k
        v.co.y -= 0.012 * k * max(0.0, 1 - abs(v.co.x) / 0.04)
    xform(since(mk), Matrix.Translation((0, 0.006, 0.897)))
    B("face_ridge", (0.014, 0.014, 0.07), (0, -0.059, 0.862), g, bevel=0.004, seg=2, rot=(-0.12, 0, math.pi / 4))
    mk = len(PARTS)
    arc_plate("slit_band", 0.059, 112, 0.016, 0.004, dm, n=12)
    xform(since(mk), Matrix.Translation((0, 0.006, 0.912)))
    mk = len(PARTS)
    arc_plate("eye_slit", 0.0615, 92, 0.0065, 0.002, M["led_cool"], n=12)
    xform(since(mk), Matrix.Translation((0, 0.006, 0.907)))
    mk = len(PARTS)
    arc_plate("brow_plate", 0.064, 120, 0.02, 0.006, bz, n=12)
    xform(since(mk), Matrix.Translation((0, 0.006, 0.93)) @ Matrix.Rotation(0.12, 4, "X"))
    for sx in (-1, 1):
        for k in range(3):
            B("breath", (0.012, 0.01, 0.0035), (sx * 0.024, -0.058 + abs(sx) * 0.008, 0.874 - k * 0.011), dm,
              rot=(0, 0, sx * 0.45))
        fin = [(-0.01, 0.0), (0.04, 0.008), (0.115, 0.05), (0.085, 0.054), (0.03, 0.026)]
        extrude("helm_fin", fin, 0.006, bz, "YZ", loc=(sx * 0.056, 0.0, 0.915), rot=(0, sx * -0.12, 0), bevel=0.0015)
    crest = [(-0.06, 0.95), (-0.04, 0.995), (0.0, 1.025), (0.06, 1.03), (0.12, 1.0), (0.2, 0.93), (0.13, 0.962),
             (0.06, 0.982), (0.0, 0.978), (-0.042, 0.955)]
    extrude("helm_crest", crest, 0.012, bz, "YZ", bevel=0.003)
    lathe("aventail", [(0.05, 0.835), (0.06, 0.85), (0.058, 0.87)], g, seg=20, scale=(1, 1.0, 1), loc=(0, 0.01, 0))
    # greatsword planted point-down in front, hands stacked on grip and pommel
    sw = sword("greatsword", 0.535, 0.044, M["gunmetal"], bz, M["leather"], guard_w=0.13, grip=0.06)
    for sx in (-1, 1):
        S("quillon_end", 0.011, (sx * 0.068, 0, -0.009), bz, seg=10, rings=6)
        sw.append(PARTS[-1])
    xform(sw, Matrix.Translation((0, -0.165, 0.525)) @ Matrix.Rotation(math.pi, 4, "Y"))
    # cape: from behind the shoulders to the pedestal, flared both sides, blown toward +X
    nu, nv = 26, 22
    verts, faces = [], []
    for j in range(nv):
        v = j / (nv - 1)
        for i in range(nu):
            u = i / (nu - 1)
            uu = 2 * u - 1
            x_top, x_bot = 0.15 * uu, 0.265 * uu + 0.015
            x = x_top + (x_bot - x_top) * v ** 0.9 + 0.045 * v ** 2.2 * u
            z = 0.805 - 0.795 * v + 0.06 * (v ** 3) * max(0.0, uu)
            y = 0.06 + 0.13 * v ** 1.15 - 0.075 * uu * uu * (1 - v) ** 3
            y += 0.028 * v ** 0.7 * math.sin(uu * math.pi * 2.5 + 0.7)
            if v < 0.1:
                z += 0.018 * (1 - v / 0.1) * (1 - uu * uu)
            verts.append((x, y, z))
    for j in range(nv - 1):
        for i in range(nu - 1):
            a0 = j * nu + i
            faces.append((a0, a0 + 1, a0 + nu + 1, a0 + nu))
    cape = mesh("cape", verts, faces, bz)
    for p in cape.data.polygons:
        p.use_smooth = True
    sol = cape.modifiers.new("solid", "SOLIDIFY")
    sol.thickness, sol.offset = 0.008, 0.0
    for sx in (-1, 1):
        S("cape_clasp", 0.018, (sx * 0.1, -0.035, 0.8), bz, seg=14, rings=8, scale=(1, 0.5, 1))
    TUBE("cape_collar", [(-0.16, 0.05, 0.808), (-0.08, 0.07, 0.83), (0.0, 0.076, 0.834), (0.08, 0.07, 0.83),
                         (0.16, 0.05, 0.808)], 0.013, bz, res=6, bres=2)
    xform(list(PARTS), Matrix.Translation((0, 0, z0)) @ Matrix.Scale(s, 4))
    objs.append(finalize("hero"))
    for o in objs:
        o.parent = root
    report("statue", objs)
    return root, objs


def preview_statue(root):
    scene = bpy.context.scene
    scene.eevee.taa_render_samples = 48
    lib.preview("statue", views=("room", "three_quarter"), target=(0, 0, 1.35), distance=5.0)
    lib.preview("statue", views=("front",), target=(0, 0, 1.3), distance=2.9)
    render_view("statue", "close", (0.9, -2.4, 1.1), (0, 0, 1.6), lens=35, res=(720, 960))
    render_view("statue", "room_angle", (-2.4, -4.2, 0.45), (0, 0, 1.35), lens=30, res=(720, 960))
    render_view("statue", "bust", (0.7, -1.7, 2.0), (0, 0, 1.85), lens=40, res=(720, 720))
    # the room lights the plaque from the front; the preview rig only backlights it
    area_light("pv_plaque_key", (0, -0.8, 0.4), (0.5, 0.5), 4, color=(1.0, 0.92, 0.82), rot=(math.radians(90), 0, 0))
    render_view("statue", "plaque", (0.0, -1.2, 0.3), (0, -0.39, 0.26), lens=70, res=(720, 360))


# ======================================================================== main

def main():
    which = [a for a in ARGS if a in ("shelf", "cabinet", "statue")] or ["shelf", "cabinet", "statue"]
    if "shelf" in which:
        root, objs = build_shelf()
        if DO_PREVIEW:
            preview_shelf(root)
        if DO_EXPORT:
            lib.export("shelf")
    if "cabinet" in which:
        root, objs = build_cabinet()
        if DO_PREVIEW:
            lib.preview_rig()
            for k in range(1, len(LEVELS) + 1):
                z = (LEVELS[k] - SHELF_T if k < len(LEVELS) else CANOPY_Z) - 0.012
                for c in (-1, 0, 1):
                    area_light(f"pv_led_{k}_{c}", (c * NX, -SHELF_D + 0.045, z), (NICHE_W - 0.03, 0.03), 16)
            render_view("cabinet", "lower", (0.0, -3.2, 0.45), (0, -0.2, 1.45), lens=24, res=(960, 640))
        if DO_EXPORT:
            lib.export("cabinet")
    if "statue" in which:
        root, objs = build_statue()
        if DO_PREVIEW:
            preview_statue(root)
        if DO_EXPORT:
            lib.export("statue")


if __name__ == "__main__":  # importable by build_trophies.py for its helpers
    main()
