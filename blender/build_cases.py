"""
Spawnpoint: the PC cases the player can pick for their rig.

Each case is exported to public/models/cases/<id>.glb, with a transparent
product shot public/models/cases/<id>.webp for the picker.

Case-local coordinates: origin = the mount point on the floor (z = 0); the
front faces -Y (toward the viewer) and the showcase side faces -X (toward the
chair). The app stands the case beside the gamer at CASE_MOUNT
(lib/room/cases.ts, the same values as T_POS / T_YAW in build_gamer.py).

Every case fits inside x ±0.16 m and y -0.26..+0.25 m so it clears the chair
and the cable anchor. Each ships its own cable stub from the rear I/O down to
ANCHOR, where the gamer's floor cable (gamer.glb) continues. Material
`led_accent` is recolored live by the app to the focused game's color.

    /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_cases.py

Optional env vars: CASES=monolith,retro builds a subset; CASE_PREVIEW=0 skips
the inspection renders (.render/blender/case-<id>-*.png); CASE_THUMB=0 skips
the picker thumbnails.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

R = math.radians
V = Vector

OUT_CASES = os.path.join(lib.OUT_MODELS, "cases")
# Where the gamer's floor cable starts (case-local; build_gamer.py uses the same point).
ANCHOR = V((-0.07, 0.28, 0.0125))
CABLE_R = 0.0045


# =============================================================== helpers

def rbox(name, size, loc=(0, 0, 0), material=None, bevel=0.0, segments=2, rot=(0, 0, 0)):
    o = lib.box(name, size, loc, material, bevel=bevel, segments=segments, rot=rot)
    lib.shade_smooth(o, 35)
    if bevel:
        o.modifiers["bevel"].harden_normals = False
    return o


def cyl(name, r, depth, loc=(0, 0, 0), material=None, verts=24, rot=(0, 0, 0), bevel=0.0):
    return lib.cylinder(name, r, depth, loc, material, verts=verts, rot=rot, bevel=bevel)


def ring(name, major, minor, loc=(0, 0, 0), material=None, rot=(0, 0, 0), seg=32, mseg=6):
    return lib.torus(name, major, minor, loc, material, rot=rot, major_seg=seg, minor_seg=mseg)


def tube(name, pts, radius, material, res=6, bevel_res=2):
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
    obj = bpy.data.objects.new(name, cu)
    lib.link(obj)
    cu.materials.append(material)
    return obj


def join(objs, name):
    """Bake modifiers + transforms and merge into one multi-material mesh (origin at 0)."""
    deps = bpy.context.evaluated_depsgraph_get()
    import bmesh

    bm = bmesh.new()
    mats = []
    for o in objs:
        if o.type not in {"MESH", "CURVE"}:
            continue
        ev = o.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
        me.transform(o.matrix_world)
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
    for o in objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o)
    return obj


class Group:
    """Collects the objects of one case."""

    def __init__(self):
        self.items = []

    def __call__(self, obj):
        self.items.append(obj)
        return obj


def materials():
    P = lib.palette()
    M = dict(P)
    # The app's idle accent (#8fa2ff); recolored live in the room.
    M["led_accent"] = lib.mat("led_accent", (0.27, 0.36, 1.0), emission=(0.27, 0.36, 1.0), strength=9.0)
    M["glass_dark"] = lib.mat("glass_dark", (0.01, 0.01, 0.012), rough=0.04, alpha=0.3)
    M["glass_clear"] = lib.mat("glass_clear", (0.02, 0.022, 0.026), rough=0.03, alpha=0.18)
    M["case_glossy"] = lib.mat("case_glossy", (0.01, 0.01, 0.012), rough=0.12, coat=0.8)
    M["anodized"] = lib.mat("anodized", (0.035, 0.036, 0.04), rough=0.3, metal=1.0)
    M["charcoal"] = lib.mat("charcoal", (0.026, 0.026, 0.028), rough=0.62)
    M["walnut"] = lib.mat("walnut", (0.11, 0.052, 0.024), rough=0.48, coat=0.35)
    M["mesh_black"] = lib.mat("mesh_black", (0.006, 0.006, 0.007), rough=0.7, metal=0.4)
    M["beige"] = lib.mat("beige", (0.42, 0.37, 0.28), rough=0.58)
    M["beige_dark"] = lib.mat("beige_dark", (0.3, 0.26, 0.19), rough=0.5)
    return M


def cable_stub(g, M, rear_y, io_z, x=-0.05):
    """Rear I/O → down the back → the floor anchor where the gamer's cable continues."""
    pts = [V((x, rear_y + 0.004, io_z)), V((x, rear_y + 0.028, io_z * 0.45)),
           V((x - 0.01, (rear_y + ANCHOR.y) / 2 + 0.02, ANCHOR.z + 0.004)), ANCHOR]
    g(tube("cable_stub", pts, CABLE_R, M["black_plastic"], res=6, bevel_res=1))


