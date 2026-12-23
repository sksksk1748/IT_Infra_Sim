"""建模與匯出的共用工具。

座標一律用遊戲的習慣寫：x 右、y 上、z 前（公尺）。進 Blender 時才轉成 z 朝上。
每個零件是一個物件，帶三個自訂屬性：
  bone  屬於哪個關節（遊戲的著色器依它轉動手腳）
  style 屬於哪種造型（0 = 一定顯示；其他值只有選到該造型的人才顯示）
材質名稱決定顏色槽：slot 0 是固定色，其他由遊戲每個人／每台車各自上色。
"""
import base64
import json
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

PALETTE = {}  # 材質名稱 → (sRGB 三個 byte, slot)


def to_b(p):
    return Vector((p[0], -p[2], p[1]))


def to_g(v):
    return (v[0], v[2], -v[1])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    PALETTE.clear()


def material(name, hexcol, slot=0, rough=0.7):
    """hexcol：固定色；slot 1～7 由遊戲上色，這裡的顏色只給 Blender 預覽用；slot 8 以上是燈，熄燈時就是這個顏色"""
    rgb = tuple(int(hexcol[i:i + 2], 16) for i in (1, 3, 5))
    PALETTE[name] = (rgb, slot)
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    lin = [((c / 255 + 0.055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92 for c in rgb] + [1]
    m.diffuse_color = lin
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = lin
    b.inputs['Roughness'].default_value = rough
    return m


def collection(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def obj_from_bm(bm, name, coll, mats, bone=0, style=0, angle=40, recalc=True):
    """recalc=False：不是封閉的面（屋頂、窗戶），朝哪一面由呼叫的人自己決定"""
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(bpy.data.materials[m])
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    ob['bone'] = bone
    ob['style'] = style
    ob['angle'] = angle
    collection(coll).objects.link(ob)
    return ob


def ring_pts(n, rx, rz, e=2.0, phase=0.5):
    """超橢圓一圈：e = 2 是橢圓，越大越方"""
    out = []
    for i in range(n):
        a = (i + phase) / n * math.tau
        c, s = math.cos(a), math.sin(a)
        r = (abs(c) ** e + abs(s) ** e) ** (-1 / e)
        out.append((rx * r * c, rz * r * s))
    return out


def loft_bm(rings, n=8, axis='y', phase=0.5, caps=True, mat_of=None):
    """rings：[(軸向位置, rx, rz, cx, cz, e)]，沿 axis 疊起來；mat_of(段) → 材質編號"""
    bm = bmesh.new()
    loops = []
    for r in rings:
        h, rx, rz = r[0], r[1], r[2]
        cx = r[3] if len(r) > 3 else 0
        cz = r[4] if len(r) > 4 else 0
        e = r[5] if len(r) > 5 else 2.0
        vs = []
        for (u, w) in ring_pts(n, rx, rz, e, phase):
            p = (cx + u, h, cz + w) if axis == 'y' else (h, cx + u, cz + w) if axis == 'x' else (cx + u, cz + w, h)
            vs.append(bm.verts.new(to_b(p)))
        loops.append(vs)
    for k in range(len(loops) - 1):
        a, b = loops[k], loops[k + 1]
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            f.material_index = mat_of(k) if mat_of else 0
    if caps:
        f = bm.faces.new(loops[0]); f.material_index = mat_of(0) if mat_of else 0
        f = bm.faces.new(loops[-1]); f.material_index = mat_of(len(loops) - 2) if mat_of else 0
    return bm


def box_bm(cx, cy, cz, sx, sy, sz, bevel=0.0, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(to_b((cx, cy, cz))) @ Matrix.Diagonal((sx, sz, sy, 1)), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect='EDGES')
    return bm


def mirror_x(ob, name, bone=None):
    """左右對稱的另一半（手、腳、後照鏡）"""
    me = ob.data.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    for v in bm.verts:
        v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o2 = bpy.data.objects.new(name, me)
    for k in ('bone', 'style', 'angle'):
        o2[k] = ob[k]
    if bone is not None:
        o2['bone'] = bone
    ob.users_collection[0].objects.link(o2)
    return o2


def baked(ob):
    """套用修改器、依角度分出銳邊、切成三角形之後的網格"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    me.transform(ob.matrix_world)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(ob.get('angle', 40)))
    normals = [tuple(c.vector) for c in me.corner_normals]
    me.calc_loop_triangles()
    tris = [(tuple(t.loops), t.material_index) for t in me.loop_triangles]
    co = [v.co.copy() for v in me.vertices]
    lv = [l.vertex_index for l in me.loops]
    mats = [m.name for m in me.materials]
    return {'co': co, 'n': normals, 'tris': tris, 'lv': lv, 'mats': mats, 'bone': ob.get('bone', 0), 'style': ob.get('style', 0)}


def occluder(parts, ground=True):
    vs, fs = [], []
    for p in parts:
        k = len(vs)
        vs += p['co']
        fs += [tuple(k + p['lv'][l] for l in t[0]) for t in p['tris']]
    if ground:
        k = len(vs)
        vs += [Vector((-60, -60, 0)), Vector((60, -60, 0)), Vector((60, 60, 0)), Vector((-60, 60, 0))]
        fs += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    return BVHTree.FromPolygons(vs, fs)


_rnd = random.Random(7)
_DIRS = []
for _i in range(128):
    _u = (_i + 0.5) / 128
    _a = _i * math.pi * (3 - math.sqrt(5))
    _r = math.sqrt(_u)
    _DIRS.append((_r * math.cos(_a), _r * math.sin(_a), math.sqrt(1 - _u)))


def ambient(bvh, p, n, dist):
    """這一點有多少光照得進來（0 全暗、1 全亮）：往法線那一側射出 128 條光線"""
    n = Vector(n).normalized()
    t = n.orthogonal().normalized()
    b = n.cross(t)
    o = p + n * 0.012
    hit = 0.0
    for d in _DIRS:
        w = t * d[0] + b * d[1] + n * d[2]
        h = bvh.ray_cast(o, w, dist)
        if h[0] is not None:
            hit += 1 - h[3] / dist
    return 1 - hit / len(_DIRS)


FAST = False   # 只算預覽圖時不需要打包


def pack(objs, dist=0.5, strength=0.7, ground=True, extra=()):
    """把一組零件打包成遊戲讀的格式（位置 int16、法線 int8、顏色 + 陰影 uint8），extra 只用來擋光"""
    if FAST:
        return {}
    parts = [baked(o) for o in objs]
    lit = {}
    for st in sorted({p['style'] for p in parts}):
        group = [p for p in parts if p['style'] in (0, st)] + [baked(o) for o in extra]
        lit[st] = occluder(group, ground)
    keys, V, idx = {}, [], []
    for p in parts:
        bvh = lit[p['style']]
        for loops, mi in p['tris']:
            rgb, slot = PALETTE[p['mats'][mi]] if p['mats'] else ((255, 255, 255), 0)
            for l in loops:
                c, n = p['co'][p['lv'][l]], p['n'][l]
                g, gn = to_g(c), to_g(n)
                key = (tuple(round(x, 4) for x in g), tuple(round(x, 1) for x in gn), rgb, slot, p['bone'], p['style'])
                k = keys.get(key)
                if k is None:
                    k = keys[key] = len(V)
                    ao = 1 if slot >= 10 else 1 - (1 - ambient(bvh, c, n, dist)) * strength   # 自己會亮的不必算陰影
                    V.append((g, gn, (255, 255, 255) if 0 < slot < 8 else rgb, ao, p['bone'], slot, p['style']))
                idx.append(k)
    size = max(abs(x) for v in V for x in v[0])
    pos, nor, col, info = bytearray(), bytearray(), bytearray(), bytearray()
    for g, gn, rgb, ao, bone, slot, style in V:
        for x in g:
            pos += int(round(x / size * 32767)).to_bytes(2, 'little', signed=True)
        for x in gn:
            nor += max(-127, min(127, int(round(x * 127)))).to_bytes(1, 'little', signed=True)
        col += bytes([rgb[0], rgb[1], rgb[2], int(round(ao * 255))])
        info += bytes([bone, slot, style])
    ix = bytearray()
    for i in idx:
        ix += i.to_bytes(2, 'little')
    b64 = lambda b: base64.b64encode(bytes(b)).decode()
    return {'v': len(V), 't': len(idx) // 3, 'size': round(size, 5), 'pos': b64(pos), 'nor': b64(nor), 'col': b64(col), 'info': b64(info), 'idx': b64(ix)}


def write_js(path, assets, script='build.py', extend=False):
    """extend：加進已經載入的 G.MODELS，不蓋掉別的模型"""
    lines = [f'/* 由 tools/blender/{script} 產生，請勿手動修改；要改模型就改腳本再重新匯出 */', '(function (G) {', "  'use strict';", '  G.MODELS = Object.assign(G.MODELS || {}, {' if extend else '  G.MODELS = {']
    for name, a in assets.items():
        body = ', '.join(f'{k}: {json.dumps(v)}' for k, v in a.items())
        lines.append(f'    {name}: {{ {body} }},')
    lines += ['  });' if extend else '  };', '})(window.G = window.G || {});', '']
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines))


# ---------- 預覽算圖 ----------
def preview(path, cam, target, res=(1200, 800), lens=50, samples=48):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'OPTIX'
        pr.get_devices()
        for d in pr.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e:  # 沒有 GPU 就用 CPU
        print('GPU off:', e)
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = res
    if not bpy.data.objects.get('PreviewCam'):
        w = bpy.data.worlds.new('PreviewWorld')
        sc.world = w
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.74, 0.86, 1)
        w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
        sun = bpy.data.objects.new('PreviewSun', bpy.data.lights.new('PreviewSun', 'SUN'))
        sun.data.energy = 2.6
        sun.data.angle = 0.12
        sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(-28))
        collection('Preview').objects.link(sun)
        material('previewGround', '#8fa58a', 0, 0.95)
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
        obj_from_bm(bm, 'PreviewGround', 'Preview', ['previewGround'])
        c = bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam'))
        collection('Preview').objects.link(c)
        sc.camera = c
    c = bpy.data.objects['PreviewCam']
    c.data.lens = lens
    c.location = to_b(cam)
    c.rotation_euler = (to_b(target) - to_b(cam)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------- 遠景用的簡化模型 ----------
def simplify(objs, ratio, skip=(), keep=None):
    """每個零件用 Decimate 減面，skip 裡的小零件直接不要；keep：{名稱開頭: 專用比例}"""
    out = []
    for o in objs:
        if any(o.name.startswith(s) for s in skip):
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.name = o.name + '.lo'
        collection('Low').objects.link(c)
        r = next((v for k, v in (keep or {}).items() if o.name.startswith(k)), ratio)
        if r < 1:
            m = c.modifiers.new('lo', 'DECIMATE')
            m.ratio = r
        c['angle'] = 60
        out.append(c)
    return out
