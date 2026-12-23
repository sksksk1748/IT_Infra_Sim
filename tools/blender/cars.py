"""四輪以上的車：轎車、計程車、休旅車、廂型車、公車。低面數卡通、圓胖比例。車頭朝 +z，輪子底部在 y = 0。

每種車一份規格（橫斷面、車室、輪子位置…），用同一套流程產生。
顏色槽：1 = 車漆（遊戲裡每台不同色）、8 = 頭燈、9 = 尾燈、10 = 自己會亮的招牌；0 = 固定色。
輪子只做一顆，遊戲裡縮放成各車的大小，而且會轉。
"""
import math

import bmesh
import bpy
from mathutils import Matrix

import kit
from kit import box_bm, collection, loft_bm, material, mirror_x, obj_from_bm, to_b, to_g

WR, WW = 0.35, 0.24   # 標準輪子的半徑、寬度


def materials():
    material('paint', '#c8453b', 1, 0.35); material('trim', '#23282d'); material('arch', '#121517'); material('glass', '#263642', 0, 0.15)
    material('tire', '#1b1e21', 0, 0.9); material('rim', '#c9ced3', 0, 0.35); material('hub', '#8b9298'); material('plate', '#f1f1ec'); material('grille', '#15191d')
    material('white', '#e9ecee', 0, 0.4); material('chrome', '#aab1b7', 0, 0.3); material('seat', '#1f2226', 0, 0.8)
    material('lampF', '#e9e4d2', 8); material('lampR', '#b8281f', 9); material('sign', '#fff0b8', 10); material('led', '#ffb13b', 10)


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear()
    ob.data = me


def cut_arches(ob, axles, x, r, seg=12):
    """用布林把輪拱挖空，內側是黑色"""
    cut = bmesh.new()
    for z in axles:
        for s in (-1, 1):
            c = loft_bm([(s * (x - 0.28), r, r, WR + (r - 0.43) * 0.9, z), (s * (x + 0.5), r, r, WR + (r - 0.43) * 0.9, z)], seg, axis='x', phase=0)
            m = bpy.data.meshes.new('t')
            c.to_mesh(m)
            c.free()
            cut.from_mesh(m)
    co = obj_from_bm(cut, 'archCut', 'Tmp', ['arch'])
    m = ob.modifiers.new('arches', 'BOOLEAN')
    m.operation, m.object, m.solver, m.material_mode = 'DIFFERENCE', co, 'EXACT', 'TRANSFER'
    apply_mods(ob)
    bpy.data.objects.remove(co)


def shell(name, coll, st, crown=0.035, trim=0.10):
    """下車身：沿車長排橫斷面 (z, 半寬, 底, 腰線高, 上緣內縮)；最下面 trim 高的一圈是黑色塑膠"""
    bm = bmesh.new()
    rows = []
    for (z, w, lo, hi, ins) in st:
        half = [(0.0, lo), (w - 0.10, lo), (w - 0.015, lo + trim), (w, (lo + trim + hi) / 2 - 0.02), (w - 0.03, hi - 0.10), (w - ins, hi), (0.0, hi + crown)]
        ring = half + [(-x, y) for (x, y) in half[-2:0:-1]]
        rows.append([bm.verts.new(to_b((x, y, z))) for (x, y) in ring])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            f.material_index = 1 if i in (0, 1, n - 2, n - 1) else 0
    for r in (rows[0], rows[-1]):
        bm.faces.new(r)
    return obj_from_bm(bm, name, coll, ['paint', 'trim', 'arch'], angle=38)


def glaze(bm, faces, thick, depth=-0.014):
    """把這些面往內縮一圈變成玻璃"""
    faces = [f for f in faces if f.is_valid]
    bmesh.ops.inset_individual(bm, faces=faces, thickness=thick, depth=depth, use_even_offset=True)
    return faces