def feet4(g, M, w, d, h, r=0.018, inset=(0.03, 0.05), mat_key="matte_black", verts=16):
    for fx in (-1, 1):
        for fy in (-1, 1):
            g(cyl(f"foot_{fx}_{fy}", r, h, (fx * (w / 2 - inset[0]), fy * (d / 2 - inset[1]), h / 2), M[mat_key],
                  verts=verts, bevel=min(0.004, h * 0.3)))


# =============================================================== the cases

def build_phantom(g, M):
    """The original: glass-sided mid tower, glossy front with a vertical RGB strip."""
    TW, TD, TH, TF = 0.23, 0.46, 0.48, 0.022
    z0 = TF
    zc = z0 + TH / 2
    g(rbox("pc_panel_right", (0.008, TD, TH), (TW / 2 - 0.004, 0, zc), M["black_plastic"], bevel=0.004))
    g(rbox("pc_panel_top", (TW, TD, 0.012), (0, 0, z0 + TH - 0.006), M["black_plastic"], bevel=0.005))
    g(rbox("pc_panel_bottom", (TW, TD, 0.012), (0, 0, z0 + 0.006), M["black_plastic"], bevel=0.004))
    g(rbox("pc_panel_rear", (TW, 0.01, TH), (0, TD / 2 - 0.005, zc), M["black_plastic"], bevel=0.003))
    for zz in (z0 + 0.012, z0 + TH - 0.012):
        g(rbox(f"pc_rail_{zz:.2f}", (0.012, TD, 0.014), (-TW / 2 + 0.006, 0, zz), M["gunmetal"], bevel=0.003))
    g(rbox("pc_pillar", (0.012, 0.012, TH), (-TW / 2 + 0.006, TD / 2 - 0.006, zc), M["gunmetal"], bevel=0.003))
    g(rbox("pc_glass", (0.004, TD - 0.02, TH - 0.03), (-TW / 2 + 0.003, 0.0, zc), M["glass_dark"]))
    # front panel facing the viewer, with the RGB strip
    g(rbox("pc_front", (TW + 0.006, 0.022, TH + 0.006), (0, -TD / 2 - 0.006, zc), M["case_glossy"], bevel=0.006,
           segments=3))
    g(rbox("pc_rgb_strip", (0.007, 0.006, TH - 0.07), (-TW / 2 + 0.024, -TD / 2 - 0.0175, zc), M["led_accent"],
           bevel=0.002))
    g(rbox("pc_rgb_diffuser", (0.016, 0.004, TH - 0.06), (-TW / 2 + 0.024, -TD / 2 - 0.0155, zc), M["gunmetal"],
           bevel=0.0015))
    # power button + status LEDs
    pb = V((TW / 2 - 0.04, -TD / 2 - 0.018, z0 + TH - 0.035))
    g(cyl("pc_power_button", 0.011, 0.006, pb, M["gunmetal"], verts=20, rot=(R(90), 0, 0)))
    g(ring("pc_power_ring", 0.0115, 0.0016, pb + V((0, -0.002, 0)), M["led_white"], rot=(R(90), 0, 0), seg=20,
           mseg=4))
    g(rbox("pc_led_hdd", (0.007, 0.004, 0.004), pb + V((-0.03, 0.0, 0.0)), M["led_red"]))
    g(rbox("pc_led_net", (0.007, 0.004, 0.004), pb + V((-0.043, 0.0, 0.0)), M["led_green"]))
    for i in range(2):
        g(rbox(f"pc_usb_{i}", (0.014, 0.004, 0.005), pb + V((-0.075 - 0.02 * i, 0.0, 0.0)), M["matte_black"]))
    feet4(g, M, TW, TD, TF)
    for i in range(9):
        g(rbox(f"pc_vent_{i}", (TW - 0.05, 0.006, 0.004), (0, -0.16 + i * 0.04, z0 + TH + 0.001), M["gunmetal"]))
    # interior seen through the glass
    g(rbox("pc_mobo", (0.004, 0.34, 0.34), (TW / 2 - 0.012, 0.03, z0 + 0.3), M["matte_black"]))
    g(rbox("pc_psu_shroud", (TW - 0.02, TD - 0.03, 0.1), (0.0, 0.0, z0 + 0.06), M["black_plastic"], bevel=0.004))
    g(rbox("pc_gpu", (0.12, 0.31, 0.055), (TW / 2 - 0.075, -0.02, z0 + 0.2), M["black_plastic"], bevel=0.006))
    g(rbox("pc_gpu_led", (0.004, 0.25, 0.006), (TW / 2 - 0.137, -0.03, z0 + 0.212), M["led_accent"]))
    for i in range(3):
        g(ring(f"pc_gpu_fan_{i}", 0.038, 0.004, (TW / 2 - 0.075, -0.12 + i * 0.1, z0 + 0.171), M["led_accent"],
               seg=24, mseg=4))
    g(cyl("pc_pump", 0.032, 0.024, (TW / 2 - 0.028, 0.06, z0 + 0.36), M["gunmetal"], verts=24, rot=(0, R(90), 0)))
    g(ring("pc_pump_ring", 0.03, 0.004, (TW / 2 - 0.041, 0.06, z0 + 0.36), M["led_accent"], rot=(0, R(90), 0),
           seg=24, mseg=4))
    for i in range(4):
        g(rbox(f"pc_ram_{i}", (0.03, 0.006, 0.12), (TW / 2 - 0.03, -0.045 - i * 0.012, z0 + 0.36),
               M["black_plastic"]))
        g(rbox(f"pc_ram_led_{i}", (0.03, 0.006, 0.008), (TW / 2 - 0.03, -0.045 - i * 0.012, z0 + 0.424),
               M["led_rgb"]))
    for i in range(3):
        g(ring(f"pc_front_fan_{i}", 0.056, 0.005, (0.0, -TD / 2 + 0.03, z0 + 0.15 + i * 0.12), M["led_accent"],
               rot=(R(90), 0, 0), seg=28, mseg=4))
    g(ring("pc_rear_fan", 0.05, 0.004, (0.0, TD / 2 - 0.03, z0 + 0.36), M["led_accent"], rot=(R(90), 0, 0), seg=24,
           mseg=4))
    cable_stub(g, M, TD / 2, 0.3)


