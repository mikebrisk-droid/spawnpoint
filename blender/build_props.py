"""
Spawnpoint room props: couch, stairs, pillar, ring, console, speaker, lamp, plant.

Each asset is built in a fresh scene and exported to public/models/<name>.glb.

    # build + export everything
    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_props.py
    # only some assets, with preview renders in .render/blender/
    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_props.py -- couch lamp --preview
    # previews only (no GLB written)
    ... -- ring --preview --no-export

Conventions (blender/README.md): metres, Z-up, viewer side faces -Y, the screen
wall is at +Y, origin at the floor contact point unless the brief says otherwise.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

TAU = math.tau
rad = math.radians


# =========================================================================== helpers

def _mesh_from_bm(name, bm, material=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    lib.link(obj)
    if material:
        lib.assign(obj, material)
    return obj


def _xform(obj, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    return obj


def _axis_coords(h, r, k, n):
    """Lattice coordinates along one axis of a rounded box (half-extent h, radius r):
    k tangent-spaced samples per 45 deg of rounding, n uniform interior cuts."""
    if r < 1e-6:
        low, high = [-h], [h]
    else:
        band = [r * math.tan(rad(45.0 * i / k)) for i in range(k + 1)]
        low = [-h + r - b for b in reversed(band)]
        high = [h - r + b for b in band]
    lo, hi = -h + r, h - r
    mids = [lo + (hi - lo) * (i + 1) / (n + 1) for i in range(n)] if hi - lo > 1e-5 else []
    out = []
    for c in low + mids + high:
        if not out or c - out[-1] > 1e-6:
            out.append(c)
    return out


def rbox(name, size, loc=(0, 0, 0), material=None, r=0.02, k=2, cuts=(0, 0, 0), bulge=(0, 0, 0),
         rot=(0, 0, 0), deform=None, exact_normals=None):
    """Rounded box built as a quad lattice (clean topology, true round edges).
    size: full extents; r: edge radius; k: segments per 45 deg of rounding;
    cuts: interior subdivisions per axis (needed for bulge/deform);
    bulge: pillowy outward bulge per axis (m) with quadratic falloff to the edges;
    deform: optional f(Vector local, Vector half, Vector normal) -> Vector applied after bulge."""
    hx, hy, hz = (s / 2 for s in size)
    r = min(r, hx, hy, hz)
    X = _axis_coords(hx, r, k, cuts[0])
    Y = _axis_coords(hy, r, k, cuts[1])
    Z = _axis_coords(hz, r, k, cuts[2])
    nx, ny, nz = len(X), len(Y), len(Z)
    bm = bmesh.new()
    vid = {}
    nrm = {}
    inner_h = (hx - r, hy - r, hz - r)

    def V(i, j, kk):
        key = (i, j, kk)
        if key in vid:
            return vid[key]
        p = Vector((X[i], Y[j], Z[kk]))
        inner = Vector(tuple(max(-ih, min(ih, c)) for c, ih in zip(p, inner_h)))
        d = p - inner
        n = d.normalized() if d.length > 1e-9 else Vector((0, 0, 1))
        if r > 1e-6 and d.length > 1e-9:
            p = inner + n * r
        u = Vector((p.x / hx, p.y / hy, p.z / hz))
        if any(bulge):
            fx = max(0.0, 1 - u.x * u.x)
            fy = max(0.0, 1 - u.y * u.y)
            fz = max(0.0, 1 - u.z * u.z)
            p = p + Vector((bulge[0] * u.x * fy * fz, bulge[1] * u.y * fx * fz, bulge[2] * u.z * fx * fy))
        if deform:
            p = deform(p, Vector((hx, hy, hz)), n)
        v = bm.verts.new(p)
        vid[key] = v
        nrm[v] = n
        return v

    def quad(a, b, c, d):
        try:
            bm.faces.new((a, b, c, d))
        except ValueError:
            pass

    for i in range(nx - 1):
        for j in range(ny - 1):
            quad(V(i, j, 0), V(i, j + 1, 0), V(i + 1, j + 1, 0), V(i + 1, j, 0))
            top = nz - 1
            quad(V(i, j, top), V(i + 1, j, top), V(i + 1, j + 1, top), V(i, j + 1, top))
    for i in range(nx - 1):
        for kk in range(nz - 1):
            quad(V(i, 0, kk), V(i + 1, 0, kk), V(i + 1, 0, kk + 1), V(i, 0, kk + 1))
            e = ny - 1
            quad(V(i, e, kk), V(i, e, kk + 1), V(i + 1, e, kk + 1), V(i + 1, e, kk))
    for j in range(ny - 1):
        for kk in range(nz - 1):
            quad(V(0, j, kk), V(0, j, kk + 1), V(0, j + 1, kk + 1), V(0, j + 1, kk))
            e = nx - 1
            quad(V(e, j, kk), V(e, j + 1, kk), V(e, j + 1, kk + 1), V(e, j, kk + 1))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    use_exact = exact_normals if exact_normals is not None else not (any(bulge) or deform)
    normals = [nrm.get(v, Vector((0, 0, 1))) for v in bm.verts] if use_exact else None
    obj = _mesh_from_bm(name, bm, material)
    if normals:
        obj.data.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
    return _xform(obj, loc, rot)


def lathe(name, profile, segments=48, material=None, a0=0.0, a1=TAU, loc=(0, 0, 0), rot=(0, 0, 0),
          smooth=35, cap_ends=False):
    """Revolve a (r, z) profile around Z. Partial sweeps (a0..a1) give arcs."""
    full = abs((a1 - a0) - TAU) < 1e-6
    steps = segments if full else max(2, segments)
    count = steps if full else steps + 1
    bm = bmesh.new()
    rings = []
    for s in range(count):
        a = a0 + (a1 - a0) * s / steps
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r * ca, r * sa, z)) for r, z in profile])
    for s in range(steps):
        r0 = rings[s]
        r1 = rings[(s + 1) % count]
        for p in range(len(profile) - 1):
            vs = [r0[p], r1[p], r1[p + 1], r0[p + 1]]
            uniq = []
            for v in vs:
                if all((v.co - u.co).length > 1e-7 for u in uniq):
                    uniq.append(v)
            if len(uniq) >= 3:
                try:
                    bm.faces.new(uniq)
                except ValueError:
                    pass
    if cap_ends and not full:
        for ring in (rings[0], rings[-1]):
            try:
                bm.faces.new(ring)
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _mesh_from_bm(name, bm, material)
    lib.shade_smooth(obj, smooth)
    return _xform(obj, loc, rot)


def prism(name, pts, z0, z1, material=None, loc=(0, 0, 0), rot=(0, 0, 0), caps=(True, True), smooth=30):
    """Extrude a closed 2D outline (x, y) from z0 to z1."""
    bm = bmesh.new()
    bot = [bm.verts.new((x, y, z0)) for x, y in pts]
    top = [bm.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    if caps[0]:
        bm.faces.new(list(reversed(bot)))
    if caps[1]:
        bm.faces.new(top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _mesh_from_bm(name, bm, material)
    lib.shade_smooth(obj, smooth)
    return _xform(obj, loc, rot)


def loft(name, shape, stations, material=None, smooth=30, caps=(False, False)):
    """Stack of closed outlines: shape(param) -> [(x, y)], stations = [(param, z)]."""
    bm = bmesh.new()
    rings = []
    for prm, z in stations:
        rings.append([bm.verts.new((x, y, z)) for x, y in shape(prm)])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass
    if caps[0]:
        bm.faces.new(list(reversed(rings[0])))
    if caps[1]:
        bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _mesh_from_bm(name, bm, material)
    lib.shade_smooth(obj, smooth)
    return obj


def _frames(points):
    """Parallel-transport frames along a polyline."""
    tangents = []
    for i in range(len(points)):
        a = points[max(0, i - 1)]
        b = points[min(len(points) - 1, i + 1)]
        tangents.append((b - a).normalized())
    t0 = tangents[0]
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    n = t0.cross(ref).normalized()
    frames = []
    for i, t in enumerate(tangents):
        if i > 0:
            prev = tangents[i - 1]
            axis = prev.cross(t)
            if axis.length > 1e-8:
                ang = prev.angle(t)
                n = Matrix.Rotation(ang, 3, axis.normalized()) @ n
        b = t.cross(n).normalized()
        n = b.cross(t).normalized()
        frames.append((t, n, b))
    return frames


def catmull(points, samples_per_seg=6):
    """Smooth path through control points (Catmull-Rom)."""
    pts = [Vector(p) for p in points]
    out = []
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return out


def tube(name, path, radius, material=None, sides=8, caps=True, smooth=60):
    """Tube swept along a polyline. radius may be a float or a function of t in [0, 1]."""
    path = [Vector(p) for p in path]
    frames = _frames(path)
    bm = bmesh.new()
    rings = []
    total = len(path) - 1
    for i, (p, (t, n, b)) in enumerate(zip(path, frames)):
        rr = radius(i / total) if callable(radius) else radius
        ring = []
        for s in range(sides):
            a = TAU * s / sides
            ring.append(bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * rr))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for s in range(sides):
            s2 = (s + 1) % sides
            bm.faces.new((a[s], a[s2], b[s2], b[s]))
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _mesh_from_bm(name, bm, material)
    lib.shade_smooth(obj, smooth)
    return obj


def cyl(name, radius, depth, loc=(0, 0, 0), material=None, verts=24, rot=(0, 0, 0), chamfer=0.0, smooth=35):
    """Cylinder along local Z (centred), optional chamfered rims, as a lathe."""
    h = depth / 2
    c = min(chamfer, radius * 0.5, h * 0.9)
    if c > 0:
        prof = [(0, -h), (radius - c, -h), (radius, -h + c), (radius, h - c), (radius - c, h), (0, h)]
    else:
        prof = [(0, -h), (radius, -h), (radius, h), (0, h)]
    return lathe(name, prof, verts, material, loc=loc, rot=rot, smooth=smooth)


def bevel_mod(obj, width, segments=2, angle=35):
    m = obj.modifiers.new("bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"
    m.angle_limit = rad(angle)
    m.harden_normals = True
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def fillet_path(points, radius, steps=6):
    """Polyline with rounded corners (quadratic fillets)."""
    pts = [Vector(p) for p in points]
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = pts[i - 1], pts[i], pts[i + 1]
        d1, d2 = a - b, c - b
        p1 = b + d1.normalized() * min(radius, d1.length / 2)
        p2 = b + d2.normalized() * min(radius, d2.length / 2)
        for k in range(steps + 1):
            t = k / steps
            out.append((1 - t) ** 2 * p1 + 2 * (1 - t) * t * b + t * t * p2)
    out.append(pts[-1])
    return out


def prism_y(name, pts_xz, y0, y1, material=None, smooth=30):
    """Extrude a closed outline drawn in the XZ plane along Y (y0..y1)."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in pts_xz]
    b = [bm.verts.new((x, y1, z)) for x, z in pts_xz]
    n = len(pts_xz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _mesh_from_bm(name, bm, material)
    lib.shade_smooth(obj, smooth)
    return obj


def finalize(name, merge=()):
    """Convert curves, apply transforms, merge repeated parts (fewer draw calls), and parent everything
    under one root empty named after the asset. merge = [(new_name, (prefix, ...)), ...]."""
    objs = [o for o in bpy.context.scene.objects if not o.get("preview_only")]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        if o.type == "CURVE":
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.convert(target="MESH")
            o.select_set(False)
    objs = [o for o in bpy.context.scene.objects if not o.get("preview_only") and o.type == "MESH"]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for new_name, prefixes in merge:
        group = [o for o in objs if o.name.startswith(tuple(prefixes))]
        if len(group) < 2:
            continue
        for o in group:
            for mo in list(o.modifiers):  # bake modifiers before joining
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.modifier_apply(modifier=mo.name)
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
        group[0].name = new_name
        group[0].data.name = new_name
        bpy.ops.object.select_all(action="DESELECT")
        objs = [o for o in bpy.context.scene.objects if not o.get("preview_only") and o.type == "MESH"]
    objs = [o for o in bpy.context.scene.objects if not o.get("preview_only") and o.type == "MESH"]
    root = lib.empty(name)
    for o in objs:
        o.parent = root
    return root


def stats(name):
    deps = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = -lo
    for o in bpy.context.scene.objects:
        if o.get("preview_only") or o.type != "MESH":
            continue
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        for v in me.vertices:
            w = ev.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
        ev.to_mesh_clear()
    tris = lib.triangle_count([o for o in bpy.context.scene.objects if not o.get("preview_only")])
    if os.environ.get("PROPS_VERBOSE"):
        for o in bpy.context.scene.objects:
            if o.type == "MESH" and not o.get("preview_only"):
                print(f"   {o.name:32s} {lib.triangle_count([o])}")
    size = hi - lo
    print(f"[stats] {name}: size {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m  "
          f"min ({lo.x:.3f}, {lo.y:.3f}, {lo.z:.3f})  max ({hi.x:.3f}, {hi.y:.3f}, {hi.z:.3f})  {tris} tris")
    return lo, hi, tris


def shot(name, view, cam_loc, target, res=(720, 480), lens=None):
    """Extra preview angle using the same rig as lib.preview."""
    scene = bpy.context.scene
    co = scene.camera or lib.preview_rig()
    old = co.data.lens
    if lens:
        co.data.lens = lens
    co.location = cam_loc
    lib.aim(co, target)
    scene.render.resolution_x, scene.render.resolution_y = res
    path = os.path.join(lib.OUT_RENDERS, f"{name}-{view}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    co.data.lens = old
    print(f"[preview] {path}")


# =========================================================================== 1. couch

def build_couch(P):
    fab = P["fabric"]
    cush = lib.mat("couch_cushion", (0.022, 0.021, 0.025), rough=0.9, sheen=0.6)
    velvet = lib.mat("pillow_velvet", (0.012, 0.016, 0.02), rough=0.75, sheen=0.9)
    knit = lib.mat("throw_knit", (0.04, 0.032, 0.026), rough=0.95, sheen=0.7)
    trim = P["gunmetal"]
    base_z, plinth = 0.25, 0.05
    back_y0, back_y1 = -0.95, -0.75
    seat_top = 0.40

    # modules: (name, x0, x1, y1 (front edge), arm side)
    modules = [("chaise", -1.6, -0.525, 0.95, -1), ("middle", -0.52, 0.525, 0.10, 0), ("corner", 0.53, 1.6, 0.10, 1)]
    for mname, x0, x1, y1, arm in modules:
        w = x1 - x0
        cx = (x0 + x1) / 2
        # recessed plinth with a thin metal kick line
        inset = 0.05
        lib.box(f"couch_{mname}_plinth", (w - 2 * inset, (y1 - back_y0) - 2 * inset, plinth),
                (cx, (back_y0 + y1) / 2, plinth / 2), P["matte_black"])
        # upholstered base
        rbox(f"couch_{mname}_base", (w, y1 - back_y0, base_z - plinth), (cx, (back_y0 + y1) / 2, (plinth + base_z) / 2),
             fab, r=0.035, k=2, cuts=(1, 1, 0), bulge=(0.004, 0.006, 0.0))
        # back frame: horizontal channel quilting on the rear face (the side the viewer sees)
        bh = 0.66 - plinth
        rbox(f"couch_{mname}_back", (w, back_y1 - back_y0, bh), (cx, (back_y0 + back_y1) / 2, plinth + bh / 2),
             fab, r=0.045, k=2, cuts=(3, 1, 16), bulge=(0.0, 0.004, 0.006), deform=_channels(4, 0.016))
        # arm
        seat_x0, seat_x1 = x0, x1
        if arm:
            ax = x1 - 0.09 if arm > 0 else x0 + 0.09
            ah = (0.58 if arm > 0 else 0.56) - plinth
            rbox(f"couch_{mname}_arm", (0.18, y1 - back_y0, ah), (ax, (back_y0 + y1) / 2, plinth + ah / 2),
                 fab, r=0.06, k=2, cuts=(1, 4, 2), bulge=(0.008, 0.0, 0.01))
            if arm > 0:
                seat_x1 = x1 - 0.18
            else:
                seat_x0 = x0 + 0.18
        # seat cushion
        sw = seat_x1 - seat_x0 - 0.01
        sd = y1 - back_y1 - 0.01
        rbox(f"couch_{mname}_seat", (sw, sd, seat_top - base_z), ((seat_x0 + seat_x1) / 2, back_y1 + sd / 2, (base_z + seat_top) / 2),
             cush, r=0.055, k=2, cuts=(4, 4, 1), bulge=(0.01, 0.01, 0.018))
        # back cushion, leaning back
        bw = sw - 0.01
        rbox(f"couch_{mname}_backcushion", (bw, 0.22, 0.44), ((seat_x0 + seat_x1) / 2, -0.64, seat_top + 0.215),
             cush, r=0.07, k=2, cuts=(4, 2, 3), bulge=(0.01, 0.03, 0.02), rot=(rad(11), 0, 0))

    # throw pillows
    rbox("couch_pillow_a", (0.52, 0.07, 0.52), (1.13, -0.46, 0.66), velvet, r=0.035, k=2, cuts=(5, 0, 5),
         bulge=(0.0, 0.06, 0.0), rot=(rad(16), 0, rad(-14)))
    rbox("couch_pillow_b", (0.48, 0.07, 0.48), (-1.08, -0.46, 0.64), velvet, r=0.035, k=2, cuts=(5, 0, 5),
         bulge=(0.0, 0.055, 0.0), rot=(rad(14), rad(-6), rad(12)))
    rbox("couch_pillow_c", (0.44, 0.065, 0.44), (-0.72, -0.44, 0.6), knit, r=0.03, k=2, cuts=(5, 0, 5),
         bulge=(0.0, 0.05, 0.0), rot=(rad(20), rad(5), rad(-8)))

    build_throw(knit)


def _channels(count, depth, z_margin=0.03):
    """Deform callback: horizontal padded channels on the -Y face of a rounded box."""
    def f(p, h, n):
        w = max(0.0, -n.y) ** 1.5
        if w <= 0:
            return p
        z0, z1 = -h.z + z_margin, h.z - z_margin
        t = (p.z - z0) / (z1 - z0)
        if t <= 0 or t >= 1:
            return p
        puff = abs(math.sin(math.pi * t * count)) ** 0.55
        return p + Vector((0, -depth * puff * w, 0))
    return f


def build_throw(material):
    """Knit throw draped over the middle back cushion and down the rear of the couch (toward the viewer)."""
    # drape profile in (y, z): front of back cushion -> over the top -> over the frame -> hanging down the back
    ctrl = [(-0.47, 0.50), (-0.52, 0.72), (-0.60, 0.86), (-0.72, 0.89), (-0.81, 0.79), (-0.87, 0.705),
            (-0.95, 0.69), (-0.985, 0.63), (-1.0, 0.45), (-1.005, 0.22)]
    path = catmull([(0, y, z) for y, z in ctrl], 6)
    # resample uniformly by arc length
    lens = [0.0]
    for a, b in zip(path, path[1:]):
        lens.append(lens[-1] + (b - a).length)
    L = lens[-1]
    N, M = 40, 16
    stations = []
    j = 0
    for i in range(N + 1):
        s = L * i / N
        while j < len(lens) - 2 and lens[j + 1] < s:
            j += 1
        t = (s - lens[j]) / max(1e-9, lens[j + 1] - lens[j])
        stations.append(path[j].lerp(path[j + 1], t))
    W = 0.78
    cx = 0.12
    rnd = random.Random(3)
    phases = [rnd.uniform(0, TAU) for _ in range(3)]
    bm = bmesh.new()
    grid = []
    for i, p in enumerate(stations):
        a = stations[max(0, i - 1)]
        b = stations[min(N, i + 1)]
        t = (b - a).normalized()
        n = Vector((0, -t.z, t.y))  # outward normal in the YZ plane (points up/back)
        if n.z < 0 and p.z > 0.68:
            n = -n
        u = i / N
        hang = max(0.0, min(1.0, (0.70 - p.z) / 0.45))  # 0 on top, 1 at the hem
        hang = hang * hang * (3 - 2 * hang)
        row = []
        for k in range(M + 1):
            v = k / M - 0.5
            x = cx + v * (W + 0.05 * hang)
            amp = 0.006 + 0.03 * hang
            fold = (math.sin(v * TAU * 2.3 + phases[0] + u * 2.0) * 0.6
                    + math.sin(v * TAU * 4.1 + phases[1]) * 0.25
                    + math.sin(v * TAU * 1.2 + phases[2]) * 0.3)
            edge = abs(v) * 2
            sag = -0.03 * hang * edge ** 3  # hem corners drop a little
            off = n * (amp * fold) + Vector((0, 0, sag))
            # on the top, let the outer edges curl down slightly
            off += Vector((0, 0, -0.012 * (1 - hang) * edge ** 4))
            row.append(bm.verts.new(Vector((x, p.y, p.z)) + off))
        grid.append(row)
    for i in range(N):
        for k in range(M):
            bm.faces.new((grid[i][k], grid[i][k + 1], grid[i + 1][k + 1], grid[i + 1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    obj = _mesh_from_bm("couch_throw", bm, material)
    sol = obj.modifiers.new("solidify", "SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = 1.0
    return obj


# =========================================================================== 2. stairs

def build_stairs(P):
    stone = lib.mat("stair_stone", (0.024, 0.024, 0.026), rough=0.22, coat=0.3)
    metal = P["dark_metal"]
    rise, run, width, n = 0.18, 0.28, 1.1, 10
    th, depth = 0.09, 0.30
    hw = width / 2
    slope = rise / run
    wall_y0, wall_y1 = hw, hw + 0.07
    embed = 0.035
    for i in range(n):
        top = (i + 1) * rise
        x0 = i * run
        # thick floating tread, embedded into the wall stringer
        rbox(f"stairs_tread_{i + 1:02d}", (depth, width + embed, th), (x0 + 0.004 + depth / 2, embed / 2, top - th / 2),
             stone, r=0.009, k=2)
        # thin dark-metal nosing reveal on the front edge (catches light)
        rbox(f"stairs_nosing_{i + 1:02d}", (0.012, width - 0.004, th - 0.03), (x0 + 0.006, 0, top - th / 2 - 0.006),
             P["gunmetal"], r=0.004, k=1)
        # warm LED tucked under the front edge
        rbox(f"stairs_led_{i + 1:02d}", (0.016, width - 0.08, 0.01), (x0 + 0.034, -0.01, top - th - 0.002),
             P["led_warm"], r=0.003, k=1)

    # wall stringer: sloped steel band the treads cantilever from
    up = 0.06
    down = th + 0.16
    x_end = (n - 1) * run + depth
    top_end = n * rise + 0.06
    x_flat = (top_end - up - rise) / slope
    x_floor = down / slope - (rise - 0.0) / slope * 0.0
    pts = [(0.0 - 0.02, 0.0), (x_floor, 0.0), (x_end, x_end * slope - down + 0.0), (x_end, top_end),
           (x_flat, top_end), (0.0 - 0.02, rise + up - 0.02 * slope)]
    st = prism_y("stairs_stringer", pts, wall_y0, wall_y1, metal)
    bevel_mod(st, 0.006, 2)
    # shadow-gap cap along the stringer top
    cap_pts = [(-0.02, rise + up), (x_flat, top_end), (x_end, top_end), (x_end, top_end + 0.012),
               (x_flat - 0.01, top_end + 0.012), (-0.02, rise + up + 0.012)]
    prism_y("stairs_stringer_cap", cap_pts, wall_y0 - 0.006, wall_y1, P["gunmetal"])

    # slim handrail on the open (-Y) side: side-mounted posts + continuous rail
    ry = -hw - 0.04
    h_rail = 0.9

    def rail_z(x):
        return min(rise + h_rail + x * slope, n * rise + h_rail)

    for i in (0, 3, 6, 9):
        x = i * run + depth / 2
        tb = (i + 1) * rise - th
        z0 = tb - 0.05
        z1 = rail_z(x)
        cyl(f"stairs_post_{i + 1:02d}", 0.014, z1 - z0, (x, ry, (z0 + z1) / 2), metal, verts=12, chamfer=0.004)
        # stand-offs into the tread end face
        for dz in (0.022, th - 0.022):
            cyl(f"stairs_standoff_{i + 1:02d}_{int(dz * 1000)}", 0.008, 0.05, (x, ry + 0.024, tb + dz), P["gunmetal"],
                verts=10, rot=(rad(90), 0, 0))
    x_top = (n * rise - rise) / slope
    path = fillet_path([(-0.14, ry, rise + h_rail), (0.0, ry, rise + h_rail), (x_top, ry, n * rise + h_rail),
                        (x_end + 0.12, ry, n * rise + h_rail)], 0.14, 8)
    tube("stairs_handrail", path, 0.02, metal, sides=14)


# =========================================================================== 3. pillar

def _rounded_square(h, rc, seg=3):
    """Square outline (half-size h) with rounded corners (radius rc), CCW from the -Y face."""
    pts = []
    centers = [(h - rc, -h + rc, -90), (h - rc, h - rc, 0), (-h + rc, h - rc, 90), (-h + rc, -h + rc, 180)]
    for cx, cy, a0 in centers:
        for k in range(seg + 1):
            a = rad(a0 + 90 * k / seg)
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    return pts


def _fluted_square(h, c, grooves_by_face):
    """Chamfered square outline with rectangular flutes. grooves_by_face[i] = [(offset, width, depth)] for faces
    -Y, +X, +Y, -X (CCW)."""
    corners = [((-h + c, -h), (h - c, -h), (0, -1)), ((h, -h + c), (h, h - c), (1, 0)),
               ((h - c, h), (-h + c, h), (0, 1)), ((-h, h - c), (-h, -h + c), (-1, 0))]
    pts = []
    e = 0.004
    for (a, b, nn), grooves in zip(corners, grooves_by_face):
        A, B, N = Vector(a), Vector(b), Vector(nn)
        T = (B - A).normalized()
        L = (B - A).length
        pts.append(A)
        for sc, w, d in sorted(grooves):
            s = L / 2 + sc
            pts += [A + T * (s - w / 2 - e), A + T * (s - w / 2) - N * e, A + T * (s - w / 2) - N * d,
                    A + T * (s + w / 2) - N * d, A + T * (s + w / 2) - N * e, A + T * (s + w / 2 + e)]
        pts.append(B)
    return [(p.x, p.y) for p in pts]


def build_pillar(P):
    H = 6.7
    metal = P["dark_metal"]
    trim = P["gunmetal"]
    h = 0.24
    flutes = [(-0.105, 0.026, 0.012), (0.105, 0.026, 0.012)]
    faces = [flutes + [(0.0, 0.036, 0.024)], flutes + [(0.0, 0.026, 0.012)],
             flutes + [(0.0, 0.026, 0.012)], flutes + [(0.0, 0.026, 0.012)]]
    shaft = _fluted_square(h, 0.035, faces)
    prism("pillar_shaft", shaft, 0.2, H - 0.2, metal, caps=(False, False), smooth=20)

    def sq(half):
        return _rounded_square(half, max(0.012, half * 0.09), 3)

    base = [(0.36, 0.0), (0.36, 0.085), (0.352, 0.1), (0.33, 0.1), (0.33, 0.112), (0.322, 0.12),
            (0.31, 0.12), (0.318, 0.13), (0.322, 0.142), (0.318, 0.154), (0.31, 0.164), (0.29, 0.164),
            (0.29, 0.19), (0.27, 0.19), (0.262, 0.205), (0.252, 0.225), (0.245, 0.25), (0.245, 0.26), (0.0, 0.26)]
    loft("pillar_base", sq, base, trim, smooth=30)
    cap = [(0.0, H - 0.27), (0.245, H - 0.27), (0.245, H - 0.26), (0.258, H - 0.245), (0.258, H - 0.215),
           (0.245, H - 0.2), (0.25, H - 0.175), (0.265, H - 0.145), (0.29, H - 0.12), (0.32, H - 0.1),
           (0.34, H - 0.092), (0.35, H - 0.085), (0.35, H - 0.07), (0.33, H - 0.07), (0.33, H - 0.055),
           (0.37, H - 0.055), (0.375, H - 0.05), (0.375, H - 0.006), (0.37, H), (0.0, H)]
    loft("pillar_capital", sq, cap, trim, smooth=30)
    # mid-height metal band rings (rhythm along the long shaft)
    for k, zb in enumerate((2.45,)):
        band = [(0.0, zb - 0.05), (0.252, zb - 0.05), (0.258, zb - 0.044), (0.258, zb - 0.012), (0.25, zb - 0.006),
                (0.25, zb + 0.006), (0.258, zb + 0.012), (0.258, zb + 0.044), (0.252, zb + 0.05), (0.0, zb + 0.05)]
        loft(f"pillar_band_{k}", sq, band, trim, smooth=30)
    # warm LED strip inset in the -Y centre channel (split around the band)
    for k, (z0, z1) in enumerate(((0.36, 2.45 - 0.07), (2.45 + 0.07, H - 0.36))):
        rbox(f"pillar_led_{k}", (0.016, 0.008, z1 - z0), (0, -h + 0.024 - 0.006, (z0 + z1) / 2), P["led_warm"],
             r=0.003, k=1)


# =========================================================================== 4. ring

def build_ring(P):
    metal = P["dark_metal"]
    e = 0.01
    prof = [(0.85, 0.0), (1.9, 0.0), (1.9, -0.45 + e), (1.9 - e, -0.45),
            # outer lip underside with a fine groove
            (1.755, -0.45), (1.75, -0.443), (1.735, -0.443), (1.73, -0.45),
            (1.60 + e, -0.45), (1.60, -0.45 + e),
            (1.60, -0.335), (1.34 + e, -0.335), (1.34, -0.335 + e),
            # step 2 underside with the LED channel
            (1.34, -0.235), (1.305, -0.235), (1.30, -0.23), (1.30, -0.215), (1.22, -0.215), (1.22, -0.23),
            (1.215, -0.235), (1.08 + e, -0.235), (1.08, -0.235 + e),
            # step 3 underside with the faint ring channel
            (1.08, -0.15), (0.94, -0.15), (0.94, -0.14), (0.915, -0.14), (0.915, -0.15),
            (0.85 + e, -0.15), (0.85, -0.15 + e), (0.85, 0.0)]
    lathe("ring_body", prof, 96, metal, smooth=30)
    led = [(1.297, -0.218), (1.223, -0.218), (1.223, -0.226), (1.297, -0.226), (1.297, -0.218)]
    for side, ac in (("right", 0.0), ("left", math.pi)):
        lathe(f"ring_led_{side}", led, 36, P["led_white"], a0=ac - rad(55), a1=ac + rad(55), cap_ends=True)
    faint = lib.mat("led_white_faint", (0.9, 0.88, 0.85), emission=(1.0, 0.95, 0.88), strength=1.2)
    glow = [(0.937, -0.142), (0.918, -0.142), (0.918, -0.146), (0.937, -0.146), (0.937, -0.142)]
    lathe("ring_inner_glow", glow, 96, faint)


# =========================================================================== 5. console

def build_console(P):
    lac = lib.mat("lacquer_black", (0.01, 0.01, 0.012), rough=0.16, coat=1.0)
    slat_m = P["wood_dark"]
    W, D, Hc = 1.6, 0.5, 0.55
    plinth = 0.07
    lib.box("console_plinth", (W - 0.1, D - 0.1, plinth), (0, 0.02, plinth / 2), P["matte_black"])
    t = 0.03
    rbox("console_top", (W, D, t), (0, 0, Hc - t / 2), lac, r=0.008, k=2)
    rbox("console_bottom", (W, D, t), (0, 0, plinth + t / 2), lac, r=0.006, k=1)
    ih = Hc - plinth - 2 * t
    zc = plinth + t + ih / 2
    for sx in (-1, 1):
        rbox(f"console_side_{'l' if sx < 0 else 'r'}", (t, D, ih + 0.002), (sx * (W / 2 - t / 2), 0, zc), lac, r=0.006, k=1)
        rbox(f"console_divider_{'l' if sx < 0 else 'r'}", (0.022, D - 0.03, ih), (sx * 0.27, 0.01, zc), lac, r=0.004, k=1)
    lib.box("console_back", (W - 0.04, 0.015, ih), (0, D / 2 - 0.02, zc), P["matte_black"])
    rbox("console_shelf", (0.52, D - 0.06, 0.018), (0, 0.02, plinth + t + 0.17), lac, r=0.004, k=1)

    # slatted (fluted) doors
    door_w = W / 2 - t - 0.27 - 0.011 - 0.006
    slat = [(-0.011, 0.0), (0.011, 0.0), (0.014, -0.004), (0.014, -0.014), (0.011, -0.018), (-0.011, -0.018),
            (-0.014, -0.014), (-0.014, -0.004)]
    for sx in (-1, 1):
        cx = sx * (0.27 + 0.011 + door_w / 2 + 0.003)
        side = "l" if sx < 0 else "r"
        y_door = -D / 2 + 0.03
        lib.box(f"console_door_{side}", (door_w, 0.018, ih - 0.006), (cx, y_door + 0.009, zc), lac)
        nsl = 15
        pitch = door_w / nsl
        for k in range(nsl):
            x = cx - door_w / 2 + pitch * (k + 0.5)
            pts = [(x + px * (pitch / 0.034), y + y_door) for px, y in slat]
            prism(f"console_slat_{side}_{k:02d}", pts, zc - ih / 2 + 0.006, zc + ih / 2 - 0.006, slat_m, smooth=20)
        # slim brass pull
        rbox(f"console_pull_{side}", (0.008, 0.012, 0.12), (cx - sx * (door_w / 2 - 0.03), y_door - 0.024, zc + 0.08),
             P["brass"], r=0.003, k=1)

    # amplifier on the lower bay
    az = plinth + t + 0.006
    rbox("console_amp_body", (0.46, 0.36, 0.12), (0, 0.03, az + 0.06), P["gunmetal"], r=0.006, k=1)
    rbox("console_amp_face", (0.47, 0.012, 0.125), (0, -0.152, az + 0.0625), P["brushed_steel"], r=0.004, k=1)
    for kx, rr in ((-0.16, 0.026), (0.16, 0.034)):
        cyl(f"console_amp_knob_{'l' if kx < 0 else 'r'}", rr, 0.026, (kx, -0.168, az + 0.062), P["black_plastic"],
            verts=24, rot=(rad(90), 0, 0), chamfer=0.004)
    rbox("console_amp_display", (0.15, 0.006, 0.03), (0, -0.159, az + 0.072), P["black_plastic"], r=0.002, k=1)
    rbox("console_amp_meter", (0.11, 0.004, 0.005), (0, -0.162, az + 0.074), P["led_white"], r=0.002, k=1)
    cyl("console_amp_led", 0.004, 0.004, (-0.205, -0.16, az + 0.03), P["led_red"], verts=10, rot=(rad(90), 0, 0))
    for k in range(5):
        lib.box(f"console_amp_vent_{k}", (0.3, 0.008, 0.003), (0, 0.03 - 0.12 + k * 0.06, az + 0.1215), P["black_plastic"])

    # horizontal console on the shelf
    sz = plinth + t + 0.17 + 0.009
    rbox("console_box_body", (0.38, 0.3, 0.075), (0, 0.04, sz + 0.0375), P["black_plastic"], r=0.012, k=2)
    cyl("console_box_vent", 0.11, 0.006, (0.04, 0.06, sz + 0.075), P["matte_black"], verts=32, chamfer=0.002)
    rbox("console_box_slot", (0.16, 0.004, 0.006), (-0.06, -0.111, sz + 0.03), P["matte_black"], r=0.001, k=1)
    cyl("console_box_led", 0.005, 0.004, (0.15, -0.111, sz + 0.05), P["led_white"], verts=12, rot=(rad(90), 0, 0))

    # tower console standing on top
    tz = Hc
    rbox("console_tower_core", (0.1, 0.29, 0.33), (0.48, 0.02, tz + 0.165), P["matte_black"], r=0.012, k=2)
    for sx in (-1, 1):
        rbox(f"console_tower_panel_{'l' if sx < 0 else 'r'}", (0.012, 0.3, 0.34), (0.48 + sx * 0.056, 0.02, tz + 0.172),
             P["black_plastic"], r=0.006, k=2, cuts=(0, 2, 3), bulge=(0.008, 0, 0))
    rbox("console_tower_light", (0.004, 0.004, 0.2), (0.48, -0.126, tz + 0.2), P["led_white"], r=0.0015, k=1)
    cyl("console_tower_led", 0.004, 0.004, (0.48, -0.127, tz + 0.06), P["led_green"], verts=12, rot=(rad(90), 0, 0))
    rbox("console_tower_foot", (0.13, 0.2, 0.012), (0.48, 0.02, tz + 0.006), P["black_plastic"], r=0.004, k=1)

    # small console + controller on the left of the top
    rbox("console_mini_body", (0.26, 0.2, 0.05), (-0.42, 0.04, tz + 0.025), P["black_plastic"], r=0.014, k=2)
    rbox("console_mini_stripe", (0.24, 0.004, 0.003), (-0.42, -0.06, tz + 0.03), P["gunmetal"], r=0.001, k=1)
    cyl("console_mini_led", 0.004, 0.004, (-0.31, -0.061, tz + 0.025), P["led_green"], verts=12, rot=(rad(90), 0, 0))
    cyl("console_mini_led2", 0.003, 0.004, (-0.53, -0.061, tz + 0.025), P["led_red"], verts=10, rot=(rad(90), 0, 0))
    pad = rbox("console_pad", (0.15, 0.1, 0.03), (-0.1, -0.08, tz + 0.018), P["black_plastic"], r=0.014, k=2, cuts=(2, 2, 0),
               bulge=(0, 0, 0.004), deform=_pad_shape, rot=(0, 0, rad(-12)))
    cyl("console_pad_led", 0.006, 0.003, (-0.1, -0.08 + 0.005, tz + 0.034), P["led_white"], verts=12,
        rot=(0, 0, 0))


def _pad_shape(p, h, n):
    """Controller-ish outline: grips pulled back and down at both ends."""
    u = p.x / h.x
    q = Vector(p)
    q.y += 0.02 * u * u
    q.z -= 0.004 * u * u
    return q


# =========================================================================== 6. speaker

def _driver(name, r, loc, P, kind="woofer"):
    rot = (rad(90), 0, 0)  # lathe axis (+Z) -> -Y (toward the viewer)
    if kind == "woofer":
        bezel = [(r * 1.08, 0.0), (r * 1.07, 0.006), (r * 1.0, 0.009), (r * 0.94, 0.006), (r * 0.93, 0.0)]
        surround = [(r * 0.93, 0.0), (r * 0.89, 0.006), (r * 0.82, 0.008), (r * 0.77, 0.0),
                    (r * 0.55, -0.014), (r * 0.36, -0.024)]
        cap = [(r * 0.36, -0.024), (r * 0.33, -0.015), (r * 0.2, -0.008), (0.0, -0.005)]
        seg = 36 if r > 0.08 else 28
        lathe(f"{name}_bezel", bezel, seg, P["gunmetal"], loc=loc, rot=rot, smooth=40)
        lathe(f"{name}_cone", surround, seg, P["black_plastic"], loc=loc, rot=rot, smooth=50)
        lathe(f"{name}_cap", cap, seg, P["dark_metal"], loc=loc, rot=rot, smooth=60)
    else:
        guide = [(r * 1.0, 0.0), (r * 1.0, 0.004), (r * 0.96, 0.007), (r * 0.9, 0.006), (r * 0.65, -0.004),
                 (r * 0.5, -0.008), (r * 0.46, -0.008)]
        dome = [(r * 0.46, -0.008), (r * 0.44, -0.004), (r * 0.36, 0.002), (r * 0.2, 0.006), (0.0, 0.007)]
        lathe(f"{name}_guide", guide, 24, P["gunmetal"], loc=loc, rot=rot, smooth=40)
        lathe(f"{name}_dome", dome, 24, P["brushed_steel"], loc=loc, rot=rot, smooth=60)


def build_speaker(P):
    W, D, H = 0.32, 0.38, 1.25
    cab = lib.mat("lacquer_black", (0.01, 0.01, 0.012), rough=0.16, coat=1.0)
    # spikes + plinth
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe(f"speaker_spike_{sx}_{sy}", [(0.0, 0.0), (0.012, 0.018), (0.012, 0.026), (0.0, 0.026)], 12,
                  P["brushed_steel"], loc=(sx * 0.15, sy * 0.17, 0.0))
    rbox("speaker_plinth", (W + 0.04, D + 0.04, 0.03), (0, 0, 0.026 + 0.015), P["gunmetal"], r=0.008, k=2)
    z0 = 0.056 + 0.012
    ch = H - z0
    rbox("speaker_cabinet", (W, D, ch), (0, 0.0, z0 + ch / 2), cab, r=0.045, k=2, cuts=(0, 0, 0))
    # inset front baffle
    bz = z0 + ch / 2
    rbox("speaker_baffle", (W - 0.03, 0.02, ch - 0.03), (0, -D / 2 - 0.004, bz), P["black_plastic"], r=0.008, k=2)
    yf = -D / 2 - 0.014
    _driver("speaker_tweeter", 0.036, (0, yf, 1.075), P, "tweeter")
    _driver("speaker_mid", 0.07, (0, yf, 0.9), P)
    _driver("speaker_woofer_a", 0.105, (0, yf, 0.66), P)
    _driver("speaker_woofer_b", 0.105, (0, yf, 0.38), P)
    # light strips down both edges of the baffle, clear of the woofer bezels; material `led_mood`
    # is recolored live by the app to the lighting mood
    mood = lib.mat("led_mood", (1.0, 0.72, 0.45), emission=(1.0, 0.68, 0.4), strength=6.0)
    for sx in (-1, 1):
        rbox(f"speaker_light_{sx}", (0.008, 0.006, 1.1), (sx * 0.137, -D / 2 - 0.016, 0.66), mood, r=0.003, k=1)
    # port slot + logo dot
    rbox("speaker_port", (0.18, 0.01, 0.026), (0, yf - 0.001, 0.17), P["matte_black"], r=0.008, k=2)
    cyl("speaker_logo", 0.006, 0.004, (0, yf - 0.002, 0.12), P["led_white"], verts=16, rot=(rad(90), 0, 0))


# =========================================================================== 7. lamp

def build_lamp(P):
    stone = lib.mat("lamp_marble", (0.03, 0.03, 0.032), rough=0.18, coat=0.5)
    base = [(0.0, 0.0), (0.165, 0.0), (0.175, 0.008), (0.175, 0.05), (0.165, 0.06), (0.03, 0.06), (0.0, 0.06)]
    lathe("lamp_base", base, 48, stone, smooth=35)
    lathe("lamp_collar", [(0.0, 0.06), (0.03, 0.06), (0.03, 0.075), (0.018, 0.09), (0.0, 0.09)], 24, P["brass"])
    reach = 0.95
    ctrl = [(0, 0, 0.08), (0, 0, 0.6), (0.03, 0, 1.15), (0.2, 0, 1.55), (0.5, 0, 1.74), (0.78, 0, 1.68),
            (reach, 0, 1.5)]
    path = catmull(ctrl, 8)
    tube("lamp_arc", path, lambda t: 0.013 - 0.004 * t, P["brass"], sides=10)
    tip = Vector(path[-1])
    # socket + globe hanging below the arc tip
    gz = tip.z - 0.2
    cyl("lamp_socket", 0.028, 0.06, (reach, 0, tip.z - 0.04), P["dark_metal"], verts=20, chamfer=0.006)
    lathe("lamp_gallery", [(0.0, tip.z - 0.07), (0.05, tip.z - 0.07), (0.055, tip.z - 0.078), (0.04, tip.z - 0.09),
                           (0.0, tip.z - 0.09)], 28, P["brass"], loc=(reach, 0, 0))
    lib.sphere("lamp_globe", 0.15, (reach, 0, gz - 0.02), P["led_warm"], segments=32, rings=18)
    lathe("lamp_finial", [(0.0, gz - 0.172), (0.012, gz - 0.172), (0.016, gz - 0.185), (0.0, gz - 0.2)], 16, P["brass"],
          loc=(reach, 0, 0))


# =========================================================================== 8. plant

def _leaf(name, base, direction, length, width, material, rnd, twist=0.0, droop=0.25, fold=0.18, tears=4,
          nl=22, nw=8):
    D = Vector(direction).normalized()
    side = D.cross(Vector((0, 1, 0)))
    if side.length < 1e-3:
        side = Vector((1, 0, 0))
    side.normalize()
    side = Matrix.Rotation(twist, 3, D) @ side
    norm = side.cross(D).normalized()
    # spine: straight start bending toward gravity
    spine = []
    for i in range(nl + 1):
        t = i / nl
        p = Vector(base) + D * (length * t) + Vector((0, 0, -droop * length * t * t))
        spine.append(p)
    frames = _frames(spine)
    tear_l, tear_r = [], []
    for _ in range(tears):
        (tear_l if rnd.random() < 0.5 else tear_r).append(rnd.uniform(0.3, 0.85))
    bm = bmesh.new()
    rows = []
    for i, p in enumerate(spine):
        t = i / nl
        tang, _, _ = frames[i]
        lat = (side - tang * side.dot(tang)).normalized()
        nrm = lat.cross(tang).normalized()
        # oblong paddle: quick taper from the petiole, widest past the middle, rounded-acute tip
        w = width * (math.sin(math.pi * min(1.0, 0.03 + 0.97 * t ** 0.8)) ** 0.5) * (1.0 - 0.12 * t)
        if i == nl:
            w = 0.0
        row = []
        for k in range(nw + 1):
            s = (k / nw) * 2 - 1
            tears_here = tear_r if s > 0 else tear_l
            cut = 1.0
            for tt in tears_here:
                dt = abs(t - tt)
                if dt < 0.03:
                    cut = min(cut, 0.12 + 0.88 * (dt / 0.03) ** 1.5)
            ws = w * (cut if abs(s) > 0.3 else 1.0)
            off = lat * (s * ws * 0.5)
            off += nrm * (fold * abs(s) * ws * 0.5)  # V-fold along the midrib
            off += nrm * (-0.03 * s * s * ws)  # edges curl back a little
            off += nrm * (0.005 * math.sin(t * 11 + s * 2) * abs(s))  # gentle edge ripple
            row.append(bm.verts.new(p + off))
        rows.append(row)
    for i in range(nl):
        for k in range(nw):
            a, b, c, d = rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]
            try:
                bm.faces.new((a, b, c, d))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    for f in bm.faces:
        f.smooth = True
    obj = _mesh_from_bm(name, bm, material)
    return obj, spine


def build_plant(P):
    pot_m = lib.mat("pot_stone", (0.018, 0.018, 0.02), rough=0.55)
    soil = lib.mat("soil", (0.006, 0.005, 0.004), rough=1.0)
    leaf_m = lib.mat("leaf_dark", (0.007, 0.02, 0.01), rough=0.5)
    stem_m = lib.mat("stem_dark", (0.012, 0.022, 0.012), rough=0.6)
    pot = [(0.0, 0.0), (0.165, 0.0), (0.18, 0.012), (0.205, 0.12), (0.228, 0.3), (0.24, 0.42), (0.242, 0.46),
           (0.236, 0.478), (0.222, 0.482), (0.212, 0.474), (0.208, 0.45), (0.0, 0.45)]
    lathe("plant_pot", pot, 48, pot_m, smooth=30)
    lathe("plant_soil", [(0.0, 0.452), (0.209, 0.452), (0.21, 0.446)], 32, soil)
    rnd = random.Random(5)
    # Strelitzia fan: (angle from vertical toward +X, lean toward +Y, petiole length, leaf length, leaf width)
    leaves = [(-3, 4, 0.72, 0.62, 0.23), (11, -10, 0.66, 0.6, 0.22), (-15, -12, 0.63, 0.6, 0.22),
              (23, 12, 0.56, 0.58, 0.21), (-27, 14, 0.52, 0.56, 0.21), (35, -14, 0.45, 0.54, 0.2),
              (-39, -6, 0.4, 0.5, 0.19), (47, 6, 0.34, 0.46, 0.18), (4, 34, 0.5, 0.52, 0.2),
              (-8, -32, 0.48, 0.52, 0.2), (-52, 20, 0.28, 0.42, 0.16)]
    for idx, (ang, lean, slen, llen, lw) in enumerate(leaves):
        a = rad(ang + rnd.uniform(-3, 3))
        b = rad(lean)
        d = Vector((math.sin(a), math.sin(b), math.cos(a) * math.cos(b))).normalized()
        start = Vector((rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03), 0.45))
        # petiole: rises from the clump, gently curving outward
        p1 = start + Vector((d.x * 0.2, d.y * 0.2, 1.0)) * (slen * 0.3)
        p2 = start + d * slen
        mid = (p1 + p2) / 2 + Vector((d.x, d.y, 0)) * 0.015
        path = catmull([start, p1, mid, p2], 4)
        tube(f"plant_stem_{idx:02d}", path, lambda t: 0.006 + 0.014 * (1 - t) ** 3, stem_m, sides=6, caps=False)
        out = Vector((d.x, d.y, 0))
        ldir = (d + out * 0.35).normalized()
        _, spine = _leaf(f"plant_leaf_{idx:02d}", p2, ldir, llen, lw, leaf_m, rnd,
                         twist=rad(rnd.uniform(-30, 30)), droop=0.1 + abs(ang) / 260.0, fold=0.2,
                         tears=rnd.choice((0, 1, 1, 2, 3)))
        tube(f"plant_rib_{idx:02d}", spine[: len(spine) - 3], lambda t: 0.0055 - 0.004 * t, stem_m, sides=5, caps=False)
    # young rolled leaves (spikes) rising from the clump
    for idx, (dx, dy, h) in enumerate(((0.015, 0.01, 1.12), (-0.02, -0.015, 0.86))):
        st = Vector((dx, dy, 0.45))
        path = catmull([st, st + Vector((0, 0, (h - 0.45) * 0.5)), st + Vector((dx * 3, dy * 2, h - 0.45))], 6)
        tube(f"plant_spike_{idx}", path, lambda t: 0.015 * (1 - t) ** 0.6 + 0.0015, leaf_m, sides=7, caps=True)


# =========================================================================== registry

ASSETS = {
    "couch": dict(build=build_couch, target=(0, 0, 0.45), distance=4.6,
                  extra_shots=[("front", (2.8, 2.6, 1.9), (0, 0, 0.35)), ("back", (1.6, -2.6, 1.1), (0.2, -0.8, 0.45))]),
    "stairs": dict(build=build_stairs, target=(1.4, 0, 0.9), distance=4.8,
                   merge=[("stairs_treads", ("stairs_tread_",)), ("stairs_nosings", ("stairs_nosing_",)),
                          ("stairs_leds", ("stairs_led_",)), ("stairs_posts", ("stairs_post_", "stairs_standoff_"))],
                   extra_shots=[("close", (0.4, -2.2, 0.6), (1.2, 0.0, 0.9))]),
    "pillar": dict(build=build_pillar, target=(0, 0, 3.35), distance=8.0, res=(480, 720),
                   extra_shots=[("base", (-0.9, -1.6, 0.6), (0, 0, 0.35)), ("top", (-0.9, -1.6, 5.7), (0, 0, 6.4))]),
    "ring": dict(build=build_ring, target=(0, 0, 6.3), distance=7.0, preview_offset=(0, 0, 6.7),
                 extra_shots=[("below", (0.0, -1.2, 1.5), (0, 0, 6.5)), ("mid", (0, -4.0, 3.2), (0, 0, 6.4))]),
    "console": dict(build=build_console, target=(0, 0, 0.4), distance=3.0,
                    merge=[("console_slats_l", ("console_slat_l_",)), ("console_slats_r", ("console_slat_r_",)),
                           ("console_amp_vents", ("console_amp_vent_",))],
                    extra_shots=[("close", (-0.7, -1.4, 0.75), (0, 0, 0.4))]),
    "speaker": dict(build=build_speaker, target=(0, 0, 0.62), distance=2.6,
                    merge=[("speaker_spikes", ("speaker_spike_",))],
                    extra_shots=[("close", (-0.5, -1.2, 0.9), (0, 0, 0.7))]),
    "lamp": dict(build=build_lamp, target=(0.45, 0, 0.9), distance=3.6),
    "plant": dict(build=build_plant, target=(0, 0, 0.9), distance=3.4,
                  merge=[("plant_leaves", ("plant_leaf_",)), ("plant_stems", ("plant_stem_", "plant_rib_")),
                         ("plant_spikes", ("plant_spike_",))],
                  extra_shots=[("close", (-0.6, -1.4, 1.2), (0, 0, 1.1))]),
}


def run(name, do_preview, do_export, inspect=False):
    lib.reset()
    P = lib.palette()
    spec = ASSETS[name]
    spec["build"](P)
    root = finalize(name, spec.get("merge", ()))
    stats(name)
    if do_preview:
        offset = spec.get("preview_offset")
        if offset:
            root.location = offset
            bpy.context.view_layer.update()
        lib.preview(name, views=spec.get("views", ("room", "three_quarter")), target=spec["target"],
                    distance=spec["distance"], height=spec.get("height"), res=spec.get("res", (720, 480)))
        for view, loc, tgt in spec.get("extra_shots", []):
            shot(name, view, loc, tgt, res=spec.get("res", (720, 480)))
        if inspect:
            # geometry check only: a fill light from the viewer's side
            ld = bpy.data.lights.new("inspect_fill", "SUN")
            ld.energy = 3.0
            lo = bpy.data.objects.new("inspect_fill", ld)
            lo.rotation_euler = (rad(60), 0, rad(-25))
            lo["preview_only"] = True
            lib.link(lo)
            lib.preview(name + "-inspect", views=spec.get("views", ("room", "three_quarter")), target=spec["target"],
                        distance=spec["distance"], height=spec.get("height"), res=spec.get("res", (720, 480)))
            for view, loc, tgt in spec.get("extra_shots", []):
                shot(name + "-inspect", view, loc, tgt, res=spec.get("res", (720, 480)))
            bpy.data.objects.remove(lo)
        if offset:
            root.location = (0, 0, 0)
            bpy.context.view_layer.update()
    if do_export:
        lib.export(name)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    flags = {a for a in argv if a.startswith("--")}
    names = [a for a in argv if not a.startswith("--")] or list(ASSETS)
    for n in names:
        run(n, "--preview" in flags or "--inspect" in flags, "--no-export" not in flags, "--inspect" in flags)


if __name__ == "__main__":
    main()
