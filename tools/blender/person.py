"""低面數卡通人物：身高約 1.66，頭大、手腳短圓。面向 +z。"""
import math

import bmesh
import bpy
from mathutils import Matrix

import kit
from kit import box_bm, loft_bm, material, mirror_x, obj_from_bm, to_b

# 關節編號與轉軸位置（遊戲的著色器用同一份）
TORSO, HEAD, THIGH_L, SHIN_L, THIGH_R, SHIN_R, ARM_L, FORE_L, ARM_R, FORE_R = range(10)
JOINT = {'hip': (0.64, 0.0), 'knee': (0.36, 0.0), 'shoulder': (1.095, 0.0), 'elbow': (0.88, 0.0), 'neck': (1.17, -0.01)}

# 顏色槽：1 上衣、2 褲子、3 皮膚、4 頭髮 / 帽子、5 前臂（長袖 = 上衣色）、6 小腿（短褲 = 皮膚色）、7 背包
HAIR_SHORT, HAIR_BOB, HAIR_TAIL, HAT, HELMET, CHEF, SUIT, BAG = 1, 2, 3, 4, 5, 6, 7, 8
CO = 'Person'


def ellipsoid(cx, cy, cz, rx, ry, rz, n=12, rows=7, e=2.0, phase=0.5):
    rings = []
    for i in range(rows + 1):
        a = -math.pi / 2 + math.pi * i / rows
        k = max(0.06, math.cos(a) ** (2 / e))
        rings.append((cy + ry * math.copysign(abs(math.sin(a)) ** (2 / e), math.sin(a)), rx * k, rz * k, cx, cz, 2.0))
    return loft_bm(rings, n, phase=phase)


def cut(bm, p, n):
    """用平面切掉法線朝向的那一側，切口補平"""
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=to_b(p), plane_no=to_b(n), clear_outer=True)
    edges = [g for g in r['geom_cut'] if isinstance(g, bmesh.types.BMEdge)]
    bmesh.ops.contextual_create(bm, geom=edges)
    return bm