def cabin(name, coll, y0, y1, wb, wt, zb, zt, pillars, bevel=0.10, frame=0.035):
    """車室：梯形盒子，柱子和車頂是車漆色，四周內嵌深色玻璃；pillars = 側窗之間柱子的 z"""
    bm = bmesh.new()
    lo = [bm.verts.new(to_b(p)) for p in ((-wb, y0, zb[0]), (wb, y0, zb[0]), (wb, y0 - 0.02, zb[1]), (-wb, y0 - 0.02, zb[1]))]
    hi = [bm.verts.new(to_b(p)) for p in ((-wt, y1 - 0.02, zt[0]), (wt, y1 - 0.02, zt[0]), (wt, y1, zt[1]), (-wt, y1, zt[1]))]
    for i in range(4):
        bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
    bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2], offset=bevel, segments=2, profile=0.6, affect='EDGES')
    walls = [f for f in sorted(bm.faces, key=lambda f: -f.calc_area())[:5] if f.normal.z < 0.9]
    glass = []
    for f in walls:
        group = {f}
        if abs(f.normal.x) > 0.7:
            for z in pillars:
                g = list(group) + list({e for q in group for e in q.edges}) + list({v for q in group for v in q.verts})
                r = bmesh.ops.bisect_plane(bm, geom=g, plane_co=to_b((0, 0, z)), plane_no=to_b((0, 0, 1)))
                group |= {x for x in r['geom'] if isinstance(x, bmesh.types.BMFace)}
                group = {q for q in group if q.is_valid}
        glass += list(group)
    glass = glaze(bm, glass, frame)
    for f in bm.faces:
        f.material_index = 0
    for f in glass:
        f.material_index = 1
    return obj_from_bm(bm, name, coll, ['paint', 'glass'], angle=32)


def on_surface(objs, x, y, front):
    """從車頭 / 車尾正前方打一條線，找車燈、車牌該貼的位置"""
    bvh = kit.occluder([kit.baked(o) for o in objs], ground=False)
    s = 1 if front else -1
    h = bvh.ray_cast(to_b((x, y, 20 * s)), to_b((0, 0, -s)))
    return to_g(h[0])[2]


def adder(coll, out):
    def add(bm, name, mats, angle=40, mirror=False):
        o = obj_from_bm(bm, name, coll, mats, angle=angle)
        out.append(o)
        if mirror:
            out.append(mirror_x(o, name + '.R'))
        return o
    return add


def fittings(add, base, S):
    """車頭車尾的小零件：水箱罩、車牌、保險桿、後照鏡、門把、車燈"""
    zf, zr = on_surface(base, 0, S['grille'][0], True), on_surface(base, 0, S['plateR'], False)
    gy, gw, gh = S['grille']
    add(box_bm(0, gy, zf - 0.02, gw, gh, 0.07), 'grille', ['grille'])
    add(box_bm(0, S['plateF'], zf - 0.02, 0.44, 0.10, 0.11), 'plate.F', ['plate'])
    add(box_bm(0, S['plateR'], zr + 0.02, 0.44, 0.13, 0.08), 'plate.R', ['plate'])
    for nm, (y, w, h, z) in (('bumper.F', S['bumperF']), ('bumper.R', S['bumperR'])):
        add(box_bm(0, y, z, w, h, 0.24, 0.05, 1), nm, ['trim'])
    x, y, z = S['mirror']
    add(box_bm(x, y, z, 0.20, S.get('mirrorH', 0.13), 0.09), 'mirror', ['paint'], mirror=True)
    for i, (y, z) in enumerate(S['handles']):
        add(box_bm(S['handleX'], y, z, 0.03, 0.035, 0.17), f'handle{i}', ['trim'], mirror=True)
    for nm, (x, y, w, h), front in (('lampF', S['lampF'], True), ('lampR', S['lampR'], False)):
        z = on_surface(base, x, y, front)
        add(box_bm(x, y, z + (-0.045 if front else 0.045), w, h, 0.16, 0.05, 1), nm, [nm], mirror=True)


