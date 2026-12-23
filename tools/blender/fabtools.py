"""晶圓廠的製程機台。低面數卡通風，每台把最有代表性的內部結構露出來，一眼就分得出是做什麼的。

座標：正面（裝載埠、操作螢幕）朝 +z，x 沿著走道，機台中心在原點、底部在 y = 0，深度固定 2.7 m。
寬度有兩種：標準 2.7 m，靠主走道的窄位 1.7 m（名稱加 S）；植入機與晶圓倉儲佔兩格，寬 5.7 m。
顏色槽：1 = 製程區的代表色（遊戲上色）、10 = 運轉時才亮的光（電漿、爐火、紫外光…）、11 = 操作螢幕；0 = 固定色。
會動的零件用 bone：1～9 = 繞垂直軸轉（第幾個轉軸）、11～19 = 來回滑動（第幾條滑軌），軸心與速度記在 piv / slide。
"""
import math

import bmesh
from mathutils import Matrix, Vector

import kit
from kit import box_bm, loft_bm, material, obj_from_bm, to_b

D = 1.35   # 深度的一半


def materials():
    for n, c, s, r in (
            ('band', '#e86f5a', 1, 0.5), ('white', '#dfe4e8', 0, 0.45), ('panel', '#c6ced5', 0, 0.5), ('grey', '#a3abb3', 0, 0.5), ('steel', '#b4bcc4', 0, 0.3), ('steel2', '#98a2aa', 0, 0.35),
            ('dark', '#3a424a', 0, 0.6), ('black', '#1b2025', 0, 0.6), ('glass', '#2c4356', 0, 0.15), ('amber', '#c98a26', 0, 0.3), ('copper', '#c9784a', 0, 0.35), ('gold', '#e0b44c', 0, 0.35),
            ('cream', '#eadfc6', 0, 0.6), ('granite', '#5b6268', 0, 0.4), ('wafer', '#8fa3cf', 0, 0.15), ('waferD', '#5f74a8', 0, 0.2), ('resist', '#d8a24a', 0, 0.2), ('pad', '#c9b7a4', 0, 0.9),
            ('blue', '#3f7fc4', 0, 0.5), ('red', '#c9483c', 0, 0.5), ('green', '#4aa36c', 0, 0.5), ('yellow', '#f0c53a', 0, 0.6), ('foup', '#f0883e', 0, 0.35), ('foup2', '#d9dee2', 0, 0.35),
            ('liqA', '#7fd0ee', 0, 0.1), ('liqB', '#a5e0a0', 0, 0.1), ('liqC', '#f0d37a', 0, 0.1), ('liqD', '#c8e4f4', 0, 0.1),
            ('r1', '#e0559a', 0, 0.2), ('r2', '#f0a03c', 0, 0.2), ('r3', '#5cc47a', 0, 0.2), ('r4', '#4a8fe0', 0, 0.2), ('r5', '#9a62d8', 0, 0.2),
            ('gPlasma', '#c07bff', 10, 0.5), ('gBlue', '#7fd4ff', 10, 0.5), ('gHot', '#ff8a30', 10, 0.5), ('gLamp', '#ffe0a6', 10, 0.5), ('gUV', '#a48bff', 10, 0.5), ('gGreen', '#62ff96', 10, 0.5), ('gBeam', '#8f9bff', 10, 0.5),
            ('screen', '#8fd3ff', 11, 0.4)):
        material(n, c, s, r)