def build():
    material('shirt', '#5aa9f0', 1); material('pants', '#3a4a66', 2); material('skin', '#f1c9a5', 3)
    material('hair', '#3b2a20', 4); material('fore', '#f1c9a5', 5); material('shin', '#3a4a66', 6); material('bag', '#e0795a', 7)
    material('shoe', '#3b424b'); material('sole', '#eceae4'); material('eye', '#23262b'); material('under', '#2f241d')
    material('visor', '#1c2329'); material('strap', '#4a4f57')
    material('linen', '#f6f6f2'); material('mask', '#a9cfe4'); material('goggle', '#33506b', 0, 0.2)
    O = []
    add = lambda bm, name, mats, bone=TORSO, style=0, angle=50: (O.append(obj_from_bm(bm, name, CO, mats, bone, style, angle)), O[-1])[1]

    # ---- 軀幹：褲腰 + 上衣（下襬比褲腰寬一點，看得出是衣服） ----
    add(loft_bm([(0.565, 0.085, 0.07), (0.605, 0.150, 0.108, 0, 0, 2.5), (0.72, 0.158, 0.114, 0, 0, 2.4)], 9), 'hips', ['pants'])
    add(loft_bm([(0.675, 0.172, 0.128, 0, 0, 2.5), (0.82, 0.163, 0.122, 0, 0.004, 2.4), (0.98, 0.176, 0.124, 0, 0.002, 2.4),
                 (1.085, 0.178, 0.114, 0, -0.002, 2.3), (1.155, 0.118, 0.086, 0, -0.006), (1.175, 0.066, 0.058, 0, -0.008)], 9), 'torso', ['shirt'])
    add(loft_bm([(1.14, 0.060, 0.057, 0, -0.008), (1.24, 0.056, 0.054, 0, -0.004)], 7, caps=False), 'neck', ['skin'])

    # ---- 頭 ----
    H = (0, 1.402, 0)
    head = ellipsoid(*H, 0.200, 0.218, 0.196, 11, 6, 2.3)
    for v in head.verts:  # 下巴收窄一點
        if v.co.z < H[1]:
            k = 1 - 0.55 * (H[1] - v.co.z)
            v.co.x *= k
    add(head, 'head', ['skin'], HEAD)
    ear = add(ellipsoid(0.199, 1.388, -0.012, 0.024, 0.042, 0.030, 5, 2), 'ear.L', ['skin'], HEAD)
    O.append(mirror_x(ear, 'ear.R'))
    # 眼睛是貼在臉上的橢圓片，轉一個角度順著臉的弧度
    e = loft_bm([(-0.025, 0.021, 0.034), (0.005, 0.018, 0.031)], 7, axis='z')
    bmesh.ops.transform(e, matrix=Matrix.Translation(to_b((0.074, 1.402, 0.181))) @ Matrix.Rotation(math.radians(21), 4, 'Z'), verts=e.verts)
    eye = add(e, 'eye.L', ['eye'], HEAD, 0, 20)
    O.append(mirror_x(eye, 'eye.R'))
    add(ellipsoid(0, 1.352, 0.190, 0.026, 0.020, 0.022, 5, 2), 'nose', ['skin'], HEAD)

    # ---- 髮型 / 帽子（一次只顯示一種） ----
    def cap(style, name, mat='hair', grow=1.0, tilt=0.62, front=1.500):
        bm = ellipsoid(0, 1.415, -0.014, 0.218 * grow, 0.228 * grow, 0.216 * grow, 11, 6, 2.3)
        cut(bm, (0, front, 0.205), (0, -1, tilt))
        return add(bm, name, [mat], HEAD, style)
    cap(HAIR_SHORT, 'short.cap')
    q = ellipsoid(0, 0, 0, 0.135, 0.055, 0.092, 7, 3)
    bmesh.ops.transform(q, matrix=Matrix.Translation(to_b((0.03, 1.592, 0.115))) @ Matrix.Rotation(math.radians(-16), 4, 'X') @ Matrix.Rotation(math.radians(10), 4, 'Y'), verts=q.verts)
    add(q, 'short.quiff', ['hair'], HEAD, HAIR_SHORT)

    cap(HAIR_BOB, 'bob.cap', tilt=0.5, front=1.505)
    bob = loft_bm([(1.205, 0.165, 0.135, 0, -0.06, 2.6), (1.28, 0.230, 0.185, 0, -0.05, 2.6), (1.41, 0.230, 0.194, 0, -0.038, 2.4), (1.52, 0.212, 0.182, 0, -0.03, 2.2)], 11)
    cut(bob, (0, 1.3, 0.075), (0, 0.25, 1))
    add(bob, 'bob.back', ['hair'], HEAD, HAIR_BOB)

    cap(HAIR_TAIL, 'tail.cap', tilt=0.66, front=1.505)
    tail = loft_bm([(1.535, 0.032, 0.032, 0, -0.205), (1.51, 0.058, 0.056, 0, -0.262), (1.40, 0.066, 0.060, 0, -0.312), (1.26, 0.050, 0.045, 0, -0.310), (1.17, 0.018, 0.018, 0, -0.286)], 6)
    add(tail, 'tail.tail', ['hair'], HEAD, HAIR_TAIL)

    cap(HAT, 'hat.hair', 'under', 0.985, 0.62, 1.46)
    hat = ellipsoid(0, 1.445, -0.010, 0.226, 0.216, 0.224, 11, 6, 2.2)
    cut(hat, (0, 1.495, 0), (0, -1, 0.12))
    add(hat, 'hat.dome', ['hair'], HEAD, HAT)
    brim = loft_bm([(1.490, 0.165, 0.140, 0, 0.190, 2.4), (1.507, 0.165, 0.140, 0, 0.185, 2.4)], 9)
    add(brim, 'hat.brim', ['hair'], HEAD, HAT, 30)

    helm = ellipsoid(0, 1.425, -0.016, 0.246, 0.252, 0.250, 11, 6, 2.2)
    cut(helm, (0, 1.30, 0), (0, -1, 0.10))
    add(helm, 'helmet.shell', ['hair'], HEAD, HELMET)
    vis = loft_bm([(1.335, 0.232, 0.232, 0, -0.004, 2.2), (1.35, 0.250, 0.256, 0, -0.004, 2.2), (1.47, 0.250, 0.256, 0, -0.004, 2.2), (1.485, 0.230, 0.232, 0, -0.004, 2.2)], 11)
    cut(vis, (0, 1.4, 0.06), (0, 0, -1))
    add(vis, 'helmet.visor', ['visor'], HEAD, HELMET)

    # ---- 廚師：高帽 + 圍裙 ----
    cap(CHEF, 'chef.hair', 'under', 0.985, 0.62, 1.47)
    add(loft_bm([(1.545, 0.196, 0.190, 0, -0.022), (1.70, 0.184, 0.178, 0, -0.028)], 10, caps=False), 'chef.band', ['linen'], HEAD, CHEF)
    add(loft_bm([(1.675, 0.186, 0.180, 0, -0.028), (1.725, 0.232, 0.224, 0, -0.030), (1.80, 0.240, 0.232, 0, -0.034), (1.855, 0.180, 0.174, 0, -0.036), (1.872, 0.07, 0.07, 0, -0.036)], 10), 'chef.puff', ['linen'], HEAD, CHEF)
    ap = loft_bm([(0.47, 0.190, 0.158, 0, 0.004, 2.5), (0.70, 0.186, 0.146, 0, 0.004, 2.5), (0.99, 0.150, 0.138, 0, 0.004, 2.4)], 12)
    cut(ap, (0, 0.7, 0.045), (0, 0, -1))
    add(ap, 'chef.apron', ['linen'], TORSO, CHEF, 40)

    # ---- 無塵衣：連身頭套、護目鏡、口罩、鞋套（衣服顏色跟著上衣） ----
    add(ellipsoid(0, 1.412, -0.012, 0.232, 0.240, 0.228, 12, 7, 2.3), 'suit.hood', ['shirt'], HEAD, SUIT)
    add(loft_bm([(1.085, 0.196, 0.142, 0, -0.004, 2.3), (1.17, 0.168, 0.138, 0, -0.006), (1.26, 0.150, 0.142, 0, -0.006)], 10), 'suit.collar', ['shirt'], TORSO, SUIT)
    gg = loft_bm([(1.372, 0.206, 0.226, 0, -0.004, 2.3), (1.386, 0.222, 0.242, 0, -0.004, 2.3), (1.448, 0.222, 0.242, 0, -0.004, 2.3), (1.462, 0.206, 0.226, 0, -0.004, 2.3)], 12)
    cut(gg, (0, 1.4, 0.10), (0, 0, -1))
    add(gg, 'suit.goggle', ['goggle'], HEAD, SUIT)
    mk = loft_bm([(1.255, 0.120, 0.196, 0, -0.004, 2.3), (1.30, 0.180, 0.232, 0, -0.004, 2.3), (1.365, 0.190, 0.236, 0, -0.004, 2.3)], 12)
    cut(mk, (0, 1.3, 0.12), (0, 0, -1))
    add(mk, 'suit.mask', ['mask'], HEAD, SUIT)

    # ---- 背包 ----
    add(box_bm(0, 0.93, -0.175, 0.25, 0.32, 0.13, 0.045, 1), 'bag', ['bag'], TORSO, BAG)
    add(box_bm(0, 0.86, -0.248, 0.17, 0.13, 0.04, 0), 'bag.pocket', ['bag'], TORSO, BAG)

    # ---- 腿 ----
    lx = 0.083
    th = add(loft_bm([(0.675, 0.045, 0.055, lx), (0.655, 0.078, 0.092, lx), (0.50, 0.079, 0.088, lx), (0.355, 0.068, 0.074, lx), (0.32, 0.042, 0.048, lx)], 7), 'thigh.L', ['pants'], THIGH_L)
    sh = add(loft_bm([(0.395, 0.040, 0.046, lx), (0.365, 0.066, 0.072, lx), (0.20, 0.059, 0.066, lx), (0.075, 0.062, 0.070, lx)], 7), 'shin.L', ['shin'], SHIN_L)
    shoe = add(box_bm(lx + 0.004, 0.062, 0.040, 0.122, 0.088, 0.250, 0.036, 1), 'shoe.L', ['shoe'], SHIN_L)
    sole = add(box_bm(lx + 0.004, 0.014, 0.040, 0.120, 0.028, 0.248), 'sole.L', ['sole'], SHIN_L)
    O.append(mirror_x(th, 'thigh.R', THIGH_R))
    for o, nm in ((sh, 'shin.R'), (shoe, 'shoe.R'), (sole, 'sole.R')):
        O.append(mirror_x(o, nm, SHIN_R))

    bt = add(box_bm(lx + 0.004, 0.090, 0.040, 0.142, 0.150, 0.272, 0.045, 1), 'suit.boot.L', ['shirt'], SHIN_L, SUIT)
    O.append(mirror_x(bt, 'suit.boot.R', SHIN_R))

    # ---- 手 ----
    up = add(loft_bm([(1.150, 0.034, 0.040, 0.158), (1.118, 0.060, 0.066, 0.178), (1.00, 0.059, 0.063, 0.207), (0.868, 0.057, 0.058, 0.230), (0.850, 0.036, 0.038, 0.232)], 7), 'arm.L', ['shirt'], ARM_L)
    fo = add(loft_bm([(0.905, 0.030, 0.030, 0.228), (0.880, 0.045, 0.045, 0.230), (0.700, 0.037, 0.037, 0.244)], 6), 'fore.L', ['fore'], FORE_L)
    ha = add(ellipsoid(0.247, 0.660, 0.004, 0.047, 0.058, 0.052, 6, 3), 'hand.L', ['skin'], FORE_L)
    O.append(mirror_x(up, 'arm.R', ARM_R))
    O.append(mirror_x(fo, 'fore.R', FORE_R))
    O.append(mirror_x(ha, 'hand.R', FORE_R))
    return O