SPEC = {
    'sedan': {
        'len': 4.4, 'wheels': (0.35, 0.24, 0.80, (1.34, -1.32)), 'arch': 0.43,
        'st': [(-2.20, 0.66, 0.42, 0.80, 0.10), (-2.10, 0.80, 0.32, 0.93, 0.11), (-1.80, 0.87, 0.27, 0.985, 0.12), (-1.32, 0.895, 0.25, 0.995, 0.12),
               (-0.40, 0.90, 0.25, 0.985, 0.12), (0.60, 0.90, 0.25, 0.965, 0.12), (1.10, 0.895, 0.25, 0.935, 0.13), (1.70, 0.865, 0.27, 0.865, 0.15), (2.08, 0.78, 0.32, 0.775, 0.15), (2.20, 0.64, 0.41, 0.66, 0.12)],
        'cabin': dict(y0=0.955, y1=1.535, wb=0.775, wt=0.635, zb=(-1.52, 0.98), zt=(-1.02, 0.24), pillars=[-0.36]),
        'grille': (0.535, 0.86, 0.15), 'plateF': 0.40, 'plateR': 0.60, 'bumperF': (0.37, 1.30, 0.15, 2.09), 'bumperR': (0.42, 1.30, 0.15, -2.09),
        'mirror': (0.85, 1.05, 0.66), 'handleX': 0.905, 'handles': [(0.80, -0.12), (0.80, -1.08)], 'lampF': (0.60, 0.665, 0.30, 0.17), 'lampR': (0.63, 0.775, 0.28, 0.16),
    },
    'suv': {   # 休旅車：底盤高、車頂長、車尾幾乎垂直，輪拱和側裙是黑色防刮塑膠
        'len': 4.7, 'wheels': (0.41, 0.26, 0.83, (1.44, -1.42)), 'arch': 0.51, 'trim': 0.17,
        'st': [(-2.34, 0.76, 0.52, 0.98, 0.08), (-2.25, 0.88, 0.42, 1.13, 0.09), (-1.90, 0.93, 0.36, 1.17, 0.10), (-1.42, 0.945, 0.34, 1.17, 0.10), (-0.40, 0.95, 0.34, 1.16, 0.10),
               (0.60, 0.95, 0.34, 1.14, 0.10), (1.15, 0.945, 0.34, 1.12, 0.11), (1.75, 0.92, 0.36, 1.07, 0.13), (2.20, 0.85, 0.42, 0.99, 0.14), (2.34, 0.72, 0.52, 0.86, 0.12)],
        'cabin': dict(y0=1.12, y1=1.82, wb=0.84, wt=0.71, zb=(-2.18, 1.06), zt=(-1.92, 0.40), pillars=[-0.28, -1.22]),
        'grille': (0.74, 0.92, 0.20), 'plateF': 0.55, 'plateR': 0.80, 'bumperF': (0.47, 1.42, 0.20, 2.22), 'bumperR': (0.52, 1.42, 0.20, -2.24),
        'mirror': (0.90, 1.24, 0.76), 'mirrorH': 0.16, 'handleX': 0.955, 'handles': [(0.98, -0.06), (0.98, -1.02)], 'lampF': (0.66, 0.86, 0.30, 0.17), 'lampR': (0.76, 1.00, 0.17, 0.30),
    },
    'van': {   # 廂型車：短車頭、高車頂、長側窗，側面有滑門的軌道
        'len': 5.1, 'wheels': (0.37, 0.24, 0.83, (1.66, -1.52)), 'arch': 0.46,
        'st': [(-2.53, 0.84, 0.44, 1.05, 0.06), (-2.44, 0.92, 0.35, 1.15, 0.07), (-1.90, 0.94, 0.30, 1.16, 0.07), (-0.40, 0.945, 0.30, 1.16, 0.07), (0.90, 0.945, 0.30, 1.15, 0.07),
               (1.62, 0.935, 0.30, 1.13, 0.09), (2.10, 0.90, 0.33, 1.05, 0.13), (2.42, 0.82, 0.40, 0.94, 0.14), (2.55, 0.68, 0.49, 0.80, 0.10)],
        'cabin': dict(y0=1.10, y1=2.12, wb=0.885, wt=0.79, zb=(-2.46, 2.02), zt=(-2.36, 1.16), pillars=[0.62, -0.88], bevel=0.12, frame=0.07),
        'grille': (0.66, 0.90, 0.15), 'plateF': 0.50, 'plateR': 0.72, 'bumperF': (0.44, 1.36, 0.18, 2.43), 'bumperR': (0.45, 1.56, 0.17, -2.45),
        'mirror': (0.95, 1.30, 1.42), 'mirrorH': 0.22, 'handleX': 0.95, 'handles': [(0.96, 0.78), (0.96, 0.40)], 'lampF': (0.63, 0.80, 0.28, 0.19), 'lampR': (0.84, 1.02, 0.12, 0.36),
    },
}


