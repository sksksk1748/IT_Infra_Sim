"""街上的地標：福安宮、湖濱公園涼亭、廟口夜市攤位、新曜國小。低面數卡通風。

座標：正面朝 +z、底部在 y = 0（公尺）。福安宮的原點在正殿中心，國小直接用城鎮的座標寫（off 換算成模型原點）。
顏色槽：1 = 遊戲上色（攤位的棚布）、9 = 有人時晚上會亮的窗戶、10 = 晚上才亮的燈、12 = 一直亮著（炭火）；0 = 固定色。
"""
import math
import random

import bmesh
from mathutils import Vector

import kit
from kit import box_bm, loft_bm, material, obj_from_bm, to_b
from fabtools import Tool

rnd = random.Random(20261224)


def materials():
    for n, c, s, r in (
            ('stone', '#b9b4a8', 0, 0.8), ('stone2', '#98948a', 0, 0.85), ('stoneL', '#d3cfc4', 0, 0.8), ('brick', '#a8503c', 0, 0.8), ('redW', '#b23a2c', 0, 0.7), ('redD', '#7c2620', 0, 0.7),
            ('tile', '#e08a34', 0, 0.45), ('tileD', '#c06f24', 0, 0.45), ('jade', '#2f8f68', 0, 0.4), ('jadeD', '#1f6b50', 0, 0.45), ('gold', '#e6b84a', 0, 0.35), ('goldD', '#b98a2c', 0, 0.4),
            ('cBlue', '#3f78c4', 0, 0.5), ('cPink', '#e27aa0', 0, 0.5), ('cYel', '#f2cf4e', 0, 0.5), ('cGrn', '#54b07c', 0, 0.5), ('cWht', '#f3efe4', 0, 0.6), ('bronze', '#8a6a3a', 0, 0.4), ('bronzeD', '#5f4826', 0, 0.45),
            ('ink', '#23262a', 0, 0.7), ('wood', '#8a6546', 0, 0.8), ('woodD', '#5c4230', 0, 0.8), ('white', '#eef0ee', 0, 0.6), ('cream', '#eee2c8', 0, 0.8), ('creamD', '#d6c7a8', 0, 0.8), ('floor', '#aaa79f', 0, 0.9),
            ('green', '#5b8f6a', 0, 0.9), ('grey', '#9aa3aa', 0, 0.6), ('greyD', '#5d666d', 0, 0.6), ('steel', '#c3cad0', 0, 0.3), ('steelD', '#8e979f', 0, 0.35), ('glass', '#4d6474', 0, 0.2), ('solar', '#24385c', 0, 0.25), ('case', '#a9c6d2', 0, 0.15),
            ('fried', '#d9943a', 0, 0.7), ('friedD', '#b06f26', 0, 0.7), ('oil', '#c98a2a', 0, 0.2), ('tea', '#8a5a34', 0, 0.3), ('milk', '#e4c9a4', 0, 0.4), ('corn', '#f0c23a', 0, 0.6), ('meat', '#8e4a32', 0, 0.7), ('squid', '#d8785a', 0, 0.6), ('veg', '#6fae4a', 0, 0.7),
            ('bamboo', '#d9b77c', 0, 0.8), ('red', '#d8443a', 0, 0.5), ('orange', '#f08a3a', 0, 0.5), ('blue', '#3a7bd5', 0, 0.5), ('purple', '#8a5cc8', 0, 0.5), ('coal', '#2a2422', 0, 0.9),
            ('cloth', '#d8443a', 1, 0.7), ('win', '#53697a', 9, 0.2),
            ('gLant', '#e2402c', 10, 0.5), ('gBulb', '#ffe2a0', 10, 0.4), ('gWarm', '#ffcf80', 10, 0.4), ('gClock', '#f6f1df', 10, 0.5), ('gFire', '#ff7a2a', 12, 0.5)):
        material(n, c, s, r)