def build_monolith(g, M):
    """Full tower carved from one block of anodized aluminium: a single light slit and underglow."""
    W, D, H = 0.235, 0.5, 0.62
    zb = 0.018                      # the body floats on a recessed plinth
    zc = zb + H / 2
    g(rbox("mono_plinth", (W - 0.05, D - 0.06, zb), (0, 0.0, zb / 2), M["matte_black"], bevel=0.003))
    # underglow ring, tucked under the body's edge
    for sx in (-1, 1):
        g(rbox(f"mono_glow_x{sx}", (0.004, D - 0.07, 0.004), (sx * (W / 2 - 0.027), 0, zb - 0.004), M["led_accent"]))
    for sy in (-1, 1):
        g(rbox(f"mono_glow_y{sy}", (W - 0.058, 0.004, 0.004), (0, sy * (D / 2 - 0.032), zb - 0.004), M["led_accent"]))
    g(rbox("mono_body", (W, D, H), (0, 0, zc), M["anodized"], bevel=0.014, segments=4))
    # bright chamfers on the vertical edges catch the rim light
    for sx in (-1, 1):
        for sy in (-1, 1):
            g(rbox(f"mono_edge_{sx}_{sy}", (0.007, 0.007, H - 0.03),
                   (sx * (W / 2 - 0.0025), sy * (D / 2 - 0.0025), zc), M["brushed_steel"], bevel=0.0025))
    # front: a glossy inset slab split by the light slit
    fy = -D / 2
    g(rbox("mono_front", (W - 0.028, 0.008, H - 0.028), (0, fy - 0.002, zc), M["case_glossy"], bevel=0.004))
    g(rbox("mono_slit_channel", (0.016, 0.006, H - 0.11), (-0.035, fy - 0.006, zc - 0.012), M["matte_black"],
           bevel=0.002))
    g(rbox("mono_slit", (0.0045, 0.006, H - 0.13), (-0.035, fy - 0.0075, zc - 0.012), M["led_accent"],
           bevel=0.0015))
    # top: power ring at the front, exhaust grooves at the back
    pt = V((0.055, fy + 0.05, zb + H + 0.0015))
    g(cyl("mono_power", 0.012, 0.004, pt, M["gunmetal"], verts=24))
    g(ring("mono_power_ring", 0.0125, 0.0016, pt + V((0, 0, 0.0015)), M["led_white"], seg=24, mseg=4))
    for i in range(8):
        g(rbox(f"mono_vent_{i}", (W - 0.06, 0.008, 0.003), (0, 0.02 + i * 0.026, zb + H + 0.0005), M["matte_black"]))
    # chair side: a column of vent slots and a thin status line
    sxp = -W / 2 - 0.0008
    for i in range(12):
        g(rbox(f"mono_side_slot_{i}", (0.003, 0.11, 0.0055), (sxp, -0.13, zb + 0.05 + i * 0.016), M["matte_black"]))
    g(rbox("mono_side_line", (0.003, 0.2, 0.004), (sxp - 0.0005, 0.06, zb + H - 0.07), M["led_accent"]))
    cable_stub(g, M, D / 2, 0.32)