# ---------- 預覽用的擺姿勢（跟遊戲裡的著色器同一套算法） ----------
def _rot(j, a):
    y, z = JOINT[j]
    p = to_b((0, y, z))
    return Matrix.Translation(p) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Translation(-p)


def bone_matrix(bone, P):
    g = lambda k: P.get(k, 0.0)
    body = _rot('hip', g('lean'))
    if bone == TORSO:
        return body
    if bone == HEAD:
        return body @ _rot('neck', g('nod'))
    if bone in (THIGH_L, SHIN_L, THIGH_R, SHIN_R):
        s = 'l' if bone in (THIGH_L, SHIN_L) else 'r'
        m = _rot('hip', -g('h' + s))
        return m if bone in (THIGH_L, THIGH_R) else m @ _rot('knee', g('k' + s))
    s = 'l' if bone in (ARM_L, FORE_L) else 'r'
    m = body @ _rot('shoulder', -g('s' + s))
    return m if bone in (ARM_L, ARM_R) else m @ _rot('elbow', -g('e' + s))


def posed(objs, at, turn, style, P, cols, bag=False, dy=0.0):
    """複製一個擺好姿勢、換好顏色的人放進預覽場景"""
    M = Matrix.Translation(to_b((at[0], at[1] + dy, at[2]))) @ Matrix.Rotation(turn, 4, 'Z')
    for o in objs:
        st = o['style']
        if st and st != style and not (bag and st == BAG):
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.matrix_world = M @ bone_matrix(o['bone'], P)
        for i, m in enumerate(c.data.materials):
            if m.name in cols:
                c.data.materials[i] = bpy.data.materials[cols[m.name]]
        c.data.polygons.foreach_set('use_smooth', [True] * len(c.data.polygons))
        c.data.set_sharp_from_angle(angle=math.radians(o['angle']))
        kit.collection('Lineup').objects.link(c)
