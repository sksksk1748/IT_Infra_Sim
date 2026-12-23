/* 晶圓廠製程機台的 3D 模型（Blender 低面數）：16 種機台，加上共用的裝載埠、晶圓盒、操作螢幕、天車
 * 模型由 tools/blender/fabtools.py 產生，資料在 js/assets/fabtools.js；檔案較大，第一次打開晶圓廠的 3D 畫面才載入（floor3d 的 needs）
 * 同一型的機台合成一個 InstancedMesh；運轉中的機台裡面會亮（電漿、爐火、紫外光）、會動（研磨盤、濺鍍磁鐵、升降機），停機就暗下來、停住
 * 由 fab3d 呼叫：M3.fabTools(ctx, list) → { obj, set(i, st), commit(), tick(dt), lamp(i), car(i, …), dispose() }
 */
(function (G) {
  'use strict';
  const M3 = G.M3;
  if (!M3) return;
  const noop = () => {};
  M3.FAB_ASSET = 'js/assets/fabtools.js';

  /**
   * 顏色槽：1 製程區代表色、10 運轉時才亮的光、11 操作螢幕（instanceColor）；aRun = 1 運轉、0 停機
   * bone：1～9 繞垂直軸轉（uPiv：軸心 x、z、轉速）、11～12 來回滑動（uSlide：位移、角速度）
   */
  function toolMaterial(uT, model) {
    /* 機殼幾乎全白，場景的燈光又亮：整體壓暗一點，才看得出門縫和稜角 */
    const m = M3.kit.std('#cfd4d8', { roughness: 0.55, metalness: 0.05, vertexColors: true, envMapIntensity: 0.6 });
    const T = M3.T(), piv = [], sl = [];
    for (let i = 0; i < 6; i++) { const p = (model.piv || [])[i] || [0, 0, 0]; piv.push(new T.Vector4(p[0], p[1], p[2], 0)); }
    for (let i = 0; i < 2; i++) { const p = (model.slide || [])[i] || [0, 0, 0, 0]; sl.push(new T.Vector4(p[0], p[1], p[2], p[3])); }
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = uT; sh.uniforms.uPiv = { value: piv }; sh.uniforms.uSlide = { value: sl };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aInfo;
          attribute float aRun;
          uniform float uT;
          uniform vec4 uPiv[6], uSlide[2];
          varying vec4 vGlow;`)
        .replace('#include <color_vertex>', `
          vColor = color;
          vGlow = vec4(0.0);
          if (abs(aInfo.y - 1.0) < 0.5) vColor *= instanceColor;
          else if (aInfo.y > 10.5) vGlow = vec4(instanceColor, 1.0);
          else if (aInfo.y > 9.5) {
            if (aRun > 0.5) vGlow = vec4(color * (0.9 + 0.1 * sin(uT * 4.0 + instanceMatrix[3].x * 2.0 + instanceMatrix[3].z)), 1.0);
            else vColor = color * 0.22;
          }`)
        .replace('#include <beginnormal_vertex>', `
          vec3 gP = position, objectNormal = normal;
          if (aInfo.x > 0.5) {
            float tt = uT + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 0.9;   // 每台的節奏錯開
            if (aInfo.x > 10.5) { vec4 s = uSlide[int(aInfo.x - 10.5)]; gP += s.xyz * sin(tt * s.w) * aRun; }
            else {
              vec4 p = uPiv[int(aInfo.x - 0.5)];
              float a = tt * p.z * aRun, c = cos(a), d = sin(a);
              gP.xz -= p.xy;
              gP.xz = vec2(c * gP.x + d * gP.z, c * gP.z - d * gP.x) + p.xy;
              objectNormal.xz = vec2(c * objectNormal.x + d * objectNormal.z, c * objectNormal.z - d * objectNormal.x);
            }
          }`)
        .replace('#include <begin_vertex>', 'vec3 transformed = gP;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGlow;')
        .replace('#include <tonemapping_fragment>', 'if (vGlow.a > 0.5) gl_FragColor.rgb = vGlow.rgb;\n#include <tonemapping_fragment>');
    };
    m.customProgramCacheKey = () => 'infraops-fabtool';
    return m;
  }

  /** list：[{ type, narrow, x, z, face, color }]；face = 1 正面朝 +x（bay 西側的機台）、-1 朝 -x；cars = 天車幾台 */
  M3.fabTools = (ctx, list, cars) => {
    const { T, K } = ctx, uT = { value: 0 }, obj = new T.Group(), geos = [], mats = [], pools = [];
    const pool = (name, n, dynamic) => {
      const g = M3.modelGeo(T, name), m = toolMaterial(uT, G.MODELS[name]), im = new T.InstancedMesh(g, m, Math.max(1, n));
      const run = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, n)), 1);
      g.setAttribute('aRun', run);
      im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3).fill(1), 3);
      if (dynamic) im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      im.instanceMatrix.array.fill(0);
      im.frustumCulled = false; im.raycast = noop; im.count = n;
      geos.push(g); mats.push(m); obj.add(im);
      const L = { im, run, n: 0 };
      pools.push(L);
      return L;
    };
    /** 繞 y 轉、可以縮成 0（不顯示）的矩陣 */
    const place = (L, i, x, y, z, ry, on) => {
      const M = L.im.instanceMatrix.array, o = i * 16, k = on === false ? 0 : 1, c = Math.cos(ry) * k, d = Math.sin(ry) * k;
      M[o] = c; M[o + 1] = 0; M[o + 2] = -d; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = k; M[o + 6] = 0; M[o + 7] = 0;
      M[o + 8] = d; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    };
    const nameOf = (q) => { const s = 'fab_' + q.type + (q.narrow ? 'S' : ''); return G.MODELS[s] ? s : 'fab_' + q.type; };
    const num = {};
    let np = 0;
    list.forEach((q) => { const s = nameOf(q); num[s] = (num[s] || 0) + 1; np += G.MODELS[s].ports.length; });
    const P = {};
    for (const s in num) P[s] = pool(s, num[s]);
    const port = pool('fab_port', np), box = pool('fab_foup', np), hmi = pool('fab_hmi', list.length), car = pool('fab_oht', cars, true), load = pool('fab_foup', cars, true);
    /* 每台機台的位置，以及它的裝載埠、螢幕、三色燈換算到樓層座標 */
    let kp = 0;
    const Q = list.map((q, i) => {
      const s = nameOf(q), M = G.MODELS[s], L = P[s], ry = q.face * Math.PI / 2, c = Math.cos(ry), d = Math.sin(ry);
      const at = (x, z) => [q.x + c * x + d * z, q.z - d * x + c * z];
      const r = { q, L, k: L.n++, ry, h: M.h, M, on: false, ports: M.ports.map((x, j) => ({ k: kp++, p: at(x, 1.35), f: at(x, 1.35 + 0.255), full: ((i * 5 + j * 3) % 7) < 4 })), hmi: at(M.hmi[0], M.hmi[2]), lamp: at(M.lamp[0], M.lamp[2]) };
      const col = K.col(q.color);
      L.im.instanceColor.array.set([col.r, col.g, col.b], r.k * 3);
      /* 點選用的外框（含凸出去的裝載埠） */
      const w = (q.long ? 5.7 : q.narrow ? 1.7 : 2.7) / 2;
      r.box = new T.Box3(new T.Vector3(q.x - (q.face < 0 ? 1.8 : 1.35), 0, q.z - w), new T.Vector3(q.x + (q.face > 0 ? 1.8 : 1.35), M.h, q.z + w));
      return r;
    });
    /* 用外框判斷滑鼠點到哪一台，不必檢查每個三角面 */
    const inv = new T.Matrix4(), ray = new T.Ray(), hitP = new T.Vector3(), hot = new T.Object3D();
    hot.userData.pick = { kind: 'tool' }; hot.userData.pickPoint = true;
    hot.raycast = (rc, hits) => {
      ray.copy(rc.ray).applyMatrix4(inv.copy(obj.matrixWorld).invert());
      Q.forEach((r, i) => {
        if (!r.on || !ray.intersectBox(r.box, hitP)) return;
        const point = hitP.clone().applyMatrix4(obj.matrixWorld), distance = rc.ray.origin.distanceTo(point);
        if (distance >= rc.near && distance <= rc.far) hits.push({ distance, point, object: hot, instanceId: i });
      });
    };
    obj.add(hot);
    for (let i = 0; i < cars; i++) { car.run.array[i] = 1; load.run.array[i] = 1; }
    return {
      obj,
      /** st：{ here 進廠了沒, run 運轉中, busy 裝載埠上有晶圓盒, screen: THREE.Color } */
      set(i, st) {
        const r = Q[i], run = st.run ? 1 : 0;
        r.on = st.here;
        place(r.L, r.k, r.q.x, 0, r.q.z, r.ry, st.here);
        r.L.run.array[r.k] = run;
        for (const p of r.ports) {
          place(port, p.k, p.p[0], 0, p.p[1], r.ry, st.here);
          port.run.array[p.k] = run;
          place(box, p.k, p.f[0], 0.9, p.f[1], r.ry, st.here && st.busy && p.full);
        }
        place(hmi, i, r.hmi[0], r.M.hmi[1], r.hmi[1], r.ry, st.here);
        hmi.im.instanceColor.array.set([st.screen.r, st.screen.g, st.screen.b], i * 3);
      },
      commit() { for (const L of pools) { L.im.instanceMatrix.needsUpdate = true; L.im.instanceColor.needsUpdate = true; L.run.needsUpdate = true; } },
      /** 三色燈底部的位置 */
      lamp: (i) => { const r = Q[i]; return [r.lamp[0], r.M.lamp[1], r.lamp[1]]; },
      /** 第 i 台天車：y = 軌道底面、ry = 行進方向、full = 吊著晶圓盒 */
      car(i, x, y, z, ry, full) { place(car, i, x, y, z, ry); place(load, i, x, y - 0.79, z, ry, full); },
      tick(dt) { uT.value += dt; if (cars) { car.im.instanceMatrix.needsUpdate = true; load.im.instanceMatrix.needsUpdate = true; } },
      dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
    };
  };
})(window.G = window.G || {});