class Land(Tool):
    def __init__(self, name, off=(0, 0, 0)):
        super().__init__(name)
        self.off, self.q = off, {}

    def put(self, bm, mats, bone=0, angle=40, recalc=True):
        if any(self.off) or self.dy:
            bmesh.ops.translate(bm, vec=to_b((-self.off[0], self.dy - self.off[1], -self.off[2])), verts=bm.verts)
        o = obj_from_bm(bm, f'{self.name}.{len(self.parts)}', self.name, mats if isinstance(mats, list) else [mats], bone=bone, angle=angle, recalc=recalc)
        self.parts.append(o)
        return o

    # ---- 不導角的方塊和平面：同一種材質收集起來，最後合成一個物件 ----
    def quad(self, p, mat, hint):
        n = (Vector(p[1]) - Vector(p[0])).cross(Vector(p[2]) - Vector(p[0]))
        self.q.setdefault(mat, []).append(p if n.dot(Vector(hint)) > 0 else p[::-1])

    def bx(self, x0, x1, y0, y1, z0, z1, mat, skip=''):
        """skip：看不到所以不用畫的面（x X y Y z Z；小寫 = 負的那一面）"""
        a = [('x', [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)), ('X', [(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], (1, 0, 0)),
             ('y', [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)), ('Y', [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
             ('z', [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)), ('Z', [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1))]
        for k, p, h in a:
            if k not in skip:
                self.quad(p, mat, h)

    def pz(self, x0, x1, y0, y1, z, mat, out=1):
        self.quad([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], mat, (0, 0, out))

    def px(self, z0, z1, y0, y1, x, mat, out=1):
        self.quad([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], mat, (out, 0, 0))

    def flush(self):
        for m, qs in self.q.items():
            bm = bmesh.new()
            for p in qs:
                bm.faces.new([bm.verts.new(to_b(v)) for v in p])
            self.put(bm, m, recalc=False)
        self.q = {}
        return self

    # ---- 曲面 ----
    def grid(self, rows, mat, hint, angle=45):
        bm = bmesh.new()
        V = [[bm.verts.new(to_b(p)) for p in r] for r in rows]
        for a, b in zip(V, V[1:]):
            for j in range(len(a) - 1):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
        bm.normal_update()
        h = to_b(hint)
        if sum(f.normal.dot(h) * f.calc_area() for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        return self.put(bm, mat, angle=angle, recalc=False)

    def tube(self, pts, rad, mat, n=6, angle=60):
        """沿著路徑走、粗細會變的管子（龍身、翹角）"""
        P = [Vector(to_b(p)) for p in pts]
        bm = bmesh.new()
        u = (P[1] - P[0]).normalized().orthogonal().normalized()
        R = []
        for i, p in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            u = (u - t * u.dot(t)).normalized()
            v = t.cross(u)
            R.append([bm.verts.new(p + (u * math.cos(j / n * math.tau) + v * math.sin(j / n * math.tau)) * rad[i]) for j in range(n)])
        for a, b in zip(R, R[1:]):
            for j in range(n):
                bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
        bm.faces.new(R[0]); bm.faces.new(R[-1])
        return self.put(bm, mat, angle=angle)

    def spikes(self, L, mat):
        """一根根的尖刺（龍鰭、鬃毛）：[(底部中心, 尖端, 半徑)]，每根只有三個面"""
        bm = bmesh.new()
        for p, q, r in L:
            a, b = Vector(to_b(p)), Vector(to_b(q))
            u = (b - a).orthogonal().normalized()
            v = (b - a).normalized().cross(u)
            R = [bm.verts.new(a + (u * math.cos(k * math.tau / 3) + v * math.sin(k * math.tau / 3)) * r) for k in range(3)]
            e = bm.verts.new(b)
            for k in range(3):
                bm.faces.new((R[k], R[(k + 1) % 3], e))
        return self.put(bm, mat, recalc=False)

    def ribs(self, lines, mat, w=0.13, h=0.11):
        """一條條的筒瓦：lines = [(點…), 側向]，斷面是三角形"""
        bm = bmesh.new()
        for pts, side in lines:
            s = Vector(to_b(side)) * w
            up = Vector((0, 0, h))
            V = [[bm.verts.new(Vector(to_b(p)) + d) for d in (-s, up, s)] for p in pts]
            for a, b in zip(V, V[1:]):
                bm.faces.new((a[0], a[1], b[1], b[0])); bm.faces.new((a[1], a[2], b[2], b[1]))
            bm.faces.new(V[0])
        bm.normal_update()
        for f in bm.faces:   # 斷面兩側朝上、端面朝外
            if f.normal.z < 0 and abs(f.normal.z) > 0.05:
                f.normal_flip()
        ends = [f for f in bm.faces if len(f.verts) == 3]
        for f, (pts, _s) in zip(ends, lines):
            if f.normal.dot(Vector(to_b(pts[0])) - Vector(to_b(pts[1]))) < 0:
                f.normal_flip()
        return self.put(bm, mat, angle=30, recalc=False)

    def skirt(self, sides, cx, cz, y0, H, lift, ext, M=12, N=5, rib=0.55, tile='tile', ribm='tileD', edge='jade', under='redD', hip='jade', th=0.2, uv=0.55, tip=1.0, hn=5):
        """四面（或六面）坡、簷角往上翹的屋頂。sides = [(方位角, 半寬簷, 半寬頂, 深簷, 深頂, 角往旁邊, 角往外)]"""
        lines = []
        for ang, A0, A1, B0, B1, et, eo in sides:
            dx, dz = math.sin(ang), math.cos(ang)
            tx, tz = dz, -dx

            def S(s, v, dy=0.0):
                a, b, c, k = A0 + (A1 - A0) * v, B0 + (B1 - B0) * v, abs(s), 1 - v
                t = s * a + math.copysign(et * c ** 6 * k, s)
                o = b + eo * c ** 6 * k
                return (cx + tx * t + dx * o, y0 + H * v ** 1.4 + lift * c ** 4 * k ** 1.5 + dy, cz + tz * t + dz * o)
            SS = [-1 + 2 * i / M for i in range(M + 1)]
            self.grid([[S(s, j / N) for s in SS] for j in range(N + 1)], tile, (0, 1, 0))
            self.grid([[S(s, v, -th) for s in SS] for v in (0, uv)], under, (0, -1, 0))
            self.grid([[S(s, 0, 0.05) for s in SS], [S(s, 0, -th) for s in SS]], edge, (dx, 0, dz))
            if rib:
                m = int((A0 * 2 - 0.3) / rib)
                for i in range(m + 1):
                    t0 = (i - m / 2) * rib
                    ve = 1.0 if abs(t0) <= A1 else (A0 - abs(t0)) / (A0 - A1)
                    if ve < 0.12:
                        continue
                    lines.append(([S(max(-1, min(1, t0 / (A0 + (A1 - A0) * v))), v, -0.01) for v in [ve * q / 3 for q in range(4)]], (tx, 0, tz)))
            # 垂脊：從頂端沿著角往下，尾端翹起來
            P = [S(1, v, 0.05) for v in ((1, 0.5, 0) if hn < 4 else (1, 0.7, 0.35, 0))]
            self.tube(P, [0.13] * len(P), hip, hn)
            e, d = Vector(P[-1]), Vector((P[-1][0] - P[-2][0], 0, P[-1][2] - P[-2][2])).normalized()
            self.tube([tuple(e), tuple(e + d * 0.45 * tip + Vector((0, 0.24 * tip, 0))), tuple(e + d * 0.75 * tip + Vector((0, 0.7 * tip, 0)))], [0.13, 0.1, 0.015], 'gold' if hip == 'jade' else hip, hn)
        if lines:
            self.ribs(lines, ribm)

    def dragon(self, pts, r, up, body='jade', fin='gold', head=1.0):
        """龍：身體沿著路徑，尾巴收細、背上有鰭、頭有角和鬍鬚；up(i) = 第 i 點背鰭的方向"""
        n = len(pts)
        self.tube(pts, [r * min(1, 0.12 + 1.5 * i / n) for i in range(n)], body, 5)
        F = []
        for i in range(2, n - 1):
            p, u = Vector(pts[i]), Vector(up(i)).normalized()
            k = min(1, 0.3 + 1.3 * i / n)
            F.append((tuple(p + u * r * 0.6 * k), tuple(p + u * r * 2.0 * k), r * 0.55 * k))
        self.spikes(F, fin)
        e, d, u = Vector(pts[-1]), (Vector(pts[-1]) - Vector(pts[-2])).normalized(), Vector(up(n - 1)).normalized()
        s = d.cross(u).normalized()
        R = r * head
        at = lambda a, b, c: tuple(e + d * a * R + u * b * R + s * c * R)
        self.tube([at(-0.6, 0, 0), at(0.4, 0.2, 0), at(1.6, 0.35, 0), at(2.8, 0.15, 0), at(3.6, 0.1, 0)], [R, R * 1.5, R * 1.45, R * 0.95, R * 0.6], body, 6)
        self.tube([at(0.8, -0.9, 0), at(2.0, -1.0, 0), at(3.2, -0.9, 0)], [R * 0.8, R * 0.65, R * 0.35], 'red', 5)
        for c in (-1, 1):
            self.tube([at(0.6, 1.3, 0.6 * c), at(-0.8, 2.4, 1.0 * c), at(-1.8, 3.4, 0.9 * c)], [R * 0.3, R * 0.22, 0.004], fin, 4)
            self.tube([at(1.7, 1.2, 0.75 * c), at(1.95, 1.75, 0.85 * c)], [R * 0.42, R * 0.1], 'cWht', 5)
            self.tube([at(3.2, 0.1, 0.5 * c), at(4.2, 0.9, 1.5 * c), at(3.6, 1.7, 2.3 * c)], [R * 0.14, R * 0.1, 0.004], fin, 3)


def rect_sides(hx, hz, tx, tz, ext):
    q = math.pi / 2
    return [(0, hx, tx, hz, tz, ext, ext), (q, hz, tz, hx, tx, ext, ext), (2 * q, hx, tx, hz, tz, ext, ext), (3 * q, hz, tz, hx, tx, ext, ext)]


def poly_sides(n, R0, R1, ext, rot=0.0):
    a, c, s = math.pi / n, math.cos(math.pi / n), math.sin(math.pi / n)
    return [(rot + k * 2 * a, R0 * s, R1 * s, R0 * c, R1 * c, ext * s, ext * c) for k in range(n)]


def lantern(t, x, y, z, r=0.32, cord=0.35):
    t.put(loft_bm([(y - r * 1.05, r * 0.45, r * 0.45, x, z), (y - r * 0.6, r * 0.92, r * 0.92, x, z), (y, r * 1.08, r * 1.08, x, z), (y + r * 0.6, r * 0.92, r * 0.92, x, z), (y + r * 1.05, r * 0.45, r * 0.45, x, z)], 7), 'gLant', angle=70)
    for s in (-1, 1):
        t.cyl(x, z, y + s * r * 1.05 - 0.04, y + s * r * 1.05 + 0.04, r * 0.5, 'gold', n=5)
    t.rod((x, y - r * 1.05, z), (x, y - r * 1.05 - 0.28, z), 0.035, 'gold', 0.06, 3)
    if cord:
        t.rod((x, y + r, z), (x, y + r + cord, z), 0.015, 'ink', None, 3)


# ====================================================================== 福安宮
def temple():
    t = Land('lm_temple')
    P = 0.8   # 台基高
    # ---- 台基、石階、欄杆 ----
    t.box(-13, 13, 0, P - 0.14, -8.5, 9.5, 'stone2')
    t.box(-13.15, 13.15, P - 0.14, P, -8.65, 9.65, 'stoneL', 0.03)
    for k in range(5):
        for a, b in ((-2.7, -0.75), (0.75, 2.7)):
            t.bx(a, b, 0, P * (5 - k) / 5 - 0.02, 9.6 + k * 0.34, 9.6 + (k + 1) * 0.34, 'stoneL', 'yz')
    t.grid([[(x, P * (1 - q) + 0.02, 9.62 + q * 1.75) for x in (-0.75, 0.75)] for q in (0, 1)], 'stone', (0, 1, 1))   # 中間的御路石
    t.dragon([(0.42 * math.sin(q * 9), P * (1 - q) + 0.09, 9.62 + q * 1.75) for q in [0.95 - i * 0.075 for i in range(12)]], 0.07, lambda i: (0, 1, 0.4), 'stoneL', 'stoneL', 0.9)
    for s in (-1, 1):
        t.put(box_bm(s * 2.95, 0.5, 10.45, 0.4, 1.0, 1.9, 0.06, 1), 'stone2')
        # 欄杆
        xs = [s * (3.3 + i * 1.92) for i in range(6)]
        for x in xs:
            t.box(x - 0.11, x + 0.11, P, P + 0.95, 9.3, 9.52, 'stoneL')
            t.put(loft_bm([(P + 0.95, 0.12, 0.12, x, 9.41), (P + 1.08, 0.12, 0.12, x, 9.41), (P + 1.18, 0.02, 0.02, x, 9.41)], 5), 'stoneL', angle=60)
        for a, b in zip(xs, xs[1:]):
            lo, hi = min(a, b) + 0.11, max(a, b) - 0.11
            t.bx(lo, hi, P + 0.68, P + 0.8, 9.35, 9.47, 'stoneL')
            t.bx(lo, hi, P + 0.1, P + 0.56, 9.37, 9.45, 'stone', 'y')
        for i in range(8):
            z = 9.41 - (i + 1) * 2.1
            t.box(s * 12.9 - 0.11, s * 12.9 + 0.11, P, P + 0.95, z - 0.11, z + 0.11, 'stoneL')
            t.bx(s * 12.9 - 0.06, s * 12.9 + 0.06, P + 0.68, P + 0.8, z + 0.11, z + 2.0, 'stoneL')
            t.bx(s * 12.9 - 0.04, s * 12.9 + 0.04, P + 0.1, P + 0.56, z + 0.11, z + 2.0, 'stone', 'y')
        # 石獅
        x = s * 4.3
        t.box(x - 0.5, x + 0.5, P, P + 0.55, 7.9, 9.0, 'stone', 0.04)
        y = P + 0.55
        t.put(loft_bm([(y, 0.36, 0.44, x, 8.4), (y + 0.35, 0.36, 0.4, x, 8.4), (y + 0.8, 0.28, 0.27, x, 8.52), (y + 1.0, 0.2, 0.2, x, 8.55)], 8), 'stoneL', angle=60)
        t.put(box_bm(x, y + 1.18, 8.62, 0.5, 0.46, 0.48, 0.12, 1), 'stoneL', angle=60)
        t.put(box_bm(x, y + 1.06, 8.9, 0.3, 0.22, 0.2, 0.05, 1), 'stoneL')
        for k in range(7):   # 鬃毛
            a = math.radians(-20 + k * 220 / 6)
            t.put(box_bm(x + math.cos(a) * 0.29, y + 1.15 + math.sin(a) * 0.27, 8.5, 0.2, 0.2, 0.24, 0.05, 1), 'stone', angle=80)
        for k in (-1, 1):
            t.box(x + k * 0.2 - 0.09, x + k * 0.2 + 0.09, y, y + 0.62, 8.68, 8.9, 'stoneL', 0.03)
            t.box(x + k * 0.12 - 0.035, x + k * 0.12 + 0.035, y + 1.2, y + 1.27, 8.86, 8.88, 'ink')
        t.dome(x + s * 0.2, 8.86, y, 0.17, 0.26, 'gold', 7)

    # ---- 正殿：石砌下半、紅磚上半，前面留一條步口廊 ----
    W, ZB, ZF, TOP = 9.0, -5.5, 4.4, 6.0
    t.bx(-W, W, P, P + 1.3, ZB, ZF, 'stone', 'y')
    t.bx(-W + 0.06, W - 0.06, P + 1.3, TOP, ZB + 0.06, ZF - 0.02, 'brick', 'yY')
    for s in (-1, 1):   # 步口廊兩側的對看牆
        t.bx(s * W - 0.2, s * W + 0.2, P, P + 1.3, ZF, 6.2, 'stone', 'yz')
        t.bx(s * W - 0.16, s * W + 0.16, P + 1.3, TOP, ZF, 6.16, 'redW', 'yYz')
        for z in (-3.4, 0, 3.0):   # 側面的竹節窗
            t.put(box_bm(s * W, 3.5, z, 0.16, 1.7, 1.7, 0.04, 1), 'stoneL')
            t.px(z - 0.68, z + 0.68, 2.82, 4.18, s * (W + 0.09), 'gWarm', s)
            for k in range(5):
                t.bx(s * (W + 0.13) - 0.05, s * (W + 0.13) + 0.05, 2.82, 4.18, z - 0.59 + k * 0.27, z - 0.49 + k * 0.27, 'jade', 'yY' + ('x' if s > 0 else 'X'))
    for x in (-5.6, 0, 5.6):
        t.pz(x - 1.0, x + 1.0, 2.6, 4.2, ZB - 0.03, 'gWarm', -1)
        for k in range(6):
            t.bx(x - 0.9 + k * 0.34, x - 0.8 + k * 0.34, 2.6, 4.2, ZB - 0.12, ZB - 0.02, 'jade', 'yYZ')
    # 三個門：門神、門釘
    for x, w, h in ((0, 1.65, 3.5), (-3.75, 1.05, 3.1), (3.75, 1.05, 3.1)):
        t.bx(x - w - 0.22, x + w + 0.22, P, P + h + 0.24, ZF, ZF + 0.1, 'stoneL', 'yz')
        t.bx(x - w, x + w, P + 0.12, P + h, ZF + 0.1, ZF + 0.16, 'redW', 'yz')
        t.bx(x - 0.03, x + 0.03, P + 0.12, P + h, ZF + 0.16, ZF + 0.18, 'ink', 'yz')
        for s in (-1, 1):
            cx = x + s * w / 2
            if w > 1.3:   # 中門的門神：盔甲、戰袍、背後的靠旗
                robe, r2 = ('cBlue', 'cYel') if s < 0 else ('cGrn', 'cPink')
                z = ZF + 0.17
                t.put(loft_bm([(P + 0.5, 0.5, 0.05, cx, z, 4), (P + 1.5, 0.36, 0.06, cx, z, 4), (P + 2.2, 0.42, 0.06, cx, z, 4), (P + 2.45, 0.2, 0.05, cx, z, 3)], 8), robe)
                t.box(cx - 0.4, cx + 0.4, P + 1.42, P + 1.58, z, z + 0.09, 'gold')
                t.box(cx - 0.16, cx + 0.16, P + 0.5, P + 1.42, z, z + 0.08, r2)
                t.cyl(cx, z, P + 2.42, P + 2.78, 0.17, 'cPink' if s < 0 else 'milk', n=8)
                t.put(loft_bm([(P + 2.7, 0.24, 0.12, cx, z), (P + 2.95, 0.16, 0.1, cx, z), (P + 3.2, 0.03, 0.03, cx, z)], 6), 'gold')
                t.rod((cx + s * 0.55, P + 0.5, z + 0.04), (cx + s * 0.55, P + 2.9, z + 0.04), 0.035, 'gold', None, 4)
                t.put(box_bm(cx + s * 0.5, P + 2.75, z + 0.04, 0.26, 0.4, 0.05), 'red')
            else:
                for i in range(3):
                    for j in range(6):
                        t.pz(cx + (i - 1) * 0.27 - 0.06, cx + (i - 1) * 0.27 + 0.06, P + 0.49 + j * 0.45, P + 0.61 + j * 0.45, ZF + 0.18, 'gold')
    # 外側的石雕圓窗
    for s in (-1, 1):
        x = s * 7.0
        t.put(box_bm(x, 3.75, ZF + 0.03, 2.5, 2.5, 0.12, 0.03, 1), 'stoneL')
        t.put(loft_bm([(ZF + 0.07, 0.98, 0.98, x, 3.75), (ZF + 0.17, 0.98, 0.98, x, 3.75)], 16, 'z'), 'jadeD')
        t.put(loft_bm([(ZF + 0.12, 0.8, 0.8, x, 3.75), (ZF + 0.185, 0.8, 0.8, x, 3.75)], 16, 'z'), 'gWarm')
        for k in range(4):
            a = k * math.pi / 4
            t.rod((x + math.cos(a) * 0.82, 3.75 + math.sin(a) * 0.82, ZF + 0.2), (x - math.cos(a) * 0.82, 3.75 - math.sin(a) * 0.82, ZF + 0.2), 0.05, 'jade', None, 4)
        t.put(loft_bm([(ZF + 0.14, 0.34, 0.34, x, 3.75), (ZF + 0.26, 0.26, 0.26, x, 3.75)], 8, 'z'), 'gold')
        t.box(x - 1.15, x + 1.15, P + 0.2, P + 1.15, ZF, ZF + 0.07, 'stoneL')
        for k in (-1, 0, 1):
            t.put(box_bm(x + k * 0.72, P + 0.68, ZF + 0.08, 0.5, 0.6, 0.06, 0.02, 1), 'stone')

    # ---- 柱子：中間一對是龍柱 ----
    ZC = 6.4
    for s in (-1, 1):
        for x, kind in ((2.35, 'dragon'), (5.3, 'red'), (8.7, 'red')):
            x *= s
            t.stack(x, ZC, [(P, P + 0.18, 0.5, 'stone'), (P + 0.18, P + 0.36, 0.42, 'stoneL')], 10)
            if kind == 'red':
                t.cyl(x, ZC, P + 0.36, 5.3, 0.27, 'redW', n=12)
                t.cyl(x, ZC, 4.55, 4.75, 0.3, 'gold', n=12)
                t.box(x - 0.17, x + 0.17, 2.0, 4.2, ZC + 0.24, ZC + 0.31, 'ink')   # 楹聯
                for k in range(5):
                    t.pz(x - 0.085, x + 0.085, 2.2 + k * 0.4, 2.4 + k * 0.4, ZC + 0.325, 'gold')
            else:
                t.cyl(x, ZC, P + 0.36, 5.3, 0.27, 'stoneL', n=12)
                N = 30
                pts = []
                for i in range(N):
                    q = i / (N - 1)
                    a = math.pi / 2 - s * (1 - q) * 2.35 * math.tau   # 繞兩圈多，龍頭最後朝向正面
                    r = 0.36 + 0.03 * math.sin(i * 1.7) + (0.12 if i == N - 1 else 0)
                    pts.append((x + math.cos(a) * r, 1.35 + q * 3.0, ZC + math.sin(a) * r))
                t.dragon(pts, 0.12, lambda i, pts=pts, x=x: (pts[i][0] - x, 0.15, pts[i][2] - ZC), 'cGrn', 'gold', 1.05)
                for k in range(6):   # 雲
                    a = k * 2.4 + s
                    t.put(loft_bm([(1.5 + k * 0.52, 0.1, 0.1, x + math.cos(a) * 0.3, ZC + math.sin(a) * 0.3), (1.62 + k * 0.52, 0.17, 0.17, x + math.cos(a) * 0.31, ZC + math.sin(a) * 0.31), (1.74 + k * 0.52, 0.06, 0.06, x + math.cos(a) * 0.3, ZC + math.sin(a) * 0.3)], 5), 'cWht', angle=70)
    # 額枋：彩繪的橫樑、斗栱
    xs = [-8.7, -5.3, -2.35, 2.35, 5.3, 8.7]
    t.bx(-9.1, 9.1, 5.05, 5.5, ZC - 0.17, ZC + 0.17, 'cBlue')
    t.bx(-9.1, 9.1, 5.5, 5.62, ZC - 0.22, ZC + 0.22, 'gold')
    for a, b in zip(xs, xs[1:]):
        m, w = (a + b) / 2, (b - a) / 2 - 0.45
        t.bx(m - w, m + w, 5.12, 5.43, ZC + 0.17, ZC + 0.2, 'red', 'z')
        t.put(loft_bm([(ZC + 0.19, 0.36, 0.14, m, 5.275), (ZC + 0.23, 0.32, 0.11, m, 5.275)], 8, 'z'), 'gold')
        for s, e in ((1, a), (-1, b)):   # 雀替
            t.put(loft_bm([(ZC - 0.07, 0.3, 0.16, e + s * 0.5, 4.92, 3), (ZC + 0.07, 0.3, 0.16, e + s * 0.5, 4.92, 3)], 6, 'z'), 'cGrn')
    for i in range(13):
        x = -8.7 + i * 1.45
        t.bx(x - 0.13, x + 0.13, 5.62, 5.8, ZC - 0.15, ZC + 0.45, 'redW')
        t.bx(x - 0.3, x + 0.3, 5.8, 5.95, ZC + 0.05, ZC + 0.75, 'cYel' if i % 2 else 'cGrn')
    for s in (-1, 1):
        t.bx(s * 9.0 - 0.17, s * 9.0 + 0.17, 5.05, 5.6, ZB, ZC, 'cBlue')

    # ---- 下層屋頂：四面坡、飛簷 ----
    t.skirt(rect_sides(11.7, 7.9, 6.9, 3.6, 0.55), 0, 0.3, 5.85, 1.9, 1.05, 0.55, 12, 4, 0.72)
    for i in range(8):
        lantern(t, -8.75 + i * 2.5, 4.95, 7.35, 0.33, 0.6)

    # ---- 上層：窗帶、匾額座、燕尾脊屋頂 ----
    t.bx(-6.6, 6.6, 7.4, 9.7, -3.2, 3.8, 'redW', 'yY')
    t.bx(-6.75, 6.75, 7.65, 7.85, -3.35, 3.95, 'gold')
    for s in (-1, 1):
        for x in (3.2, 4.6, 6.0):
            t.pz(s * x - 0.5, s * x + 0.5, 8.05, 9.05, 3.83, 'gWarm')
            for k in range(4):
                t.bx(s * x - 0.45 + k * 0.3 - 0.03, s * x - 0.45 + k * 0.3 + 0.03, 8.05, 9.05, 3.84, 3.9, 'jade', 'zyY')
        t.cyl(s * 2.45, 4.0, 7.5, 9.4, 0.16, 'redW', n=8)
        t.cyl(s * 6.55, 4.0, 7.5, 9.4, 0.16, 'redW', n=8)
        t.px(-1.6, 1.8, 8.05, 9.05, s * 6.63, 'gWarm', s)
    t.put(box_bm(0, 8.5, 4.15, 4.4, 1.55, 0.2, 0.05, 1), 'gold')      # 匾額（字由遊戲貼上去）
    t.put(box_bm(0, 8.5, 4.22, 4.0, 1.2, 0.16), 'ink')
    for i in range(9):
        x = -6.4 + i * 1.6
        if abs(x) > 2.3:
            t.bx(x - 0.24, x + 0.24, 9.3, 9.5, 3.8, 4.6, 'cYel' if i % 2 else 'cBlue')
    hx, hz, y0, H, le, lr = 8.0, 5.0, 9.55, 2.5, 0.55, 1.15
    cz = 0.3

    def S(g, s, v, dy=0.0):
        c = abs(s)
        return (s * hx, y0 + H * v ** 1.4 + le * c ** 4 * (1 - v) + lr * c ** 2.3 * v + dy, cz + g * hz * (1 - v))
    SS = [-1 + i / 7 for i in range(15)]
    lines = []
    for g in (1, -1):
        t.grid([[S(g, s, j / 5) for s in SS] for j in range(6)], 'tile', (0, 1, 0))
        t.grid([[S(g, s, v, -0.22) for s in SS] for v in (0, 0.5, 1)], 'redD', (0, -1, 0))
        t.grid([[S(g, s, 0, 0.05) for s in SS], [S(g, s, 0, -0.22) for s in SS]], 'jade', (0, 0, g))
        for e in (-1, 1):
            t.grid([[S(g, e, v / 4, 0.04) for v in range(5)], [S(g, e, v / 4, -0.22) for v in range(5)]], 'jade', (e, 0, 0))
            t.tube([S(g, e * 0.985, v, 0.07) for v in (1, 0.75, 0.5, 0.25, 0)], [0.15] * 5, 'jade', 5)
            a = Vector(S(g, e * 0.985, 0, 0.07))
            t.tube([tuple(a), tuple(a + Vector((e * 0.1, 0.22, g * 0.4))), tuple(a + Vector((e * 0.15, 0.65, g * 0.65)))], [0.15, 0.11, 0.015], 'gold', 5)
        n = int(hx * 2 / 0.7)
        for i in range(1, n):
            lines.append(([S(g, -1 + 2 * i / n, v / 4, -0.01) for v in range(5)], (1, 0, 0)))
    t.ribs(lines, 'tileD')
    for e in (-1, 1):   # 山牆
        x = e * (hx - 1.1)
        s = (hx - 1.1) / hx
        ring = [S(1, s, v / 8, -0.2) for v in range(2, 9)] + [S(-1, s, v / 8, -0.2) for v in range(7, 1, -1)]
        base = [(x, 9.55, p[2]) for p in ring]
        t.grid([[(x, p[1], p[2]) for p in ring], base], 'redW', (e, 0, 0))
        t.put(loft_bm([(x - 0.1 * e, 0.5, 0.5, 10.9, cz), (x + 0.1 * e, 0.42, 0.42, 10.9, cz)], 8, 'x'), 'gold')
    # 正脊：中間低、兩端翹起，最後分岔成燕尾
    yr = lambda x: y0 + H + lr * (abs(x) / hx) ** 2.3 + (0.55 * ((abs(x) - hx) / 1.3) ** 1.6 if abs(x) > hx else 0)
    n = 34
    X = [-(hx + 1.3) + 2 * (hx + 1.3) * i / n for i in range(n + 1)]
    cols = ['cBlue', 'cPink', 'cYel', 'cGrn', 'cWht']

    def sweep(w, a, b, mats, pick):
        bm = bmesh.new()
        V = []
        for x in X:
            k = max(0.45, 1 - max(0, (abs(x) - hx * 0.8)) * 0.17)
            y, wz = yr(x), w * k
            V.append([bm.verts.new(to_b((x, y - 0.15 + (q + 0.15) * k, cz + z))) for q, z in ((a, -wz), (a, wz), (b, wz), (b, -wz))])
        for i, (p, q) in enumerate(zip(V, V[1:])):
            for j in range(4):
                f = bm.faces.new((p[j], p[(j + 1) % 4], q[(j + 1) % 4], q[j]))
                f.material_index = pick(i)
        bm.faces.new(V[0]); bm.faces.new(V[-1])
        t.put(bm, mats, angle=30)
    sweep(0.2, -0.15, 0.72, cols, lambda i: int(abs(i - (n - 1) / 2)) % 5)
    sweep(0.3, 0.68, 0.84, ['jade'], lambda i: 0)
    sweep(0.27, -0.1, 0.06, ['jade'], lambda i: 0)
    for e in (-1, 1):
        x0 = e * (hx + 1.25)
        for g in (-1, 1):
            t.tube([(x0 - e * 0.1, yr(x0) + 0.1, cz), (x0 + e * 0.5, yr(x0) + 0.62, cz + g * 0.22), (x0 + e * 0.85, yr(x0) + 1.4, cz + g * 0.46)], [0.24, 0.15, 0.015], 'jade', 5)
        # 雙龍搶珠
        N = 20
        pts = []
        for i in range(N):
            q = i / (N - 1)
            x = e * (6.6 - q * 5.2)
            pts.append((x, yr(x) + 1.02 + 0.24 * math.sin(q * 13) + (0.25 * q if q > 0.7 else 0), cz + 0.1 * math.sin(q * 9)))
        t.dragon(pts, 0.17, lambda i: (0, 1, 0), 'cGrn', 'cYel', 1.15)
        for i in (6, 13):
            for g in (-1, 1):
                p = pts[i]
                t.tube([p, (p[0] - e * 0.2, p[1] - 0.18, cz + g * 0.3), (p[0] - e * 0.05, yr(p[0]) + 0.84, cz + g * 0.32)], [0.08, 0.06, 0.03], 'cGrn', 4)
    t.cyl(0, cz, yr(0) + 0.8, yr(0) + 1.05, 0.34, 'gold', 0.2, 8)
    t.put(loft_bm([(yr(0) + 1.03, 0.12, 0.12, 0, cz), (yr(0) + 1.2, 0.3, 0.3, 0, cz), (yr(0) + 1.38, 0.34, 0.34, 0, cz), (yr(0) + 1.58, 0.24, 0.24, 0, cz), (yr(0) + 1.7, 0.05, 0.05, 0, cz)], 8), 'gLant', angle=70)
    for k in range(5):
        a = math.radians(20 + k * 35)
        t.tube([(math.cos(a) * 0.3, yr(0) + 1.4 + math.sin(a) * 0.25, cz), (math.cos(a) * 0.62, yr(0) + 1.5 + math.sin(a) * 0.62, cz)], [0.11, 0.01], 'gold', 4)

    # ---- 廟埕：天公爐、金亭 ----
    z = 14.0
    for k in range(3):
        a = math.radians(90 + k * 120)
        t.tube([(math.cos(a) * 0.62, 0.72, z + math.sin(a) * 0.62), (math.cos(a) * 0.86, 0.45, z + math.sin(a) * 0.86), (math.cos(a) * 0.72, 0, z + math.sin(a) * 0.72)], [0.16, 0.13, 0.16], 'bronzeD', 6)
    t.put(loft_bm([(0.5, 0.35, 0.35, 0, z), (0.68, 0.82, 0.82, 0, z), (1.05, 0.95, 0.95, 0, z), (1.35, 0.86, 0.86, 0, z), (1.42, 1.0, 1.0, 0, z), (1.52, 1.0, 1.0, 0, z)], 14), 'bronze', angle=50)
    t.cyl(0, z, 1.52, 1.54, 0.86, 'stoneL', n=14)
    for s in (-1, 1):
        t.tube([(s * 0.88, 1.2, z), (s * 1.25, 1.35, z), (s * 1.3, 1.75, z), (s * 1.02, 1.95, z)], [0.09, 0.09, 0.08, 0.05], 'gold', 5)
    for k in range(11):   # 線香
        a, r = k * 2.4, 0.12 + 0.05 * k
        x, zz = math.cos(a) * r, z + math.sin(a) * r
        t.rod((x, 1.5, zz), (x * 1.1, 2.0 + 0.1 * (k % 3), z + (zz - z) * 1.1), 0.014, 'redD', None, 3)
        t.put(box_bm(x * 1.1, 2.02 + 0.1 * (k % 3), z + (zz - z) * 1.1, 0.045, 0.05, 0.045), 'gFire')
    x, z = 10.6, 12.6
    t.stack(x, z, [(0, 0.3, 1.25, 'stone'), (0.3, 0.45, 1.1, 'stoneL')], 6)
    t.cyl(x, z, 0.45, 2.1, 0.86, 'brick', n=6)
    t.cyl(x, z, 1.95, 2.12, 0.96, 'gold', n=6)
    t.put(box_bm(x, 1.15, z + 0.76, 0.62, 0.72, 0.14, 0.03, 1), 'stoneL')
    t.put(box_bm(x, 1.13, z + 0.82, 0.42, 0.5, 0.08), 'gFire')
    t.skirt(poly_sides(6, 1.3, 0.55, 0.12), x, z, 2.1, 0.5, 0.22, 0.12, 2, 2, 0, th=0.08, uv=0.4, tip=0.45, hn=3)
    t.cyl(x, z, 2.55, 3.15, 0.5, 'redW', n=6)
    t.skirt(poly_sides(6, 0.95, 0.1, 0.1), x, z, 3.1, 0.75, 0.2, 0.1, 2, 2, 0, th=0.08, uv=0.4, tip=0.4, hn=3)
    t.put(loft_bm([(3.8, 0.12, 0.12, x, z), (3.95, 0.2, 0.2, x, z), (4.1, 0.1, 0.1, x, z), (4.22, 0.13, 0.13, x, z), (4.42, 0.01, 0.01, x, z)], 7), 'gold', angle=70)
    t.sign = [0, 8.5, 4.31, 3.9, 1.12]
    return t.flush()


# ====================================================================== 涼亭
def gazebo():
    t = Land('lm_gazebo')
    t.cyl(0, 0, 0, 0.16, 3.5, 'stone2', n=6)
    t.cyl(0, 0, 0.16, 0.32, 3.2, 'stoneL', n=6)
    c = [(math.cos((k + 0.5) / 6 * math.tau) * 2.55, math.sin((k + 0.5) / 6 * math.tau) * 2.55) for k in range(6)]
    for x, z in c:
        t.stack(x, z, [(0.32, 0.5, 0.24, 'stone'), (0.5, 3.15, 0.14, 'redW')], 8)
    for k in range(6):
        a, b = Vector((c[k][0], 0, c[k][1])), Vector((c[(k + 1) % 6][0], 0, c[(k + 1) % 6][1]))
        at = lambda q, y, o=0.0: tuple(a.lerp(b, q) * (1 + o) + Vector((0, y, 0)))
        t.rod(at(0, 3.0), at(1, 3.0), 0.11, 'jadeD', None, 4)
        t.rod(at(0, 2.68), at(1, 2.68), 0.05, 'gold', None, 4)
        for q in (0.2, 0.35, 0.5, 0.65, 0.8):
            t.rod(at(q, 2.68), at(q, 2.95), 0.03, 'jade', None, 3)
        if k == 2:   # 朝湖（-x）的那一面當出入口；其他五面是坐椅
            continue
        t.grid([[at(0.06, 0.78, 0.02), at(0.94, 0.78, 0.02)], [at(0.06, 0.78, -0.2), at(0.94, 0.78, -0.2)]], 'wood', (0, 1, 0))
        t.grid([[at(0.06, 0.78, -0.2), at(0.94, 0.78, -0.2)], [at(0.06, 0.66, -0.2), at(0.94, 0.66, -0.2)]], 'woodD', tuple(-(a + b)))
        t.grid([[at(0.06, 0.78, 0.02), at(0.94, 0.78, 0.02)], [at(0.06, 0.32, 0.02), at(0.94, 0.32, 0.02)]], 'stoneL', tuple(a + b))
        t.rod(at(0.05, 1.25, 0.08), at(0.95, 1.25, 0.08), 0.055, 'redW', None, 5)
        for i in range(8):
            q = 0.1 + i * 0.8 / 7
            t.rod(at(q, 0.76, 0.02), at(q, 1.25, 0.08), 0.03, 'redW', None, 3)
    t.cyl(0, 0, 0.32, 0.98, 0.16, 'stone', 0.12, 8)
    t.cyl(0, 0, 0.98, 1.08, 0.55, 'stoneL', n=10)
    for k in range(3):
        a = k / 3 * math.tau + 0.4
        t.stack(math.cos(a) * 0.95, math.sin(a) * 0.95, [(0.32, 0.72, 0.2, 'stone')], 8)
    t.skirt(poly_sides(6, 3.7, 1.35, 0.35), 0, 0, 3.12, 0.85, 0.62, 0.35, 6, 3, 0.55, 'jade', 'jadeD', 'gold', 'redD', 'redW', 0.12, 0.7, 0.8, 4)
    t.cyl(0, 0, 3.8, 4.45, 1.22, 'redW', n=6)
    t.cyl(0, 0, 4.12, 4.2, 1.27, 'gold', n=6)
    t.skirt(poly_sides(6, 2.15, 0.12, 0.25), 0, 0, 4.35, 1.35, 0.42, 0.25, 4, 4, 0.5, 'jade', 'jadeD', 'gold', 'redD', 'redW', 0.1, 0.5, 0.65, 4)
    t.put(loft_bm([(5.62, 0.16, 0.16, 0, 0), (5.8, 0.3, 0.3, 0, 0), (5.98, 0.16, 0.16, 0, 0), (6.12, 0.22, 0.22, 0, 0), (6.3, 0.1, 0.1, 0, 0), (6.6, 0.01, 0.01, 0, 0)], 8), 'gold', angle=70)
    lantern(t, 0, 2.55, 0, 0.26, 0.5)
    return t.flush()


# ====================================================================== 夜市攤位
def stall(kind):
    t = Land('lm_stall_' + kind)
    HW, ZB, ZF = 1.45, -1.05, 1.15
    for x in (-HW, HW):
        t.box(x - 0.035, x + 0.035, 0, 2.5, ZB - 0.035, ZB + 0.035, 'steelD')
        t.box(x - 0.035, x + 0.035, 0, 2.62, ZF - 0.035, ZF + 0.035, 'steelD')
        t.bx(x - 0.025, x + 0.025, 2.46, 2.52, ZB, ZF, 'steelD')
    # 棚子：一條一條的布，前緣垂下來
    n, L = 8, HW + 0.12
    prof = [(ZB - 0.25, 2.36), (ZB + 0.35, 2.78), (0.1, 2.98), (ZF - 0.2, 2.86), (ZF + 0.3, 2.56)]
    for i in range(n):
        a, b, m = -L + 2 * L * i / n, -L + 2 * L * (i + 1) / n, 'cloth' if i % 2 == 0 else 'white'
        t.grid([[(x, y, z) for z, y in prof] for x in (a, b)], m, (0, 1, 0), 50)
        t.grid([[(x, y - 0.03, z) for z, y in prof] for x in (a, b)], m, (0, -1, 0), 50)
        z, y = prof[-1]
        for h in (1, -1):
            t.grid([[(a, y, z + 0.005 * h), (b, y, z + 0.005 * h)], [(a, y - 0.24, z + 0.005 * h), ((a + b) / 2, y - 0.36, z + 0.005 * h)]], m, (0, 0, h))
    for i in range(3):
        x = -0.95 + i * 0.95
        t.rod((x, 2.78, 0.55), (x, 2.3, 0.55), 0.012, 'ink', None, 3)
        t.put(loft_bm([(2.1, 0.05, 0.05, x, 0.55), (2.19, 0.11, 0.11, x, 0.55), (2.33, 0.03, 0.03, x, 0.55)], 5), 'gBulb', angle=80)
    # 招牌背板（字由遊戲貼上去）
    t.box(-1.47, 1.47, 2.5, 3.26, ZF + 0.33, ZF + 0.4, 'greyD')
    Y = 0.92   # 檯面

    def cart(body, skirt=None):
        t.box(-1.3, 1.3, 0.22, Y - 0.06, -0.1, 0.92, body, 0.02)
        t.box(-1.38, 1.38, Y - 0.06, Y, -0.18, 1.02, 'steel', 0.015)
        if skirt:
            t.pz(-1.26, 1.26, 0.28, Y - 0.12, 0.93, skirt)
        for x in (-1.0, 1.0):
            t.put(loft_bm([(x - 0.05, 0.2, 0.2, 0.2, 0.5), (x + 0.05, 0.2, 0.2, 0.2, 0.5)], 10, 'x'), 'ink')

    def lumps(x0, x1, z0, z1, y, k, mats, r=0.09):
        for i in range(k):
            x, z, q = rnd.uniform(x0, x1), rnd.uniform(z0, z1), r * rnd.uniform(0.8, 1.2)
            t.put(loft_bm([(y, q * 0.8, q * 0.7, x, z), (y + q * 0.7, q, q * 0.85, x, z), (y + q * 1.3, q * 0.4, q * 0.4, x, z)], 4, phase=rnd.random()), mats[i % len(mats)], angle=60)

    def bowls(x, z, k, mat='white'):
        for i in range(k):
            t.cyl(x, z, Y + i * 0.07, Y + 0.08 + i * 0.07, 0.07, mat, 0.1, 6)

    if kind == 'fry':   # 炸物：玻璃櫃、油鍋、瀝油架
        cart('steelD', 'red')
        t.bx(-1.25, 0.05, Y, Y + 0.05, 0.3, 0.95, 'steel', 'y')
        lumps(-1.15, -0.05, 0.4, 0.88, Y + 0.05, 13, ['fried', 'friedD', 'fried'], 0.11)
        for x in (-1.25, 0.05):
            t.bx(x - 0.015, x + 0.015, Y, Y + 0.5, 0.3, 0.33, 'steelD', 'y'); t.bx(x - 0.015, x + 0.015, Y, Y + 0.5, 0.92, 0.95, 'steelD', 'y')
        t.bx(-1.27, 0.07, Y + 0.5, Y + 0.54, 0.28, 0.97, 'case')
        t.bx(-1.27, 0.07, Y + 0.42, Y + 0.5, 0.95, 0.97, 'gWarm')
        t.cyl(0.65, 0.4, Y, Y + 0.24, 0.42, 'steelD', n=14)
        t.cyl(0.65, 0.4, Y + 0.24, Y + 0.245, 0.37, 'oil', n=14)
        lumps(0.45, 0.85, 0.2, 0.6, Y + 0.23, 5, ['fried'], 0.08)
        t.rod((0.75, Y + 0.3, 0.45), (1.25, Y + 0.75, 0.15), 0.02, 'steel', None, 4)
        for i, m in enumerate(('red', 'cYel', 'ink')):
            t.cyl(1.2, 0.95 - i * 0.14, Y, Y + 0.22, 0.05, m, 0.03, 6)
        t.box(0.2, 0.42, Y, Y + 0.3, 0.7, 0.9, 'bamboo')
    elif kind == 'drink':   # 手搖飲：茶桶、一排杯子、水果
        cart('cloth', 'white')
        for i, m in enumerate(('steel', 'steel', 'steel')):
            x = -1.0 + i * 0.5
            t.stack(x, 0.1, [(Y, Y + 0.06, 0.2, 'steelD'), (Y + 0.06, Y + 0.58, 0.185, m), (Y + 0.58, Y + 0.64, 0.2, 'steelD')], 9)
            t.rod((x, Y + 0.14, 0.28), (x, Y + 0.14, 0.38), 0.03, 'ink', None, 5)
        for i in range(7):
            x, m, lid = -1.18 + i * 0.24, ('tea', 'milk', 'orange')[i % 3], ('white', 'cPink', 'cGrn')[i % 3]
            t.stack(x, 0.78, [(Y, Y + 0.19, 0.07, m), (Y + 0.19, Y + 0.22, 0.08, lid)], 5)
            t.rod((x, Y + 0.18, 0.78), (x + 0.03, Y + 0.32, 0.78), 0.012, ('red', 'blue', 'ink')[i % 3], None, 3)
        t.box(0.6, 0.98, Y, Y + 0.46, 0.0, 0.4, 'white', 0.04); t.pz(0.66, 0.92, Y + 0.26, Y + 0.4, 0.405, 'blue')
        t.cyl(0.95, 0.72, Y, Y + 0.12, 0.2, 'bamboo', 0.26, 10)
        lumps(0.8, 1.1, 0.58, 0.86, Y + 0.09, 7, ['orange', 'corn', 'veg'], 0.09)
    elif kind == 'grill':   # 燒烤：炭火、玉米、串燒、魷魚
        cart('greyD', 'ink')
        t.box(-1.2, 0.9, Y, Y + 0.16, 0.1, 0.85, 'ink')
        t.quad([(-1.12, Y + 0.165, 0.16), (0.82, Y + 0.165, 0.16), (0.82, Y + 0.165, 0.79), (-1.12, Y + 0.165, 0.79)], 'gFire', (0, 1, 0))
        for i in range(12):
            x = -1.08 + i * 0.165
            t.bx(x - 0.012, x + 0.012, Y + 0.19, Y + 0.21, 0.12, 0.83, 'steelD', 'y')
        for i in range(4):
            t.put(loft_bm([(0.2, 0.05, 0.05, -1.0 + i * 0.16, Y + 0.26), (0.3, 0.07, 0.07, -1.0 + i * 0.16, Y + 0.26), (0.6, 0.065, 0.065, -1.0 + i * 0.16, Y + 0.26), (0.7, 0.03, 0.03, -1.0 + i * 0.16, Y + 0.26)], 6, 'z'), 'corn', angle=60)
        for i in range(5):
            x = -0.28 + i * 0.13
            t.rod((x, Y + 0.24, 0.2), (x, Y + 0.24, 0.98), 0.01, 'bamboo', None, 3)
            for k in range(3):
                t.put(box_bm(x, Y + 0.25, 0.32 + k * 0.15, 0.08, 0.06, 0.1), 'meat' if k != 1 else 'veg')
        for i in range(2):
            x = 0.5 + i * 0.22
            t.put(loft_bm([(0.22, 0.02, 0.03, x, Y + 0.25), (0.35, 0.1, 0.04, x, Y + 0.25), (0.6, 0.09, 0.04, x, Y + 0.25), (0.78, 0.05, 0.03, x, Y + 0.25)], 6, 'z'), 'squid', angle=60)
        t.put(loft_bm([(1.75, 0.95, 0.42, -0.15, 0.4, 5), (2.05, 0.5, 0.22, -0.15, 0.4, 5)], 8), 'steel')
        t.cyl(-0.15, 0.4, 2.05, 2.7, 0.13, 'steelD', n=8)
        for i, m in enumerate(('red', 'ink')):
            t.cyl(1.12, 0.35 + i * 0.2, Y, Y + 0.2, 0.06, m, n=6)
    elif kind == 'pan':   # 煎煮：大圓鐵板、蒸籠、湯鍋
        cart('steelD', 'cloth')
        t.cyl(-0.65, 0.42, Y, Y + 0.12, 0.55, 'ink', n=16)
        t.cyl(-0.65, 0.42, Y + 0.12, Y + 0.13, 0.5, 'coal', n=16)
        for i in range(5):
            a = i / 5 * math.tau
            x, z = -0.65 + math.cos(a) * 0.3, 0.42 + math.sin(a) * 0.3
            t.put(loft_bm([(Y + 0.13, 0.15, 0.13, x, z), (Y + 0.16, 0.12, 0.1, x, z)], 7), 'corn')
            lumps(x - 0.06, x + 0.06, z - 0.05, z + 0.05, Y + 0.15, 2, ['meat', 'veg'], 0.04)
        t.stack(0.42, 0.3, [q for k in range(3) for q in ((Y + k * 0.22, Y + 0.17 + k * 0.22, 0.28, 'bamboo'), (Y + 0.17 + k * 0.22, Y + 0.22 + k * 0.22, 0.3, 'wood'))], 10)
        t.dome(0.42, 0.3, Y + 0.66, 0.28, 0.12, 'bamboo', 10)
        t.stack(1.02, 0.35, [(Y, Y + 0.42, 0.25, 'steel'), (Y + 0.42, Y + 0.46, 0.28, 'steelD')], 12)
        t.cyl(1.02, 0.35, Y + 0.46, Y + 0.465, 0.22, 'tea', n=12)
        t.rod((1.05, Y + 0.4, 0.35), (1.3, Y + 0.85, 0.2), 0.02, 'wood', None, 4)
        bowls(0.35, 0.82, 3); bowls(0.62, 0.84, 3, 'cBlue')
    else:   # 遊戲攤：射氣球
        t.box(-1.3, 1.3, 0.0, Y - 0.05, 0.5, 0.9, 'cloth', 0.02)
        t.box(-1.38, 1.38, Y - 0.05, Y, 0.42, 1.0, 'white', 0.015)
        t.box(-1.35, 1.35, 0.5, 2.35, ZB + 0.02, ZB + 0.1, 'wood')
        cs = ['red', 'cYel', 'blue', 'cGrn', 'cPink', 'orange', 'purple']
        for i in range(7):
            for j in range(4):
                x, y = -1.1 + i * 0.367, 0.85 + j * 0.4
                t.put(loft_bm([(y - 0.17, 0.03, 0.03, x, ZB + 0.26), (y + 0.02, 0.16, 0.15, x, ZB + 0.26), (y + 0.16, 0.06, 0.06, x, ZB + 0.26)], 6), cs[(i * 3 + j * 2) % 7], angle=70)
        for i in range(3):   # 獎品布偶
            x = -0.9 + i * 0.75
            m = ('bamboo', 'cPink', 'white')[i]
            t.put(loft_bm([(Y, 0.13, 0.12, x, 0.66), (Y + 0.14, 0.15, 0.13, x, 0.66), (Y + 0.28, 0.09, 0.09, x, 0.66)], 7), m, angle=70)
            t.put(loft_bm([(Y + 0.24, 0.07, 0.07, x, 0.68), (Y + 0.36, 0.13, 0.12, x, 0.68), (Y + 0.48, 0.06, 0.06, x, 0.68)], 7), m, angle=70)
            for s in (-1, 1):
                t.dome(x + s * 0.09, 0.67, Y + 0.44, 0.045, 0.06, m, 5)
        for i in range(3):
            t.rod((0.95 + i * 0.1, Y + 0.02, 0.6), (1.0 + i * 0.1, Y + 0.02, 0.85), 0.015, 'red', None, 3)
    t.sign = [0, 2.88, ZF + 0.405, 2.86, 0.7]
    return t.flush()


# ====================================================================== 新曜國小（城鎮座標）
def school():
    t = Land('lm_school', (7, 0, -113))
    FH, TOP = 3.5, 10.6
    r2 = random.Random(5)
    glass = lambda: 'win' if r2.random() < 0.72 else 'glass'

    def bay(put_p, put_b, a, b, w, out, floor, door):
        """教室的一個開間：窗戶、門、窗台。put_p 畫平面、put_b 畫方塊（換方向時座標軸對調）"""
        y = floor * FH + 0.15
        m = a + (1.25 if door else 0.35)
        if door:
            put_p(a + 0.3, a + 1.15, y, y + 2.2, w + out * 0.03, 'wood', out)
            put_p(a + 0.42, a + 1.03, y + 1.3, y + 1.9, w + out * 0.04, glass(), out)
        g = glass()
        put_p(m, b - 0.35, y + 0.95, y + 2.45, w + out * 0.03, g, out)
        for q in (m, (m + b - 0.35) / 2, b - 0.35):
            put_p(q - 0.04, q + 0.04, y + 0.95, y + 2.45, w + out * 0.05, 'white', out)
        put_b(m - 0.05, b - 0.3, y + 0.86, y + 0.95, w, w + out * 0.14, 'white')

    pz = lambda a, b, y0, y1, w, m, o: t.pz(a, b, y0, y1, w, m, o)
    bz = lambda a, b, y0, y1, w0, w1, m: t.bx(a, b, y0, y1, min(w0, w1), max(w0, w1), m)
    px = lambda a, b, y0, y1, w, m, o: t.px(a, b, y0, y1, w, m, o)
    bxx = lambda a, b, y0, y1, w0, w1, m: t.bx(min(w0, w1), max(w0, w1), y0, y1, a, b, m)

    # ---- 北棟：x −27 ~ 41、z −137 ~ −126，南側是走廊 ----
    ZW, ZC = -128.2, -126.0
    t.bx(-27, 41, 0, TOP, -137, ZW, 'cream', 'yY')
    E1 = [-27 + 24.4 / 6 * k for k in range(7)] + [2.6 + 27.4 / 7 * k for k in range(8)]
    for f in range(3):
        for i, (a, b) in enumerate(zip(E1, E1[1:])):
            if i == 6:
                continue
            bay(pz, bz, a, b, ZW, 1, f, True)
            t.bx(a, b, f * FH + 0.15, f * FH + 0.42, ZW, ZW + 0.02, 'brick', 'xXyz')
        E = [-27 + 68 / 17 * k for k in range(18)]
        for a, b in zip(E, E[1:]):
            bay(pz, bz, a, b, -137, -1, f, False)
        t.bx(-27, 30, f * FH, f * FH + 0.15, ZW, ZC, 'floor', '' if f else 'y')
        if f:
            t.bx(-27, 30, f * FH - 0.21, f * FH + 0.02, ZC - 0.02, ZC + 0.1, 'white')
    for f in (1, 2):   # 走廊的矮牆，貼彩色磁磚
        for i, (a, b) in enumerate(zip(E1, E1[1:])):
            if i == 6:
                continue
            y = f * FH + 0.15
            t.bx(a, b, y, y + 1.0, ZC - 0.12, ZC, 'cream', 'xXy')
            t.bx(a, b, y + 1.0, y + 1.1, ZC - 0.18, ZC + 0.05, 'white', 'xX')
            c = ('red', 'orange', 'cYel', 'cGrn', 'cBlue', 'purple')[(i + f * 2) % 6]
            t.pz(a + 0.4, b - 0.4, y + 0.3, y + 0.72, ZC + 0.015, c)
    for i, x in enumerate(E1):
        if i in (6, 7):
            continue
        t.bx(x - 0.2, x + 0.2, 0, TOP, ZC - 0.25, ZC + 0.12, 'brick' if i in (0, 14) else 'white', 'yY')
    # ---- 東棟：x 30 ~ 41、z −126 ~ −102，西側是走廊 ----
    XW, XC = 32.2, 30.0
    t.bx(XW, 41, 0, TOP, -128.2, -102, 'cream', 'yYz')
    E2 = [-126 + 4 * k for k in range(7)]
    for f in range(3):
        for i, (a, b) in enumerate(zip(E2, E2[1:])):
            bay(px, bxx, a, b, XW, -1, f, True)
            bay(px, bxx, a, b, 41, 1, f, False)
        t.bx(XC, XW, f * FH, f * FH + 0.15, -126, -102, 'floor', '' if f else 'y')
        if f:
            t.bx(XC - 0.1, XC + 0.02, f * FH - 0.21, f * FH + 0.02, -126, -102, 'white')
            y = f * FH + 0.15
            for i, (a, b) in enumerate(zip(E2, E2[1:])):
                t.bx(XC, XC + 0.12, y, y + 1.0, a, b, 'cream', 'zZy')
                t.bx(XC - 0.05, XC + 0.18, y + 1.0, y + 1.1, a, b, 'white', 'zZ')
                t.px(a + 0.4, b - 0.4, y + 0.3, y + 0.72, XC - 0.015, ('cBlue', 'purple', 'red', 'orange', 'cYel', 'cGrn')[(i + f) % 6], -1)
            t.bx(XC, XW, y, y + 1.05, -102.12, -102, 'cream', 'y')
    for z in E2:
        t.bx(XC - 0.12, XC + 0.25, 0, TOP, z - 0.2, z + 0.2, 'white', 'yY')
    # 東棟南面：正對校門，大面彩虹壁畫、門廳
    Z = -102.0
    for k, m in enumerate(('red', 'orange', 'cYel', 'cGrn', 'cBlue', 'purple')):
        ra, rb = 3.9 - k * 0.42, 3.9 - (k + 1) * 0.42
        A = [math.pi * i / 14 for i in range(15)]
        t.grid([[(36.6 + math.cos(a) * r, 5.0 + math.sin(a) * r, Z + 0.03) for a in A] for r in (ra, rb)], m, (0, 0, 1))
    for s in (-1, 1):   # 彩虹兩端的雲
        for dx, dy, r in ((0, 0, 0.6), (-0.6, -0.1, 0.42), (0.6, -0.08, 0.45)):
            t.put(loft_bm([(Z, r, r, 36.6 + s * 2.7 + dx, 5.0 + dy), (Z + 0.07, r * 0.94, r * 0.94, 36.6 + s * 2.7 + dx, 5.0 + dy)], 10, 'z'), 'white')
    t.bx(34.9, 38.3, 0, 2.7, Z, Z + 0.1, 'white', 'yz')
    for a, b in ((35.05, 36.55), (36.65, 38.15)):
        t.pz(a, b, 0.15, 2.55, Z + 0.11, 'win')
    t.box(34.3, 38.9, 3.0, 3.22, Z, Z + 1.9, 'brick', 0.04)
    for x in (34.6, 38.6):
        t.cyl(x, Z + 1.65, 0, 3.0, 0.13, 'white', n=8)
    for s in (33.3, 40.0):
        t.pz(s - 0.45, s + 0.45, 1.1, 2.5, Z + 0.03, 'win'); t.bx(s - 0.5, s + 0.5, 1.0, 1.1, Z, Z + 0.12, 'white')
    t.bx(XW, 41.02, 0, 0.45, Z, Z + 0.04, 'brick', 'yz')
    # ---- 屋頂：女兒牆、綠色防水漆、太陽能板、水塔 ----
    t.quad([(-27, TOP, -137), (41, TOP, -137), (41, TOP, -126), (-27, TOP, -126)], 'green', (0, 1, 0))
    t.quad([(30, TOP, -126), (41, TOP, -126), (41, TOP, -102), (30, TOP, -102)], 'green', (0, 1, 0))
    t.bx(-27, 30, TOP - 0.3, TOP, ZC - 0.02, ZC + 0.14, 'white', '')
    t.quad([(-27, TOP - 0.3, ZW), (30, TOP - 0.3, ZW), (30, TOP - 0.3, ZC), (-27, TOP - 0.3, ZC)], 'white', (0, -1, 0))
    t.quad([(XC, TOP - 0.3, -126), (XW, TOP - 0.3, -126), (XW, TOP - 0.3, -102), (XC, TOP - 0.3, -102)], 'white', (0, -1, 0))
    H = TOP + 0.85
    for a in ((-27.1, 41.1, -137.1, -136.85), (-27.1, 30, -126.1, -125.85), (-27.1, -26.85, -137.1, -125.85), (40.85, 41.1, -137.1, -101.9), (29.88, 30.13, -125.85, -101.9), (29.88, 41.1, -102.15, -101.9)):
        t.bx(a[0], a[1], TOP - 0.05, H, a[2], a[3], 'brick')
        t.bx(a[0] - 0.05, a[1] + 0.05, H, H + 0.1, a[2] - 0.05, a[3] + 0.05, 'white')
    for k in range(5):   # 太陽能板
        x = -23.5 + k * 4.2
        for z in (-134.6, -131.0):
            t.quad([(x - 1.8, TOP + 0.35, z + 1.0), (x + 1.8, TOP + 0.35, z + 1.0), (x + 1.8, TOP + 1.1, z - 1.0), (x - 1.8, TOP + 1.1, z - 1.0)], 'solar', (0, 1, 0.4))
            t.quad([(x - 1.8, TOP + 0.33, z + 1.0), (x + 1.8, TOP + 0.33, z + 1.0), (x + 1.8, TOP + 1.08, z - 1.0), (x - 1.8, TOP + 1.08, z - 1.0)], 'grey', (0, -1, -0.4))
            for q in (-0.6, 0.6):
                t.quad([(x + q - 0.02, TOP + 0.36, z + 1.0), (x + q + 0.02, TOP + 0.36, z + 1.0), (x + q + 0.02, TOP + 1.11, z - 1.0), (x + q - 0.02, TOP + 1.11, z - 1.0)], 'grey', (0, 1, 0.4))
            for q in (-1.5, 1.5):
                t.bx(x + q - 0.04, x + q + 0.04, TOP, TOP + 1.05, z - 0.95, z - 0.87, 'grey', 'yY')
    for x in (12.0, 14.6, 17.2):   # 不鏽鋼水塔
        t.stack(x, -133.6, [(TOP, TOP + 0.4, 0.9, 'grey'), (TOP + 0.4, TOP + 2.0, 1.0, 'steel')], 12)
        t.dome(x, -133.6, TOP + 2.0, 1.0, 0.35, 'steel', 12)
    t.bx(22, 26, TOP, TOP + 2.4, -135.5, -131.5, 'cream', 'y'); t.bx(21.8, 26.2, TOP + 2.4, TOP + 2.6, -135.7, -131.3, 'white')
    t.pz(23.4, 24.6, TOP, TOP + 2.0, -131.47, 'greyD')
    # ---- 鐘樓：正門在這裡 ----
    T0, T1, C = -128.6, -125.55, 15.2
    t.bx(-2.6, 2.6, 3.2, C, T0, T1, 'brick', 'Y')
    for s in (-1, 1):
        t.bx(s * 2.05 - 0.55, s * 2.05 + 0.55, 0, 3.2, T0, T1, 'brick', 'yY')
    t.pz(-1.5, 1.5, 0, 3.2, -128.1, 'glass')
    for a, b in ((-1.35, -0.05), (0.05, 1.35)):
        t.pz(a, b, 0.1, 2.6, -128.05, 'win')
    for y in (4.2, 7.0):
        for x in (-1.25, 0, 1.25):
            t.pz(x - 0.42, x + 0.42, y, y + 2.1, T1 + 0.02, 'win'); t.bx(x - 0.5, x + 0.5, y - 0.1, y, T1, T1 + 0.12, 'white')
    t.bx(-2.75, 2.75, 10.6, 10.85, T0 - 0.15, T1 + 0.15, 'white')
    t.bx(-2.75, 2.75, C - 0.25, C, T0 - 0.15, T1 + 0.15, 'white')
    CY = 12.95
    t.put(loft_bm([(T1, 1.45, 1.45, 0, CY), (T1 + 0.14, 1.45, 1.45, 0, CY)], 20, 'z'), 'white')
    t.put(loft_bm([(T1 + 0.1, 1.25, 1.25, 0, CY), (T1 + 0.17, 1.25, 1.25, 0, CY)], 20, 'z'), 'gClock')
    for k in range(12):
        a = k / 12 * math.tau
        w = 0.1 if k % 3 == 0 else 0.055
        t.put(box_bm(math.sin(a) * 1.06, CY + math.cos(a) * 1.06, T1 + 0.18, w * 1.6, w * 1.6, 0.03), 'ink')
    x0, x1, z0, z1 = -3.1, 3.1, T0 - 0.5, T1 + 0.5   # 四角尖頂
    ap = (0, C + 2.6, (z0 + z1) / 2)
    for p, q, h in (((x0, z1), (x1, z1), (0, 0.5, 1)), ((x1, z1), (x1, z0), (1, 0.5, 0)), ((x1, z0), (x0, z0), (0, 0.5, -1)), ((x0, z0), (x0, z1), (-1, 0.5, 0))):
        t.grid([[(p[0], C, p[1]), (q[0], C, q[1])], [((p[0] + ap[0]) / 2, C + 1.1, (p[1] + ap[2]) / 2), ((q[0] + ap[0]) / 2, C + 1.1, (q[1] + ap[2]) / 2)], [(ap[0] - 0.01, ap[1], ap[2]), (ap[0] + 0.01, ap[1], ap[2])]], 'orange', h, 30)
    t.quad([(x0, C, z0), (x1, C, z0), (x1, C, z1), (x0, C, z1)], 'white', (0, -1, 0))
    t.rod((0, C + 2.5, ap[2]), (0, C + 4.0, ap[2]), 0.05, 'steel', 0.01, 5)
    t.box(-2.5, 2.5, 3.05, 3.3, T1, -123.8, 'white', 0.04)   # 門口雨庇
    for x in (-2.1, 2.1):
        t.cyl(x, -124.1, 0, 3.05, 0.13, 'brick', n=8)
    # ---- 司令台 ----
    t.box(-16.5, -7.5, 0, 0.9, -125.8, -123.1, 'stone2', 0.03)
    t.bx(-16.4, -7.6, 0.25, 0.65, -123.1, -123.07, 'cBlue', 'xXyYz')
    t.box(-16.8, -7.2, 4.1, 4.32, -125.9, -122.6, 'cBlue', 0.05)
    t.bx(-16.8, -7.2, 4.32, 4.44, -125.9, -122.6, 'white', 'y')
    for x in (-16.1, -7.9):
        for z in (-125.4, -123.4):
            t.cyl(x, z, 0.9, 4.1, 0.1, 'white', n=8)
    t.box(-12.4, -11.6, 0.9, 1.95, -124.0, -123.6, 'wood', 0.02)
    for k in range(3):
        t.bx(-7.5 + k * 0.32, -7.5 + (k + 1) * 0.32, 0, 0.9 - (k + 1) * 0.22, -125.4, -124.0, 'stone', 'xy')
    # ---- 校門：校名牆（字由遊戲貼上去）、門柱、警衛室、伸縮門 ----
    G = -89.3
    t.put(box_bm(30.4, 0.95, G, 5.2, 1.9, 0.5, 0.05, 1), 'brick')
    t.box(27.7, 33.1, 1.9, 2.06, G - 0.32, G + 0.32, 'white')
    t.bx(28.1, 32.7, 0.55, 1.65, G + 0.25, G + 0.28, 'white', 'z')
    t.box(27.9, 33.0, 0, 0.35, G + 0.25, G + 0.75, 'stoneL', 0.02)
    for i in range(16):
        x = 28.1 + i * 0.31
        t.dome(x, G + 0.5, 0.33, 0.17, 0.26, ('veg', 'cPink', 'veg', 'cYel')[i % 4], 5)
    for x in (33.5, 40.0):
        t.box(x - 0.42, x + 0.42, 0, 2.9, G - 0.42, G + 0.42, 'brick', 0.03)
        t.box(x - 0.52, x + 0.52, 2.9, 3.05, G - 0.52, G + 0.52, 'white')
        t.put(loft_bm([(3.05, 0.14, 0.14, x, G), (3.2, 0.3, 0.3, x, G), (3.42, 0.32, 0.32, x, G), (3.62, 0.1, 0.1, x, G)], 9), 'gWarm', angle=70)
    for i in range(6):
        x = 38.3 + i * 0.22
        for z in (G - 0.22, G + 0.22):
            t.bx(x - 0.03, x + 0.03, 0.08, 1.25, z - 0.03, z + 0.03, 'steel', 'y')
        t.bx(x - 0.02, x + 0.02, 1.15, 1.22, G - 0.22, G + 0.22, 'red'); t.bx(x - 0.02, x + 0.02, 0.4, 0.46, G - 0.22, G + 0.22, 'steel')
    t.box(40.7, 42.7, 0, 2.5, -92.3, -90.3, 'cream', 0.02)
    t.pz(40.95, 42.45, 1.0, 2.1, -90.29, 'win'); t.px(-92.0, -90.6, 1.0, 2.1, 40.69, 'win', -1)
    t.box(40.4, 43.0, 2.5, 2.68, -92.6, -89.9, 'cBlue', 0.04)
    t.sign = [30.4 - 7, 1.1, G + 0.29 + 113, 4.4, 0.92]
    t.clock = [-7, CY, T1 + 0.2 + 113]
    return t.flush()


ALL = [temple, gazebo] + [(lambda k=k: stall(k)) for k in ('fry', 'drink', 'grill', 'pan', 'game')] + [school]
