"""產生所有模型並匯出成 js/assets/models.js。

用法（在專案根目錄）：
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --factory-startup --python tools/blender/build.py
後面加上 -- 再接選項：
  --blend 路徑.blend   另存一份可以用 Blender 打開看的檔案
  --shot 名稱 圖檔.png  只算一張預覽圖（all、indoor、suv、van、bus、scooter…），不匯出；要算好幾張就同時開好幾個
"""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import kit  # noqa: E402
import person  # noqa: E402
import cars  # noqa: E402
import scooter  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k: os.path.abspath(args[args.index(k) + 1]) if k in args else None
SHOT = args[args.index('--shot') + 1:args.index('--shot') + 3] if '--shot' in args else None

kit.reset()
kit.FAST = bool(SHOT)
P = person.build()
cars.materials()
WH, WL = cars.wheel('wheel', 12), cars.wheel('wheelLo', 8, True)
V = {k: (cars.car(k), cars.SPEC[k]['wheels'], cars.SPEC[k]['len']) for k in ('sedan', 'suv', 'van')}
V['bus'] = (cars.bus(), cars.BUS['wheels'], cars.BUS['len'])
V['scooter'] = (scooter.build(), scooter.WHEELS, scooter.LEN)
SIGN = cars.taxi_sign()

assets = {'person': kit.pack(P, dist=0.35, strength=0.65)}
for j, (y, z) in person.JOINT.items():
    assets['person'][f'{j}Y'], assets['person'][f'{j}Z'] = y, z
# 車：近景版的輪子分開（會轉），車身的陰影要把輪子也算進去
assets['wheel'] = kit.pack([WH], ground=False)
assets['wheel']['r'] = cars.WR
assets['taxiSign'] = kit.pack(SIGN, strength=0, ground=False)
LOW = {}
for k, (parts, wheels, length) in V.items():
    on = cars.placed_wheels(wheels, WH, k + 'Wheels')
    a = assets[k] = kit.pack(parts, dist=0.6, strength=0.75, extra=on)
    a['len'] = length
    a['wheels'] = [wheels[0], wheels[1] / cars.WW, wheels[2], list(wheels[3])]
    # 遠景版：輪子直接裝在車上，小零件拿掉、其他減面
    keep = {f'{k}.cabin': 1, 'plate': 1, 'route': 1, 'door': 1, 'aircon': 0.5, 'bus.body': 1, 'scooter.seat': 0.5}
    skip = ('handle', 'grille', 'bumper', 'mirror', 'hatch', 'slideRail', 'spoiler', 'scooter.stem', 'scooter.mirror', 'scooter.grip', 'scooter.rack', 'scooter.inner', 'scooter.flap', 'scooter.engine', 'scooter.fork', 'scooter.belly')
    LOW[k] = kit.simplify(parts, 0.40, skip=skip, keep=keep) + cars.placed_wheels(wheels, WL, k + 'WheelsLo')
    assets[k + 'Lo'] = kit.pack(LOW[k], dist=0.6, strength=0.75)

# 遠景版：拿掉五官、鞋底、門把這些看不到的小東西，其他零件減面
PL = kit.simplify(P, 0.42, skip=('nose', 'ear', 'sole', 'neck', 'hand', 'short.quiff', 'bag.pocket', 'hat.hair', 'chef.hair'), keep={'torso': 0.36, 'hips': 0.4, 'shoe': 0.3, 'fore': 0.55, 'hat.brim': 0.5, 'chef.puff': 0.5, 'chef.band': 1, 'chef.apron': 0.6, 'suit.collar': 0.6, 'suit.goggle': 0.5, 'eye': 0.4})
for o in PL:  # 減面後頭髮變粗，頭要縮一點才不會穿出來
    if o.name.startswith('head'):
        for v in o.data.vertices:
            v.co.x, v.co.y, v.co.z = v.co.x * 0.94, v.co.y * 0.94, 1.39 + (v.co.z - 1.39) * 0.95
