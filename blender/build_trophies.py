"""
Spawnpoint trophies: the awards players earn by playing, displayed in the trophy cabinets.

    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_trophies.py

Outputs public/models/trophies.glb (one node "trophy_<shape>" per design, each with its
base centre at the origin, front facing -Y) and picker thumbnails
public/models/trophies/<shape>-<metal>.webp for every metal.

The award metal is material `trophy_metal`; the app recolors it per tier (bronze, silver,
gold, platinum), so one model serves every tier. Designs by game category (lib/room/trophies.ts):
cup (arcade), star (action), cube (puzzle), laurel (sports), wheel (racing), king (strategy),
joystick (retro) and obelisk (room milestones).

Each trophy stands on a black lacquer base with a metal plaque, fits a 0.17 m plinth and is
at most ~0.42 m tall (a cabinet level has ~0.67 m of clearance).
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
import build_collectibles as bc  # noqa: E402  (helpers only; its main() is guarded)

OUT_THUMBS = os.path.join(lib.OUT_MODELS, "trophies")
METALS = {
    "bronze": ((0.46, 0.16, 0.06), 0.38),
    "silver": ((0.62, 0.63, 0.66), 0.24),
    "gold": ((0.92, 0.64, 0.16), 0.2),
    "platinum": ((0.86, 0.9, 0.98), 0.3),
}
R = math.radians
V = Vector


def materials():
    M = bc.materials()
    M["metal"] = lib.mat("trophy_metal", METALS["gold"][0], rough=METALS["gold"][1], metal=1.0)
    M["gem"] = lib.mat("trophy_gem", (0.1, 0.2, 0.5), rough=0.05, coat=1.0, emission=(0.3, 0.55, 1.0), strength=1.5)
    return M


def base_square(M, w, h=0.05, plaque=True):
    bc.B("base", (w, w, h), (0, 0, h / 2), M["lacquer"], bevel=0.005, seg=2)
    bc.B("base_band", (w + 0.006, w + 0.006, 0.007), (0, 0, h - 0.004), M["metal"])
    if plaque:
        bc.B("plaque", (w * 0.62, 0.004, h * 0.42), (0, -w / 2 - 0.002, h * 0.45), M["metal"], bevel=0.001)
    return h


def base_round(M, r, h=0.045):
    bc.lathe("base", [(r, 0), (r, h * 0.7), (r * 0.9, h * 0.85), (r * 0.82, h), (0, h)], M["lacquer"], seg=32)
    bc.C("base_band", r + 0.003, 0.006, (0, 0, h * 0.7), M["metal"], verts=32)
    bc.B("plaque", (r * 0.9, 0.004, h * 0.34), (0, -r * 0.93, h * 0.36), M["metal"], bevel=0.001)
    return h


# ---------------------------------------------------------------- designs

def build_cup(M):
    z = base_square(M, 0.13, 0.06)
    prof = [(0.05, 0), (0.05, 0.008), (0.042, 0.016), (0.017, 0.03), (0.011, 0.058), (0.021, 0.072), (0.021, 0.082),
            (0.011, 0.096), (0.014, 0.115), (0.03, 0.125), (0.052, 0.143), (0.07, 0.18), (0.077, 0.23), (0.08, 0.256),
            (0.086, 0.261), (0.084, 0.27), (0.074, 0.275), (0.0, 0.282)]
    bc.lathe("cup", [(r, zz + z) for r, zz in prof], M["metal"], seg=28, sharp=50)
    for sx in (-1, 1):
        bc.TUBE("handle", [(sx * 0.07, 0, z + 0.235), (sx * 0.125, 0, z + 0.235), (sx * 0.135, 0, z + 0.18),
                           (sx * 0.09, 0, z + 0.142), (sx * 0.055, 0, z + 0.147)], 0.007, M["metal"], res=6, bres=1)


def star_outline(ro, ri, n=5):
    pts = []
    for i in range(2 * n):
        a = math.pi / 2 + i * math.pi / n
        r = ro if i % 2 == 0 else ri
        pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def build_star(M):
    z = base_round(M, 0.07)
    bc.lathe("column", [(0.03, z), (0.03, z + 0.012), (0.018, z + 0.03), (0.013, z + 0.13), (0.02, z + 0.15),
                        (0.03, z + 0.16), (0.0, z + 0.165)], M["metal"], seg=24)
    star = bc.extrude("star", star_outline(0.095, 0.04), 0.026, M["metal"], plane="XZ", bevel=0.006, seg=2)
    star.location = (0, 0, z + 0.165 + 0.088)
    bc.extrude("star_inlay", star_outline(0.05, 0.021), 0.03, M["lacquer"], plane="XZ",
               loc=(0, 0, z + 0.165 + 0.088))


def build_cube(M):
    z = base_square(M, 0.12, 0.05)
    bc.lathe("stem", [(0.035, z), (0.035, z + 0.01), (0.012, z + 0.03), (0.009, z + 0.085), (0.02, z + 0.1),
                      (0.0, z + 0.102)], M["metal"], seg=20)
    mark = len(bc.PARTS)
    s, g = 0.05, 0.004
    for ix in (-1, 1):
        for iy in (-1, 1):
            for iz in (-1, 1):
                mat = M["lacquer"] if (ix + iy + iz) % 4 == 1 else M["metal"]
                bc.B("block", (s, s, s), (ix * (s + g) / 2, iy * (s + g) / 2, iz * (s + g) / 2), mat, bevel=0.006,
                     seg=2)
    # stand the cube on a corner above the stem: the (1,1,1) diagonal becomes vertical
    corner = (s + g / 2) * math.sqrt(3)
    bc.xform(bc.since(mark), Matrix.Translation((0, 0, z + 0.098 + corner))
             @ Matrix.Rotation(math.atan(math.sqrt(2)), 4, "X") @ Matrix.Rotation(R(45), 4, "Z"))


def build_laurel(M):
    z = base_round(M, 0.075, 0.05)
    bc.lathe("stem", [(0.028, z), (0.028, z + 0.01), (0.014, z + 0.03), (0.012, z + 0.06), (0.022, z + 0.07),
                      (0.0, z + 0.072)], M["metal"], seg=20)
    cz = z + 0.072 + 0.1
    bc.S("ball", 0.052, (0, 0, cz), M["metal"], seg=20, rings=12)
    bc._keep(lib.torus("ball_seam", 0.052, 0.003, (0, 0, cz), M["lacquer"], rot=(0, R(90), R(20)), major_seg=32,
                       minor_seg=4))
    bc._keep(lib.torus("ball_seam2", 0.052, 0.003, (0, 0, cz), M["lacquer"], rot=(R(90), 0, 0), major_seg=32,
                       minor_seg=4))
    # wreath: two leafy arcs rising from the stem, open at the top
    rr = 0.098
    for sx in (-1, 1):
        for i in range(9):
            t = i / 8
            a = R(-80 + 145 * t)          # from the bottom up toward the top
            x = sx * rr * math.cos(a)
            zz = cz + rr * math.sin(a)
            leaf = bc.S("leaf", 0.022, (x, -0.004, zz), M["metal"], seg=8, rings=5, scale=(0.42, 0.18, 1.0))
            leaf.rotation_euler = (0, -sx * (a - R(18)), 0)  # along the arc, splayed outward
        bc.TUBE("branch", [(sx * rr * math.cos(R(a)), 0, cz + rr * math.sin(R(a))) for a in range(-85, 70, 15)],
                0.004, M["metal"], res=4, bres=1)


def build_wheel(M):
    z = base_square(M, 0.13, 0.05)
    cz = z + 0.17
    for sx in (-1, 1):
        bc.B("post", (0.016, 0.03, 0.1), (sx * 0.045, 0.01, z + 0.05), M["metal"], bevel=0.003)
        # swept wing behind the wheel
        wing = [(0.0, 0.0), (0.11, 0.04), (0.14, 0.1), (0.105, 0.085), (0.115, 0.125), (0.075, 0.1), (0.075, 0.135),
                (0.035, 0.09)]
        bc.extrude("wing", [(sx * u, v - 0.04) for u, v in (wing if sx > 0 else list(reversed(wing)))], 0.01,
                   M["metal"], plane="XZ", loc=(0, 0.02, cz), bevel=0.002)
    bc._keep(lib.torus("tire", 0.075, 0.017, (0, 0, cz), M["lacquer"], rot=(R(90), 0, 0), major_seg=40,
                       minor_seg=10))
    bc._keep(lib.torus("rim", 0.058, 0.007, (0, -0.002, cz), M["metal"], rot=(R(90), 0, 0), major_seg=36,
                       minor_seg=6))
    for i in range(6):
        a = i * math.pi / 3
        bc.B("spoke", (0.11, 0.006, 0.008), (0, -0.002, cz), M["metal"], rot=(0, a, 0))
    bc.C("hub", 0.017, 0.03, (0, -0.002, cz), M["metal"], verts=20, rot=(R(90), 0, 0), bevel=0.003)


def build_king(M):
    z = base_round(M, 0.068, 0.04)
    prof = [(0.06, 0), (0.06, 0.012), (0.052, 0.02), (0.056, 0.03), (0.04, 0.045), (0.03, 0.07), (0.022, 0.15),
            (0.02, 0.19), (0.036, 0.2), (0.036, 0.208), (0.024, 0.214), (0.03, 0.235), (0.042, 0.262),
            (0.044, 0.272), (0.03, 0.276), (0.0, 0.28)]
    bc.lathe("king", [(r, zz + z) for r, zz in prof], M["metal"], seg=32, sharp=45)
    top = z + 0.28
    bc.B("cross_v", (0.014, 0.014, 0.07), (0, 0, top + 0.035), M["metal"], bevel=0.003)
    bc.B("cross_h", (0.05, 0.014, 0.014), (0, 0, top + 0.048), M["metal"], bevel=0.003)


def build_joystick(M):
    z = base_square(M, 0.13, 0.05)
    bc.frustum("panel", (0.12, 0.1), (0.12, 0.07), 0.055, (0, 0, z), M["metal"], bevel=0.006, shift=(0, 0.012))
    pz = z + 0.055
    bc.B("panel_top", (0.104, 0.06, 0.004), (0, 0.012, pz + 0.001), M["lacquer"], bevel=0.001)
    bc.C("stick_ring", 0.014, 0.006, (-0.025, 0.012, pz + 0.004), M["metal"], verts=20)
    bc.C("stick", 0.0055, 0.13, (-0.025, 0.012, pz + 0.07), M["metal"], verts=12)
    bc.S("ball", 0.026, (-0.025, 0.012, pz + 0.15), M["metal"], seg=20, rings=12)
    for i, (x, y) in enumerate(((0.022, 0.0), (0.042, 0.022))):
        bc.C(f"button_{i}", 0.011, 0.012, (x, y, pz + 0.008), M["metal"], verts=16, bevel=0.002)


def build_obelisk(M):
    h = 0.04
    bc.B("step_lo", (0.15, 0.15, h), (0, 0, h / 2), M["lacquer"], bevel=0.005, seg=2)
    bc.B("step_hi", (0.12, 0.12, 0.025), (0, 0, h + 0.0125), M["lacquer"], bevel=0.004, seg=2)
    bc.B("base_band", (0.156, 0.156, 0.007), (0, 0, h - 0.004), M["metal"])
    bc.B("plaque", (0.09, 0.004, 0.018), (0, -0.077, h * 0.5), M["metal"], bevel=0.001)
    z = h + 0.025
    bc.frustum("shaft", (0.064, 0.064), (0.036, 0.036), 0.25, (0, 0, z), M["metal"], bevel=0.003)
    bc.frustum("tip", (0.036, 0.036), (0.001, 0.001), 0.04, (0, 0, z + 0.25), M["metal"])
    bc._keep(lib.torus("orbit", 0.075, 0.0035, (0, 0, z + 0.17), M["metal"], rot=(R(70), R(15), 0),
                       major_seg=40, minor_seg=5))
    gem = bc.lathe("gem", [(0.0, -0.028), (0.022, 0.0), (0.0, 0.028)], M["gem"], seg=8, sharp=20)
    gem.location = (0, -0.034, z + 0.12)
    gem.rotation_euler = (R(90), 0, 0)


DESIGNS = {
    "cup": build_cup,
    "star": build_star,
    "cube": build_cube,
    "laurel": build_laurel,
    "wheel": build_wheel,
    "king": build_king,
    "joystick": build_joystick,
    "obelisk": build_obelisk,
}


# ---------------------------------------------------------------- thumbnails

def set_metal(mat, metal):
    col, rough = METALS[metal]
    b = mat.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1.0)
    b.inputs["Roughness"].default_value = rough


def thumbnails(objs, M):
    """Studio shots on transparent film: soft key, rim and a grey world so metal reads as metal."""
    os.makedirs(OUT_THUMBS, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 160, 200
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 88
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        pass
    world = bpy.data.worlds.new("thumb_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.055, 1)
    scene.world = world
    for name, loc, size, energy, color in (
        ("key", (-0.6, -0.9, 0.9), 0.6, 60, (1.0, 0.95, 0.88)),
        ("rim", (0.5, 0.7, 0.7), 0.5, 45, (0.75, 0.8, 1.0)),
        ("fill", (0.8, -0.6, 0.25), 0.8, 14, (1.0, 0.9, 0.8)),
    ):
        ld = bpy.data.lights.new(f"thumb_{name}", "AREA")
        ld.size, ld.energy, ld.color = size, energy, color
        lo = bpy.data.objects.new(f"thumb_{name}", ld)
        lo["preview_only"] = True
        lib.link(lo)
        lo.location = loc
        lib.aim(lo, (0, 0, 0.2))
    cam = bpy.data.cameras.new("thumb_cam")
    cam.lens = 60
    co = bpy.data.objects.new("thumb_cam", cam)
    co["preview_only"] = True
    lib.link(co)
    scene.camera = co
    for o in objs:
        o.hide_render = True
    for o in objs:
        o.hide_render = False
        lo, hi = bc.bounds([o])
        c = (lo + hi) / 2
        size = max(hi.z - lo.z, (hi.x - lo.x) * 1.2)
        fov = 2 * math.atan(36 / 2 / 60)
        dist = size * 1.18 / (2 * math.tan(fov / 2))
        co.location = c + V((0.32, -1.0, 0.28)).normalized() * dist
        lib.aim(co, c)
        shape = o.name.replace("trophy_", "")
        for metal in METALS:
            set_metal(M["metal"], metal)
            path = os.path.join(OUT_THUMBS, f"{shape}-{metal}.webp")
            scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
        o.hide_render = True
        print(f"[thumb] {shape}: {', '.join(METALS)}")
    for o in objs:
        o.hide_render = False
    set_metal(M["metal"], "gold")
    for o in [o for o in scene.objects if o.get("preview_only")]:
        bpy.data.objects.remove(o)


def main():
    lib.reset()
    M = materials()
    root = lib.empty("trophies")
    objs = []
    for shape, fn in DESIGNS.items():
        fn(M)
        o = bc.finalize(f"trophy_{shape}")
        o.parent = root
        objs.append(o)
        bc.report(shape, [o])
    if os.environ.get("TROPHY_THUMBS", "1") != "0":
        thumbnails(objs, M)
    lib.export("trophies")


if __name__ == "__main__":
    main()
