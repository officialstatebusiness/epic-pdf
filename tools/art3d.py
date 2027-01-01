# EPIC PDF: renders the 3D art of the "Glass sky" look, all modelled here from scratch.
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/art3d.py -- web/img [bg] [icons] [small]
# bg    → sky-day.jpg, sky-dusk.jpg (the backdrop: glossy hills, light ribbons, bubbles)
# icons → ico-doc.png … ico-open.png (the eight tool pictures on Home)
# app   → ../../mac/AppIcon.png, the app's own icon (build.sh makes the Mac and Windows sizes from it)
# small → a quick low-size draft of the above
import bpy, math, random, sys, os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0]); os.makedirs(OUT, exist_ok=True)
WHAT = [a for a in args[1:] if a != 'small'] or ['bg', 'icons']
SMALL = 'small' in args

def lin(h):
    def c(v): return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(c(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)

def reset(w, h, samples, transparent):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'METAL'; p.get_devices()
        for d in p.devices: d.use = True
        s.cycles.device = 'GPU'
    except Exception as e:
        print('CPU render', e)
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.transparent_max_bounces = 24
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.film_transparent = transparent
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s

def world_gradient(s, stops, light=1.0):
    nt = s.world.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    bg = nt.nodes.new('ShaderNodeBackground'); out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(tc.outputs['Window'], sep.inputs[0])
    mr.inputs['From Min'].default_value = 0; mr.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Y'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    els = ramp.color_ramp.elements
    while len(els) < len(stops): els.new(0.5)
    for e, (p, c) in zip(els, stops): e.position = p; e.color = lin(c)
    nt.links.new(ramp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = light
    nt.links.new(bg.outputs[0], out.inputs[0])

def mat(name, color, rough=0.12, coat=1.0, metal=0.0, emit=0.0, trans=0.0, ior=1.45):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    def put(k, v):
        if k in b.inputs: b.inputs[k].default_value = v
    put('Base Color', lin(color)); put('Roughness', rough); put('Metallic', metal)
    put('Coat Weight', coat); put('Coat Roughness', 0.04); put('IOR', ior)
    put('Transmission Weight', trans)
    if emit: put('Emission Color', lin(color)); put('Emission Strength', emit)
    return m

def obj(o, m=None, smooth=True):
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        for p in o.data.polygons: p.use_smooth = True
    return o

def box(x, y, z, sx, sy, sz, m, bevel=0.08, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    o = bpy.context.object; o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 6
    o.rotation_euler = rot
    return obj(o, m)

def ball(x, y, z, r, m, scale=(1, 1, 1), seg=96):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=(x, y, z))
    o = bpy.context.object; o.scale = scale
    return obj(o, m)

def cyl(x, y, z, r, d, m, rot=(math.pi / 2, 0, 0), bevel=0.05, verts=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=(x, y, z), rotation=rot)
    o = bpy.context.object
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 5; md.limit_method = 'ANGLE'
    return obj(o, m)

def prism(pts, y, depth, m, bevel=0.05):
    """a flat shape (x,z points) given thickness"""
    n = len(pts)
    v = [(px, y - depth / 2, pz) for px, pz in pts] + [(px, y + depth / 2, pz) for px, pz in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new('p'); me.from_pydata(v, [], f); me.update()
    o = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o)
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 4; md.limit_method = 'ANGLE'
    o.data.materials.append(m)
    return o

def sun(rx, ry, strength, color='ffffff', angle=0.2):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = strength; l.color = lin(color)[:3]; l.angle = angle
    o = bpy.data.objects.new('s', l); o.rotation_euler = (rx, ry, 0); bpy.context.collection.objects.link(o)

def area(loc, power, size, color='ffffff'):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.size = size; l.color = lin(color)[:3]
    o = bpy.data.objects.new('a', l); o.location = loc; bpy.context.collection.objects.link(o)
    o.rotation_euler = Vector((-loc[0], -loc[1], -loc[2])).to_track_quat('-Z', 'Y').to_euler()

def camera(loc, look, ortho=None, lens=70):
    c = bpy.data.cameras.new('c')
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    else: c.lens = lens
    o = bpy.data.objects.new('c', c); o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o); bpy.context.scene.camera = o

# ---------- see-through things: bubbles and ribbons of light ----------
def bubble_mat(tint, rim, strength):
    m = bpy.data.materials.new('bubble'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position = 0.25; els[0].color = (0.015, 0.015, 0.015, 1); els[1].position = 0.97; els[1].color = (strength,) * 3 + (1,)
    nt.links.new(lw.outputs['Facing'], ramp.inputs[0])
    hue = nt.nodes.new('ShaderNodeValToRGB')
    els = hue.color_ramp.elements
    while len(els) < 3: els.new(0.5)
    for e, p, c in zip(els, (0.55, 0.8, 1.0), (tint, rim, 'ffffff')): e.position = p; e.color = lin(c)
    nt.links.new(lw.outputs['Facing'], hue.inputs[0])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(hue.outputs[0], em.inputs[0]); em.inputs[1].default_value = 1.05
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(ramp.outputs[0], mix.inputs[0]); nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m

def bubble(x, z, r, m, y=-2):
    ball(x, y, z, r, m)
    # the window glint of a glossy bubble: a bright oval up left, a small one down right
    g = mat('glint', 'ffffff', emit=1.2)
    a = ball(x - r * 0.40, y - r, z + r * 0.46, r * 0.17, g, scale=(1.45, 0.12, 0.8), seg=32); a.rotation_euler = (0, -0.7, 0)
    ball(x + r * 0.42, y - r, z - r * 0.46, r * 0.055, g, scale=(1, 0.12, 1), seg=24)

def ribbon(ctrl, width, color, alpha, y, twist=1.0, phase=0.0):
    """a sheet of light following a cubic curve: soft at the ends, brightest along one edge"""
    n, k = 160, 24
    P = [Vector((px, 0, pz)) for px, pz in ctrl]
    verts, faces, al = [], [], []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        p = P[0] * u**3 + P[1] * 3 * u * u * t + P[2] * 3 * u * t * t + P[3] * t**3
        d = (P[1] - P[0]) * 3 * u * u + (P[2] - P[1]) * 6 * u * t + (P[3] - P[2]) * 3 * t * t
        nrm = Vector((-d.z, 0, d.x)).normalized()
        w = width * (0.68 + 0.32 * math.sin(t * math.pi * 2 * twist + phase))
        for j in range(k + 1):
            v = j / k
            q = p + nrm * (v - 0.5) * w
            verts.append((q.x, y, q.z))
            al.append(alpha * math.sin(math.pi * t) ** 0.8 * (v ** 3 * 0.92 + 0.05 + (0.55 if j == k - 1 else 0)))
    for i in range(n):
        for j in range(k):
            a = i * (k + 1) + j
            faces.append((a, a + k + 1, a + k + 2, a + 1))
    me = bpy.data.meshes.new('r'); me.from_pydata(verts, [], faces); me.update()
    at = me.attributes.new('al', 'FLOAT', 'POINT')
    for i, v in enumerate(al): at.data[i].value = v
    m = bpy.data.materials.new('rib'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); an = nt.nodes.new('ShaderNodeAttribute'); an.attribute_name = 'al'
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = lin(color)
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(an.outputs['Fac'], mix.inputs[0]); nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    o = bpy.data.objects.new('r', me); bpy.context.collection.objects.link(o); o.data.materials.append(m)
    o.visible_shadow = False
    return o

def emit_nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')

def mat_flat(color, alpha):
    m, nt, out, em = emit_nodes('flat'); em.inputs[0].default_value = lin(color)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mix = nt.nodes.new('ShaderNodeMixShader'); mix.inputs[0].default_value = alpha
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs[0])
    return m

def hill_mat(cols, crest):
    """deep at the foot, bright at the crest, with a narrow gloss line just under the top edge"""
    m, nt, out, em = emit_nodes('hill')
    geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = crest - 2.6; mr.inputs['From Max'].default_value = crest + 0.1
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    body = nt.nodes.new('ShaderNodeValToRGB'); els = body.color_ramp.elements
    while len(els) < 3: els.new(0.5)
    for e, (p, c) in zip(els, [(0.0, cols[0]), (0.6, cols[1]), (1.0, cols[2])]): e.position = p; e.color = lin(c)
    nt.links.new(mr.outputs[0], body.inputs[0])
    # light caught along the silhouette, the way a rounded glossy thing shows it
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    rim = nt.nodes.new('ShaderNodeValToRGB'); els = rim.color_ramp.elements
    els[0].position = 0.62; els[0].color = (0, 0, 0, 1); els[1].position = 1.0; els[1].color = (1, 1, 1, 1)
    nt.links.new(lw.outputs['Facing'], rim.inputs[0])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    nt.links.new(rim.outputs[0], mix.inputs['Factor']); nt.links.new(body.outputs[0], mix.inputs['A'])
    mix.inputs['B'].default_value = lin(cols[2])
    nt.links.new(mix.outputs['Result'], em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0])
    return m