class Tool:
    """收集零件；box 用範圍、cyl 用軸心與半徑，寫起來就像在量尺寸"""

    def __init__(self, name, w=2.7):
        self.name, self.w, self.h = name, w, w / 2
        self.parts, self.piv, self.slide = [], [], []
        self.ports, self.hmi, self.lamp = [], None, None
        self.top = 2.0
        self.dy = 0.0   # 之後加的零件一起墊高多少（機櫃上面的反應腔，要高過前面的箱體才看得到）

    def put(self, bm, mats, bone=0, angle=40):
        if self.dy:
            bmesh.ops.translate(bm, vec=(0, 0, self.dy), verts=bm.verts)
        o = obj_from_bm(bm, f'{self.name}.{len(self.parts)}', self.name, mats if isinstance(mats, list) else [mats], bone=bone, angle=angle)
        self.parts.append(o)
        return o

    def box(self, x0, x1, y0, y1, z0, z1, mat, bevel=0.0, bone=0, seg=1):
        return self.put(box_bm((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel, seg), mat, bone)

    def cyl(self, x, z, y0, y1, r, mat, r2=None, n=16, bone=0):
        return self.put(loft_bm([(y0, r, r, x, z), (y1, r if r2 is None else r2, r if r2 is None else r2, x, z)], n), mat, bone)

    def rod(self, a, b, r, mat, r2=None, n=10, bone=0):
        """兩點之間的圓柱（任意方向）"""
        return self.pipe([a, b], r, mat, n, bone, r2)

    def stack(self, x, z, rows, n=16, bone=0):
        """一疊圓盤：[(底, 頂, 半徑, 材質), …]，中間看不到的面不畫"""
        run = []
        for q in list(rows) + [None]:
            if q and (not run or abs(run[-1][1] - q[0]) < 1e-6):
                run.append(q)
                continue
            rings, seg = [], []
            for k, (y0, y1, r, m) in enumerate(run):
                if rings:   # 上下兩個圓盤之間露出來的環，用比較大的那一塊的材質
                    seg.append(m if r > run[k - 1][2] else run[k - 1][3])
                rings += [(y0, r, r, x, z), (y1, r, r, x, z)]
                seg.append(m)
            names = sorted(set(seg))
            self.put(loft_bm(rings, n, mat_of=lambda k, a=seg, b=names: b.index(a[k])), names, bone)
            run = [q]

    def dome(self, x, z, y, r, h, mat, n=14):
        return self.put(loft_bm([(y, r, r, x, z), (y + h * 0.55, r * 0.86, r * 0.86, x, z), (y + h * 0.9, r * 0.5, r * 0.5, x, z), (y + h, r * 0.12, r * 0.12, x, z)], n), mat, angle=60)

    def pipe(self, pts, r, mat, n=8, bone=0, r2=None):
        """沿著折線走的管子，轉角自動斜接"""
        P = [Vector(to_b(p)) for p in pts]
        bm = bmesh.new()
        t0 = (P[1] - P[0]).normalized()
        u = t0.orthogonal().normalized()
        rings = []
        for i, p in enumerate(P):
            a = (p - P[i - 1]).normalized() if i else t0
            b = (P[i + 1] - p).normalized() if i < len(P) - 1 else a
            t = (a + b).normalized()
            u = (u - t * u.dot(t)).normalized()
            v = t.cross(u)
            k = 1 / max(0.5, a.dot(t))
            rr = r if r2 is None else r + (r2 - r) * i / (len(P) - 1)
            rings.append([bm.verts.new(p + (u * math.cos(q) + v * math.sin(q)) * rr * (k if 0 < i < len(P) - 1 else 1)) for q in [j / n * math.tau for j in range(n)]])
        for a, b in zip(rings, rings[1:]):
            for j in range(n):
                bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
        bm.faces.new(rings[0]); bm.faces.new(rings[-1])
        return self.put(bm, mat, bone, 50)

    def bend(self, cx, cz, r, a0, a1, y0, y1, half, mat, n=6):
        """水平面上的弧形方塊（磁鐵、彎管）：圓心 (cx, cz)、半徑 r、角度 a0 → a1（度，0 = +x、90 = +z）"""
        bm = bmesh.new()
        rows = []
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            rows.append([bm.verts.new(to_b((cx + q * math.cos(a), y, cz + q * math.sin(a)))) for q, y in ((r - half, y0), (r + half, y0), (r + half, y1), (r - half, y1))])
        for a, b in zip(rows, rows[1:]):
            for j in range(4):
                bm.faces.new((a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1])
        return self.put(bm, mat, angle=30)

    def spin(self, x, z, speed):
        self.piv.append([x, z, speed])
        return len(self.piv)

    def rail(self, dx, dy, dz, speed):
        self.slide.append([dx, dy, dz, speed])
        return 10 + len(self.slide)

    # ---- 共用的外觀 ----
    def efem(self, h=1.46, x0=None, x1=None, z0=0.84, ports=None, hmi=None):
        """前端模組：機台正面的白色箱體，裡面的機械手臂從裝載埠取出晶圓。ports、hmi = x 位置"""
        x0 = -self.h if x0 is None else x0
        x1 = self.h if x1 is None else x1
        self.box(x0 + 0.05, x1 - 0.05, 0, 0.1, z0 + 0.04, D - 0.05, 'dark')
        self.box(x0, x1, 0.1, h, z0, D, 'white', 0.035)
        self.box(x0 - 0.012, x1 + 0.012, h - 0.14, h - 0.04, z0 + 0.04, D + 0.014, 'band')
        # 頂上的風扇過濾網（FFU）：把乾淨的空氣往下吹
        k = max(1, round((x1 - x0) / 0.9))
        for i in range(k):
            a = x0 + (x1 - x0) * (i + 0.08) / k
            b = x0 + (x1 - x0) * (i + 0.92) / k
            self.box(a, b, h - 0.01, h + 0.05, z0 + 0.07, D - 0.07, 'grey')
            self.box(a + 0.07, b - 0.07, h + 0.03, h + 0.058, z0 + 0.13, D - 0.13, 'dark')
        wide = x1 - x0 > 2
        self.ports = ports if ports is not None else ([0.28, 0.92] if wide else [0.04, 0.57])
        self.hmi = [hmi if hmi is not None else (-0.78 if wide else -0.52), 1.0, D]
        self.lamp = [x0 + 0.16, h, D - 0.2]
        self.top = max(self.top, h)

    def base(self, y1=0.72, z0=-D, z1=0.84, x0=None, x1=None, mat='panel', grill=True):
        """下層機櫃：幫浦、電源、管路"""
        x0 = -self.h + 0.03 if x0 is None else x0
        x1 = self.h - 0.03 if x1 is None else x1
        self.box(x0 + 0.05, x1 - 0.05, 0, 0.1, z0 + 0.05, z1, 'dark')
        self.box(x0, x1, 0.1, y1, z0, z1, mat, 0.03)
        if grill:   # 側面的散熱百葉與維修門縫
            for s, x in ((-1, x0), (1, x1)):
                for k in range(3):
                    y = 0.24 + k * 0.11
                    self.box(x - 0.012, x + 0.012, y, y + 0.05, z0 + 0.2, z0 + 0.8, 'dark')
                self.box(x - 0.01, x + 0.01, 0.16, y1 - 0.06, (z0 + z1) / 2 + 0.14, (z0 + z1) / 2 + 0.165, 'dark')

    def cabinet(self, x0, x1, z0, z1, h, y0=0.0, mat='white', band=True):
        """直立的氣體櫃 / 電源櫃"""
        if y0 == 0:
            h, self.dy, keep = h + self.dy, 0.0, self.dy
            self.box(x0 + 0.03, x1 - 0.03, 0, 0.1, z0 + 0.03, z1 - 0.03, 'dark')
            y0 = 0.1
        self.box(x0, x1, y0, h, z0, z1, mat, 0.03)
        if band:
            self.box(x0 - 0.012, x1 + 0.012, h - 0.27, h - 0.15, z0 - 0.012, z1 + 0.012, 'band')
        self.top = max(self.top, h + self.dy)
        if y0 == 0.1:
            self.dy = keep

    def frame(self, x0, x1, z0, z1, y0, y1, t=0.07, rail='band', posts=(0, 1, 2, 3)):
        """開放式外框：四根柱子加上面一圈橫樑，看得到裡面"""
        c = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
        for i in posts:
            x, z = c[i]
            sx, sz = (1 if x == x0 else -1), (1 if z == z0 else -1)
            self.box(min(x, x + sx * t), max(x, x + sx * t), y0, y1, min(z, z + sz * t), max(z, z + sz * t), 'white')
        self.box(x0, x1, y1, y1 + 0.09, z0, z0 + t, rail)
        self.box(x0, x1, y1, y1 + 0.09, z1 - t, z1, rail)
        self.box(x0, x0 + t, y1, y1 + 0.09, z0 + t, z1 - t, rail)
        self.box(x1 - t, x1, y1, y1 + 0.09, z0 + t, z1 - t, rail)
        self.top = max(self.top, y1 + 0.09)

    def wafer(self, x, z, y, r=0.3, mat='wafer', bone=0, n=18, flat=True):
        self.cyl(x, z, y, y + 0.018, r, mat, n=n, bone=bone)
        if flat:   # 晶粒的格線，也讓人看得出在轉
            for k in (-0.33, 0.33):
                self.box(x + k * r - 0.008, x + k * r + 0.008, y + 0.017, y + 0.022, z - r * 0.9, z + r * 0.9, 'waferD', bone=bone)
                self.box(x - r * 0.9, x + r * 0.9, y + 0.017, y + 0.022, z + k * r - 0.008, z + k * r + 0.008, 'waferD', bone=bone)


# ---------- 黃光 ----------
def scanner():
    """浸潤式掃描機：大型恆溫箱裡，紫外光穿過光罩、鏡頭柱，把縮小的電路圖案曝在晶圓上"""
    t = Tool('fab_scanner')
    t.box(-1.3, 1.3, 0, 0.1, -1.3, 1.3, 'dark')
    t.box(-1.35, 1.35, 0.1, 1.12, -1.35, 1.35, 'white', 0.05)
    t.box(-1.35, -0.42, 1.12, 2.6, -1.35, 1.35, 'white', 0.05)         # 左側：控制與光罩庫
    t.box(-0.42, 1.35, 1.12, 2.6, -1.35, -0.62, 'white', 0.05)         # 後側：照明系統
    t.box(-1.364, 1.364, 0.90, 1.05, -1.364, 1.364, 'band')
    t.box(-1.364, -0.41, 2.28, 2.42, -1.364, 1.364, 'band')
    t.box(1.25, 1.35, 1.12, 2.6, 1.25, 1.35, 'white')
    t.box(-0.42, 1.35, 2.52, 2.62, 1.25, 1.35, 'band')
    t.box(1.25, 1.35, 2.52, 2.62, -0.62, 1.25, 'band')
    # 晶圓平台：花崗岩底座上的晶圓來回掃描
    t.box(-0.30, 1.22, 1.12, 1.2, -0.52, 1.2, 'granite')
    s = t.rail(0.10, 0, 0.22, 0.9)
    t.box(0.12, 0.84, 1.2, 1.27, -0.02, 0.70, 'steel2', bone=s)
    t.wafer(0.48, 0.34, 1.27, 0.31, bone=s)
    # 鏡頭柱
    t.stack(0.48, 0.34, [(1.36, 1.44, 0.15, 'steel2'), (1.44, 1.58, 0.24, 'steel'), (1.58, 1.64, 0.29, 'dark'), (1.64, 1.86, 0.27, 'steel'), (1.86, 1.92, 0.33, 'dark'), (1.92, 2.12, 0.30, 'steel')])
    t.cyl(0.48, 0.34, 1.292, 1.362, 0.09, 'gUV', 0.13, n=12)
    # 光罩：四方形的玻璃板，上面是放大四倍的電路圖案
    t.box(0.06, 0.90, 2.12, 2.17, 0.0, 0.68, 'steel2')
    t.box(0.24, 0.72, 2.17, 2.20, 0.10, 0.58, 'gUV')
    t.box(0.30, 0.66, 2.195, 2.21, 0.16, 0.52, 'dark')
    t.box(0.28, 0.68, 2.36, 2.52, -0.62, 0.50, 'panel', 0.03)          # 照明光路
    t.cyl(0.48, 0.34, 2.24, 2.37, 0.13, 'steel', 0.17, n=12)
    # 雷射光源的導光管：從後方上屋頂
    t.pipe([(-0.86, 2.6, -0.95), (-0.86, 2.82, -0.95), (0.48, 2.82, -0.95), (0.48, 2.58, -0.95)], 0.11, 'steel', 10)
    for z in (-0.35, 0.55):
        t.box(-1.2, -0.57, 2.59, 2.65, z - 0.33, z + 0.33, 'grey')
        t.box(-1.13, -0.64, 2.63, 2.66, z - 0.26, z + 0.26, 'dark')
    # 光罩盒的裝載口
    t.box(-1.16, -0.62, 1.44, 1.94, D - 0.02, D + 0.012, 'amber')
    t.box(-0.98, -0.80, 1.52, 1.58, D, D + 0.2, 'dark')
    t.box(-1.04, -0.74, 1.58, 1.72, D + 0.02, D + 0.22, 'gold', 0.02)
    t.ports, t.hmi, t.lamp, t.top = [0.92], [0.1, 0.98, D], [-1.18, 2.6, D - 0.2], 2.75
    return t


def track():
    """塗佈顯影機：晶圓在旋轉杯裡高速旋轉，把光阻甩成均勻的薄膜，再送進後面一層層的熱板"""
    t = Tool('fab_track')
    t.efem()
    t.base(0.92)
    t.dy = 0.16
    for i, x in enumerate((-0.88, 0, 0.88)):
        t.cyl(x, 0.14, 0.76, 1.0, 0.37, 'white', 0.40, n=18)
        t.cyl(x, 0.14, 0.99, 1.005, 0.33, 'dark', n=18)
        b = t.spin(x, 0.14, 7 + i)
        t.wafer(x, 0.14, 1.03, 0.27, 'resist' if i != 1 else 'wafer', bone=b, n=16)
        t.pipe([(x + 0.36, 0.8, -0.26), (x + 0.36, 1.25, -0.26), (x + 0.03, 1.25, 0.12), (x + 0.03, 1.12, 0.14)], 0.022, 'steel2', 6)
    # 熱板塔：烤乾光阻，再冷卻
    t.box(-1.32, 1.32, 0.76, 0.84, -D, -0.48, 'dark')
    for x0, x1 in ((-1.32, -0.46), (-0.43, 0.43), (0.46, 1.32)):
        for k in range(5):
            y = 0.86 + k * 0.245
            t.box(x0, x1, y, y + 0.17, -D, -0.48, 'white', 0.015)
            t.box(x0 + 0.05, x1 - 0.05, y + 0.17, y + 0.225, -D + 0.05, -0.53, 'gHot' if (k + int(x0 * 3)) % 2 else 'dark')
    t.box(-1.34, 1.34, 2.08, 2.18, -D, -0.46, 'band')
    t.top = 2.36
    return t


# ---------- 蝕刻、薄膜 ----------
def cluster_gas(t, x0, x1, z0, z1, h):
    t.cabinet(x0, x1, z0, z1, h)
    for k in range(3):   # 櫃門上的氣體閥
        x = x0 + (x1 - x0) * (k + 0.5) / 3
        t.cyl(x, (z0 + z1) / 2, h, h + 0.16, 0.035, 'steel2', n=6)


def etch(w=2.7):
    """電漿蝕刻機：中間六角形的傳送腔用機械手臂把晶圓送進四周的圓形反應腔，紫色的光就是電漿"""
    t = Tool('fab_etch' + ('' if w > 2 else 'S'), w)
    t.efem()
    t.base(0.90, z0=-1.15)
    t.dy = 0.20
    big = w > 2
    cz, hr = -0.24, 0.50 if big else 0.32
    r = 0.36 if big else 0.27
    pos = [(-0.90, 0.20), (0.90, 0.20), (-0.86, -0.72), (0.86, -0.72)] if big else [(-0.54, 0.24), (0.54, 0.24), (-0.54, -0.60), (0.54, -0.60)]
    t.cyl(0, cz, 0.70, 1.08, hr, 'steel', n=6)
    t.cyl(0, cz, 1.08, 1.13, hr * 0.82, 'dark', n=6)
    t.cyl(0, cz, 1.13, 1.15, hr * 0.55, 'glass', n=12)
    t.box(-0.2, 0.2, 0.78, 1.02, cz + hr * 0.7, 0.86, 'steel2')
    for i, (x, z) in enumerate(pos):
        t.pipe([(x * 0.35, 0.9, cz + (z - cz) * 0.35), (x * 0.8, 0.9, cz + (z - cz) * 0.8)], 0.15 if big else 0.1, 'steel2', 6)
        t.stack(x, z, [(0.70, 0.98, r, 'steel'), (0.98, 1.09, r * 0.97, 'gPlasma'), (1.09, 1.21, r * 1.06, 'band'), (1.21, 1.27, r * 0.8, 'steel2')], n=16)
        q = r * 0.62
        t.box(x - q, x + q, 1.27, 1.55, z - q, z + q, 'dark', 0.03)          # 射頻匹配器：點燃電漿的電源
        t.cyl(x, z, 1.55, 1.60, q * 0.5, 'copper', n=10)
    gx = 0.44 if big else 0.36
    cluster_gas(t, -gx, gx, -D, -0.98 if big else -1.0, 2.05)
    for (x, z) in pos:
        s = 1 if x > 0 else -1
        t.pipe([(s * gx * 0.6, 1.80, -1.05), (s * gx * 0.6, 1.80, z * 0.5 - 0.5), (x, 1.80, z), (x, 1.58, z)], 0.026, 'steel', 6)
    return t


def cvd(w=2.7):
    """CVD：成對的反應腔，氣體從圓頂的噴淋頭灑下來，在晶圓表面反應長出一層薄膜"""
    t = Tool('fab_cvd' + ('' if w > 2 else 'S'), w)
    t.efem()
    t.base(0.88, z0=-1.2)
    t.dy = 0.22
    big = w > 2
    t.box(-0.36 if big else -0.2, 0.36 if big else 0.2, 0.66, 1.0, -0.5, 0.84, 'steel', 0.04)
    t.box(-0.22 if big else -0.12, 0.22 if big else 0.12, 1.0, 1.02, -0.36, 0.4, 'glass')
    twins = [(-0.86, 0.02, 0), (0.86, 0.02, 0), (0, -0.80, 1)] if big else [(-0.53, -0.02, 0), (0.53, -0.02, 0)]
    r = 0.24 if big else 0.21
    for x, z, turn in twins:
        a, b = (0.56, 0.33) if turn else (0.36 if big else 0.30, 0.56)
        t.box(x - a, x + a, 0.66, 1.05, z - b, z + b, 'steel', 0.05)
        t.box(x - a - 0.01, x + a + 0.01, 0.92, 1.0, z - b - 0.01, z + b + 0.01, 'band')
        for s in (-1, 1):
            dx, dz = (s * 0.27, 0) if turn else (0, s * 0.27)
            t.cyl(x + dx, z + dz, 1.05, 1.13, r * 1.08, 'gBlue', n=16)
            t.dome(x + dx, z + dz, 1.13, r, 0.2, 'white')
            t.pipe([(x + dx, 1.32, z + dz), (x + dx, 1.62, z + dz)], 0.035, 'gold', 6)
        e = [(x - 0.27, 1.62, z), (x + 0.27, 1.62, z)] if turn else [(x, 1.62, z - 0.27), (x, 1.62, z + 0.27)]
        t.pipe(e, 0.045, 'steel2', 6)
        t.pipe([(x, 1.62, z), (x, 1.95, z), (x * 0.9, 1.95, -1.1)], 0.035, 'steel2', 6)
    if big:
        cluster_gas(t, -1.32, -0.62, -D, -0.86, 2.2)
        cluster_gas(t, 0.62, 1.32, -D, -0.86, 2.2)
    else:
        cluster_gas(t, -0.80, 0.80, -D, -0.86, 2.2)
    return t


def pvd(w=2.7):
    """PVD 濺鍍機：高高的真空腔頂著金屬靶材（銅色），上面的磁鐵一直轉，把靶材打成一層金屬膜"""
    t = Tool('fab_pvd' + ('' if w > 2 else 'S'), w)
    t.efem()
    big = w > 2
    r, cr = (0.31, 0.46) if big else (0.25, 0.31)
    cz = -0.36
    pos = [(-0.94, 0.14), (0.94, 0.14), (-0.88, -0.76), (0.88, -0.76), (0, -1.0)] if big else [(-0.56, 0.18), (0.56, 0.18), (-0.56, -0.60), (0.56, -0.60)]
    t.cyl(0, cz, 0, 0.98, cr * 0.7, 'panel', n=8)
    t.dy = 0.20
    t.cyl(0, cz, 0.78, 1.10, cr, 'steel', n=8)
    t.cyl(0, cz, 1.10, 1.14, cr * 0.8, 'dark', n=8)
    t.box(-0.18, 0.18, 0.84, 1.06, cz + cr * 0.8, 0.86, 'steel2')
    for i, (x, z) in enumerate(pos):
        t.pipe([(x * 0.3, 0.95, cz + (z - cz) * 0.3), (x * 0.8, 0.95, cz + (z - cz) * 0.8)], 0.13 if big else 0.1, 'steel2', 6)
        for a in range(3):   # 三隻腳
            q = a * math.tau / 3 + 0.5
            t.box(x + math.cos(q) * r * 0.75 - 0.03, x + math.cos(q) * r * 0.75 + 0.03, -0.20, 0.62, z + math.sin(q) * r * 0.75 - 0.03, z + math.sin(q) * r * 0.75 + 0.03, 'dark')
        t.stack(x, z, [(0.22, 0.62, r * 0.5, 'steel2'), (0.62, 1.30, r, 'steel'), (1.30, 1.38, r * 1.12, 'band'), (1.38, 1.47, r * 1.02, 'copper' if i % 2 == 0 else 'gold'), (1.47, 1.60, r * 0.9, 'dark')], n=14)
        t.cyl(x, z, 0.98, 1.10, r * 1.02, 'gBlue', n=14)
        b = t.spin(x, z, 3.2 + i * 0.3)
        t.box(x - r * 0.8, x + r * 0.25, 1.62, 1.70, z - 0.05, z + 0.05, 'red', bone=b)
        t.cyl(x, z, 1.60, 1.80, 0.06, 'steel2', n=8, bone=b)
    if not big:
        t.cabinet(-0.8, 0.8, -D, -0.98, 2.1)
    else:
        t.cabinet(-1.32, -0.50, -D, -1.14, 2.1)
        t.cabinet(0.50, 1.32, -D, -1.14, 2.1)
    return t


def ald():
    """ALD：兩種前驅物（藍、紅兩套管路）輪流通入，一次只長一層原子"""
    t = Tool('fab_ald')
    t.efem()
    t.base(0.90)
    t.dy = 0.18
    t.box(-0.98, 0.98, 0.72, 1.12, -0.88, 0.50, 'steel', 0.10, seg=2)
    t.box(-0.90, 0.90, 1.12, 1.17, -0.80, 0.42, 'band', 0.02)
    for x in (-0.43, 0.43):
        for z in (-0.48, 0.10):
            t.stack(x, z, [(1.17, 1.22, 0.29, 'gBlue' if x < 0 else 'gHot'), (1.22, 1.32, 0.26, 'dark')], n=16)
            t.cyl(x, z, 1.32, 1.40, 0.09, 'steel', n=10)
            t.pipe([(x - 0.05, 1.38, z), (x - 0.05, 1.58, z), (-0.05, 1.58, z)], 0.022, 'blue', 6)
            t.pipe([(x + 0.05, 1.38, z), (x + 0.05, 1.70, z), (0.05, 1.70, z)], 0.022, 'red', 6)
    t.pipe([(-0.05, 1.58, 0.14), (-0.05, 1.58, -1.0)], 0.035, 'blue', 8)
    t.pipe([(0.05, 1.70, 0.14), (0.05, 1.70, -1.0)], 0.035, 'red', 8)
    t.cabinet(-1.32, -0.06, -D, -0.98, 2.02)
    t.cabinet(0.06, 1.32, -D, -0.98, 2.02)
    for x, m in ((-0.72, 'blue'), (0.72, 'red')):   # 前驅物鋼瓶
        for k in (-0.22, 0.22):
            t.cyl(x + k, -1.16, 2.02, 2.28, 0.09, m, n=10)
            t.cyl(x + k, -1.16, 2.28, 2.34, 0.04, 'steel2', n=8)
    return t


# ---------- 擴散 / 熱處理 ----------
def furnace(w=2.7):
    """直立式爐管：上百片晶圓疊在石英晶舟上，從下面升進燒得通紅的爐管"""
    t = Tool('fab_furnace' + ('' if w > 2 else 'S'), w)
    t.efem()
    t.base(0.62)
    t.cabinet(-t.h + 0.02, t.h - 0.02, -D, -0.92, 3.0, y0=0.62)
    r = 0.43
    for i, x in enumerate((-0.66, 0.66) if w > 2 else (0,)):
        z = -0.30
        t.cyl(x, z, 0.62, 0.70, 0.40, 'dark', n=16)
        s = t.rail(0, 0.34, 0, 0.35 + 0.1 * i)
        t.cyl(x, z, 0.70, 0.90, 0.10, 'steel2', n=8)
        t.cyl(x, z, 0.72, 0.80, 0.30, 'cream', n=14, bone=s)
        for k in range(8):   # 晶舟上的晶圓
            t.cyl(x, z, 0.86 + k * 0.075, 0.885 + k * 0.075, 0.27, 'wafer', n=12, bone=s)
        for a in range(3):
            q = a * math.tau / 3 + 0.4
            t.box(x + math.cos(q) * 0.275 - 0.016, x + math.cos(q) * 0.275 + 0.016, 0.80, 1.44, z + math.sin(q) * 0.275 - 0.016, z + math.sin(q) * 0.275 + 0.016, 'cream', bone=s)
        coil = [(1.66, 1.74, r * 1.12, 'steel2')]
        for k in range(5):   # 加熱線圈
            y = 1.74 + k * 0.20
            coil += [(y, y + 0.10, r, 'steel'), (y + 0.10, y + 0.20, r * 0.94, 'gHot')]
        t.stack(x, z, [(round(a, 3), round(b, 3), c, m) for a, b, c, m in coil] + [(2.74, 2.84, r * 1.06, 'band')], n=18)
        t.dome(x, z, 2.84, r * 0.9, 0.16, 'steel', n=18)
        for q in (-1, 1):   # 爐管架在後面的櫃子上
            t.box(x + q * r * 0.95 - 0.05, x + q * r * 0.95 + 0.05, 1.68, 2.78, -0.94, z - 0.05, 'panel')
        t.pipe([(x, 2.98, z), (x, 3.08, z), (x, 3.08, -1.05), (x, 2.9, -1.05)], 0.035, 'steel2', 6)
    t.frame(-t.h, t.h, -0.95, 0.92, 0.62, 1.70, posts=(2, 3), rail='white')
    t.top = 3.1
    return t


def rtp(w=2.7):
    """RTP 快速熱處理：一整片鹵素燈瞬間點亮，幾秒鐘把一片晶圓加熱到攝氏一千度"""
    t = Tool('fab_rtp' + ('' if w > 2 else 'S'), w)
    t.efem()
    t.base(0.96)
    t.dy = 0.22
    big = w > 2
    pos = [(-0.66, -0.12), (0.66, -0.12)] if big else [(0, 0.20), (0, -0.56)]
    r = 0.50 if big else 0.36
    for (x, z) in pos:
        t.stack(x, z, [(0.74, 0.98, r, 'steel'), (0.98, 1.04, r * 0.96, 'gLamp'), (1.04, 1.14, r * 1.04, 'band'), (1.14, 1.26, r * 0.94, 'dark')], n=18)
        for k in range(7):   # 蜂巢狀的燈
            a = k * math.tau / 6
            lx, lz = (0, 0) if k == 6 else (math.cos(a) * r * 0.58, math.sin(a) * r * 0.58)
            t.cyl(x + lx, z + lz, 1.25, 1.30, r * 0.23, 'gLamp', n=8)
        for k in (-1, 0, 1):   # 大電流的電纜
            t.pipe([(x + k * 0.12, 1.24, z - r * 0.9), (x + k * 0.12, 1.45, z - r * 1.0), (x + k * 0.12, 1.45, -1.0)], 0.032, 'black', 6)
    t.cabinet(-t.h + 0.04, t.h - 0.04, -D, -0.98, 1.80)
    for k in range(3 if big else 2):
        x = (k - (1 if big else 0.5)) * 0.72
        t.box(x - 0.24, x + 0.24, 1.79, 1.87, -1.29, -1.03, 'dark')
    return t


# ---------- 離子植入 ----------
def implant():
    """離子植入機：離子源 → 分析磁鐵轉彎挑出要的離子 → 加速管 → 打進晶圓。整條離子束從上面看得到"""
    t = Tool('fab_implant', 5.7)
    by = 1.22
    t.box(-2.85, 2.85, 0, 0.08, -D, D, 'dark')
    t.box(-2.80, 0.72, 0.08, 0.14, -1.30, 1.30, 'granite')
    # 防護牆：會產生 X 光，外殼夾鉛板
    t.box(-2.85, 0.72, 0.08, 1.95, -D, -D + 0.09, 'panel')
    t.box(-2.85, -2.76, 0.08, 1.95, -D + 0.09, D, 'panel')
    t.box(-2.76, 0.72, 0.08, 0.86, D - 0.09, D, 'panel')
    t.box(-2.85, 0.72, 1.95, 2.05, -D, -D + 0.09, 'band')
    t.box(-2.85, -2.76, 1.95, 2.05, -D + 0.09, D, 'band')
    t.box(-2.76, 0.72, 0.86, 0.95, D - 0.09, D, 'band')
    for x in (-1.6, -0.4):   # 維修門縫
        t.box(x - 0.012, x + 0.012, 0.16, 0.84, D - 0.02, D + 0.008, 'dark')
    # 高壓警示三角形
    tri = bmesh.new()
    for z, k in ((D + 0.004, 1.0),):
        v = [tri.verts.new(to_b(p)) for p in ((-2.36, 0.30, z), (-1.88, 0.30, z), (-2.12, 0.72, z))]
        tri.faces.new(v)
        b = [tri.verts.new(to_b(p)) for p in ((-2.36, 0.30, z - 0.03), (-1.88, 0.30, z - 0.03), (-2.12, 0.72, z - 0.03))]
        for i in range(3):
            tri.faces.new((v[i], v[(i + 1) % 3], b[(i + 1) % 3], b[i]))
    t.put(tri, 'yellow')
    t.box(-2.145, -2.095, 0.44, 0.60, D, D + 0.012, 'black')
    t.box(-2.145, -2.095, 0.36, 0.40, D, D + 0.012, 'black')
    # 高壓端：架在陶瓷礙子上，和地面隔離
    for x in (-2.52, -1.62):
        for z in (-1.02, -0.36):
            t.stack(x, z, [(0.14, 0.20, 0.10, 'steel2'), (0.20, 0.26, 0.07, 'cream'), (0.26, 0.31, 0.10, 'cream'), (0.31, 0.37, 0.07, 'cream'), (0.37, 0.42, 0.10, 'cream')], n=10)
    t.box(-2.66, -1.48, 0.42, 1.72, -1.16, -0.24, 'white', 0.10, seg=2)
    t.pipe([(-2.62, 1.66, -1.12), (-1.52, 1.66, -1.12), (-1.52, 1.66, -0.28), (-2.62, 1.66, -0.28), (-2.62, 1.66, -1.0)], 0.06, 'steel', 8)
    t.box(-2.40, -1.74, 1.71, 1.78, -0.94, -0.46, 'dark')
    # 離子源與引出電極
    X0 = -2.08
    t.rod((X0, by, -0.26), (X0, by, -0.10), 0.20, 'copper', n=12)
    t.rod((X0, by, -0.10), (X0, by, 0.02), 0.11, 'gBeam', n=10)
    # 分析磁鐵：九十度彎道，重量不對的離子轉不過來
    R = 0.55
    t.bend(X0 + R, 0.02, R, 180, 90, by - 0.42, by - 0.13, 0.27, 'blue')
    t.bend(X0 + R, 0.02, R, 180, 90, by + 0.13, by + 0.42, 0.27, 'blue')
    t.bend(X0 + R, 0.02, R, 180, 90, by - 0.10, by + 0.10, 0.10, 'gBeam')
    t.bend(X0 + R, 0.02, R, 172, 98, by + 0.42, by + 0.50, 0.17, 'copper')
    t.bend(X0 + R, 0.02, R, 172, 98, 0.14, by - 0.42, 0.18, 'dark', 3)
    zb = 0.02 + R
    x = X0 + R
    t.rod((x, by, zb), (x + 0.12, by, zb), 0.11, 'gBeam', n=10)
    # 加速管：一圈圈的電極和絕緣環，每一節再推一把
    x += 0.12
    for k in range(6):
        t.rod((x, by, zb), (x + 0.05, by, zb), 0.32, 'steel', n=16)
        t.rod((x + 0.05, by, zb), (x + 0.15, by, zb), 0.22, 'cream', n=16)
        x += 0.15
    t.rod((x, by, zb), (x + 0.05, by, zb), 0.32, 'steel', n=16)
    t.box(-1.30, -0.50, 0.14, by - 0.34, zb - 0.16, zb + 0.16, 'dark')
    x += 0.05
    t.rod((x, by, zb), (1.02, by, zb), 0.09, 'gBeam', n=10)
    # 四極透鏡：把離子束聚焦
    for q in (-0.16, 0.24):
        t.box(q, q + 0.24, by - 0.33, by - 0.12, zb - 0.33, zb + 0.33, 'blue', 0.02)
        t.box(q, q + 0.24, by + 0.12, by + 0.33, zb - 0.33, zb + 0.33, 'blue', 0.02)
        t.box(q + 0.03, q + 0.21, by - 0.12, by + 0.12, zb + 0.14, zb + 0.30, 'copper')
        t.box(q + 0.03, q + 0.21, by - 0.12, by + 0.12, zb - 0.30, zb - 0.14, 'copper')
        t.box(q + 0.06, q + 0.18, 0.14, by - 0.33, zb - 0.12, zb + 0.12, 'dark')
    # 植入站與後面的電源櫃
    t.box(0.84, 2.80, 0.08, 1.78, -0.62, 0.70, 'steel', 0.06)
    t.box(0.82, 0.86, by - 0.24, by + 0.24, zb - 0.24, zb + 0.12, 'dark')
    t.cyl(1.80, 0.02, 1.78, 1.84, 0.46, 'dark', n=18)
    b = t.spin(1.80, 0.02, 1.6)
    t.wafer(1.80, 0.02, 1.86, 0.38, bone=b)
    t.cabinet(0.78, 2.82, -D, -0.66, 2.3)
    t.efem(x0=0.74, x1=2.85, z0=0.76, ports=[1.78, 2.42], hmi=1.14)
    t.lamp = [0.92, 1.46, D - 0.2]
    return t


# ---------- CMP、清洗 ----------
def cmp_():
    """CMP：晶圓面朝下，壓在旋轉的研磨墊上，加研磨液磨到像鏡子一樣平"""
    t = Tool('fab_cmp')
    t.efem()
    t.base(0.98)
    t.dy = 0.20
    t.box(-1.28, 1.28, 0.78, 0.82, -1.24, 0.80, 'dark')
    pos = [(-0.70, 0.16), (0.70, 0.16), (0.0, -0.72)]
    hub = (0.0, -0.10)
    for i, (x, z) in enumerate(pos):
        b = t.spin(x, z, 1.7)
        t.cyl(x, z, 0.82, 0.90, 0.47, 'steel2', n=20, bone=b)
        t.cyl(x, z, 0.90, 0.93, 0.45, 'pad', n=20, bone=b)
        for q in (0.0, 1.05, 2.09):   # 研磨墊上的溝槽
            bm = box_bm(0, 0.932, 0, 0.84, 0.008, 0.022)
            bmesh.ops.transform(bm, matrix=Matrix.Translation(to_b((x, 0, z))) @ Matrix.Rotation(q, 4, 'Z'), verts=bm.verts)
            t.put(bm, 'dark', b)
        hx, hz = x + (hub[0] - x) * 0.22, z + (hub[1] - z) * 0.22
        c = t.spin(hx, hz, -2.4)
        t.cyl(hx, hz, 0.94, 1.10, 0.25, 'white', n=16, bone=c)
        t.cyl(hx, hz, 1.10, 1.16, 0.20, 'band', n=16, bone=c)
        t.box(hx - 0.23, hx - 0.15, 1.10, 1.14, hz - 0.03, hz + 0.03, 'dark', bone=c)
        t.cyl(hx, hz, 1.16, 1.42, 0.07, 'steel', n=10)
        t.pipe([(hub[0], 1.48, hub[1]), (hx, 1.48, hz)], 0.10, 'white', 8)
        # 研磨液的噴嘴
        ox = x + (0.42 if x > 0.1 else -0.42)
        oz = z - 0.40 if i < 2 else z + 0.02
        t.pipe([(ox, 0.82, oz), (ox, 1.12, oz), (x + (ox - x) * 0.35, 1.12, z + (oz - z) * 0.35), (x + (ox - x) * 0.35, 1.02, z + (oz - z) * 0.35)], 0.024, 'blue', 6)
    t.stack(hub[0], hub[1], [(1.36, 1.40, 0.14, 'dark'), (1.40, 1.62, 0.22, 'band'), (1.62, 1.68, 0.16, 'steel2')], n=16)
    t.box(-1.32, 1.32, 0.82, 1.75, -D, -1.26, 'white')
    t.frame(-t.h, t.h, -D, 0.86, 0.78, 1.75)
    return t


def wet():
    """濕式清洗機：一槽一槽的酸、鹼與純水，機械手臂提著整籃晶圓依序浸泡"""
    t = Tool('fab_wet')
    t.efem(x0=-0.02, z0=0.72, ports=[0.33, 0.96], hmi=-0.62)
    t.box(-1.30, 0.0, 0, 0.1, 0.5, 1.30, 'dark')
    t.box(-1.35, -0.02, 0.1, 0.84, 0.62, D, 'white', 0.03)             # 左前方的矮櫃：看得到裡面
    t.box(-1.36, -0.02, 0.62, 0.72, 0.64, D + 0.012, 'band')
    t.hmi = [-0.68, 0.86, D]
    t.base(0.74, z1=0.72, mat='white')
    for i, m in enumerate(('liqC', 'liqD', 'liqB', 'liqA')):
        x = -0.99 + i * 0.66
        a, q, z = 0.29, 0.34, -0.22
        t.box(x - a, x + a, 0.74, 0.96, z - q, z - q + 0.05, 'white')
        t.box(x - a, x + a, 0.74, 0.96, z + q - 0.05, z + q, 'white')
        t.box(x - a, x - a + 0.05, 0.74, 0.96, z - q + 0.05, z + q - 0.05, 'white')
        t.box(x + a - 0.05, x + a, 0.74, 0.96, z - q + 0.05, z + q - 0.05, 'white')
        t.box(x - a + 0.05, x + a - 0.05, 0.86, 0.90, z - q + 0.05, z + q - 0.05, m)
        t.pipe([(x, 0.80, z + q), (x, 0.80, 0.34), (x, 0.92, 0.34), (x + 0.2, 0.92, 0.34)], 0.025, 'grey', 6)
    # 天車式的機械手臂
    s = t.rail(0.92, 0, 0, 0.55)
    t.box(-1.30, 1.30, 1.70, 1.78, -0.30, -0.14, 'steel2')
    t.box(-0.17, 0.17, 1.60, 1.86, -0.38, -0.06, 'dark', 0.02, bone=s)
    for x in (-0.12, 0.12):
        t.box(x - 0.02, x + 0.02, 1.14, 1.60, -0.24, -0.20, 'steel', bone=s)
    for k in range(6):   # 一籃直立的晶圓
        z = -0.40 + k * 0.072
        w = loft_bm([(z, 0.15, 0.15, 0, 1.12), (z + 0.02, 0.15, 0.15, 0, 1.12)], 12, axis='z')
        t.put(w, 'wafer', s)
    t.box(-0.17, 0.17, 0.98, 1.02, -0.42, 0.0, 'cream', bone=s)
    # 後面的排氣罩：酸氣要抽走
    t.cabinet(-1.33, 1.33, -D, -0.88, 1.85, y0=0.74)
    for x in (-0.75, 0.75):
        t.cyl(x, -1.12, 1.85, 2.35, 0.15, 'grey', n=12)
        t.cyl(x, -1.12, 2.02, 2.07, 0.17, 'steel2', n=12)
    t.frame(-t.h, t.h, -0.90, 0.68, 0.74, 1.80, posts=(3,), rail='white')
    t.lamp = [0.14, 1.46, D - 0.2]
    return t


# ---------- 量測 ----------
def cdsem():
    """CD-SEM：電子束從高高的鏡筒打下來，量電路線條有幾奈米寬"""
    t = Tool('fab_cdsem')
    t.efem()
    t.box(-1.0, 1.0, 0, 0.34, -1.2, 0.84, 'dark', 0.03)
    for x in (-0.8, 0.8):   # 氣墊腳：隔絕地面振動
        for z in (-1.0, 0.36):
            t.cyl(x, z, 0.34, 0.50, 0.13, 'black', n=12)
    t.box(-1.0, 1.0, 0.50, 0.66, -1.2, 0.80, 'granite', 0.02)
    t.box(-0.80, 0.80, 0.66, 1.06, -1.05, 0.44, 'steel', 0.06)
    t.box(-0.24, 0.24, 0.74, 0.98, 0.42, 0.86, 'steel2')
    t.stack(0, -0.32, [(1.06, 1.16, 0.40, 'steel2'), (1.16, 1.22, 0.33, 'gGreen'), (1.22, 1.48, 0.30, 'white'), (1.48, 1.54, 0.34, 'dark'), (1.54, 1.80, 0.25, 'white'), (1.80, 1.92, 0.31, 'band'), (1.92, 2.14, 0.17, 'steel'), (2.14, 2.24, 0.22, 'steel2')], n=16)
    t.rod((0.24, 1.36, -0.32), (0.56, 1.36, -0.32), 0.10, 'steel', n=10)   # 離子幫浦
    t.box(0.52, 0.78, 1.20, 1.52, -0.46, -0.18, 'red', 0.02)
    t.pipe([(0, 2.22, -0.32), (0, 2.38, -0.40), (-0.6, 2.38, -0.9), (-1.12, 1.9, -1.0)], 0.04, 'black', 6)
    t.cabinet(-1.33, -1.03, -1.3, 0.4, 1.95)
    t.cabinet(1.05, 1.33, -1.3, 0.4, 1.5)
    t.top = 2.35
    return t


def thick():
    """膜厚量測：一道光斜斜打在晶圓上，由反射光的顏色變化算出薄膜有多厚（彩色的圈就是厚薄不同）"""
    t = Tool('fab_thick')
    t.efem()
    t.base(0.90, x0=-1.15, x1=1.15)
    t.dy = 0.24
    t.box(-1.05, 1.05, 0.66, 0.80, -1.15, 0.78, 'granite', 0.02)
    cz = -0.24
    t.cyl(0, cz, 0.80, 0.90, 0.34, 'steel2', n=16)
    b = t.spin(0, cz, 0.8)
    for k, m in enumerate(('r5', 'r4', 'r3', 'r2', 'r1')):
        t.cyl(0, cz, 0.90, 0.918 + k * 0.004, 0.46 - k * 0.085, m, n=20)
    t.box(-0.42, 0.42, 0.932, 0.938, cz - 0.008, cz + 0.008, 'waferD', bone=b)
    # 測角儀：弧形軌道上一邊是光源、一邊是偵測器
    R = 0.78
    arc = [(math.cos(math.radians(a)) * R, 0.92 + math.sin(math.radians(a)) * R, cz - 0.16) for a in range(12, 169, 13)]
    t.pipe(arc, 0.07, 'band', 8)
    for s, m in ((-1, 'white'), (1, 'dark')):
        a = math.radians(48)
        c, d = math.cos(a) * s, math.sin(a)
        t.rod((c * 0.44, 0.92 + d * 0.44, cz), (c * 0.92, 0.92 + d * 0.92, cz), 0.085, m, n=12)
        t.rod((c * 0.03, 0.94 + d * 0.03, cz), (c * 0.44, 0.92 + d * 0.44, cz), 0.016, 'gLamp', n=6)
    for s in (-1, 1):
        t.box(s * R - 0.09, s * R + 0.09, 0.80, 1.12, cz - 0.26, cz - 0.06, 'white')
    t.cabinet(-1.15, 1.15, -D, -1.14, 1.3)
    t.top = 2.1
    return t


def overlay():
    """疊對量測：顯微鏡對準上下兩層的十字標記，量它們差了幾奈米"""
    t = Tool('fab_overlay')
    t.efem()
    t.base(0.78, x0=-1.2, x1=1.2)
    t.dy = 0.20
    t.box(-1.15, 1.15, 0.58, 0.78, -1.2, 0.78, 'granite', 0.03)
    cz = -0.24
    s = t.rail(0.26, 0, 0.14, 0.8)
    t.box(-0.62, 0.62, 0.78, 0.84, cz - 0.10, cz + 0.10, 'steel')
    t.box(-0.42, 0.42, 0.84, 0.92, cz - 0.42, cz + 0.42, 'steel2', bone=s)
    t.wafer(0, cz, 0.92, 0.37, bone=s)
    for x, z in ((-0.2, cz - 0.02), (0.2, cz + 0.02)):   # 對準用的十字
        t.box(x - 0.055, x + 0.055, 0.941, 0.947, z - 0.012, z + 0.012, 'red', bone=s)
        t.box(x - 0.012, x + 0.012, 0.941, 0.947, z - 0.055, z + 0.055, 'red', bone=s)
    # 龍門架與顯微鏡
    for x in (-1.02, 0.84):
        t.box(x, x + 0.18, 0.78, 1.62, cz - 0.14, cz + 0.14, 'white', 0.02)
    t.box(-1.02, 1.02, 1.50, 1.74, cz - 0.17, cz + 0.17, 'white', 0.03)
    t.box(-1.03, 1.03, 1.58, 1.66, cz - 0.18, cz + 0.18, 'band')
    t.box(-0.22, 0.22, 1.30, 1.88, cz - 0.02, cz + 0.36, 'dark', 0.03)
    t.cyl(0, cz + 0.12, 1.20, 1.30, 0.15, 'steel2', n=14)
    for q in range(3):
        a = q * math.tau / 3 + math.pi / 2
        t.cyl(math.cos(a) * 0.085, cz + 0.12 + math.sin(a) * 0.085, 1.08 if q else 1.04, 1.20, 0.045, 'gold' if q == 0 else 'steel', 0.055, n=8)
    t.cyl(0, cz + 0.205, 0.95, 1.05, 0.012, 'gGreen', 0.03, n=6)
    t.cyl(0, cz + 0.17, 1.88, 2.02, 0.09, 'steel2', n=10)               # 相機
    t.cabinet(-1.2, 1.2, -D, -1.0, 1.4)
    t.top = 2.25
    return t


def inspect():
    """缺陷檢測：雷射掃過整片晶圓找出微粒和刮傷，影像量極大，旁邊直接配一櫃影像運算伺服器"""
    t = Tool('fab_inspect')
    t.efem()
    # 右側：影像運算機櫃
    t.box(0.62, 1.33, 0, 2.1, -1.3, 0.62, 'black', 0.02)
    for k in range(9):
        y = 0.20 + k * 0.20
        t.box(1.325, 1.345, y, y + 0.14, -1.22, 0.54, 'dark')
        t.box(1.34, 1.352, y + 0.04, y + 0.08, 0.30, 0.46, 'gGreen')
        t.box(1.34, 1.352, y + 0.04, y + 0.08, 0.06, 0.16, 'gBlue')
    for k in range(3):   # 機櫃頂的風扇
        t.cyl(0.98, -0.98 + k * 0.62, 2.1, 2.13, 0.22, 'dark', n=14)
        b = t.spin(0.98, -0.98 + k * 0.62, 9)
        t.box(0.80, 1.16, 2.132, 2.15, -1.02 + k * 0.62, -0.94 + k * 0.62, 'grey', bone=b)
    # 左側：檢測腔，頂蓋打開看得到晶圓
    t.base(0.98, x0=-1.33, x1=0.58)
    t.dy = 0.18
    t.box(-1.33, 0.58, 0.80, 1.70, -D, -1.0, 'white', 0.03)
    t.box(-1.33, -1.20, 0.80, 1.40, -1.0, 0.62, 'white')
    t.box(-1.345, -1.19, 1.28, 1.40, -1.0, 0.62, 'band')
    t.box(-1.35, 0.59, 1.44, 1.56, -D - 0.01, -0.99, 'band')
    cx, cz = -0.32, -0.16
    t.cyl(cx, cz, 0.80, 0.90, 0.58, 'dark', n=20)
    b = t.spin(cx, cz, 2.2)
    t.wafer(cx, cz, 0.92, 0.50, bone=b, n=22)
    s = t.rail(0.34, 0, 0, 1.3)
    t.box(cx - 0.012, cx + 0.012, 0.945, 0.957, cz - 0.44, cz + 0.44, 'gGreen', bone=s)
    t.box(cx - 0.12, cx + 0.12, 1.24, 1.48, cz - 0.30, cz + 0.10, 'dark', 0.02, bone=s)   # 光學頭
    t.cyl(cx, cz, 1.10, 1.24, 0.07, 'steel', 0.10, n=10, bone=s)
    t.box(-1.20, 0.60, 1.40, 1.50, cz - 0.24, cz - 0.10, 'steel2')
    t.rod((-1.12, 1.02, 0.34), (-0.86, 1.02, 0.18), 0.07, 'red', n=10)   # 雷射頭
    t.top = 2.15
    return t


# ---------- 自動搬運 ----------
def foup_parts(t, x, y, z, mat, bone=0):
    t.box(x - 0.20, x + 0.20, y + 0.02, y + 0.31, z - 0.19, z + 0.17, mat, 0.03, bone=bone)
    t.box(x - 0.08, x + 0.08, y + 0.31, y + 0.35, z - 0.09, z + 0.07, 'dark', bone=bone)


def stocker():
    """晶圓倉儲：滿牆的晶圓盒，升降機在中間來回存取"""
    t = Tool('fab_stocker', 5.7)
    t.box(-2.85, 2.85, 0, 0.12, -D, D, 'dark')
    t.box(-2.85, 2.85, 0.12, 3.15, -D, -D + 0.06, 'panel')
    t.box(-2.85, -2.79, 0.12, 3.15, -D + 0.06, 0.2, 'panel')
    t.box(2.79, 2.85, 0.12, 3.15, -D + 0.06, 0.2, 'panel')
    t.frame(-2.85, 2.85, -D, D, 0.12, 3.15)
    for x in (-0.95, 0.95):
        t.box(x - 0.04, x + 0.04, 0.12, 3.15, D - 0.07, D, 'white')
        t.box(x - 0.035, x + 0.035, 3.15, 3.24, -D + 0.07, D - 0.07, 'band')
    n = 0
    for r in range(4):
        y = 0.42 + r * 0.68
        t.box(-2.79, 2.79, y - 0.05, y, -1.28, -0.80, 'steel2')
        for c in range(9):
            n += 1
            if (n * 7) % 11 < 3:
                continue
            foup_parts(t, -2.44 + c * 0.61, y, -1.03, 'foup' if (n * 5) % 7 else 'foup2')
    for r in range(2):   # 前面上兩層，下面留空才看得到升降機
        y = 1.78 + r * 0.68
        t.box(-0.90, 2.79, y - 0.05, y, 0.80, 1.26, 'steel2')
        for c in range(6):
            n += 1
            if (n * 7) % 11 < 4:
                continue
            foup_parts(t, -0.56 + c * 0.61, y, 1.03, 'foup' if (n * 5) % 7 else 'foup2')
    # 升降機
    t.box(-2.7, 2.7, 0.12, 0.18, -0.10, 0.10, 'steel2')
    t.box(-2.7, 2.7, 3.06, 3.12, -0.08, 0.08, 'steel2')
    s = t.rail(2.1, 0, 0, 0.32)
    t.box(-0.30, 0.30, 0.18, 0.34, -0.22, 0.22, 'yellow', 0.02, bone=s)
    for x in (-0.24, 0.16):
        t.box(x, x + 0.08, 0.34, 3.04, -0.05, 0.05, 'steel', bone=s)
    t.box(-0.32, 0.32, 1.30, 1.42, -0.26, 0.26, 'dark', bone=s)
    foup_parts(t, 0, 1.42, 0, 'foup', s)
    # 出入庫口
    t.box(-2.85, -1.00, 0.12, 1.56, 0.86, D, 'white', 0.03)
    t.box(-2.862, -0.99, 1.38, 1.48, 0.85, D + 0.012, 'band')
    t.ports, t.hmi, t.lamp, t.top = [-1.95, -1.32], [-2.5, 1.0, D], [-2.66, 1.56, D - 0.2], 3.3
    return t


# ---------- 共用零件 ----------
def loadport():
    """裝載埠：晶圓盒放在平台上，機台自動開門取片。原點在機台正面的地板"""
    t = Tool('fab_port')
    t.box(-0.26, 0.26, 0.06, 1.31, 0, 0.045, 'panel', 0.012)
    t.box(-0.19, 0.19, 0.94, 1.22, 0.04, 0.055, 'dark')
    t.box(-0.23, 0.23, 0.82, 0.90, 0.045, 0.46, 'dark', 0.015)
    t.box(-0.19, 0.19, 0.40, 0.82, 0.045, 0.32, 'grey', 0.02)
    t.box(-0.15, 0.15, 1.25, 1.28, 0.04, 0.056, 'gGreen')
    return t


def foup():
    """晶圓盒（FOUP）：一盒 25 片，隔著半透明的盒子看得到一條條的晶圓"""
    t = Tool('fab_foup')
    t.box(-0.17, 0.17, 0, 0.03, -0.17, 0.17, 'dark')
    t.box(-0.205, 0.205, 0.03, 0.33, -0.18, 0.17, 'foup', 0.035)
    t.box(-0.17, 0.17, 0.07, 0.29, -0.20, -0.17, 'foup2')
    for k in range(3):
        for s in (-1, 1):
            t.box(s * 0.205 - 0.006, s * 0.205 + 0.006, 0.09 + k * 0.075, 0.115 + k * 0.075, -0.12, 0.11, 'cream')
    t.box(-0.04, 0.04, 0.33, 0.36, -0.04, 0.04, 'dark')
    t.box(-0.10, 0.10, 0.36, 0.385, -0.10, 0.10, 'dark', 0.01)
    return t


def ohtcar():
    """天車：掛在天花板軌道上的搬運車，下面的吊具抓著晶圓盒。原點在軌道底面，往 +z 開"""
    t = Tool('fab_oht')
    for z in (-0.22, 0.22):
        t.box(-0.10, 0.10, -0.08, 0.0, z - 0.06, z + 0.06, 'dark')
    t.box(-0.25, 0.25, -0.34, -0.08, -0.40, 0.40, 'white', 0.05, seg=2)
    t.box(-0.258, 0.258, -0.25, -0.17, -0.36, 0.36, 'blue')
    t.box(-0.16, 0.16, -0.24, -0.16, 0.385, 0.41, 'gBlue')
    for z in (-0.36, 0.30):   # 前後護板，防止晶圓盒掉落
        t.box(-0.24, 0.24, -0.82, -0.34, z, z + 0.06, 'panel', 0.01)
    t.box(-0.13, 0.13, -0.42, -0.34, -0.13, 0.13, 'dark')
    return t


def hmi():
    """操作螢幕：裝在機台正面的懸臂上。原點在懸臂根部"""
    t = Tool('fab_hmi')
    t.box(-0.05, 0.05, -0.08, 0.10, 0, 0.12, 'dark')
    t.box(-0.30, 0.30, 0.02, 0.46, 0.10, 0.155, 'black', 0.015)
    t.box(-0.265, 0.265, 0.055, 0.425, 0.15, 0.162, 'screen')
    t.box(-0.26, 0.26, -0.10, -0.075, 0.08, 0.32, 'dark')
    t.box(-0.23, 0.12, -0.076, -0.062, 0.12, 0.28, 'grey')
    return t


ALL = [scanner, track, etch, lambda: etch(1.7), cvd, lambda: cvd(1.7), pvd, lambda: pvd(1.7), ald, furnace, lambda: furnace(1.7), rtp, lambda: rtp(1.7),
       implant, cmp_, wet, cdsem, thick, overlay, inspect, stocker, loadport, foup, ohtcar, hmi]