assets['personLo'] = kit.pack(PL, dist=0.35, strength=0.65)
# 最遠的版本：不分髮型，頭髮、帽子、頭套都用同一頂（顏色槽 4），一層樓坐滿幾百人也不吃力
PX = kit.simplify([o for o in P if o['style'] == 0 or o.name.startswith('short.cap')], 0.2, skip=('eye', 'nose', 'ear', 'sole', 'neck', 'hand'), keep={'torso': 0.22, 'head': 0.24, 'short.cap': 0.3, 'shoe': 0.12, 'hips': 0.25, 'fore': 0.3})
for o in PX:
    o['style'] = 0
    if o.name.startswith('head'):
        for v in o.data.vertices:
            v.co.x, v.co.y, v.co.z = v.co.x * 0.93, v.co.y * 0.93, 1.39 + (v.co.z - 1.39) * 0.95
assets['personXs'] = kit.pack(PX, dist=0.35, strength=0.65)

if not SHOT:
    out = os.path.join(HERE, '..', '..', 'js', 'assets', 'models.js')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    kit.write_js(out, assets)
    for n, a in assets.items():
        print(f"MODEL {n}: {a['t']} tris, {a['v']} verts")
    print('WROTE', os.path.normpath(out), os.path.getsize(out), 'bytes')