# ---------- the backdrop ----------
def backdrop(dusk):
    w, h = (960, 600) if SMALL else (2560, 1600)
    s = reset(w, h, 24 if SMALL else 96, False)
    if dusk:
        world_gradient(s, [(0.0, '0b4f66'), (0.3, '0a5c86'), (0.62, '0a3766'), (1.0, '071a3c')])
    else:
        world_gradient(s, [(0.0, 'eafcff'), (0.28, 'bfefff'), (0.6, '55c2f4'), (1.0, '1273d4')])
    camera((0, -30, 0), (0, 0, 0), ortho=16)   # the frame runs x -8…8, z -5…5
    sun(math.radians(48), math.radians(-30), 2.2 if dusk else 3.0, angle=0.35)
    area((-7, -8, 3), 250 if dusk else 500, 5)
    area((8, -3, 6), 200, 2, '9fe8ff')

    # ribbons of light sweeping across the upper sky
    C1, C2, C3 = ('35d6ff', '7cffb8', '9b8cff') if dusk else ('ffffff', 'd9fff0', '8ff0ff')
    ribbon([(-10, 0.2), (-4, 5.6), (1, 0.6), (10, 4.4)], 2.4, C1, 0.55 if dusk else 0.66, 4, 1.4, 0.4)
    ribbon([(-10, -0.9), (-3, 4.2), (3, -0.4), (10, 3.0)], 1.5, C2, 0.50 if dusk else 0.70, 3.5, 1.1, 1.3)
    ribbon([(-10, 1.8), (-2, 5.2), (3, 2.0), (10, 5.6)], 0.9, C3, 0.55, 3, 1.8, 0.9)
    for i, off in enumerate((0.0, 0.22, 0.46)):   # hair-fine lines riding the sweep
        ribbon([(-10, -1.4 - off), (-3, 3.4 - off), (3, -1.2 - off * 2), (10, 2.2 - off)], 0.045, 'ffffff', 0.9 - i * 0.2, 2.5, 0.5, 1.5)

    # glossy rounded hills along the foot, far to near: lit from the crest down, with a gel highlight band
    far = ('0c3147', '11536b', '7fe0f0') if dusk else ('2a9fc4', '6fd3e6', 'e6fdff')
    mid = ('073a36', '0f6a55', '7fffd0') if dusk else ('0f8a55', '45c65a', 'e4ffc8')
    near = ('06331f', '157a3e', 'a6ff8f') if dusk else ('2f8f14', '7fd023', 'f4ffc0')
    for x, y, z, r, sx, c in [(-5.6, 9, -9.3, 6.4, 1.5, far), (6.2, 8, -9.9, 6.8, 1.4, far), (3.8, 5, -10.5, 6.6, 1.7, mid), (-6.4, 2, -10.8, 6.8, 1.6, near)]:
        ball(x, y, z, r, hill_mat(c, z + r), scale=(sx, 0.5, 1))

    # flat 2D touches laid over the 3D: thin rings and a patch of dots, in the early screen-design manner
    flat = mat_flat('ffffff', 0.55 if dusk else 0.75)
    for cx, cz, radii in [(-6.6, 2.9, (0.55, 0.8, 0.86)), (6.9, -2.1, (0.75, 1.05, 1.45, 1.5))]:
        for i, r in enumerate(radii):
            bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.022 if i % 2 == 0 else 0.009, major_segments=160, location=(cx, -1, cz), rotation=(math.pi / 2, 0, 0))
            o = obj(bpy.context.object, flat); o.visible_shadow = False
    for ox, oz in [(5.4, 3.7), (-7.75, -2.55)]:
        for i in range(14):
            for j in range(6):
                if (i + j) % 7 == 3: continue
                bpy.ops.mesh.primitive_circle_add(vertices=12, radius=0.028, fill_type='NGON', location=(ox + i * 0.14, -1, oz + j * 0.14), rotation=(math.pi / 2, 0, 0))
                o = obj(bpy.context.object, flat, False); o.visible_shadow = False

    # bubbles, gathered at the sides so the middle stays calm for the app
    b = bubble_mat('2a9fd8', 'b9f6ff', 0.85) if dusk else bubble_mat('5fd0ff', 'e8fbff', 0.95)
    b2 = bubble_mat('5ac8a0', 'd8b8ff', 0.8) if dusk else bubble_mat('7fe8c0', 'f3d8ff', 0.9)
    for x, z, r, m in [(-7.0, -0.9, 0.95, b), (-6.0, 0.55, 0.42, b2), (-7.3, 1.45, 0.24, b), (-5.7, -2.2, 0.22, b),
                       (7.15, 0.9, 0.72, b2), (6.5, -0.4, 0.3, b), (7.45, -1.55, 0.45, b), (5.9, 2.55, 0.17, b),
                       (-4.6, 3.6, 0.2, b2), (3.9, 4.15, 0.28, b)]:
        bubble(x, z, r, m)
    s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 90
    s.render.filepath = os.path.join(OUT, 'sky-dusk.jpg' if dusk else 'sky-day.jpg')
    bpy.ops.render.render(write_still=True)

