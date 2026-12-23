/*
 * 街景與室內共用的角色：低面數卡通人物與車輛。
 * 模型用 tools/blender 的腳本產生，資料在 js/assets/models.js（G.MODELS）。
 *
 * 人物：整個人是一個網格，每個頂點記著自己屬於哪個關節、哪個顏色槽；著色器依每個人的姿勢轉動手腳，
 *       所以不管多少人都只畫一次，也不用骨架動畫。
 * 車輛：轎車、計程車、休旅車、廂型車、公車、機車。車漆每台不同色、輪子會轉、車燈自己發光並跟著日夜變亮。
 */
(function (G) {
  'use strict';
  const U = G.U, M3 = G.M3;
  const noop = () => {};

  /* ---------- 模型資料 ---------- */
  const raw = {};
  const bytes = (b64) => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  function decode(name) {
    if (raw[name]) return raw[name];
    const m = G.MODELS[name];
    const p16 = new Int16Array(bytes(m.pos).buffer), c8 = bytes(m.col);
    const pos = new Float32Array(m.v * 3), col = new Float32Array(m.v * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = p16[i] / 32767 * m.size;
    /* 顏色先轉線性再乘上 Blender 算好的陰影，省掉執行時的計算 */
    for (let i = 0; i < m.v; i++) for (let k = 0; k < 3; k++) col[i * 3 + k] = lin(c8[i * 4 + k] / 255) * (c8[i * 4 + 3] / 255);
    return (raw[name] = { pos, col, nor: new Int8Array(bytes(m.nor).buffer), info: bytes(m.info), idx: new Uint16Array(bytes(m.idx).buffer), v: m.v });
  }
  function geometry(T, d) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(d.nor, 3, true));
    g.setAttribute('color', new T.BufferAttribute(d.col, 3));
    g.setAttribute('aInfo', new T.BufferAttribute(d.info, 3));
    g.setIndex(new T.BufferAttribute(d.idx, 1));
    return g;
  }
  /** 別的場景（晶圓廠機台）拿單一模型的網格來用 */
  M3.modelGeo = (T, name) => geometry(T, decode(name));
  /** 把幾個零件合併成一個網格：[{d, at:[x, y, z], flip}]，flip = 繞 y 轉 180 度 */
  function merge(list) {
    let nv = 0, ni = 0;
    for (const q of list) { nv += q.d.v; ni += q.d.idx.length; }
    const o = { pos: new Float32Array(nv * 3), col: new Float32Array(nv * 3), nor: new Int8Array(nv * 3), info: new Uint8Array(nv * 3), idx: new Uint16Array(ni), v: nv };
    let v = 0, k = 0;
    for (const { d, at, flip } of list) {
      const s = flip ? -1 : 1;
      for (let i = 0; i < d.v; i++) {
        const a = i * 3, b = (v + i) * 3;
        for (let j = 0; j < 3; j++) { const sg = j === 1 ? 1 : s; o.pos[b + j] = d.pos[a + j] * sg + (at ? at[j] : 0); o.nor[b + j] = d.nor[a + j] * sg; o.col[b + j] = d.col[a + j]; o.info[b + j] = d.info[a + j]; }
      }
      for (let i = 0; i < d.idx.length; i++) o.idx[k + i] = d.idx[i] + v;
      v += d.v; k += d.idx.length;
    }
    return o;
  }

  /** 繞 y 轉 ry、等比例 s 的矩陣，寫進第 i 個位置 */
  function yaw(im, i, x, y, z, ry, s) {
    const M = im.instanceMatrix.array, o = i * 16, c = Math.cos(ry) * s, d = Math.sin(ry) * s;
    M[o] = c; M[o + 1] = 0; M[o + 2] = -d; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = d; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
  }

  /* ---------- 人物 ---------- */
  const SHIRT = ['#5aa9f0', '#e8e4dc', '#43c59e', '#f2c14e', '#8f7cf0', '#e86fa8', '#2f3a44', '#c85a4a', '#9aa7ad', '#3f6f8f', '#f0823a', '#6d8f5a', '#ff6b6b', '#4ecdc4'];
  const OFFICE = ['#e8edf2', '#cfe0f0', '#5a7ea6', '#2f3a44', '#8b98a3', '#e8e4dc', '#6f8f86', '#b9a8c9'];
  const PANTS = ['#2b3238', '#3a4a66', '#4d4a45', '#1f2327', '#6b7780', '#8a6a4e'];
  const SKIN = ['#f1c9a5', '#e0ac85', '#c68b65', '#8d5a3f', '#f6d7bd'];
  const HAIR = ['#2a211c', '#3b2a20', '#1b1b1d', '#2a211c', '#3b2a20', '#1b1b1d', '#241c18', '#4a3122', '#5a3b26', '#7a5230', '#c8a165', '#8a3b2a', '#d9d4cc'];   /* 深色頭髮佔多數 */
  const HATS = ['#b33a3a', '#2f5d8a', '#e8e8e8', '#3f6f48', '#f2c14e', '#2b2f33'];
  const HELM = ['#e8e8e8', '#2b2f33', '#b33a3a', '#f2c14e', '#2f5d8a'];
  const STYLE = { short: 1, bob: 2, tail: 3, hat: 4, helmet: 5, chef: 6, suit: 7 };
  const BAG = 8, LONG = 16, SHORTS = 32;
  const hx = (s) => parseInt(s.slice(1), 16);
  /**
   * 隨機一個人的長相；opt：kid 小孩、office 上班族、sport 運動服、rider 騎士（安全帽）、bag 背包機率
   * 制服：style 指定造型（chef 廚師、suit 無塵衣、hat 帽子）、top / bottom / hat 指定顏色、long 長袖
   * rnd：亂數函式（室內的人用固定種子，每次進同一層樓看到的都是同一批人）
   */
  function look(opt) {
    opt = opt || {};
    const rnd = opt.rnd || Math.random, pick = (a) => a[Math.floor(rnd() * a.length)];
    const r = rnd();
    const st = opt.style || (opt.rider ? 'helmet' : r < 0.42 ? 'short' : r < 0.62 ? 'bob' : r < 0.82 ? 'tail' : opt.office ? 'short' : 'hat');
    const long = opt.long || st === 'suit' ? 1 : opt.office ? 0.8 : opt.sport ? 0 : 0.35, shorts = opt.sport ? 0.85 : opt.office || opt.style ? 0 : opt.kid ? 0.5 : 0.15;
    const c = [hx(opt.top || pick(opt.office ? OFFICE : SHIRT)), hx(opt.bottom || pick(PANTS)), hx(pick(SKIN)), hx(opt.hat || pick(st === 'hat' ? HATS : st === 'helmet' ? HELM : HAIR))];
    if (st === 'suit') { c[0] = c[1] = hx('#f4f7fa'); c[2] = hx('#7fb4dc'); }   /* 無塵衣從頭包到腳，露出來的只有手套 */
    if (st === 'suit' || st === 'chef') c[3] = hx('#f6f6f2');   /* 最遠的版本頭上只有一個顏色：頭套、廚師帽都是白的 */
    return {
      c,
      bits: STYLE[st] + (rnd() < (opt.bag || 0) ? BAG : 0) + (rnd() < long ? LONG : 0) + (rnd() < shorts ? SHORTS : 0),
      head: opt.kid ? 1.2 : 1,
    };
  }
  /** 固定種子的亂數（mulberry32） */
  const seeded = (a) => () => { a = (a + 0x6D2B79F5) | 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };

  const HIP = 0.64;     /* 髖關節高度：坐下時用它換算坐墊高度 */
  /**
   * 姿勢：算出每個關節的角度（弧度，正 = 往前抬 / 往前彎），放進共用的 P 再交給 people.add()。
   * gait = 走路的相位，由實際移動距離推算，所以腳不會在地上滑。
   */
  const P = { hl: 0, hr: 0, kl: 0, kr: 0, sl: 0, sr: 0, el: 0, er: 0, lean: 0, nod: 0, dy: 0 };
  function pose(kind, gait, t, ph) {
    P.hl = P.hr = P.kl = P.kr = P.sl = P.sr = P.lean = P.nod = P.dy = 0; P.el = P.er = 0.15;
    const sn = Math.sin(gait), cs = Math.cos(gait);
    switch (kind) {
      case 'walk': {
        const A = 0.48;
        P.hl = A * sn; P.hr = -A * sn;
        P.kl = 0.06 + 0.75 * Math.max(0, cs); P.kr = 0.06 + 0.75 * Math.max(0, -cs);
        P.sl = -0.42 * sn; P.sr = 0.42 * sn; P.el = 0.25 + 0.15 * Math.max(0, -sn); P.er = 0.25 + 0.15 * Math.max(0, sn);
        P.lean = 0.04; P.dy = -HIP * (1 - Math.cos(A * sn));
        break;
      }
      case 'run': {
        const A = 0.8;
        P.hl = 0.15 + A * sn; P.hr = 0.15 - A * sn;
        P.kl = 0.25 + 1.35 * Math.max(0, cs); P.kr = 0.25 + 1.35 * Math.max(0, -cs);
        P.sl = -0.85 * sn; P.sr = 0.85 * sn; P.el = P.er = 1.45;
        P.lean = 0.2; P.dy = -0.05 + 0.07 * Math.abs(cs);
        break;
      }
      case 'sit': P.hl = 1.42; P.hr = 1.36; P.kl = 1.35; P.kr = 1.25; P.sl = P.sr = 0.5; P.el = P.er = 0.65; P.lean = -0.06; P.nod = 0.08 * Math.sin(t * 0.7 + ph); break;
      case 'swing': P.hl = P.hr = 1.35; P.kl = P.kr = 0.9 + 0.55 * Math.sin(t * 2.1 + ph); P.sl = P.sr = 1.5; P.el = P.er = 1.1; break;
      case 'ride': P.hl = P.hr = 1.13; P.kl = P.kr = 1.13; P.sl = P.sr = 0.97; P.el = P.er = 0.08; P.lean = 0.2; P.nod = -0.15 + 0.05 * Math.sin(t * 0.9 + ph); break;
      case 'bend': { const b = Math.sin(t * 1.5 + ph) * 0.1; P.hl = 0.5; P.hr = 0.35; P.kl = 0.95; P.kr = 0.8; P.lean = 0.85 + b; P.nod = -0.2; P.sl = 0.75 + b * 3; P.sr = 0.6 - b * 3; P.el = P.er = 0.35; P.dy = -0.075; break; }
      case 'bounce': { const h = Math.abs(Math.sin(t * 3.1 + ph)); P.hl = P.hr = 0.7 * h; P.kl = P.kr = 1.2 * h; P.sl = P.sr = 0.6 + 1.9 * h; break; }
      case 'hoop': { const h = Math.max(0, Math.sin(t * 2.6 + ph)); P.sl = P.sr = 0.5 + 2.2 * h; P.el = P.er = 1.3 - 0.9 * h; P.kl = P.kr = 0.35 * (1 - h); P.hl = P.hr = 0.18 * (1 - h); P.nod = -0.3 * h; P.dy = -0.02 * (1 - h); break; }
      case 'swim': { const k = t * 3.4 + ph, f = 0.28 * Math.sin(t * 9 + ph); P.lean = 1.42; P.nod = -0.75; P.hl = -1.4 + f; P.hr = -1.4 - f; P.kl = P.kr = 0.12; P.sl = k; P.sr = k + Math.PI; P.el = P.er = 0.1; break; }
      case 'talk': { const g = Math.sin(t * 2.2 + ph); P.sr = 0.35 + 0.2 * g; P.er = 1.25 + 0.45 * Math.sin(t * 3.1 + ph * 2); P.sl = 0.1; P.el = 0.5 + 0.35 * Math.max(0, -g); P.nod = 0.07 * g; break; }
      /* ---- 室內 ---- */
      case 'type': { const k = Math.sin(t * 9 + ph * 3) * 0.05 * (Math.sin(t * 0.55 + ph) > -0.4 ? 1 : 0); sitLegs(); P.sl = P.sr = 0.62; P.el = 0.82 + k; P.er = 0.82 - k; P.lean = 0.05; P.nod = 0.07 + 0.05 * Math.sin(t * 0.4 + ph); break; }
      case 'eat': { const u = Math.max(0, Math.sin(t * 1.1 + ph)); sitLegs(); P.sl = 0.55; P.el = 0.8; P.sr = 0.6 + 0.35 * u; P.er = 0.85 + 1.05 * u; P.lean = 0.12; P.nod = 0.2 - 0.12 * u; break; }
      case 'meet': { const g = Math.max(0, Math.sin(t * 0.6 + ph)) * Math.sin(t * 2.3 + ph); sitLegs(); P.sl = 0.6; P.el = 0.85; P.sr = 0.6 + 0.12 * g; P.er = 0.9 + 0.4 * g; P.nod = 0.05 * Math.sin(t * 0.8 + ph); break; }
      case 'lounge': sitLegs(); P.sl = P.sr = 0.35; P.el = P.er = 0.9; P.lean = -0.12; P.nod = 0.15 + 0.06 * Math.sin(t * 0.5 + ph); break;
      case 'cook': { const k = t * 3.2 + ph; P.sr = 0.72 + 0.09 * Math.sin(k); P.er = 0.85 + 0.12 * Math.cos(k); P.sl = 0.5; P.el = 0.95; P.lean = 0.07; P.nod = 0.22; break; }
      case 'serve': { const g = Math.max(0, Math.sin(t * 0.9 + ph)); P.sl = 0.5; P.el = 0.85; P.sr = 0.5 + 0.35 * g; P.er = 0.85 - 0.25 * g; P.lean = 0.05; P.nod = 0.08 * Math.sin(t * 0.7 + ph); break; }
      case 'phone': pose('walk', gait, t, ph); P.sr = 0.62; P.er = 1.25; P.nod = 0.24; break;
      case 'wait': P.sr = 0.62; P.er = 1.25; P.nod = 0.24 + 0.04 * Math.sin(t * 0.6 + ph); P.sl = 0.04; break;
      case 'push': P.sl = P.sr = 0.8; P.el = P.er = 0.4; P.lean = 0.08; P.nod = 0.05 * Math.sin(t * 0.8 + ph); break;
      case 'mop': { const k = Math.sin(t * 3.2 + ph); pose('walk', gait, t, ph); P.sr = 0.7 + 0.1 * k; P.er = 0.6; P.sl = 0.3; P.el = 0.7; P.lean = 0.12; P.nod = 0.2; break; }
      case 'fix': { const k = Math.sin(t * 2.4 + ph); P.sl = 1.0; P.el = 0.6; P.sr = 1.15 + 0.12 * k; P.er = 0.5 - 0.1 * k; P.lean = 0.04; P.nod = -0.04; break; }
      default: { const b = Math.sin(t * 1.3 + ph); P.sl = 0.03 * b; P.sr = -0.03 * b; P.nod = 0.03 * b; }
    }
    return P;
  }
  function sitLegs() { P.hl = P.hr = 1.27; P.kl = P.kr = 1.27; }
  /** 坐在高 h 的椅面上時，腳底座標的 y（配合 sitLegs 的腿） */
  const seatY = (h, s) => h + 0.045 - HIP * (s || 1);
  /** 目前姿勢下手掌的位置（手上拿的手機、拖把用）；參數跟 add() 一樣，right = 右手 */
  function hand(x, y, z, ry, s, right, out) {
    const J = G.MODELS.person;
    let py = 0.655, pz = 0.03, q;
    const turn = (oy, oz, a) => { const c = Math.cos(a), d = Math.sin(a); py -= oy; pz -= oz; q = c * py - d * pz; pz = d * py + c * pz + oz; py = q + oy; };
    turn(J.elbowY, J.elbowZ, -(right ? P.er : P.el));
    turn(J.shoulderY, J.shoulderZ, -(right ? P.sr : P.sl));
    turn(J.hipY, J.hipZ, P.lean);
    const px = (right ? -0.247 : 0.247) * s, c = Math.cos(ry), d = Math.sin(ry);
    out[0] = x + px * c + pz * s * d; out[1] = y + (py + P.dy) * s; out[2] = z - px * d + pz * s * c;
    return out;
  }
  /** 從 a 轉向 b（弧度，走最短的方向）；a = null 表示直接面向 b */
  const turnTo = (a, b, k) => { if (a === null) return b; const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * Math.min(1, k); };
  /** 每走 1 公尺，走路相位要前進多少（s = 身材比例） */
  const strideK = (kind, s) => (kind === 'run' ? 2.3 : 5.3) / s;

  function peopleMaterial(T) {
    const m = M3.kit.std('#ffffff', { roughness: 0.82, metalness: 0, vertexColors: true });
    const J = G.MODELS.person, f = (v) => Number(v).toFixed(4), j = (k) => `vec2(${f(J[k + 'Y'])}, ${f(J[k + 'Z'])})`;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aInfo;   // 關節、顏色槽、造型
          attribute vec4 aLook;   // 上衣、褲子、皮膚、頭髮（0xRRGGBB）
          attribute vec4 aLeg;    // 左髖、右髖、左膝、右膝
          attribute vec4 aArm;    // 左肩、右肩、左肘、右肘
          attribute vec4 aBody;   // 上身前傾、點頭、頭的大小、造型旗標
          vec3 unhex(float h) { float r = floor(h / 65536.0), g = floor((h - r * 65536.0) / 256.0), b = h - r * 65536.0 - g * 256.0; return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
          float flag(float bits, float k) { return mod(floor(bits / k + 0.01), 2.0); }
          void turn(inout vec3 p, inout vec3 n, vec2 o, float a) {
            float c = cos(a), s = sin(a);
            p.yz -= o; p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z) + o;
            n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
          }`)
        .replace('#include <color_vertex>', `
          float slot = aInfo.y, bits = aBody.w;
          vec3 tint = vec3(1.0);
          if (slot > 6.5) tint = unhex(aLook.x).brg;
          else if (slot > 5.5) tint = unhex(flag(bits, 32.0) > 0.5 ? aLook.z : aLook.y);
          else if (slot > 4.5) tint = unhex(flag(bits, 16.0) > 0.5 ? aLook.x : aLook.z);
          else if (slot > 3.5) tint = unhex(aLook.w);
          else if (slot > 2.5) tint = unhex(aLook.z);
          else if (slot > 1.5) tint = unhex(aLook.y);
          else if (slot > 0.5) tint = unhex(aLook.x);
          vColor = color * tint;`)
        .replace('#include <beginnormal_vertex>', `
          vec3 gP = position, objectNormal = normal;
          float bone = aInfo.x;
          if (bone > 1.5 && bone < 5.5) {
            bool R = bone > 3.5;
            if ((bone > 2.5 && !R) || bone > 4.5) turn(gP, objectNormal, ${j('knee')}, R ? aLeg.w : aLeg.z);
            turn(gP, objectNormal, ${j('hip')}, -(R ? aLeg.y : aLeg.x));
          } else {
            if (bone > 5.5) {
              bool R = bone > 7.5;
              if ((bone > 6.5 && !R) || bone > 8.5) turn(gP, objectNormal, ${j('elbow')}, -(R ? aArm.w : aArm.z));
              turn(gP, objectNormal, ${j('shoulder')}, -(R ? aArm.y : aArm.x));
            } else if (bone > 0.5) {
              vec3 nk = vec3(0.0, ${j('neck')});
              gP = nk + (gP - nk) * aBody.z;
              turn(gP, objectNormal, ${j('neck')}, aBody.y);
            }
            turn(gP, objectNormal, ${j('hip')}, aBody.x);
          }
          /* 沒選到的髮型、背包縮成一個點，不會畫出來 */
          float sty = aInfo.z;
          if (sty > 0.5 && (sty < 7.5 ? abs(sty - mod(aBody.w, 8.0)) > 0.5 : flag(aBody.w, 8.0) < 0.5)) gP = vec3(0.0);`)
        .replace('#include <begin_vertex>', 'vec3 transformed = gP;');
    };
    m.customProgramCacheKey = () => 'infraops-people';
    return m;
  }

  /** 離鏡頭這麼遠以內用完整模型，更遠用簡化版（畫面上只剩二、三十個像素高，看不出差別）；人再遠一倍換最精簡的版本 */
  const NEAR = 55;
  const near = (cam, x, y, z, r) => !cam || (x - cam.x) * (x - cam.x) + (y - cam.y) * (y - cam.y) + (z - cam.z) * (z - cam.z) < (r || NEAR) * (r || NEAR);

  /**
   * 一池子的人：每幀 begin(鏡頭位置) → add() × N → end()
   * opt.pick：可以用滑鼠點（放進 userData.pick）；opt.near：多近才用完整模型；opt.camera：給了就不畫鏡頭外的人
   */
  M3.people = (T, max, opt) => {
    opt = opt || {};
    const box = opt.pick ? new T.Box3() : null, hitP = opt.pick ? new T.Vector3() : null, vA = opt.pick ? new T.Vector3() : null;
    /* 手腳是在顯示卡上轉的，滑鼠點選就用每個人的外框（約 0.5 × 1.6 m）來判斷 */
    const rayPick = (L) => (rc, hits) => {
      const M = L.im.instanceMatrix.array;
      for (let i = 0; i < L.n; i++) {
        const o = i * 16, s = M[o + 5];
        vA.set(M[o + 12], M[o + 13], M[o + 14]).applyMatrix4(L.im.matrixWorld);
        box.min.set(vA.x - 0.27 * s, vA.y + 0.1 * s, vA.z - 0.27 * s); box.max.set(vA.x + 0.27 * s, vA.y + 1.64 * s, vA.z + 0.27 * s);
        if (!rc.ray.intersectBox(box, hitP)) continue;
        const d = rc.ray.origin.distanceTo(hitP);
        if (d >= rc.near && d <= rc.far) hits.push({ distance: d, point: hitP.clone(), object: L.im, instanceId: L.id[i] });
      }
    };
    const m = peopleMaterial(T), obj = new T.Group();
    const lods = ['person', 'personLo', 'personXs'].map((name) => {
      const g = geometry(T, decode(name)), A = {};
      for (const k of ['aLook', 'aLeg', 'aArm', 'aBody']) { A[k] = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); A[k].setUsage(T.DynamicDrawUsage); g.setAttribute(k, A[k]); }
      const im = new T.InstancedMesh(g, m, max);
      im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      im.frustumCulled = false; im.raycast = noop; im.count = 0; im.visible = false;
      obj.add(im);
      const L = { g, A, im, n: 0, id: [] };
      if (opt.pick) im.raycast = rayPick(L);
      return L;
    });
    if (opt.pick) { obj.userData.pick = opt.pick; obj.userData.pickPoint = true; }
    const N2 = (opt.near || NEAR) ** 2, eye = opt.camera, fru = eye && new T.Frustum(), pm = eye && new T.Matrix4(), ball = eye && new T.Sphere(new T.Vector3(), 1.2);
    let cam = null;
    return {
      obj,
      begin(c) {
        for (const L of lods) L.n = 0;
        cam = c || null;
        if (!eye) return;
        eye.updateMatrixWorld();
        fru.setFromProjectionMatrix(pm.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).multiply(obj.matrixWorld));
      },
      /** (x, y, z) = 腳底、ry = 面向、s = 身材；Q = pose() 算出的關節角度、id = 點選時回傳的編號 */
      add(x, y, z, ry, s, lk, Q, id) {
        if (eye) { ball.center.set(x, y + 0.85, z); if (!fru.intersectsSphere(ball)) return; }
        const d2 = cam ? (x - cam.x) * (x - cam.x) + (y - cam.y) * (y - cam.y) + (z - cam.z) * (z - cam.z) : 0, L = lods[d2 < N2 ? 0 : d2 < N2 * 4 ? 1 : 2];
        if (L.n >= max) return;
        L.id[L.n] = id;
        yaw(L.im, L.n, x, y + Q.dy * s, z, ry, s);
        const k = L.n++ * 4, A = L.A, g = A.aLeg.array, a = A.aArm.array, b = A.aBody.array;
        A.aLook.array.set(lk.c, k);
        g[k] = Q.hl; g[k + 1] = Q.hr; g[k + 2] = Q.kl; g[k + 3] = Q.kr;
        a[k] = Q.sl; a[k + 1] = Q.sr; a[k + 2] = Q.el; a[k + 3] = Q.er;
        b[k] = Q.lean; b[k + 1] = Q.nod; b[k + 2] = lk.head; b[k + 3] = lk.bits;
      },
      /** 坐在機車上的人；(x, y, z)、ry 跟機車一樣，坐墊位置對應 tools/blender/scooter.py 的 SEAT */
      rider(x, y, z, ry, lk, t) { this.add(x - Math.sin(ry) * 0.24, y + 0.84 - HIP, z - Math.cos(ry) * 0.24, ry, 1, lk, pose('ride', 0, t, lk.c[0] % 7)); },
      end() {
        for (const L of lods) {
          L.im.count = L.n; L.im.visible = L.n > 0;
          if (!L.n) continue;
          L.im.instanceMatrix.needsUpdate = true;
          for (const k in L.A) L.A[k].needsUpdate = true;
        }
      },
      dispose() { for (const L of lods) L.g.dispose(); m.dispose(); },
    };
  };
  Object.assign(M3.people, { look, pose, strideK, HIP, seeded, seatY, hand, turnTo });

  /* ---------- 車輛 ---------- */
  /* 顏色槽：1 車漆（每台不同色）、8 頭燈、9 尾燈、10 自己會亮的招牌；glow = {head, tail} 是 THREE.Color，不給就是熄燈 */
  function carMaterial(glow) {
    const m = M3.kit.std('#ffffff', { roughness: 0.45, metalness: 0.08, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      if (glow) { sh.uniforms.uHead = { value: glow.head }; sh.uniforms.uTail = { value: glow.tail }; }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 aInfo;${glow ? '\nuniform vec3 uHead, uTail;\nvarying vec4 vGlow;' : ''}`)
        .replace('#include <color_vertex>', `
          vColor = color;
          #ifdef USE_INSTANCING_COLOR
            if (abs(aInfo.y - 1.0) < 0.5) vColor *= instanceColor;   // 只有車漆跟著每台車變色，玻璃、輪胎維持原色
          #endif
          ${glow ? 'vGlow = aInfo.y > 9.5 ? vec4(color, 1.0) : aInfo.y > 8.5 ? vec4(uTail, 1.0) : aInfo.y > 7.5 ? vec4(uHead, 1.0) : vec4(0.0);' : ''}`);
      if (glow) sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGlow;')
        .replace('#include <tonemapping_fragment>', 'if (vGlow.a > 0.5) gl_FragColor.rgb = vGlow.rgb;   // 車燈自己發光，不受光影和夜晚調暗影響\n#include <tonemapping_fragment>');
    };
    m.customProgramCacheKey = () => (glow ? 'infraops-car-glow' : 'infraops-car');
    return m;
  }
  /**
   * 一池子的車：每幀 begin(鏡頭位置) → add() × N → end()。
   * kinds：sedan 轎車、taxi 計程車、suv 休旅車、van 廂型車、bus 公車、scooter 機車。
   * 近的車用完整模型，四個輪子另外畫（會轉）；遠的車用簡化版，輪子直接做在車身上。
   * near：多近才用完整模型；pick：車種 → 點選資料（不給就不能點）
   */
  M3.vehicles = (T, { kinds, max, glow, near: far, pick }) => {
    /* r128 的材質不能同時給有 / 沒有 instanceColor 的網格用，所以輪子另開一份 */
    const m = carMaterial(glow), wm = carMaterial(null), obj = new T.Group(), geos = [], pools = [];
    const pool = (d, mat, n, colored) => {
      const g = geometry(T, d), im = new T.InstancedMesh(g, mat, n);
      geos.push(g);
      im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      im.frustumCulled = false; im.raycast = noop; im.count = 0; im.visible = false;
      if (colored) { im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); im.instanceColor.setUsage(T.DynamicDrawUsage); }
      obj.add(im);
      const L = { im, n: 0, id: [] };
      pools.push(L);
      return L;
    };
    /* 點選用每台車的外框判斷，不必逐一檢查三角面 */
    const m4 = pick && new T.Matrix4(), inv = pick && new T.Matrix4(), ray = pick && new T.Ray(), hitP = pick && new T.Vector3();
    const pickable = (L, kind) => {
      L.im.geometry.computeBoundingBox();
      L.im.userData.pick = pick(kind); L.im.userData.pickPoint = true;
      L.im.raycast = (rc, hits) => {
        for (let i = 0; i < L.n; i++) {
          L.im.getMatrixAt(i, m4); m4.premultiply(L.im.matrixWorld); inv.copy(m4).invert();
          if (!ray.copy(rc.ray).applyMatrix4(inv).intersectBox(L.im.geometry.boundingBox, hitP)) continue;
          const point = hitP.clone().applyMatrix4(m4), distance = rc.ray.origin.distanceTo(point);
          if (distance >= rc.near && distance <= rc.far) hits.push({ distance, point, object: L.im, instanceId: L.id[i] });
        }
      };
    };
    const K = {};
    for (const k of kinds) {
      const base = k === 'taxi' ? 'sedan' : k, sign = k === 'taxi' ? [{ d: decode('taxiSign') }] : [];
      const body = (name) => (sign.length ? merge([{ d: decode(name) }, ...sign]) : decode(name));
      K[k] = { w: G.MODELS[base].wheels, hi: pool(body(base), m, max, true), lo: pool(body(base + 'Lo'), m, max, true) };
      if (pick) { pickable(K[k].hi, k); pickable(K[k].lo, k); }
    }
    const wheel = pool(decode('wheel'), wm, max * 4, false), R0 = G.MODELS.wheel.r;
    let cam = null;
    return {
      obj,
      begin(c) { cam = c || null; for (const L of pools) L.n = 0; },
      /**
       * (x, y, z) = 車身中心的地面位置、ry = 車頭方向、col = THREE.Color、dist = 已經開了多遠（換算輪子轉角）
       * pitch = 車頭抬起的角度（上下坡用）、id = 點選時回傳的編號
       */
      add(kind, x, y, z, ry, col, dist, pitch, id) {
        const V = K[kind], isHi = near(cam, x, y, z, far), L = isHi ? V.hi : V.lo;
        if (L.n >= max) return;
        /* 車身的三個方向：右手邊 (C, 0, -D)、往上 (ux, cp, uz)、車頭 (fx, sp, fz) */
        const C = Math.cos(ry), D = Math.sin(ry), cp = pitch ? Math.cos(pitch) : 1, sp = pitch ? Math.sin(pitch) : 0;
        const ux = -D * sp, uz = -C * sp, fx = D * cp, fz = C * cp;
        const B = L.im.instanceMatrix.array, q = L.n * 16;
        B[q] = C; B[q + 1] = 0; B[q + 2] = -D; B[q + 3] = 0; B[q + 4] = ux; B[q + 5] = cp; B[q + 6] = uz; B[q + 7] = 0;
        B[q + 8] = fx; B[q + 9] = sp; B[q + 10] = fz; B[q + 11] = 0; B[q + 12] = x; B[q + 13] = y; B[q + 14] = z; B[q + 15] = 1;
        L.id[L.n] = id;
        L.im.instanceColor.array.set([col.r, col.g, col.b], L.n++ * 3);
        if (!isHi) return;
        const [r, wk, wx, wz] = V.w, k = r / R0, M = wheel.im.instanceMatrix.array;
        const a = (dist / r) % (Math.PI * 2), c = Math.cos(a) * k, d = Math.sin(a) * k;
        for (let i = 0; i < 4; i++) {
          const sd = i & 1 ? -1 : 1, lx = sd * wx, lz = wz[i >> 1], o = wheel.n++ * 16;
          /* 局部座標軸：X = 輪軸朝外、Y / Z = 轉了 a 角的輪面；再跟著車身轉 */
          M[o] = C * sd * wk; M[o + 1] = 0; M[o + 2] = -D * sd * wk; M[o + 3] = 0;
          M[o + 4] = ux * c + fx * d; M[o + 5] = cp * c + sp * d; M[o + 6] = uz * c + fz * d; M[o + 7] = 0;
          M[o + 8] = (fx * c - ux * d) * sd; M[o + 9] = (sp * c - cp * d) * sd; M[o + 10] = (fz * c - uz * d) * sd; M[o + 11] = 0;
          M[o + 12] = x + C * lx + ux * r + fx * lz; M[o + 13] = y + cp * r + sp * lz; M[o + 14] = z - D * lx + uz * r + fz * lz; M[o + 15] = 1;
        }
      },
      end() {
        for (const L of pools) {
          L.im.count = L.n; L.im.visible = L.n > 0;
          if (!L.n) continue;
          L.im.instanceMatrix.needsUpdate = true;
          if (L.im.instanceColor) L.im.instanceColor.needsUpdate = true;
        }
      },
      dispose() { for (const g of geos) g.dispose(); m.dispose(); wm.dispose(); },
    };
  };
  /** 停著不動的車（熄燈）：set() 給清單，lod(鏡頭位置) 只在有車換遠近版本時才重排；opt：near、pick 同 M3.vehicles */
  M3.parked = (T, max, kinds, opt) => {
    const V = M3.vehicles(T, Object.assign({ kinds, max }, opt)), far = opt && opt.near;
    let list = [], sig = '';
    return {
      obj: V.obj,
      /** items：[{kind, x, y, z, ry, col, id}] */
      set(items) { list = items; sig = ''; },
      lod(cam) {
        const s = 'L' + list.map((p) => (near(cam, p.x, p.y, p.z, far) ? 1 : 0)).join('');
        if (s === sig) return;
        sig = s;
        V.begin(cam);
        for (const p of list) V.add(p.kind, p.x, p.y, p.z, p.ry, p.col, 0, 0, p.id);
        V.end();
      },
      dispose: V.dispose,
    };
  };
})(window.G = window.G || {});
