"""產生晶圓廠機台的模型，匯出成 js/assets/fabtools.js（和人物、車輛分開，改機台不必重算全部）。

用法（在專案根目錄）：
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --factory-startup --python tools/blender/build_fab.py
後面加上 -- 再接選項：
  --shot 名稱,名稱… 圖檔.png  只算預覽圖，不匯出（名稱不用加 fab_；all = 全部排成一片）；要算好幾張就同時開好幾個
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
import fabtools  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k: os.path.abspath(args[args.index(k) + 1]) if k in args else None
SHOT = args[args.index('--shot') + 1:args.index('--shot') + 3] if '--shot' in args else None

kit.reset()
fabtools.materials()
tools = {}
for f in fabtools.ALL:
    t = f()
    tools[t.name] = t

if not SHOT:
    assets = {}
    for n, t in tools.items():
        a = assets[n] = kit.pack(t.parts, dist=0.6, strength=0.72, ground=n not in ('fab_foup', 'fab_oht', 'fab_hmi'))
        a['h'] = round(t.top, 2)
        for k in ('piv', 'slide', 'ports', 'hmi', 'lamp'):
            v = getattr(t, k)
            if v:
                a[k] = [[round(q, 3) for q in p] if isinstance(p, list) else round(p, 3) for p in v]
        print(f"MODEL {n}: {a['t']} tris, {a['v']} verts, h {a['h']}")
    out = os.path.join(HERE, '..', '..', 'js', 'assets', 'fabtools.js')
    kit.write_js(out, assets, 'build_fab.py', True)
    print('WROTE', os.path.normpath(out), os.path.getsize(out), 'bytes,', sum(a['t'] for a in assets.values()), 'tris')

if SHOT or opt('--blend'):
    want = [n for n in tools if n not in ('fab_port', 'fab_foup', 'fab_oht', 'fab_hmi')] if not SHOT or SHOT[0] == 'all' else ['fab_' + s for s in SHOT[0].split(',')]
    colors = {'scanner': '#e8c547', 'track': '#e8c547', 'etch': '#e86f5a', 'cvd': '#5aa9f0', 'pvd': '#5aa9f0', 'ald': '#5aa9f0', 'furnace': '#f0823a', 'rtp': '#f0823a', 'implant': '#8f7cf0', 'cmp': '#43c59e', 'wet': '#43c59e',
              'cdsem': '#2fc6b8', 'thick': '#2fc6b8', 'overlay': '#2fc6b8', 'inspect': '#2fc6b8', 'stocker': '#9aa7ad'}
    coll = kit.collection('Show')

    def show(name, x, z, y=0.0, col=None):
        for o in tools[name].parts:
            c = o.copy()
            c.data = o.data.copy()
            c.location = kit.to_b((x, y, z))
            for i, m in enumerate(c.data.materials):
                if m.name == 'band' and col:
                    k = 'band' + col
                    if not bpy.data.materials.get(k):
                        kit.material(k, col, 1, 0.5)
                    c.data.materials[i] = bpy.data.materials[k]
            coll.objects.link(c)

    cols = 5 if len(want) > 6 else len(want)
    x, z, rowx = 0.0, 0.0, []
    grid, line = [], []
    for n in want:   # 依寬度排成幾排
        if len(line) >= cols:
            grid.append(line); line = []
        line.append(n)
    grid.append(line)
    maxw = 0
    for r, line in enumerate(grid):
        total = sum(tools[n].w + 0.9 for n in line) - 0.9
        maxw = max(maxw, total)
        x = -total / 2
        for n in line:
            t = tools[n]
            cx, cz = x + t.w / 2, r * 4.6 - (len(grid) - 1) * 2.3
            col = colors[n[4:].rstrip('S')]
            show(n, cx, cz, 0, col)
            for i, p in enumerate(t.ports):
                show('fab_port', cx + p, cz + 1.35)
                if i % 2 == 0:
                    show('fab_foup', cx + p, cz + 1.35 + 0.25, 0.9)
            show('fab_hmi', cx + t.hmi[0], cz + t.hmi[2], t.hmi[1])
            x += t.w + 0.9
    for n in tools:
        kit.collection(n).hide_render = True
    if SHOT:
        R = len(grid)
        d = max(maxw * 1.05, R * 5.2) + 2.5
        kit.preview(os.path.abspath(SHOT[1]), (d * 0.28, d * 0.62, (R - 1) * 2.3 + d * 0.86), (0, 0.6, 0.2), (1800, 1000), 42, 32)
    if opt('--blend'):
        bpy.ops.wm.save_as_mainfile(filepath=opt('--blend'), compress=True)