def build_showcase(g, M):
    """Panoramic dual-chamber: glass on the front and the chair side, no corner pillar."""
    W, D, H, TF = 0.285, 0.44, 0.45, 0.026
    z0 = TF
    zt = z0 + H
    hin = H - 0.05                  # glass height between the caps
    zm = z0 + 0.03 + hin / 2
    feet4(g, M, W, D, TF, r=0.016, inset=(0.035, 0.05), mat_key="brushed_steel", verts=20)
    g(rbox("show_base", (W, D, 0.03), (0, 0, z0 + 0.015), M["anodized"], bevel=0.006))
    g(rbox("show_top", (W, D, 0.02), (0, 0, zt - 0.01), M["anodized"], bevel=0.006))
    g(rbox("show_lip_front", (W - 0.01, 0.003, 0.004), (0, -D / 2 - 0.0005, z0 + 0.026), M["brushed_steel"]))
    g(rbox("show_lip_side", (0.003, D - 0.01, 0.004), (-W / 2 - 0.0005, 0, z0 + 0.026), M["brushed_steel"]))
    g(rbox("show_right", (0.008, D, hin), (W / 2 - 0.004, 0, zm), M["black_plastic"], bevel=0.002))
    g(rbox("show_rear", (W, 0.008, hin), (0, D / 2 - 0.004, zm), M["black_plastic"], bevel=0.002))
    g(rbox("show_glass_front", (W - 0.006, 0.004, hin), (0.0, -D / 2 + 0.002, zm), M["glass_clear"]))
    g(rbox("show_glass_side", (0.004, D - 0.006, hin), (-W / 2 + 0.002, 0.0, zm), M["glass_clear"]))
    # rear chamber wall with the motherboard on it
    mx = W / 2 - 0.075
    g(rbox("show_divider", (0.006, D - 0.02, hin), (mx + 0.004, 0, zm), M["matte_black"]))
    g(rbox("show_mobo", (0.004, 0.26, 0.28), (mx, 0.04, z0 + 0.26), M["mesh_black"]))
    g(rbox("show_vrm", (0.016, 0.12, 0.022), (mx - 0.01, 0.06, z0 + 0.385), M["gunmetal"], bevel=0.003))
    for i in range(4):
        y = -0.035 - i * 0.011
        g(rbox(f"show_ram_{i}", (0.03, 0.006, 0.12), (mx - 0.016, y, z0 + 0.29), M["black_plastic"]))
        g(rbox(f"show_ram_led_{i}", (0.03, 0.006, 0.009), (mx - 0.016, y, z0 + 0.355), M["led_rgb"]))
    g(cyl("show_pump", 0.033, 0.026, (mx - 0.016, 0.07, z0 + 0.29), M["gunmetal"], verts=28, rot=(0, R(90), 0)))
    g(ring("show_pump_ring", 0.031, 0.004, (mx - 0.03, 0.07, z0 + 0.29), M["led_accent"], rot=(0, R(90), 0), seg=28,
           mseg=4))
    # vertical GPU parallel to the side glass, fans facing the chair
    gx = -W / 2 + 0.045
    gz = z0 + 0.155
    g(rbox("show_gpu", (0.05, 0.31, 0.125), (gx, 0.01, gz), M["black_plastic"], bevel=0.008, segments=3))
    g(rbox("show_gpu_bar", (0.004, 0.27, 0.006), (gx - 0.026, 0.01, gz + 0.07), M["led_accent"]))
    for i in range(3):
        g(ring(f"show_gpu_fan_{i}", 0.041, 0.0042, (gx - 0.027, -0.09 + i * 0.1, gz), M["led_accent"],
               rot=(0, R(90), 0), seg=28, mseg=4))
        g(cyl(f"show_gpu_hub_{i}", 0.014, 0.004, (gx - 0.026, -0.09 + i * 0.1, gz), M["gunmetal"], verts=16,
              rot=(0, R(90), 0)))
    g(rbox("show_riser", (0.012, 0.02, 0.17), (gx + 0.05, 0.13, gz + 0.04), M["matte_black"]))
    # bottom intake fans and the top radiator
    for i in range(3):
        g(ring(f"show_bottom_fan_{i}", 0.05, 0.0045, (-0.03, -0.14 + i * 0.13, z0 + 0.036), M["led_accent"], seg=28,
               mseg=4))
    g(rbox("show_radiator", (0.13, 0.39, 0.03), (-0.02, 0, zt - 0.04), M["gunmetal"], bevel=0.003))
    for i in range(3):
        g(ring(f"show_top_fan_{i}", 0.052, 0.0045, (-0.02, -0.13 + i * 0.13, zt - 0.058), M["led_accent"], seg=28,
               mseg=4))
    # power button on the top cap, front right
    pt = V((W / 2 - 0.035, -D / 2 + 0.035, zt + 0.001))
    g(cyl("show_power", 0.01, 0.004, pt, M["gunmetal"], verts=20))
    g(ring("show_power_ring", 0.0105, 0.0014, pt + V((0, 0, 0.0012)), M["led_white"], seg=20, mseg=4))
    cable_stub(g, M, D / 2, 0.25)


