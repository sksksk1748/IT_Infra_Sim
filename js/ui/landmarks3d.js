/* 城鎮地標的 3D 模型（Blender 低面數）：福安宮、湖濱公園涼亭、廟口夜市攤位、新曜國小
 * 模型由 tools/blender/landmarks.py 產生，資料在 js/assets/landmarks.js；檔案較大，由 town3d 在背景載入，載好才出現，不耽誤大樓畫面
 * 由 town3d 呼叫：M3.landmarks(ctx) → { sync({ hour, night, class }), vendors }
 */
(function (G) {
  'use strict';
  const M3 = G.M3;
  if (!M3) return;
  M3.LAND_ASSET = 'js/assets/landmarks.js';

  /** 招牌上的東西 → 哪一種攤位 */
  const KIND = { 雞排: 'fry', 臭豆腐: 'fry', 地瓜球: 'fry', 鹽酥雞: 'fry', 珍珠奶茶: 'drink', 豆花: 'drink', 甘蔗汁: 'drink', 烤玉米: 'grill', 大腸包小腸: 'grill', 烤魷魚: 'grill', 射氣球: 'game' };

  /**
   * 顏色槽：1 棚布（instanceColor）、9 有人時才亮的窗戶、10 天黑才亮的燈、12 一直亮著的炭火
   * u.night = 天有多黑（0～1）、u.win = 窗戶亮度
   */
  function landMaterial(u, instanced) {
    const m = M3.kit.std('#ffffff', { roughness: 0.72, metalness: 0.02, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = u.night; sh.uniforms.uWin = u.win;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aInfo;\nuniform float uNight, uWin;\nvarying vec4 vGlow;')
        .replace('#include <color_vertex>', `
          vColor = color;
          #ifdef USE_INSTANCING_COLOR
            if (abs(aInfo.y - 1.0) < 0.5) vColor *= instanceColor;
          #endif
          vGlow = aInfo.y > 11.5 ? vec4(color, 1.0) : aInfo.y > 9.5 ? vec4(color * 1.1, uNight) : aInfo.y > 8.5 ? vec4(1.0, 0.74, 0.4, uWin) : vec4(0.0);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGlow;')
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vGlow.rgb, vGlow.a);\n#include <tonemapping_fragment>');
    };
    m.customProgramCacheKey = () => (instanced ? 'infraops-land-i' : 'infraops-land');
    return m;
  }

  /**
   * ctx：T、keep（離開畫面時一起釋放）、add(物件, 點選資料, 父物件)、canvasTex / label（畫字）、sign（夜市招牌）
   *      at = { temple, gazebo, school } 的位置 [x, y, z]、stalls = [{ x, y, z, ry, food, color, flip }]、mkt = 夜市的群組（打烊時整組隱藏）、picks
   */
  M3.landmarks = (ctx) => {
    const { T, keep, add, canvasTex, label, at, stalls, mkt, picks } = ctx, K = M3.kit;
    const night = { value: 0 }, lamp = { value: 0 }, cls = { value: 0 };
    const geo = (name) => keep(M3.modelGeo(T, name));
    const hidden = keep(new T.MeshBasicMaterial({ visible: false })), unit = keep(new T.BoxGeometry(1, 1, 1)), plane = keep(new T.PlaneGeometry(1, 1));
    /** 點選用的外框：不必檢查上萬個三角面 */
    const hot = (x0, x1, y0, y1, z0, z1, pick, parent) => { const b = add(new T.Mesh(unit, hidden), pick, parent); b.scale.set(x1 - x0, y1 - y0, z1 - z0); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); };
    const single = (name, p, win) => { const o = add(new T.Mesh(geo(name), keep(landMaterial({ night, win }, false)))); o.position.set(p[0], p[1], p[2]); return o; };
    /** 模型上留給字的位置：sign = [x, y, z, 寬, 高] */
    const texts = [];
    const text = (name, p, draw) => {
      const s = G.MODELS[name].sign, t = canvasTex(512, Math.round(512 * s[4] / s[3]), draw);
      const m = keep(new T.MeshStandardMaterial({ map: t, emissive: K.col('#ffffff'), emissiveMap: t, emissiveIntensity: 0, roughness: 0.6 })), o = add(new T.Mesh(plane, m));
      o.scale.set(s[3], s[4], 1); o.position.set(p[0] + s[0], p[1] + s[1], p[2] + s[2]);
      texts.push(m);
    };

    /* 福安宮 */
    single('lm_temple', at.temple, lamp);
    text('lm_temple', at.temple, (g, w, h) => { g.fillStyle = '#1d1a18'; g.fillRect(0, 0, w, h); label(g, '福安宮', w / 2, h / 2 + 6, h * 0.86, '#f2c95a', 900); });
    { const [x, , z] = at.temple; hot(x - 13, x + 13, 0, 9.6, z - 8.6, z + 9.6, picks.temple); hot(x - 8.4, x + 8.4, 9.6, 13.4, z - 4.6, z + 5.2, picks.temple); }

    /* 涼亭 */
    single('lm_gazebo', at.gazebo, lamp);
    { const [x, , z] = at.gazebo; hot(x - 3.6, x + 3.6, 0, 6.2, z - 3.6, z + 3.6, picks.lake); }

    /* 新曜國小 */
    single('lm_school', at.school, cls);
    text('lm_school', at.school, (g, w, h) => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h); label(g, '新曜國民小學', w / 2, h / 2 + 4, h * 0.72, '#7c2d20', 900); });
    hot(-27, 41, 0, 11.4, -137, -125.9, picks.school); hot(29.9, 41, 0, 11.4, -125.9, -101.9, picks.school); hot(-2.8, 2.8, 11.4, 17.6, -129, -125.2, picks.school);
    /* 鐘樓的指針 */
    const ck = G.MODELS.lm_school.clock, inkM = keep(K.std('#23262a', { roughness: 0.6 }));
    const hands = [[0.68, 0.13], [1.0, 0.08]].map(([len, w], i) => {
      const o = new T.Group(), b = add(new T.Mesh(unit, inkM), null, o);
      b.scale.set(w, len + 0.16, 0.03); b.position.set(0, len / 2 - 0.08, 0);
      o.position.set(at.school[0] + ck[0], at.school[1] + ck[1], at.school[2] + ck[2] + i * 0.035);
      return add(o);
    });

    /* 夜市攤位：同一種合成一個 InstancedMesh */
    const by = {}, vendors = [];
    stalls.forEach((s) => { const k = KIND[s.food] || 'pan'; (by[k] = by[k] || []).push(s); });
    const q = new T.Object3D(), sg = [];
    for (const k in by) {
      const name = 'lm_stall_' + k, im = new T.InstancedMesh(geo(name), keep(landMaterial({ night, win: lamp }, true)), by[k].length), S = G.MODELS[name].sign;
      im.frustumCulled = false;
      by[k].forEach((s, i) => {
        q.position.set(s.x, s.y, s.z); q.rotation.y = s.ry; q.updateMatrix();
        im.setMatrixAt(i, q.matrix); im.setColorAt(i, K.col(s.color));
        const c = Math.cos(s.ry), d = Math.sin(s.ry), lx = s.flip ? 0.45 : -0.45;
        sg.push({ x: s.x + d * S[2], y: s.y + S[1], z: s.z + c * S[2], w: S[3], h: S[4], ry: s.ry, food: s.food });
        /* 老闆站在推車後面 */
        vendors.push({ x: s.x - d * 0.6 + c * lx, y: s.y, z: s.z - c * 0.6 - d * lx, ry: s.ry, pose: k === 'drink' || k === 'game' ? 'serve' : 'cook', ph: i * 1.7 + s.z });
      });
      add(im, null, mkt);
    }
    const signM = ctx.sign(sg);
    for (const s of [-1, 1]) { const L = stalls.filter((v) => Math.sign(v.x - at.temple[0]) === s), zs = L.map((v) => v.z); hot(L[0].x - 1.5, L[0].x + 1.5, 0, 3.4, Math.min(...zs) - 1.6, Math.max(...zs) + 1.6, picks.nm, mkt); }

    return {
      vendors,
      /** class：學校有沒有人（有人時教室才亮燈） */
      sync(o) {
        night.value = o.night; lamp.value = o.night * 0.9; cls.value = o.class ? o.night * 0.85 : 0;
        for (const m of texts) m.emissiveIntensity = o.night * 0.75;
        signM.emissiveIntensity = o.night * 0.7;
        hands[0].rotation.z = -(o.hour % 12) / 12 * Math.PI * 2;
        hands[1].rotation.z = -(o.hour % 1) * Math.PI * 2;
      },
    };
  };
})(window.G = window.G || {});
