"""
Shared helpers for Spawnpoint's Blender asset scripts.

Run any build script headless from the repo root:
    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_gamer.py

Conventions (see blender/README.md):
  * Units are metres. Blender is Z-up; the glTF exporter converts to Y-up.
  * The screen wall is in the +Y direction. The room camera sits at -Y, very
    low (~0.45 m above the floor), looking at the wall. Model the side of
    each asset that faces -Y as "the side the viewer sees".
  * Each asset's origin is its floor contact point (z = 0) unless noted.
  * Materials are Principled BSDF only (exports cleanly to glTF PBR).
    Emissive parts use Emission Color + Emission Strength.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_MODELS = os.path.join(ROOT, "public", "models")
OUT_RENDERS = os.path.join(ROOT, ".render", "blender")


# --------------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def collection(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    return col


def link(obj, col=None):
    (col or bpy.context.scene.collection).objects.link(obj)
    return obj


def parent(child, par):
    child.parent = par
    return child


def empty(name, loc=(0, 0, 0), col=None):
    obj = bpy.data.objects.new(name, None)
    obj.location = loc
    return link(obj, col)


# --------------------------------------------------------------------- materials

def mat(name, color=(0.02, 0.02, 0.025), rough=0.5, metal=0.0, emission=None, strength=0.0,
        alpha=1.0, coat=0.0, sheen=0.0):
    """Principled material. Colors are linear RGB 0..1."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
    if emission is not None:
        b.inputs["Emission Color"].default_value = (*emission, 1.0)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


def palette():
    """The house palette. Everything in the room is near-black; light comes from screens and LEDs."""
    return {
        "black_plastic": mat("black_plastic", (0.012, 0.012, 0.014), rough=0.42),
        "matte_black": mat("matte_black", (0.008, 0.008, 0.009), rough=0.8),
        "dark_metal": mat("dark_metal", (0.05, 0.05, 0.055), rough=0.32, metal=1.0),
        "gunmetal": mat("gunmetal", (0.09, 0.09, 0.1), rough=0.28, metal=1.0),
        "brushed_steel": mat("brushed_steel", (0.35, 0.35, 0.37), rough=0.35, metal=1.0),
        "brass": mat("brass", (0.42, 0.3, 0.14), rough=0.3, metal=1.0),
        "leather": mat("leather", (0.016, 0.015, 0.016), rough=0.38, coat=0.25),
        "fabric": mat("fabric", (0.02, 0.02, 0.024), rough=0.92, sheen=0.4),
        "fabric_warm": mat("fabric_warm", (0.035, 0.028, 0.024), rough=0.95, sheen=0.4),
        "hoodie": mat("hoodie", (0.018, 0.019, 0.024), rough=0.9, sheen=0.5),
        "skin": mat("skin", (0.12, 0.075, 0.055), rough=0.55),
        "hair": mat("hair", (0.012, 0.01, 0.009), rough=0.6),
        "wood_dark": mat("wood_dark", (0.03, 0.018, 0.012), rough=0.45),
        "stone_dark": mat("stone_dark", (0.03, 0.03, 0.032), rough=0.3),
        "glass": mat("glass", (0.02, 0.02, 0.025), rough=0.05, alpha=0.25),
        "led_warm": mat("led_warm", (1.0, 0.72, 0.45), emission=(1.0, 0.68, 0.4), strength=6.0),
        "led_white": mat("led_white", (1.0, 0.97, 0.92), emission=(1.0, 0.96, 0.9), strength=8.0),
        "led_cool": mat("led_cool", (0.5, 0.7, 1.0), emission=(0.45, 0.65, 1.0), strength=5.0),
        "led_rgb": mat("led_rgb", (0.7, 0.3, 1.0), emission=(0.65, 0.3, 1.0), strength=6.0),
        "led_green": mat("led_green", (0.3, 1.0, 0.6), emission=(0.3, 1.0, 0.55), strength=5.0),
        "led_red": mat("led_red", (1.0, 0.25, 0.3), emission=(1.0, 0.2, 0.25), strength=5.0),
    }


def assign(obj, material):
    if obj.data and hasattr(obj.data, "materials"):
        obj.data.materials.clear()
        obj.data.materials.append(material)
    return obj


# --------------------------------------------------------------------- geometry