def car(kind):
    S = SPEC[kind]
    out = []
    add = adder(kind, out)
    b = shell(kind + '.body', kind, S['st'], trim=S.get('trim', 0.10))
    r, w, x, zs = S['wheels']
    cut_arches(b, zs, x, S['arch'])
    c = cabin(kind + '.cabin', kind, **S['cabin'])
    out += [b, c]
    fittings(add, [b], S)
    if kind == 'suv':
        add(box_bm(0.60, 1.845, -0.80, 0.045, 0.05, 1.75), 'rail', ['chrome'], mirror=True)   # 車頂架
        add(box_bm(0, 1.80, -2.02, 1.20, 0.05, 0.26, 0.018, 1), 'spoiler', ['paint'])
    if kind == 'van':
        add(box_bm(0.948, 1.075, -1.72, 0.02, 0.035, 1.35), 'slideRail', ['trim'], mirror=True)
    return out


def taxi_sign():
    out = []
    adder('sedan', out)(box_bm(0, 1.60, -0.38, 0.42, 0.13, 0.17, 0.035, 1), 'taxiSign', ['sign'])
    return out


BUS = {'len': 12.0, 'wheels': (0.50, 0.32, 1.06, (3.35, -2.95)), 'arch': 0.62}


def bus():
    """市區公車：大片車窗、白色腰帶、路線燈牌、右側兩個車門（往前開時右邊是 -x）、車頂冷氣"""
    out = []
    add = adder('bus', out)
    L, W, Y0, Y1 = 11.8, 2.46, 0.36, 3.02
    bm = box_bm(0, (Y0 + Y1) / 2, 0, W, Y1 - Y0, L)
    # 車頭稍微後傾，四個直角和車頂邊倒圓
    for v in bm.verts:
        g = to_g(v.co)
        if g[2] > 0 and g[1] > 1.5:
            v.co = to_b((g[0] * 0.97, g[1], g[2] - 0.22))
        elif g[1] > 1.5:
            v.co = to_b((g[0] * 0.97, g[1], g[2] + 0.05))
    es = [e for e in bm.edges if not all(to_g(v.co)[1] < Y0 + 0.01 for v in e.verts)]
    bmesh.ops.bevel(bm, geom=es, offset=0.20, segments=2, profile=0.55, affect='EDGES')
    cutz = [4.05, 2.75, 1.45, 0.15, -1.15, -2.45, -3.75, -5.05]
    for co, no in [((0, y, 0), (0, 1, 0)) for y in (0.52, 1.02, 1.20, 1.36, 2.50)] + [((0, 0, z), (0, 0, 1)) for z in cutz]:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=to_b(co), plane_no=to_b(no))
    glass = []
    for f in bm.faces:
        x, y, z = to_g(f.calc_center_median())
        n = to_g(f.normal)
        side, end = abs(n[0]) > 0.9, abs(n[2]) > 0.9
        f.material_index = 1 if y < 0.52 else 2 if 1.02 < y < 1.20 else 0
        if side and 1.36 < y < 2.50 and -5.6 < z < 5.3 and f.calc_area() > 0.5:
            glass.append(f)
        if end and 1.2 < y < 2.50 and f.calc_area() > 0.6:
            glass.append(f)
    glass = glaze(bm, glass, 0.05, -0.02)
    for f in glass:
        f.material_index = 3
    b = obj_from_bm(bm, 'bus.body', 'bus', ['paint', 'trim', 'white', 'glass', 'arch'], angle=35)
    r, w, x, zs = BUS['wheels']
    cut_arches(b, zs, x, BUS['arch'], 12)
    out.append(b)
    # 車門：右側（-x）前門和中門，整片玻璃中間一條縫
    for i, (z, dw) in enumerate(((4.78, 1.15), (0.80, 1.25))):
        add(box_bm(-1.215, 1.47, z, 0.06, 2.06, dw + 0.10), f'doorFrame{i}', ['trim'])
        for s in (-1, 1):
            add(box_bm(-1.24, 1.47, z + s * dw / 4, 0.05, 1.90, dw / 2 - 0.06), f'door{i}{s}', ['glass'])
    zf, zr = on_surface([b], 0, 0.8, True), on_surface([b], 0, 0.8, False)
    add(box_bm(0, 2.70, zf - 0.17, 1.70, 0.27, 0.12), 'routeSign', ['led'])
    add(box_bm(-1.215, 2.68, 3.40, 0.05, 0.22, 1.1), 'routeSide', ['led'])
    add(box_bm(0, 0.50, zf - 0.03, 2.20, 0.24, 0.20, 0.05, 1), 'bumper.F', ['trim'])
    add(box_bm(0, 0.50, zr + 0.03, 2.20, 0.24, 0.20, 0.05, 1), 'bumper.R', ['trim'])
    add(box_bm(0, 0.52, zf + 0.055, 0.52, 0.13, 0.06), 'plate.F', ['plate'])
    add(box_bm(0, 0.86, zr - 0.005, 0.52, 0.14, 0.06), 'plate.R', ['plate'])
    add(box_bm(0.86, 0.82, zf - 0.03, 0.36, 0.20, 0.14, 0.05, 1), 'lampF', ['lampF'], mirror=True)
    add(box_bm(1.00, 1.10, zr + 0.03, 0.18, 0.44, 0.14, 0.05, 1), 'lampR', ['lampR'], mirror=True)
    add(box_bm(1.26, 2.34, zf - 0.02, 0.22, 0.44, 0.13, 0.04, 1), 'mirror', ['trim'], mirror=True)
    add(box_bm(0, 3.10, -1.80, 1.60, 0.22, 2.60, 0.07, 1), 'aircon', ['white'])
    add(box_bm(0, 3.06, 2.40, 0.90, 0.12, 0.90, 0.04, 1), 'hatch', ['white'])
    return out