# ---------- the eight tool pictures ----------
def icon(name, build):
    px = 160 if SMALL else 320
    s = reset(px, px, 24 if SMALL else 128, True)
    world_gradient(s, [(0.0, '8fb8d8'), (0.5, 'dff0fb'), (1.0, 'ffffff')], 0.75)
    camera((3.6, -12, 4.2), (0, 0, 0), ortho=3.7)
    sun(math.radians(40), math.radians(-35), 2.4, angle=0.5)
    area((-4, -5, 3), 160, 3); area((4, 1, 4), 120, 2, 'bfefff')
    build()
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    s.render.filepath = os.path.join(OUT, f'ico-{name}.png')
    bpy.ops.render.render(write_still=True)

white = lambda: mat('white', 'f4fbff', rough=0.15)
def sheet_of_paper(body, fold):
    pts = [(-0.95, -1.3), (0.95, -1.3), (0.95, 0.75), (0.4, 1.3), (-0.95, 1.3)]
    prism(pts, 0, 0.3, body, 0.07)
    prism([(0.4, 1.3), (0.95, 0.75), (0.4, 0.75)], -0.2, 0.14, fold, 0.04)

def i_doc():
    sheet_of_paper(mat('b', '1f86e8'), mat('f', 'bfe6ff'))
    w = white()
    for i, z in enumerate((0.42, 0.04, -0.34, -0.72)):
        wid = 1.3 if i < 3 else 0.8
        box(-0.65 + wid / 2, -0.19, z, wid, 0.1, 0.17, w, 0.07)