def mesh_obj(name, verts, faces, material=None, col=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    obj = bpy.data.objects.new(name, me)
    link(obj, col)
    if material:
        assign(obj, material)
    return obj


def box(name, size, loc=(0, 0, 0), material=None, bevel=0.0, segments=2, rot=(0, 0, 0), col=None):
    """Axis-aligned box centred at loc. size = (x, y, z) in metres."""
    sx, sy, sz = (s / 2 for s in size)
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
         (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = mesh_obj(name, v, f, material, col)
    obj.location = loc
    obj.rotation_euler = rot
    if bevel > 0:
        m = obj.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = segments
        m.limit_method = "ANGLE"
    return obj


def cylinder(name, radius, depth, loc=(0, 0, 0), material=None, verts=24, rot=(0, 0, 0), bevel=0.0, col=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    _move_to(obj, col)
    if material:
        assign(obj, material)
    if bevel > 0:
        m = obj.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = 2
        m.limit_method = "ANGLE"
    shade_smooth(obj)
    return obj


def sphere(name, radius, loc=(0, 0, 0), material=None, segments=24, rings=16, scale=(1, 1, 1), col=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    _move_to(obj, col)
    if material:
        assign(obj, material)
    shade_smooth(obj)
    return obj


def torus(name, major, minor, loc=(0, 0, 0), material=None, rot=(0, 0, 0), major_seg=48, minor_seg=12, col=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=major_seg,
                                     minor_segments=minor_seg, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    _move_to(obj, col)
    if material:
        assign(obj, material)
    shade_smooth(obj)
    return obj


def skin(name, points, edges, radii, material=None, subdiv=2, col=None):
    """Organic tube shapes (limbs, bodies, cables) from a vertex graph via the Skin modifier.
    points: list of (x,y,z); edges: list of (i,j); radii: per-point radius (float or (rx, ry))."""
    me = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, me)
    link(obj, col)
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in points]
    for a, b in edges:
        bm.edges.new((vs[a], vs[b]))
    bm.to_mesh(me)
    bm.free()
    sk = obj.modifiers.new("skin", "SKIN")
    sk.use_smooth_shade = True
    for v, r in zip(me.skin_vertices[0].data, radii):
        v.radius = r if isinstance(r, (tuple, list)) else (r, r)
    me.skin_vertices[0].data[0].use_root = True
    if subdiv:
        s = obj.modifiers.new("subsurf", "SUBSURF")
        s.levels = subdiv
        s.render_levels = subdiv
    if material:
        assign(obj, material)
    return obj


def curve_tube(name, points, radius, material=None, resolution=12, bevel_res=4, col=None):
    """Smooth tube along a poly-bezier through points (cables, rails, handles)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = resolution
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, cu)
    link(obj, col)
    if material:
        cu.materials.append(material)
    return obj


def shade_smooth(obj, angle_deg=40):
    """Smooth shading with crisp edges sharper than angle_deg (exports as split normals)."""
    if obj.type != "MESH":
        return obj
    me = obj.data
    for p in me.polygons:
        p.use_smooth = True
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(angle_deg))
    return obj


def _move_to(obj, col):
    if col is None:
        return
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def triangle_count(objs=None):
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objs or bpy.context.scene.objects:
        if o.type not in {"MESH", "CURVE"}:
            continue
        ev = o.evaluated_get(deps)
        try:
            me = ev.to_mesh()
        except Exception:
            continue
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        ev.to_mesh_clear()
    return total


# --------------------------------------------------------------------- export & preview

def export(name, objects=None):
    """Export the scene (or the given objects) to public/models/<name>.glb."""
    os.makedirs(OUT_MODELS, exist_ok=True)
    path = os.path.join(OUT_MODELS, f"{name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    use_sel = objects is not None
    if use_sel:
        for o in objects:
            o.select_set(True)
            for ch in o.children_recursive:
                ch.select_set(True)
    hidden = [o for o in bpy.context.scene.objects if o.get("preview_only")]
    for o in hidden:
        o.select_set(False)
    kwargs = dict(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        use_selection=use_sel or bool(hidden),
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=True,
    )
    if hidden and not use_sel:
        for o in bpy.context.scene.objects:
            if not o.get("preview_only"):
                o.select_set(True)
    bpy.ops.export_scene.gltf(**kwargs)
    size = os.path.getsize(path)
    print(f"[export] {path}  {size / 1024:.0f} KB  {triangle_count()} tris")
    return path


def _screen_wall_texture():
    """A colorful mosaic image standing in for the wall of game screens."""
    img = bpy.data.images.get("screenwall") or bpy.data.images.new("screenwall", 64, 24)
    import random
    rnd = random.Random(7)
    cols = [(0.1, 0.4, 1.0), (1.0, 0.45, 0.1), (0.9, 0.15, 0.7), (0.1, 0.9, 0.9), (0.55, 0.2, 1.0),
            (0.2, 0.9, 0.3), (1.0, 0.8, 0.2)]
    px = []
    cells = {}
    for y in range(24):
        for x in range(64):
            key = (x // 6, y // 4)
            if key not in cells:
                cells[key] = cols[rnd.randrange(len(cols))]
            c = cells[key]
            gap = (x % 6 == 0) or (y % 4 == 0)
            k = 0.0 if gap else 1.0
            px += [c[0] * k, c[1] * k, c[2] * k, 1.0]
    img.pixels = px
    return img


def preview_rig(target_height=1.4, wall_distance=3.0, wall_width=12.0, wall_height=5.0, cam_distance=4.5, cam_height=0.45):
    """Room-like lighting: a big emissive 'screen wall' behind the asset (+Y), dark world, low camera at -Y."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("preview_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.004, 0.006, 1)
    scene.world = world

    img = _screen_wall_texture()
    wm = bpy.data.materials.new("preview_wall")
    wm.use_nodes = True
    nt = wm.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    em.inputs["Strength"].default_value = 3.0
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, wall_distance, 0.8 + wall_height / 2), rotation=(math.radians(90), 0, 0))
    wall = bpy.context.active_object
    wall.name = "preview_wall"
    wall.scale = (wall_width, wall_height, 1)
    wall.data.materials.append(wm)
    wall["preview_only"] = True

    fm = mat("preview_floor", (0.003, 0.003, 0.0035), rough=0.3)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "preview_floor"
    floor.data.materials.append(fm)
    floor["preview_only"] = True

    # Soft colored area light matching the wall so EEVEE gets strong rim light.
    ld = bpy.data.lights.new("preview_wall_light", "AREA")
    ld.shape = "RECTANGLE"
    ld.size = wall_width
    ld.size_y = wall_height
    ld.energy = 1100
    ld.color = (0.75, 0.65, 1.0)
    lo = bpy.data.objects.new("preview_wall_light", ld)
    lo.location = (0, wall_distance - 0.05, 0.8 + wall_height / 2)
    lo.rotation_euler = (math.radians(90), 0, math.radians(180))
    lo["preview_only"] = True
    link(lo)

    cam = bpy.data.cameras.new("preview_cam")
    cam.lens = 24
    co = bpy.data.objects.new("preview_cam", cam)
    co["preview_only"] = True
    link(co)
    scene.camera = co
    return co