if opt('--blend') or SHOT:
    for n, h in {'shirt2': '#f2c14e', 'shirt3': '#e86fa8', 'shirt4': '#43c59e', 'pants2': '#2b3238', 'pants3': '#6b7780', 'hair2': '#7a5230', 'hair3': '#c8a165',
                 'cap': '#2f5d8a', 'skin2': '#c68b65', 'skin3': '#8d5a3f', 'taxi': '#f2c14e', 'blue': '#2f5d8a', 'white1': '#e8e8e8', 'bus1': '#2f8f6f', 'mint': '#7fc7b4', 'suitw': '#f1f4f7'}.items():
        kit.material(n, h, 1, 0.5)
    walk = dict(hl=0.5, hr=-0.5, kl=0.05, kr=0.35, sl=-0.45, sr=0.45, el=0.2, er=0.35)
    run = dict(hl=0.95, hr=-0.6, kl=0.9, kr=1.1, sl=-0.8, sr=0.8, el=1.4, er=1.4, lean=0.18)
    S = person.posed
    S(P, (-1.9, 0, 2.1), 0.35, 1, dict(sl=0.05, el=0.15, er=0.15), {})
    S(P, (-1.0, 0, 2.2), 0.9, 2, walk, {'shirt': 'shirt3', 'pants': 'pants2', 'shin': 'pants2', 'hair': 'hair2'}, dy=-0.05)
    S(P, (0.1, 0, 2.3), 0.6, 3, run, {'shirt': 'shirt2', 'pants': 'pants3', 'shin': 'skin', 'hair': 'hair3'}, dy=0.03)
    S(P, (1.2, 0, 2.2), 0.1, 4, dict(el=0.2, er=1.9, sr=0.5), {'shirt': 'shirt4', 'pants': 'pants2', 'shin': 'pants2', 'hair': 'cap', 'skin': 'skin2', 'fore': 'shirt4'})
    S(P, (2.2, 0, 2.1), 2.6, 1, walk, {'shirt': 'shirt2', 'skin': 'skin3', 'fore': 'skin3', 'hair': 'eye'}, bag=True, dy=-0.05)
    full = lambda k: V[k][0] + cars.placed_wheels(V[k][1], WH, 'Tmp')
    cars.lineup(full('sedan'), (-3.0, 0, -0.8), 0.75, 'paint')
    cars.lineup(full('sedan') + SIGN, (0.9, 0, -1.0), 1.57, 'taxi')
    cars.lineup(full('suv'), (4.9, 0, -0.4), 2.45, 'blue')
    cars.lineup(full('van'), (-5.2, 0, -5.0), 0.9, 'white1')
    cars.lineup(full('bus'), (4.5, 0, -6.4), 1.25, 'bus1')
    ride = dict(hl=1.13, hr=1.13, kl=1.13, kr=1.13, sl=0.97, sr=0.97, el=0.08, er=0.08, lean=0.2, nod=-0.15)
    for x, z, t, c, h in ((-5.2, 1.6, 0.6, 'mint', 'cap'), (3.9, 2.6, 0.9, 'paint', 'shirt2')):
        cars.lineup(full('scooter'), (x, 0, z), t, c)
        dz = scooter.SEAT[1]
        S(P, (x + dz * math.sin(t), 0, z + dz * math.cos(t)), t, 5, ride, {'hair': h, 'shirt': 'shirt4' if c == 'paint' else 'shirt3', 'fore': 'shirt4' if c == 'paint' else 'skin'}, dy=scooter.SEAT[0] + 0.085 - person.JOINT['hip'][0])
    for c in ('Person', 'Low', 'Wheel', 'Tmp', *V, *(k + s for k in V for s in ('Wheels', 'WheelsLo'))):
        kit.collection(c).hide_render = True
    if SHOT and SHOT[0] == 'all':
        kit.preview(os.path.abspath(SHOT[1]), (0.6, 4.6, 15.5), (0.5, 1.0, 0), (1800, 950), 42)
    elif SHOT and SHOT[0] == 'indoor':   # 室內的人：由前到後是近景、遠景、最遠的版本
        for o in list(kit.collection('Lineup').objects):
            bpy.data.objects.remove(o)
        white = {'shirt': 'suitw', 'pants': 'suitw', 'shin': 'suitw', 'fore': 'suitw'}
        sit = dict(hl=1.27, hr=1.27, kl=1.27, kr=1.27)
        cast = [(6, dict(sr=0.75, er=0.9, sl=0.45, el=1.0), {'shirt': 'linen', 'fore': 'linen', 'pants': 'pants2', 'shin': 'pants2'}, 0),
                (4, dict(sl=0.6, sr=0.6, el=0.75, er=0.75, lean=0.08), {'shirt': 'pants3', 'hair': 'cap', 'pants': 'pants2', 'shin': 'pants2'}, 0),
                (7, dict(walk, sr=0.75, er=1.0, nod=0.2), white, -0.05),
                (4, dict(sl=0.95, sr=0.55, el=0.45, er=0.75, lean=0.16, nod=0.1), {'shirt': 'mint', 'hair': 'mint', 'pants': 'pants3', 'shin': 'pants3', 'skin': 'skin2', 'fore': 'skin2'}, 0),
                (1, dict(sit, sl=0.62, sr=0.62, el=0.82, er=0.82, nod=0.08), {'shirt': 'white1', 'fore': 'white1'}, -0.10),
                (3, dict(walk, sr=0.75, er=1.15, nod=0.28), {'hair': 'hair2'}, -0.05)]
        for r, objs in enumerate((P, PL, PX)):
            for i, (st, pz, cl, dy) in enumerate(cast):
                S(objs, (i * 1.05 - 2.6, 0, 1.6 - r * 1.7), 0.45 if i % 2 else -0.35, st, pz, cl, dy=dy)
        kit.preview(os.path.abspath(SHOT[1]), (0, 3.6, 8.6), (0, 0.7, -0.2), (1500, 850), 46)
    elif SHOT:   # 單獨一種車：左邊近景版、右邊遠景版
        k = SHOT[0]
        L = V[k][2]
        kit.collection('Lineup').hide_render = True
        for i, parts in enumerate((full(k), LOW[k])):
            cars.lineup(parts, (i * (L * 0.62 + 1.6) - L * 0.31 - 0.8, 0, 0), 0.55, 'bus1' if k == 'bus' else 'white1' if k == 'van' else 'paint', 'Solo')
        kit.preview(os.path.abspath(SHOT[1]), (0, L * 0.55 + 0.6, L * 1.75 + 1.5), (0, L * 0.11 + 0.15, 0), (1300, 650), 45)
    if opt('--blend'):
        bpy.ops.wm.save_as_mainfile(filepath=opt('--blend'), compress=True)