def i_sheet():
    box(0, 0.05, 0, 2.3, 0.3, 2.3, mat('b', '18a45c'), 0.22)
    w, g = white(), mat('g', 'b4f04a')
    for c in range(3):
        for r in range(3):
            box(-0.64 + c * 0.64, -0.17, 0.64 - r * 0.64, 0.55, 0.2, 0.55, g if r == 0 else w, 0.1)

def i_slides():
    box(0, 0, 0.28, 2.5, 0.28, 1.75, mat('b', 'ff8a1f'), 0.18)
    box(0, -0.15, 0.3, 2.14, 0.08, 1.4, white(), 0.06)
    prism([(-0.32, -0.14), (0.45, 0.3), (-0.32, 0.74)], -0.3, 0.26, mat('p', 'ff6a00'), 0.07)
    m = mat('m', 'c9d8e6', metal=0.8, rough=0.2)
    cyl(0, 0.05, -0.92, 0.11, 0.75, m, rot=(0, 0, 0))
    box(0, 0, -1.31, 1.35, 0.55, 0.16, m, 0.08)

def i_design():
    box(0.55, 0.35, -0.45, 1.2, 1.2, 1.2, mat('c', '8a45f0'), 0.16, rot=(0, 0, 0.35))
    ball(-0.55, -0.35, 0.35, 0.82, mat('s', 'ff3d9a', rough=0.08))
    bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=0.62, depth=1.2, location=(-0.35, -0.75, -0.75))
    o = bpy.context.object; md = o.modifiers.new('b', 'BEVEL'); md.width = 0.1; md.segments = 5; md.limit_method = 'ANGLE'
    obj(o, mat('k', 'ffc21f'))