def build_walnut(g, M):
    """Mid tower with a walnut slat front (light bleeds between the slats), mesh side, brass legs."""
    W, D, H, TF = 0.215, 0.45, 0.47, 0.034
    z0 = TF
    zc = z0 + H / 2
    for fx in (-1, 1):
        for fy in (-1, 1):
            g(cyl(f"walnut_leg_{fx}_{fy}", 0.011, TF, (fx * (W / 2 - 0.022), fy * (D / 2 - 0.04), TF / 2),
                  M["brass"], verts=16, bevel=0.002))
    g(rbox("walnut_body", (W, D, H), (0, 0, zc), M["charcoal"], bevel=0.006, segments=3))
    fy = -D / 2
    # mesh backing with fans behind the slats
    g(rbox("walnut_mesh", (W - 0.024, 0.004, H - 0.03), (0, fy - 0.002, zc), M["mesh_black"]))
    for i in range(2):
        g(ring(f"walnut_fan_{i}", 0.062, 0.006, (0, fy - 0.005, z0 + 0.14 + i * 0.15), M["led_accent"],
               rot=(R(90), 0, 0), seg=32, mseg=4))
    n = 11
    span = W - 0.03
    for i in range(n):
        x = -span / 2 + span * i / (n - 1)
        g(rbox(f"walnut_slat_{i}", (0.0115, 0.018, H - 0.012), (x, fy - 0.015, zc), M["walnut"], bevel=0.003))
    g(rbox("walnut_trim", (W + 0.002, 0.012, 0.006), (0, fy - 0.012, z0 + 0.004), M["brass"], bevel=0.002))
    # top front: brass power button and I/O
    pt = V((W / 2 - 0.035, fy + 0.04, z0 + H + 0.0015))
    g(cyl("walnut_power", 0.011, 0.005, pt, M["brass"], verts=24, bevel=0.0015))
    g(ring("walnut_power_ring", 0.0115, 0.0012, pt + V((0, 0, 0.002)), M["led_warm"], seg=24, mseg=4))
    for i in range(2):
        g(rbox(f"walnut_usb_{i}", (0.014, 0.005, 0.002), (pt.x - 0.035 - 0.02 * i, pt.y, pt.z), M["matte_black"]))
    for i in range(7):
        g(rbox(f"walnut_top_vent_{i}", (W - 0.06, 0.007, 0.003), (0, 0.0 + i * 0.03, z0 + H + 0.0005),
               M["mesh_black"]))
    # chair side: perforated mesh panel in a charcoal frame
    sx = -W / 2 - 0.001
    g(rbox("walnut_side_mesh", (0.003, D - 0.05, H - 0.05), (sx, 0, zc), M["mesh_black"]))
    for i in range(16):
        g(rbox(f"walnut_side_rib_{i}", (0.004, D - 0.06, 0.0028), (sx - 0.0008, 0, z0 + 0.04 + i * 0.026),
               M["gunmetal"]))
    cable_stub(g, M, D / 2, 0.28)


def seven_seg(g, M, digit, x, y, z, w=0.0085, h=0.016, t=0.0018):
    """One 7-segment digit facing -Y, centred at (x, y, z)."""
    on = {"6": "afgedc", "8": "abcdefg", "0": "abcdef"}[digit]
    hw, hh = w / 2, h / 2
    seg = {
        "a": ((0, hh), True), "g": ((0, 0), True), "d": ((0, -hh), True),
        "f": ((-hw, hh / 2), False), "b": ((hw, hh / 2), False),
        "e": ((-hw, -hh / 2), False), "c": ((hw, -hh / 2), False),
    }
    for k in on:
        (dx, dz), horiz = seg[k]
        size = (w - t, 0.002, t) if horiz else (t, 0.002, hh - t)
        g(rbox(f"retro_seg_{x:.3f}_{k}", size, (x + dx, y, z + dz), M["led_accent"]))