def aim(camera_obj, target):
    d = Vector(target) - camera_obj.location
    camera_obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def preview(name, views=("room", "three_quarter"), target=(0, 0, 0.7), distance=4.5, height=None, res=(720, 480)):
    """Render previews to .render/blender/<name>-<view>.png.
    room: the in-room view (low camera at -Y looking toward the wall);
    three_quarter / side / front: shape checks."""
    os.makedirs(OUT_RENDERS, exist_ok=True)
    scene = bpy.context.scene
    co = scene.camera or preview_rig()
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.film_transparent = False
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        pass
    paths = []
    for v in views:
        if v == "room":
            co.location = (0, -distance, height if height is not None else 0.45)
        elif v == "three_quarter":
            co.location = (-distance * 0.7, -distance * 0.7, (height or 0.45) + 1.2)
        elif v == "side":
            co.location = (-distance, 0, (height or 0.45) + 0.6)
        elif v == "front":
            co.location = (0, distance, (height or 0.45) + 0.6)
        elif v == "top":
            co.location = (0, -0.01, distance * 1.5)
        aim(co, target)
        path = os.path.join(OUT_RENDERS, f"{name}-{v}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        paths.append(path)
        print(f"[preview] {path}")
    return paths


def main_guard():
    """Return True when executed by Blender (not imported for docs)."""
    return "bpy" in sys.modules
