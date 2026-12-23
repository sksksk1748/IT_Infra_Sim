"""產生街上地標的模型（福安宮、涼亭、夜市攤位、國小），匯出成 js/assets/landmarks.js。

用法（在專案根目錄）：
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --factory-startup --python tools/blender/build_town.py
後面加上 -- 再接選項：
  --shot 名稱 圖檔.png [角度 距離]  只算預覽圖，不匯出（temple、gazebo、stalls、school）；要算好幾張就同時開好幾個
  --blend 路徑.blend          另存一份可以用 Blender 打開看的檔案
"""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import kit  # noqa: E402
import landmarks  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k: os.path.abspath(args[args.index(k) + 1]) if k in args else None
SHOT = args[args.index('--shot') + 1:] if '--shot' in args else None

kit.reset()
landmarks.materials()
lands = {}
for f in landmarks.ALL:
    t = f()
    lands[t.name] = t

if not SHOT:
    assets = {}
    for n, t in lands.items():
        big = n in ('lm_temple', 'lm_school')
        a = assets[n] = kit.pack(t.parts, dist=1.7 if big else 0.8, strength=0.5 if n == 'lm_school' else 0.78)   # 校舍走廊深，陰影太重會整面發黑
        for k in ('sign', 'clock'):
            v = getattr(t, k, None)
            if v:
                a[k] = [round(q, 3) for q in v]
        print(f"MODEL {n}: {a['t']} tris, {a['v']} verts, size {a['size']}")
        assert a['v'] < 65536, n
    out = os.path.join(HERE, '..', '..', 'js', 'assets', 'landmarks.js')
    kit.write_js(out, assets, 'build_town.py', True)
    print('WROTE', os.path.normpath(out), os.path.getsize(out), 'bytes,', sum(a['t'] for a in assets.values()), 'tris')

if SHOT:
    want = [n for n in lands if n.startswith('lm_stall')] if SHOT[0] == 'stalls' else ['lm_' + SHOT[0]]
    for n in lands:
        kit.collection(n).hide_render = n not in want
    if len(want) > 1:
        for i, n in enumerate(want):
            for o in lands[n].parts:
                o.location.x += (i - (len(want) - 1) / 2) * 3.7
    ang = math.radians(float(SHOT[2])) if len(SHOT) > 2 else 0.45
    dist, ty, el = {'temple': (34, 5.5, 0.42), 'gazebo': (13, 2.6, 0.3), 'stalls': (15, 1.3, 0.28), 'school': (74, 3, 0.45)}[SHOT[0]]
    if len(SHOT) > 3:
        dist = float(SHOT[3])
    if len(SHOT) > 4:
        el = float(SHOT[4])
    tz = 2 if SHOT[0] == 'temple' else 0
    kit.preview(os.path.abspath(SHOT[1]), (math.sin(ang) * dist * math.cos(el), ty + dist * math.sin(el), tz + math.cos(ang) * dist * math.cos(el)), (0, ty, tz), (1600, 1000), 40, 32)
if opt('--blend'):
    bpy.ops.wm.save_as_mainfile(filepath=opt('--blend'), compress=True)