def build_retro(g, M):
    """A beige 90s mini tower: drive bays, turbo button and a 7-segment MHz readout."""
    W, D, H, TF = 0.19, 0.42, 0.44, 0.01
    z0 = TF
    zc = z0 + H / 2
    feet4(g, M, W, D, TF, r=0.012, inset=(0.025, 0.04))
    g(rbox("retro_body", (W, D, H), (0, 0.004, zc), M["beige"], bevel=0.004))
    fy = -D / 2 - 0.004
    g(rbox("retro_bezel", (W + 0.006, 0.022, H + 0.006), (0, fy, zc), M["beige_dark"], bevel=0.007, segments=3))
    fz = fy - 0.011                 # front face of the bezel
    # two 5.25" bays and a 3.5" floppy
    for i in range(2):
        z = z0 + H - 0.05 - i * 0.047
        g(rbox(f"retro_bay_{i}", (0.15, 0.006, 0.042), (0, fz - 0.002, z), M["beige"], bevel=0.0015))
        g(rbox(f"retro_bay_slot_{i}", (0.12, 0.002, 0.003), (-0.008, fz - 0.005, z + 0.006), M["matte_black"]))
        g(rbox(f"retro_bay_btn_{i}", (0.012, 0.004, 0.006), (0.058, fz - 0.005, z - 0.01), M["beige_dark"]))
    zf = z0 + H - 0.145
    g(rbox("retro_floppy", (0.105, 0.006, 0.028), (0.02, fz - 0.002, zf), M["beige"], bevel=0.0015))
    g(rbox("retro_floppy_slot", (0.088, 0.002, 0.003), (0.02, fz - 0.005, zf + 0.004), M["matte_black"]))
    g(rbox("retro_floppy_led", (0.006, 0.002, 0.003), (-0.022, fz - 0.005, zf - 0.007), M["led_green"]))
    g(rbox("retro_floppy_btn", (0.01, 0.004, 0.005), (0.055, fz - 0.005, zf - 0.007), M["beige_dark"]))
    # MHz readout, turbo / reset, LEDs, keylock
    zd = z0 + H - 0.2
    g(rbox("retro_display", (0.04, 0.003, 0.026), (-0.045, fz - 0.002, zd), M["matte_black"], bevel=0.001))
    for i, x in enumerate((-0.053, -0.037)):
        seven_seg(g, M, "6", x, fz - 0.0035, zd)
    for i, (x, mat) in enumerate(((0.0, "led_green"), (0.016, "led_accent"), (0.032, "led_red"))):
        g(rbox(f"retro_led_{i}", (0.006, 0.003, 0.003), (x, fz - 0.002, zd + 0.008), M[mat]))
    g(rbox("retro_turbo", (0.014, 0.006, 0.008), (0.016, fz - 0.003, zd - 0.006), M["beige"], bevel=0.0015))
    g(rbox("retro_reset", (0.01, 0.006, 0.008), (0.034, fz - 0.003, zd - 0.006), M["beige"], bevel=0.0015))
    g(cyl("retro_keylock", 0.008, 0.006, (0.06, fz - 0.002, zd), M["brushed_steel"], verts=16, rot=(R(90), 0, 0)))
    g(rbox("retro_key_slot", (0.002, 0.002, 0.008), (0.06, fz - 0.0055, zd), M["matte_black"]))
    # big power switch and the badge
    zp = z0 + 0.13
    g(rbox("retro_power", (0.03, 0.01, 0.03), (0.048, fz - 0.004, zp), M["beige"], bevel=0.003))
    g(rbox("retro_badge", (0.045, 0.002, 0.014), (-0.04, fz - 0.002, zp), M["brushed_steel"], bevel=0.001))
    # intake slots along the bottom of the bezel
    for i in range(6):
        g(rbox(f"retro_slot_{i}", (0.13, 0.004, 0.004), (0, fz - 0.0005, z0 + 0.02 + i * 0.01), M["matte_black"]))
    # chair side: the cover seam and a vent grid near the back
    sx = -W / 2 - 0.0006
    g(rbox("retro_side_seam", (0.002, 0.003, H - 0.02), (sx, -D / 2 + 0.03, zc), M["beige_dark"]))
    for i in range(5):
        for j in range(3):
            g(rbox(f"retro_side_vent_{i}_{j}", (0.002, 0.028, 0.004), (sx, 0.08 + j * 0.04, z0 + 0.05 + i * 0.012),
                   M["matte_black"]))
    cable_stub(g, M, D / 2 + 0.004, 0.3)


