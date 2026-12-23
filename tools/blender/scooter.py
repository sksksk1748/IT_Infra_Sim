"""速克達：踏板式機車。車頭朝 +z，輪子底部在 y = 0。騎士在遊戲裡是另外一個人，坐姿對應下面的 SEAT、BAR。"""
import math

import bmesh
from mathutils import Matrix

from cars import adder
from kit import box_bm, loft_bm, to_b
from person import cut, ellipsoid

LEN = 1.86
WHEELS = (0.26, 0.065, 0.031, (0.66, -0.60))   # 半徑、寬、x、z：兩顆半寬的輪子背靠背，兩側都有輪圈
SEAT = (0.755, -0.24)   # 坐墊高度、騎士髖部的 z


def tilt(bm, deg, at):
    """繞 x 軸轉（正 = 上緣往後倒）再移到 at"""
    bmesh.ops.transform(bm, matrix=Matrix.Translation(to_b(at)) @ Matrix.Rotation(-math.radians(deg), 4, 'X'), verts=bm.verts)
    return bm


def build():
    out = []
    add = adder('scooter', out)
    # 車尾：坐墊下的車殼
    add(loft_bm([(-0.88, 0.055, 0.050, 0, 0.625), (-0.80, 0.115, 0.105, 0, 0.605, 2.4), (-0.50, 0.170, 0.155, 0, 0.560, 2.6), (-0.14, 0.165, 0.165, 0, 0.520, 2.6), (-0.04, 0.140, 0.140, 0, 0.490, 2.6)], 10, axis='z'), 'scooter.tail', ['paint'], 45)
    add(loft_bm([(-0.80, 0.075, 0.030, 0, 0.715), (-0.72, 0.135, 0.050, 0, 0.715, 2.6), (-0.30, 0.150, 0.055, 0, 0.700, 2.8), (-0.06, 0.120, 0.050, 0, 0.690, 2.6), (0.00, 0.060, 0.030, 0, 0.680)], 9, axis='z'), 'scooter.seat', ['seat'], 45)
    add(loft_bm([(-0.90, 0.10, 0.018, 0, 0.745), (-0.70, 0.13, 0.018, 0, 0.765)], 6, axis='z'), 'scooter.rack', ['chrome'], 30)
    # 踏板與前面的護板
    add(box_bm(0, 0.325, 0.14, 0.36, 0.05, 0.44, 0.02, 1), 'scooter.floor', ['trim'])
    add(box_bm(0, 0.275, 0.05, 0.26, 0.08, 0.70), 'scooter.belly', ['paint'])
    add(tilt(box_bm(0, 0, 0, 0.42, 0.62, 0.10, 0.045, 2), 19, (0, 0.61, 0.385)), 'scooter.shield', ['paint'], 45)
    add(tilt(box_bm(0, 0, 0, 0.30, 0.40, 0.03), 19, (0, 0.60, 0.325)), 'scooter.inner', ['trim'])
    # 前輪：土除與前叉
    f = ellipsoid(0, 0.275, 0.655, 0.105, 0.325, 0.345, 10, 7, 2.7)
    cut(f, (0, 0.40, 0), (0, -1, -0.12))
    add(f, 'scooter.fender', ['paint'], 45)
    add(tilt(box_bm(0, 0, 0, 0.23, 0.34, 0.045), 14, (0, 0.40, 0.575)), 'scooter.fork', ['chrome'])
    # 龍頭：儀表蓋、把手、後照鏡
    add(ellipsoid(0, 0.955, 0.275, 0.165, 0.085, 0.125, 9, 5, 2.4), 'scooter.head', ['paint'], 45)
    add(loft_bm([(-0.30, 0.018, 0.018, 0.975, 0.200), (0.30, 0.018, 0.018, 0.975, 0.200)], 6, axis='x'), 'scooter.bar', ['trim'])
    for s in (-1, 1):
        add(loft_bm([(s * 0.21, 0.028, 0.028, 0.975, 0.200), (s * 0.31, 0.028, 0.028, 0.975, 0.200)], 6, axis='x'), f'scooter.grip{s}', ['seat'])
        add(tilt(box_bm(0, 0, 0, 0.014, 0.20, 0.014), 8, (s * 0.215, 1.065, 0.235)), f'scooter.stem{s}', ['trim'])
        add(ellipsoid(s * 0.235, 1.175, 0.225, 0.062, 0.040, 0.016, 7, 3), f'scooter.mirror{s}', ['trim'])
    # 燈、車牌、排氣管
    add(ellipsoid(0, 0.945, 0.375, 0.085, 0.050, 0.042, 8, 3, 2.6), 'scooter.lampF', ['lampF'], 45)
    add(box_bm(0, 0.640, -0.875, 0.17, 0.065, 0.06, 0.02, 1), 'scooter.lampR', ['lampR'])
    add(tilt(box_bm(0, 0, 0, 0.20, 0.13, 0.02), -18, (0, 0.475, -0.885)), 'scooter.plate', ['plate'])
    add(tilt(box_bm(0, 0, 0, 0.10, 0.20, 0.03), -20, (0, 0.52, -0.845)), 'scooter.flap', ['trim'])
    add(loft_bm([(-0.86, 0.040, 0.040, -0.175, 0.335), (-0.82, 0.058, 0.058, -0.175, 0.330), (-0.42, 0.052, 0.052, -0.170, 0.290), (-0.36, 0.025, 0.025, -0.165, 0.280)], 7, axis='z'), 'scooter.pipe', ['chrome'], 40)
    add(box_bm(0.115, 0.29, -0.42, 0.07, 0.15, 0.46, 0.03, 1), 'scooter.engine', ['trim'])
    return out