# ---------- 輪子 ----------
def wheel(name, n, lo=False):
    """原點在輪軸中心，外側朝 +x（左右共用，遊戲裡另一邊轉 180 度）；輪圈切成深淺相間的扇形，轉起來才看得出在轉"""
    R, W = WR, WW
    rings = [(-W / 2, R, R), (W / 2 - 0.03, R, R), (W / 2, R * 0.87, R * 0.87), (W / 2 - 0.02, R * 0.64, R * 0.64)]
    if lo:
        rings = [(-W / 2, R, R), (W / 2, R, R), (W / 2 + 0.002, R * 0.62, R * 0.62)]
    wh = loft_bm(rings, n, axis='x', phase=0)
    cap = max((f for f in wh.faces if len(f.verts) > 4), key=lambda f: f.calc_center_median().x)
    if lo:
        cap.material_index = 1
    else:
        r = bmesh.ops.poke(wh, faces=[cap])
        for i, f in enumerate(sorted(r['faces'], key=lambda f: math.atan2(f.calc_center_median().z, f.calc_center_median().y))):
            f.material_index = 1 if i % 3 else 2
    return obj_from_bm(wh, name, 'Wheel', ['tire', 'rim', 'hub'], angle=34)


def placed_wheels(wheels, src, coll):
    """依規格把輪子裝到車上：wheels = (半徑, 寬, x, [z…])，機車是兩顆半寬輪子背靠背"""
    r, w, x, zs = wheels
    out = []
    for z in zs:
        for s in (1, -1):
            M = Matrix.Translation(to_b((s * x, r, z))) @ Matrix.Rotation(0 if s > 0 else math.pi, 4, 'Z') @ Matrix.Diagonal((w / WW, r / WR, r / WR, 1))
            o = src.copy()
            o.data = src.data.copy()
            o.data.transform(M)
            o.name = f'{coll}.wheel{z}{s}'
            collection(coll).objects.link(o)
            out.append(o)
    return out


def lineup(parts, at, turn, paint, coll='Lineup'):
    """在預覽場景放一台組好的車"""
    M = Matrix.Translation(to_b(at)) @ Matrix.Rotation(turn, 4, 'Z')
    for o in parts:
        c = o.copy()
        c.data = o.data.copy()
        c.matrix_world = M
        for i, x in enumerate(c.data.materials):
            if x and x.name == 'paint':
                c.data.materials[i] = bpy.data.materials[paint]
        c.data.set_sharp_from_angle(angle=math.radians(o['angle']))
        collection(coll).objects.link(c)