def i_pdf():
    sheet_of_paper(mat('b', 'e8362c'), mat('f', 'ffc2b8'))
    w = white()
    box(-0.12, -0.19, 0.45, 1.05, 0.1, 0.18, w, 0.07); box(-0.3, -0.19, 0.08, 0.7, 0.1, 0.18, w, 0.07)
    cu = bpy.data.curves.new('sig', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.065; cu.bevel_resolution = 8; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    pts = [(-0.62, -0.85), (-0.3, -0.4), (-0.05, -0.85), (0.25, -0.6), (0.62, -0.75)]
    sp.bezier_points.add(len(pts) - 1)
    for p, (x, z) in zip(sp.bezier_points, pts): p.co = (x, -0.24, z); p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('sig', cu); bpy.context.collection.objects.link(o); cu.materials.append(w)

def i_photo():
    box(0, 0.05, 0, 2.55, 0.32, 2.05, mat('f', '7048e8'), 0.2)
    box(0, -0.13, 0, 2.17, 0.08, 1.67, mat('sky', '7fd4ff', emit=0.15), 0.06)
    ball(-0.55, -0.2, 0.4, 0.26, mat('sun', 'ffd21f', emit=0.35), scale=(1, 0.45, 1))
    prism([(-1.05, -0.8), (-0.3, 0.1), (0.45, -0.8)], -0.24, 0.16, mat('h1', '22b573'), 0.06)
    prism([(-0.25, -0.8), (0.5, 0.35), (1.05, -0.45), (1.05, -0.8)], -0.27, 0.12, mat('h2', '7ed321'), 0.05)

def i_video():
    body = mat('b', '10b5c9')
    box(-0.25, 0, -0.15, 1.85, 0.75, 1.4, body, 0.24)
    prism([(0.66, -0.15), (1.42, 0.45), (1.42, -0.75)], 0, 0.55, mat('l', '0b7f96'), 0.1)
    for x, r in ((-0.72, 0.42), (0.2, 0.34)):
        cyl(x, 0, 0.55 + r * 0.72, r, 0.34, white())
        cyl(x, -0.19, 0.55 + r * 0.72, r * 0.35, 0.1, mat('hub', '0b7f96'))
    cyl(-0.3, -0.43, -0.15, 0.38, 0.16, white()); ball(-0.3, -0.5, -0.15, 0.24, mat('lens', '12355c', rough=0.03), scale=(1, 0.5, 1))

def i_open():
    back = mat('b', 'e59a12'); front = mat('f', 'ffc233')
    prism([(-1.25, -1.0), (1.25, -1.0), (1.25, 0.7), (0.05, 0.7), (-0.2, 1.0), (-1.25, 1.0)], 0.3, 0.24, back, 0.1)
    box(0.05, 0.02, 0.12, 2.0, 0.1, 1.45, white(), 0.04, rot=(0, 0.09, 0))
    o = prism([(-1.38, -1.05), (1.18, -1.05), (1.38, 0.38), (-1.18, 0.38)], -0.28, 0.24, front, 0.1)

# ---------- the app's own icon: the glossy page with the E, on a piece of the sky ----------
def i_app():
    sheet_of_paper(mat('b', 'e8362c'), mat('f', 'ffc2b8'))
    w = white()
    box(-0.43, -0.22, -0.22, 0.32, 0.18, 1.6, w, 0.1)                          # the spine of the E
    for z, wid in ((0.45, 0.98), (-0.22, 0.76), (-0.89, 1.1)):                # its three arms
        box(-0.59 + wid / 2, -0.221, z, wid, 0.181, 0.27, w, 0.1)

def app_icon():
    """mac/AppIcon.png, 1024 px on the Mac icon grid: sky, two hills, bubbles, and the 3D page over them"""
    import numpy as np
    N = 1024
    tmp = os.path.join(bpy.app.tempdir, 'page.png')
    s = reset(N, N, 24 if SMALL else 128, True)
    world_gradient(s, [(0.0, '8fb8d8'), (0.5, 'dff0fb'), (1.0, 'ffffff')], 0.75)
    camera((3.6, -12, 4.2), (0, 0, 0), ortho=4.35)
    sun(math.radians(40), math.radians(-35), 2.4, angle=0.5)
    area((-4, -5, 3), 160, 3); area((4, 1, 4), 120, 2, 'bfefff')
    i_app()
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    s.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp)
    page = np.array(img.pixels[:], dtype=np.float32).reshape(N, N, 4)[::-1]      # top row first

    y, x = np.mgrid[0:N, 0:N].astype(np.float32) + 0.5
    rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
    cover = lambda d: np.clip(0.5 - d, 0, 1)                                    # smooth edge from a distance
    def grad(v, stops):
        return np.stack([np.interp(v, [p for p, _ in stops], [rgb(c)[k] for _, c in stops]) for k in range(3)], -1).astype(np.float32)
    def paint(base, col, a): return base + (col - base) * a[..., None]
    def tile(inset, r):
        qx = np.abs(x - 512) - (412 - inset - r); qy = np.abs(y - 512) - (412 - inset - r)
        return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    sky = grad((y - 100) / 824, [(0, '1273d4'), (0.4, '55c2f4'), (0.72, 'bfefff'), (1, 'eafcff')])
    def hill(base, cx, cy, rx, ry, cols):
        d = (np.hypot((x - cx) / rx, (y - cy) / ry) - 1) * ry
        depth = np.clip((y - (cy - ry)) / 260, 0, 1)
        return paint(base, grad(depth, [(0, cols[0]), (0.35, cols[1]), (1, cols[2])]), cover(d))
    sky = hill(sky, 770, 1090, 520, 360, ('e4ffc8', '45c65a', '0f8a55'))
    sky = hill(sky, 230, 1110, 560, 330, ('f4ffc0', '7fd023', '2f8f14'))
    def bubble2d(base, cx, cy, r):
        d = np.hypot(x - cx, y - cy); inside = cover(d - r)
        base = paint(base, rgb('e8fbff'), inside * (0.12 + 0.8 * np.clip(d / r, 0, 1) ** 6))
        u = ((x - (cx - r * 0.36)) * 0.77 - (y - (cy - r * 0.42)) * 0.64) / (r * 0.27)
        v = ((x - (cx - r * 0.36)) * 0.64 + (y - (cy - r * 0.42)) * 0.77) / (r * 0.15)
        base = paint(base, rgb('ffffff'), cover((np.hypot(u, v) - 1) * r * 0.15))
        return paint(base, rgb('ffffff'), cover(np.hypot(x - cx - r * 0.42, y - cy - r * 0.46) - r * 0.07))
    sky = bubble2d(sky, 226, 300, 78); sky = bubble2d(sky, 804, 636, 54); sky = bubble2d(sky, 206, 432, 27)
    # the split highlight of a gel button across the top, and a bright rim
    gel = cover((np.hypot((x - 512) / 640, (y - 10) / 400) - 1) * 400) * cover(tile(16, 172))
    sky = paint(sky, rgb('ffffff'), gel * np.interp((y - 116) / 300, [0, 1], [0.5, 0.06]).astype(np.float32))
    sky = paint(sky, rgb('ffffff'), cover(tile(0, 186)) * (1 - cover(tile(7, 180))) * 0.65)
    # a soft shadow under the page, then the page
    sh = np.exp(-(((x - 520) / 240) ** 4 + ((y - 842) / 34) ** 2))
    sky = paint(sky, rgb('0a4a2a'), sh * 0.34)
    sky = paint(sky, page[..., :3], page[..., 3])

    mask = cover(tile(0, 186))
    # a faint drop shadow outside the tile, as other Mac icons have
    qx = np.abs(x - 512) - 226; qy = np.abs(y - 524) - 226
    drop = np.clip(1 - (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - 186) / 26, 0, 1) ** 2 * 0.26
    a = mask + drop * (1 - mask)
    out = np.dstack([sky * (mask / np.maximum(a, 1e-6))[..., None], a]).astype(np.float32)
    res = bpy.data.images.new('icon', N, N, alpha=True)
    res.pixels = out[::-1].ravel()
    res.filepath_raw = os.path.abspath(os.path.join(OUT, '..', '..', 'mac', 'AppIcon.png')); res.file_format = 'PNG'; res.save()

if 'app' in WHAT:
    app_icon()
if 'bg' in WHAT:
    backdrop(False); backdrop(True)
if 'icons' in WHAT:
    for n, f in dict(doc=i_doc, sheet=i_sheet, slides=i_slides, design=i_design, pdf=i_pdf, photo=i_photo, video=i_video, open=i_open).items():
        icon(n, f)
print('ART DONE', OUT)