def build_bench(g, M):
    """Open-air test bench: board facing the room, hardline loop and a glowing reservoir."""
    W, D, TF = 0.3, 0.36, 0.014
    z0 = TF
    feet4(g, M, W, D, TF, r=0.012, inset=(0.025, 0.025))
    g(rbox("bench_base", (W, D, 0.012), (0, 0, z0 + 0.006), M["anodized"], bevel=0.003))
    zb = z0 + 0.012
    # uprights and the top crossbar
    uy = 0.13
    ztop = zb + 0.47
    for sx in (-1, 1):
        g(rbox(f"bench_upright_{sx}", (0.022, 0.022, ztop - zb), (sx * (W / 2 - 0.02), uy, (zb + ztop) / 2),
               M["gunmetal"], bevel=0.003))
    g(rbox("bench_crossbar", (W, 0.022, 0.022), (0, uy, ztop - 0.011), M["gunmetal"], bevel=0.003))
    # motherboard facing the room
    by = uy - 0.016
    bz = zb + 0.27
    g(rbox("bench_tray", (W - 0.06, 0.004, 0.31), (0, by + 0.006, bz), M["dark_metal"]))
    g(rbox("bench_mobo", (0.24, 0.004, 0.25), (0, by, bz + 0.01), M["mesh_black"]))
    g(rbox("bench_vrm_top", (0.12, 0.016, 0.022), (-0.03, by - 0.01, bz + 0.115), M["gunmetal"], bevel=0.003))
    g(rbox("bench_vrm_side", (0.022, 0.016, 0.1), (-0.105, by - 0.01, bz + 0.05), M["gunmetal"], bevel=0.003))
    for i in range(4):
        x = 0.05 + i * 0.011
        g(rbox(f"bench_ram_{i}", (0.006, 0.03, 0.13), (x, by - 0.017, bz + 0.03), M["black_plastic"]))
        g(rbox(f"bench_ram_led_{i}", (0.006, 0.03, 0.009), (x, by - 0.017, bz + 0.098), M["led_rgb"]))
    cpu = V((-0.03, by - 0.014, bz + 0.035))
    g(rbox("bench_cpu_block", (0.065, 0.022, 0.065), cpu, M["dark_metal"], bevel=0.006, segments=3))
    g(ring("bench_cpu_ring", 0.022, 0.003, cpu + V((0, -0.012, 0)), M["led_accent"], rot=(R(90), 0, 0), seg=28,
           mseg=4))
    # GPU sticking out toward the room, logo bar facing the viewer
    gz = bz - 0.095
    g(rbox("bench_gpu", (0.27, 0.12, 0.05), (0.0, by - 0.065, gz), M["black_plastic"], bevel=0.007, segments=3))
    g(rbox("bench_gpu_backplate", (0.26, 0.11, 0.004), (0.0, by - 0.065, gz + 0.027), M["gunmetal"]))
    g(rbox("bench_gpu_bar", (0.2, 0.004, 0.007), (0.0, by - 0.126, gz + 0.008), M["led_accent"]))
    for i in range(3):
        g(ring(f"bench_gpu_fan_{i}", 0.036, 0.0035, (-0.085 + i * 0.085, by - 0.065, gz - 0.026), M["led_accent"],
               seg=24, mseg=4))
    # PSU on the base, front right
    g(rbox("bench_psu", (0.15, 0.14, 0.085), (0.06, -0.08, zb + 0.0425), M["black_plastic"], bevel=0.005))
    g(rbox("bench_psu_grille", (0.11, 0.004, 0.06), (0.06, -0.151, zb + 0.0425), M["mesh_black"]))
    # glowing reservoir, front left
    res = V((-0.095, -0.07, zb))
    g(cyl("bench_res_cap_lo", 0.034, 0.012, res + V((0, 0, 0.006)), M["gunmetal"], verts=28, bevel=0.002))
    g(cyl("bench_res_glass", 0.031, 0.17, res + V((0, 0, 0.097)), M["glass_clear"], verts=28))
    g(cyl("bench_res_coolant", 0.026, 0.15, res + V((0, 0, 0.093)), M["led_accent"], verts=24))
    g(cyl("bench_res_cap_hi", 0.034, 0.012, res + V((0, 0, 0.188)), M["gunmetal"], verts=28, bevel=0.002))
    # radiator with two fans hanging from the crossbar
    rz = ztop - 0.06
    g(rbox("bench_radiator", (0.25, 0.03, 0.065), (0, uy - 0.03, rz), M["gunmetal"], bevel=0.003))
    for i in range(2):
        g(ring(f"bench_rad_fan_{i}", 0.028, 0.003, (-0.06 + i * 0.12, uy - 0.046, rz), M["led_accent"],
               rot=(R(90), 0, 0), seg=24, mseg=4))
    # hardline tubing: reservoir → CPU block → radiator → back down
    top = res + V((0, 0, 0.194))
    loop1 = [top, top + V((0, 0, 0.04)), V((top.x, cpu.y - 0.005, top.z + 0.06)), cpu + V((-0.045, -0.005, 0.0)),
             cpu + V((-0.032, -0.005, 0))]
    g(tube("bench_tube_a", loop1, 0.0055, M["led_accent"], res=8, bevel_res=2))
    loop2 = [cpu + V((0.032, -0.005, 0.0)), cpu + V((0.06, -0.006, 0.02)), V((0.0, uy - 0.05, rz - 0.06)),
             V((0.11, uy - 0.045, rz - 0.03))]
    g(tube("bench_tube_b", loop2, 0.0055, M["led_accent"], res=8, bevel_res=2))
    cable_stub(g, M, uy + 0.011, 0.2, x=-0.04)


CASES = {
    "phantom": build_phantom,
    "monolith": build_monolith,
    "showcase": build_showcase,
    "walnut": build_walnut,
    "retro": build_retro,
    "bench": build_bench,
}


# =============================================================== thumbnail

def thumbnail(case_id, obj):
    """Transparent 3/4 product shot for the picker: front + chair side, soft key light."""
    scene = bpy.context.scene
    for o in scene.objects:
        if o.get("preview_only") and o.type == "MESH":
            o.visible_camera = False
    pts = [obj.matrix_world @ V(c) for c in obj.bound_box]
    lo = V((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = V((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    size = max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)

    key = bpy.data.lights.new("thumb_key", "AREA")
    key.size = 0.8
    key.energy = 55
    key.color = (0.85, 0.9, 1.0)
    ko = bpy.data.objects.new("thumb_key", key)
    ko["preview_only"] = True
    lib.link(ko)
    ko.location = centre + V((-1.0, -1.1, 0.9))
    lib.aim(ko, centre)
    fill = bpy.data.lights.new("thumb_fill", "AREA")
    fill.size = 0.6
    fill.energy = 14
    fill.color = (1.0, 0.85, 0.7)
    fo = bpy.data.objects.new("thumb_fill", fill)
    fo["preview_only"] = True
    lib.link(fo)
    fo.location = centre + V((0.9, -0.9, 0.3))
    lib.aim(fo, centre)

    cam = scene.camera
    cam.data.lens = 50
    d = V((-0.62, -1.0, 0.34)).normalized()
    fov = 2 * math.atan(36 / 2 / 50)
    dist = size * 1.22 / (2 * math.tan(fov / 2)) + size * 0.5
    cam.location = centre + d * dist
    lib.aim(cam, centre + V((0, 0, -0.01)))

    r = scene.render
    r.resolution_x, r.resolution_y = 256, 320
    r.film_transparent = True
    r.image_settings.file_format = "WEBP"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.quality = 86
    path = os.path.join(OUT_CASES, f"{case_id}.webp")
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[thumb] {path}  {os.path.getsize(path) / 1024:.0f} KB")
    r.image_settings.file_format = "PNG"
    r.film_transparent = False
    for o in (ko, fo):
        bpy.data.objects.remove(o)
    for o in scene.objects:
        if o.get("preview_only") and o.type == "MESH":
            o.visible_camera = True


# =============================================================== build

def build(case_id):
    lib.reset()
    M = materials()
    g = Group()
    CASES[case_id](g, M)
    stub = [o for o in g.items if o.name.startswith("cable_stub")]
    body = join([o for o in g.items if o not in stub], "pc_case")
    cable = join(stub, "pc_cable_stub")
    root = lib.empty(f"case_{case_id}")
    for n in (body, cable):
        n.parent = root

    pts = [body.matrix_world @ V(c) for c in body.bound_box]
    print(f"[case] {case_id}: x {min(p.x for p in pts):+.3f}..{max(p.x for p in pts):+.3f}  "
          f"y {min(p.y for p in pts):+.3f}..{max(p.y for p in pts):+.3f}  z 0..{max(p.z for p in pts):.3f}  "
          f"tris {lib.triangle_count([body, cable])}")

    lib.preview_rig()
    if os.environ.get("CASE_PREVIEW", "1") != "0":
        lib.preview(f"case-{case_id}", views=("room", "three_quarter"), target=(0, 0, 0.25), distance=1.7,
                    height=0.38)
    if os.environ.get("CASE_THUMB", "1") != "0":
        thumbnail(case_id, body)
    lib.export(f"cases/{case_id}")


os.makedirs(OUT_CASES, exist_ok=True)
only = [c for c in os.environ.get("CASES", "").split(",") if c]
for cid in only or list(CASES):
    build(cid)
