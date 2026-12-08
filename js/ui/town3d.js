/* 3D 大樓周邊的城鎮：像模擬人生那樣，一整個有人在生活的社區。
 * 棋盤狀的街道（人行道、斑馬線、行道樹、路燈），一百多戶獨棟住宅（車庫、前院花圃、圍籬、信箱，
 * 後院的泳池 / 彈跳床 / 鞦韆 / 狗屋 / 菜園），以及集合住宅、新曜國小、好鄰居超市、湖濱公園、
 * 廟口夜市、社區運動中心、河堤綠帶，還有大道對面街廓一樓的店面。
 * 居民會散步、慢跑、遛狗、在路邊聊天（頭上冒出小圖示）、整理花圃、在後院玩水跳彈跳床；
 * 小孩下課在操場跑，傍晚有人打籃球、逛夜市。車子早上開出車庫上班、傍晚開回家，
 * 路口一次只讓一台車通過，穿越新曜大道時會等大道上的車（大道上的車也會讓已經進路口的車）。
 * 單位：公尺，範圍 x −250 ~ 250、z −290 ~ 11（前緣是大樓剖面的切面）。
 * 大道 z > −70 那一段、大樓旁的公園與對面街廓本身由 city3d.js 負責。
 * 跟 city3d 一樣：人數與車流跟著遊戲時間，動作用真實時間播放（遊戲暫停時仍然會動）。
 */
(function (G) {
  'use strict';
  const U = G.U, M3 = G.M3;
  const noop = () => {};
  /** 固定種子的亂數：每次載入的城鎮（房子、住戶）都一樣 */
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 版面 ---------- */
  const BX0 = -250, BX1 = 250, BZ0 = -290, BZ1 = 11, SW = 3, Y0 = 0.16;
  /** 南北向道路（x 固定，lo / hi = z 範圍）；新曜大道 z > −70 那段由 city3d 畫 */
  const NS = [
    { id: 'L1', name: '松柏路', c: -150, w: 8, lo: BZ0, hi: BZ1 },
    { id: 'AV', name: '新曜大道', c: -40, w: 14, lo: BZ0, hi: -70, avenue: true },
    { id: 'M1', name: '杏林路', c: 50, w: 8, lo: BZ0, hi: -78 },
    { id: 'L2', name: '楓香路', c: 150, w: 8, lo: BZ0, hi: BZ1 },
  ];
  /** 東西向道路（z 固定，lo / hi = x 範圍） */
  const EW = [
    { id: 'R1', name: '光明街', c: -82, w: 8, lo: BX0, hi: BX1 },
    { id: 'R2', name: '和平街', c: -144, w: 8, lo: BX0, hi: BX1 },
    { id: 'R3', name: '幸福街', c: -206, w: 8, lo: BX0, hi: BX1 },
    { id: 'R4', name: '河堤街', c: -268, w: 8, lo: BX0, hi: BX1 },
    { id: 'RE', name: '楓林巷', c: -32, w: 8, lo: 146, hi: BX1 },
  ];
  NS.forEach((r) => { r.ew = false; });
  EW.forEach((r) => { r.ew = true; });
  /* 街廓（不含人行道）；ring = 四邊人行道寬（n = −z 那一側、s = +z 那一側） */
  const COLS = [[BX0, -157, 0, SW], [-143, -51, SW, 4], [-29, 43, 4, SW], [57, 143, SW, SW], [157, BX1, SW, 0]];
  const ROWS = [[-137, -89], [-199, -151], [-261, -213]];
  const USE = [['homes', 'homes', 'school', 'homes', 'homes'], ['homes', 'lake', 'homes', 'homes', 'homes'], ['homes', 'homes', 'sports', 'homes', 'homes']];
  const BLOCKS = [
    { x0: BX0, x1: -157, z0: -75, z1: BZ1, use: 'apts', ring: { e: SW, n: SW } },
    { x0: -143, x1: -84, z0: -75, z1: BZ1, use: 'nightmkt', ring: { w: SW, n: SW } },
    { x0: 90, x1: 143, z0: -75, z1: BZ1, use: 'super', ring: { e: SW, n: SW } },
    { x0: 157, x1: BX1, z0: -75, z1: -39, use: 'homes', ring: { w: SW, n: SW, s: SW }, faces: ['s'] },
    { x0: 157, x1: BX1, z0: -25, z1: BZ1, use: 'homes', ring: { w: SW, n: SW }, faces: ['n'] },
  ];
  ROWS.forEach(([z0, z1], r) => COLS.forEach(([x0, x1, w, e], c) => BLOCKS.push({ x0, x1, z0, z1, use: USE[r][c], ring: { w, e, n: SW, s: SW } })));
  COLS.forEach(([x0, x1, w, e]) => BLOCKS.push({ x0, x1, z0: BZ0, z1: -275, use: 'green', ring: { w, e, s: SW } }));
  /* 大樓園區後面那一圈：大道兩側人行道延伸、光明街南側人行道、園區圍籬草地 */
  const PAVE = [[-84, -47, -78, -70], [-33, 90, -78, -75], [-33, -29, -75, -70]];
  const STRIP = [-29, 90, -75, -70];

  const WALL = ['#f3e3c3', '#e9d1b8', '#cfe0e8', '#d8e8d0', '#f2d0cf', '#ececec', '#f0e2a8', '#c9b8a6', '#b9c7d6', '#e8c8a0', '#d6c4e0', '#f5efe3'];
  const ROOF = ['#b5553c', '#4a5560', '#5b4636', '#5d7186', '#4f6b4a', '#9c3b32', '#3a3f45', '#7a5a44', '#8a4b5a'];
  const DOOR = ['#9c2f2f', '#2f4f7a', '#2f6b4a', '#f2f2f2', '#7a5236', '#d8a039', '#3a3a3a'];
  const FLOWER = ['#e84a5f', '#ffb84d', '#f7e04a', '#b46bd6', '#ff8fb1', '#ffffff', '#ff6b3d'];
  const CARC = ['#e8e8e8', '#2b2f33', '#8a959e', '#b33a3a', '#2f5d8a', '#d9d4c7', '#3f6f48', '#c0c6cb', '#f2c14e', '#7a2f2f'];
  const SUR = ['陳', '林', '黃', '張', '李', '王', '吳', '劉', '蔡', '楊', '許', '鄭', '謝', '郭', '洪', '曾', '邱', '廖', '賴', '周', '葉', '蘇', '莊', '呂', '江', '何', '蕭', '羅', '高', '潘'];
  const SHIRT = ['#5aa9f0', '#e8e4dc', '#43c59e', '#f2c14e', '#8f7cf0', '#e86fa8', '#2f3a44', '#c85a4a', '#9aa7ad', '#3f6f8f', '#f0823a', '#6d8f5a', '#ff6b6b', '#4ecdc4'];
  const PANTS = ['#2b3238', '#3a4a66', '#4d4a45', '#1f2327', '#6b7780', '#8a6a4e'];
  const SKIN = ['#f1c9a5', '#e0ac85', '#c68b65', '#8d5a3f', '#f6d7bd'];
  /* 頭上冒出來的小圖示（聊天、下課、打球、逛夜市…） */
  const EMO = ['☕', '🐶', '⚽', '🍜', '📱', '🌧️', '😂', '❤️', '🎵', '🛒', '📶', '💡', '🍖', '🏀', '🍢', '🌸', '📚', '🙏'];
  const TALK = [0, 1, 3, 4, 5, 6, 7, 8, 10, 11, 15, 16];
  const NM_FOOD = ['雞排', '珍珠奶茶', '蚵仔煎', '臭豆腐', '烤玉米', '刈包', '地瓜球', '滷味', '大腸包小腸', '鹽酥雞', '豆花', '烤魷魚', '炒米粉', '甘蔗汁', '車輪餅', '彈珠台'];
  const SHOPS = ['轉角咖啡', '好鄰居便利商店', '麵包工坊', '花店', '書店', '拉麵屋', '藥局', '洗衣店', '眼鏡行', '早餐店', '手搖飲', '文具行', '電器行', '髮廊', '牙醫診所', '水果行'];

  M3.town = (api, ctx) => {
    const T = api.T, K = M3.kit;
    const city = ctx && ctx.city;
    const R = rng(20261208), R2 = rng(77);
    const rr = (a, b) => a + R() * (b - a);
    const pickR = (arr) => arr[Math.floor(R() * arr.length)];
    const root = new T.Group();
    const dummy = new T.Object3D();
    const own = [];
    const keep = (x) => { own.push(x); return x; };
    const colCache = new Map();
    const CC = (hex) => { let c = colCache.get(hex); if (!c) { c = K.col(hex); colCache.set(hex, c); } return c; };
    const add = (o, pick) => { if (pick) o.userData.pick = pick; else o.raycast = noop; root.add(o); return o; };
    const std = (hex, o) => keep(K.std(hex, Object.assign({ metalness: 0, roughness: 0.85 }, o || {})));
    const basic = (hex, o) => keep(new T.MeshBasicMaterial(Object.assign({ color: K.col(hex) }, o || {})));
    const texM = (t, o) => keep(K.texMat(t, Object.assign({ metalness: 0, roughness: 0.92 }, o || {})));
    const FONT = '"Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif';
    function canvasTex(w, h, draw, rep) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new T.CanvasTexture(c);
      t.encoding = T.sRGBEncoding;
      t.anisotropy = 8;
      if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
      return keep(t);
    }
    const label = (g, s, x, y, size, color, weight) => { g.font = `${weight || 800} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
    function rrect(g, x, y, w, h, r) {
      g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    }

    /* ---------- 共用幾何 ---------- */
    const unit = keep(new T.BoxGeometry(1, 1, 1));
    const cylG = keep(new T.CylinderGeometry(1, 1, 1, 12));
    const icoG = keep(new T.IcosahedronGeometry(1, 1));
    const ico0 = keep(new T.IcosahedronGeometry(1, 0));
    const coneG = keep(new T.ConeGeometry(1, 1, 8));
    const planeV = keep(new T.PlaneGeometry(1, 1));
    const planeH = keep(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    const torusG = keep(new T.TorusGeometry(1, 0.05, 6, 24).rotateX(Math.PI / 2));
    /** 屋頂：底面 1 × 1、高 1，屋脊沿 x；ridge = 屋脊長（1 = 山牆兩坡頂、0.5 = 四坡頂） */
    function roofGeo(ridge) {
      const r = ridge / 2;
      const A = [-0.5, 0, 0.5], B = [0.5, 0, 0.5], Cq = [0.5, 0, -0.5], D = [-0.5, 0, -0.5], P1 = [-r, 1, 0], P2 = [r, 1, 0];
      const tris = [A, B, P2, A, P2, P1, Cq, D, P1, Cq, P1, P2, D, A, P1, B, Cq, P2];
      const g = keep(new T.BufferGeometry());
      g.setAttribute('position', new T.Float32BufferAttribute([].concat(...tris), 3));
      g.computeVertexNormals();
      return g;
    }
    const gableG = roofGeo(1), hipG = roofGeo(0.5);

    function place(x, y, z, sx, sy, sz, ry, rx) {
      dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(rx || 0, ry || 0, 0, 'YXZ');
      dummy.updateMatrix();
    }
    /* 靜態的大量小物件：先收集 [x, y, z, sx, sy, sz, ry, 顏色, rx]，最後一次建成 InstancedMesh */
    const I = {};
    const put = (k, x, y, z, sx, sy, sz, ry, col, rx) => { (I[k] || (I[k] = [])).push([x, y, z, sx, sy, sz, ry || 0, col, rx || 0]); return I[k].length - 1; };
    function build(k, g, m, pick) {
      const items = I[k] || [];
      if (!items.length) return null;
      const im = new T.InstancedMesh(g, m, items.length);
      im.frustumCulled = false;
      const colored = items.some((it) => it[7]);
      items.forEach((it, i) => {
        place(it[0], it[1], it[2], it[3], it[4], it[5], it[6], it[8]);
        im.setMatrixAt(i, dummy.matrix);
        if (colored) im.setColorAt(i, CC(it[7] || '#ffffff'));
      });
      return add(im, pick);
    }
    /** 會動的 InstancedMesh（人、車、狗…）：一開始全部藏起來 */
    function dyn(g, m, n, colors) {
      const im = new T.InstancedMesh(g, m, n);
      im.frustumCulled = false;
      im.raycast = noop;
      for (let i = 0; i < n; i++) { place(0, -60, 0, 0, 0, 0); im.setMatrixAt(i, dummy.matrix); if (colors) im.setColorAt(i, CC(colors(i))); }
      root.add(im);
      return im;
    }
    function setI(im, i, x, y, z, sx, sy, sz, ry, rx) { place(x, y, z, sx, sy, sz, ry, rx); im.setMatrixAt(i, dummy.matrix); }
    const hideI = (im, i) => setI(im, i, 0, -60, 0, 0, 0, 0);
    /** 平鋪在地上的長方形（同一種材質合併成一個網格，UV 用世界座標所以貼圖會連續） */
    function quads() {
      const p = [], uv = [], ix = [];
      return {
        add(x0, x1, z0, z1, y, uvf) {
          const n = p.length / 3;
          for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) { p.push(x, y, z); const t = uvf ? uvf(x, z) : [x / 4, z / 4]; uv.push(t[0], t[1]); }
          ix.push(n, n + 1, n + 2, n, n + 2, n + 3);
        },
        mesh(m, pick) {
          if (!p.length) return null;
          const g = keep(new T.BufferGeometry());
          g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
          g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
          const nn = new Float32Array(p.length);
          for (let i = 1; i < nn.length; i += 3) nn[i] = 1;
          g.setAttribute('normal', new T.BufferAttribute(nn, 3));
          g.setIndex(ix);
          return add(new T.Mesh(g, m), pick);
        },
      };
    }
    /** 直立的看板（共用一張圖集）合併成一個網格：{x, y, z, w, h, ry, uv:[u0, v0, u1, v1]}（ry = 0 時面向 +z） */
    function signMesh(list, m, pick) {
      if (!list.length) return null;
      const p = [], uv = [], ix = [];
      for (const s of list) {
        const n = p.length / 3, c = Math.cos(s.ry || 0), sn = Math.sin(s.ry || 0);
        for (const [lx, ly] of [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]]) p.push(s.x + lx * c, s.y + ly, s.z - lx * sn);
        const [u0, v0, u1, v1] = s.uv;
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        ix.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const g = keep(new T.BufferGeometry());
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      return add(new T.Mesh(g, m), pick);
    }
    function atlas(names, cw, ch, cols, draw) {
      const rows = Math.ceil(names.length / cols);
      const tex = canvasTex(cw * cols, ch * rows, (g) => names.forEach((s, i) => { g.save(); g.translate((i % cols) * cw, Math.floor(i / cols) * ch); draw(g, s, cw, ch, i); g.restore(); }));
      return { tex, uv: (i) => { const c = i % cols, r = Math.floor(i / cols); return [c / cols, 1 - (r + 1) / rows, (c + 1) / cols, 1 - r / rows]; } };
    }

    /* ---------- 貼圖與材質 ---------- */
    const speckle = (base, dots, n, px) => canvasTex(px, px, (g) => { g.fillStyle = base; g.fillRect(0, 0, px, px); for (let i = 0; i < n; i++) { g.fillStyle = dots[i % dots.length]; g.fillRect(R2() * px, R2() * px, 1.5, 1.5); } }, true);
    const lawnT = speckle('#4a7c47', ['#56894f', '#3f6d3d', '#5f9657', '#44753f'], 2600, 128);
    const asphT = speckle('#34393e', ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.14)'], 700, 64);
    const concT = speckle('#bdb9b0', ['#c8c4bb', '#b1ada4'], 500, 64);
    const soilT = speckle('#6a4a33', ['#5a3e2a', '#7a573d'], 500, 64);
    const asphDraw = (g, w, h) => { g.fillStyle = '#34393e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.14)'; g.fillRect(R2() * w, R2() * h, 1.5, 1.5); } };
    const laneT = canvasTex(64, 64, (g) => { asphDraw(g, 64, 64); g.fillStyle = '#e8ecef'; g.fillRect(2, 0, 1.4, 64); g.fillRect(60.6, 0, 1.4, 64); g.fillRect(31.2, 0, 1.6, 30); }, true);
    const aveT = canvasTex(140, 90, (g) => {
      asphDraw(g, 140, 90);
      g.fillStyle = '#e0b83a'; g.fillRect(67.8, 0, 1.6, 90); g.fillRect(70.6, 0, 1.6, 90);
      g.fillStyle = '#e8ecef'; for (const x of [35, 105]) g.fillRect(x - 0.8, 0, 1.6, 40);
      g.fillRect(2, 0, 1.4, 90); g.fillRect(136.6, 0, 1.4, 90);
    }, true);
    const paverT = canvasTex(100, 100, (g) => {
      g.fillStyle = '#8d9296'; g.fillRect(0, 0, 100, 100);
      for (let y = 0; y < 100; y += 25) for (let x = (y / 25) % 2 ? -13 : 0; x < 100; x += 25) { g.fillStyle = (x + y) % 50 ? '#9a9fa3' : '#8a8f93'; g.fillRect(x + 1, y + 1, 23, 23); }
    }, true);
    const waterT = canvasTex(64, 64, (g) => {
      g.fillStyle = '#3fb4dc'; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.4;
      for (let k = 0; k < 6; k++) { g.beginPath(); for (let x = 0; x <= 64; x += 4) g.lineTo(x, k * 11 + 4 + Math.sin(x / 6 + k) * 2.5); g.stroke(); }
    }, true);
    const pondT = canvasTex(64, 64, (g) => {
      g.fillStyle = '#2c6a70'; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = 'rgba(210,240,245,0.22)'; g.lineWidth = 1.2;
      for (let k = 0; k < 5; k++) { g.beginPath(); for (let x = 0; x <= 64; x += 4) g.lineTo(x, k * 13 + 5 + Math.sin(x / 8 + k * 2) * 2); g.stroke(); }
    }, true);
    const picketT = canvasTex(64, 32, (g) => {
      g.clearRect(0, 0, 64, 32);
      g.fillStyle = '#f4f4f0';
      for (let x = 1; x < 64; x += 6.4) { g.fillRect(x, 6, 3.6, 26); g.beginPath(); g.moveTo(x, 6); g.lineTo(x + 1.8, 2); g.lineTo(x + 3.6, 6); g.fill(); }
      g.fillRect(0, 10, 64, 2.4); g.fillRect(0, 24, 64, 2.4);
    });
    const lawnM = texM(lawnT, { roughness: 1 });
    const asphM = texM(asphT), laneM = texM(laneT), aveM = texM(aveT);
    const paverM = texM(paverT), concM = texM(concT), soilM = texM(soilT, { roughness: 1 });
    const waterM = texM(waterT, { roughness: 0.25, metalness: 0.1 });
    const pondM = texM(pondT, { roughness: 0.3, metalness: 0.1 });
    const paintM = std('#eef1f3', { roughness: 0.7 });
    const whiteM = () => std('#ffffff', { roughness: 0.8 });
    const shinyM = () => std('#ffffff', { roughness: 0.55, metalness: 0.15 });
    const HEDGE = '#3d6b3a', WOOD = '#9a7650';

    /* ---------- 道路：路口、路段、斑馬線 ---------- */
    const boxes = [];
    for (const n of NS) for (const e of EW) {
      const x0 = n.c - n.w / 2, x1 = n.c + n.w / 2, z0 = e.c - e.w / 2, z1 = e.c + e.w / 2;
      if (e.lo <= x0 + 0.01 && e.hi >= x1 - 0.01 && n.lo <= z0 + 0.01 && n.hi >= z1 - 0.01) boxes.push({ n, e, x0, x1, z0, z1, avenue: !!n.avenue, owner: null });
    }
    const along = (b, r) => (r.ew ? [b.x0, b.x1] : [b.z0, b.z1]);
    for (const r of EW.concat(NS)) r.boxes = boxes.filter((b) => b.n === r || b.e === r);
    const aveBoxes = boxes.filter((b) => b.avenue);
    const qAsph = quads(), qLaneEW = quads(), qLaneNS = quads(), qAve = quads(), qPaint = quads();
    for (const b of boxes) qAsph.add(b.x0, b.x1, b.z0, b.z1, 0.02, (x, z) => [x / 8, z / 8]);
    for (const r of EW.concat(NS)) {
      const cuts = r.boxes.map((b) => along(b, r)).sort((p, q) => p[0] - q[0]);
      let a = r.lo;
      const e0 = r.c - r.w / 2;
      for (const [s0, s1] of cuts.concat([[r.hi, r.hi]])) {
        if (s0 - a > 0.05) {
          if (r.ew) qLaneEW.add(a, s0, e0, e0 + r.w, 0.02, (x, z) => [(z - e0) / r.w, x / 8]);
          else if (r.avenue) qAve.add(e0, e0 + r.w, a, s0, 0.02, (x, z) => [(x - e0) / r.w, z / 9]);
          else qLaneNS.add(e0, e0 + r.w, a, s0, 0.02, (x, z) => [(x - e0) / r.w, z / 8]);
        }
        a = Math.max(a, s1);
      }
    }
    /* 斑馬線：畫在路口外側、剛好接上人行道的位置 */
    for (const b of boxes) {
      const nsw = b.avenue ? 4 : SW;
      if (b.e.lo < b.x0 - 1) for (let z = b.z0 + 0.5; z < b.z1 - 0.4; z += 1.1) qPaint.add(b.x0 - nsw + 0.3, b.x0 - 0.3, z, z + 0.55, 0.045);
      if (b.e.hi > b.x1 + 1) for (let z = b.z0 + 0.5; z < b.z1 - 0.4; z += 1.1) qPaint.add(b.x1 + 0.3, b.x1 + nsw - 0.3, z, z + 0.55, 0.045);
      if (b.n.lo < b.z0 - 1) for (let x = b.x0 + 0.5; x < b.x1 - 0.4; x += 1.1) qPaint.add(x, x + 0.55, b.z0 - SW + 0.3, b.z0 - 0.3, 0.045);
      if (b.n.hi > b.z1 + 1) for (let x = b.x0 + 0.5; x < b.x1 - 0.4; x += 1.1) qPaint.add(x, x + 0.55, b.z1 + 0.3, b.z1 + SW - 0.3, 0.045);
    }

    /* ---------- 人行道、草地、路緣 ---------- */
    const qPave = quads(), qLawn = quads(), qBase = quads(), qConc = quads(), qSoil = quads(), qWater = quads();
    const pave = (x0, x1, z0, z1) => qPave.add(x0, x1, z0, z1, 0.14, (x, z) => [x / 2.5, z / 2.5]);
    const lawn = (x0, x1, z0, z1) => qLawn.add(x0, x1, z0, z1, Y0, (x, z) => [x / 12, z / 12]);
    const conc = (x0, x1, z0, z1, y) => qConc.add(x0, x1, z0, z1, y || Y0 + 0.03, (x, z) => [x / 4, z / 4]);
    for (const [x0, x1, z0, z1] of [[BX0, -90, BZ0, BZ1], [90, BX1, BZ0, BZ1], [-90, 90, BZ0, -70]]) qBase.add(x0, x1, z0, z1, -0.01, (x, z) => [x / 12, z / 12]);
    for (const b of BLOCKS) {
      const r = b.ring, X0 = b.x0 - (r.w || 0), X1 = b.x1 + (r.e || 0), Z0 = b.z0 - (r.n || 0), Z1 = b.z1 + (r.s || 0);
      pave(X0, X1, Z0, Z1);
      if (b.use !== 'nightmkt') lawn(b.x0, b.x1, b.z0, b.z1);
      if (r.w) put('curb', X0 + 0.12, 0.085, (Z0 + Z1) / 2, 0.25, 0.17, Z1 - Z0);
      if (r.e) put('curb', X1 - 0.12, 0.085, (Z0 + Z1) / 2, 0.25, 0.17, Z1 - Z0);
      if (r.n) put('curb', (X0 + X1) / 2, 0.085, Z0 + 0.12, X1 - X0, 0.17, 0.25);
      if (r.s) put('curb', (X0 + X1) / 2, 0.085, Z1 - 0.12, X1 - X0, 0.17, 0.25);
    }
    for (const [x0, x1, z0, z1] of PAVE) pave(x0, x1, z0, z1);
    put('curb', -65.5, 0.085, -77.88, 37, 0.17, 0.25);
    put('curb', 28.5, 0.085, -77.88, 123, 0.17, 0.25);
    put('curb', -47.12, 0.085, -74, 0.25, 0.17, 8);
    put('curb', -32.88, 0.085, -74, 0.25, 0.17, 8);
    lawn(...STRIP);
    for (let x = -27; x < 23; x += 2.5) put('hedge', x + 1.25, Y0 + 0.5, -71, 2.5, 1.0, 0.9, 0, HEDGE);

    /* 樹與路燈先收集位置，最後一起建 */
    const trees = [];   // [x, z, 大小, 種類 r 圓冠 / c 針葉]
    const tree = (x, z, s, kind) => trees.push([x, z, s || rr(0.8, 1.15), kind || (R() < 0.18 ? 'c' : 'r')]);
    const lamps = [];   // [x, z, 燈臂方向 x, 燈臂方向 z]
    const benches = []; // [x, z, ry]

    /* ---------- 獨棟住宅 ---------- */
    const houses = [];
    const pickMap = { body: [], gbody: [], roofG: [], roofH: [] };
    const wins = [];      // { hi, i, r, warm }
    const drives = {};    // 道路 id + 側 → 車道口 x 範圍（行道樹要避開）
    const swings = [];    // 鞦韆座椅
    const yardDogs = [];
    const offices = G.BLD.hq.filter((f) => ['office', 'callcenter', 'rnd', 'creative', 'exec', 'conference'].includes(f.type));
    function homes(b) {
      const faces = b.faces || ['n', 's'];
      const depth = Math.min(36, (b.z1 - b.z0) / faces.length);
      for (const side of faces) {
        const dirIn = side === 'n' ? 1 : -1, zf = side === 'n' ? b.z0 : b.z1;
        const road = EW.filter((e) => (side === 'n' ? e.c < b.z0 : e.c > b.z1) && e.lo <= b.x0 && e.hi >= b.x1).sort((p, q) => Math.abs(p.c - zf) - Math.abs(q.c - zf))[0];
        const swZ = road.c + dirIn * (road.w / 2 + SW / 2);
        const lots = [];
        let u = b.x0 + 0.4;
        const end = b.x1 - 0.4;
        while (end - u > 1) { let w = rr(15, 19); if (end - u - w < 13) w = end - u; lots.push([u, u + w]); u += w; }
        lots.forEach(([ua, ub], li) => house(road, dirIn, zf, swZ, ua, ub, depth, li === 0, li === lots.length - 1));
      }
      if (faces.length === 2) put('wood', (b.x0 + b.x1) / 2, Y0 + 0.9, (b.z0 + b.z1) / 2, b.x1 - b.x0 - 0.8, 1.8, 0.1, 0, WOOD);
      else {
        const zb = faces[0] === 'n' ? b.z1 - 0.4 : b.z0 + 0.4;
        put('hedge', (b.x0 + b.x1) / 2, Y0 + 0.6, zb, b.x1 - b.x0 - 0.8, 1.2, 0.8, 0, HEDGE);
      }
    }
    function house(road, dirIn, zf, swZ, ua, ub, depth, first, last) {
      const hi = houses.length;
      const W = (v) => zf + dirIn * v;
      const zr = (v0, v1) => { const a = W(v0), c = W(v1); return [Math.min(a, c), Math.max(a, c)]; };
      const lotW = ub - ua;
      const floors = R() < 0.62 ? 2 : 1;
      const garage = R() < 0.62 && lotW >= 15.5;
      const gw = garage ? 4.4 : 0, drv = garage ? 0 : 3.6, sy = 1.5;
      const gs = R() < 0.5 ? -1 : 1;
      const wm = Math.min(13.5, lotW - 2 * sy - gw - drv);
      const dm = floors === 2 ? rr(8, 9.6) : rr(9, 10.8);
      const sb = rr(5, 6.4);
      const hw = floors === 2 ? 6.1 : 3.3;
      const start = ua + sy + (gs < 0 ? drv : 0) + (lotW - 2 * sy - drv - wm - gw) / 2;
      const m0 = gs > 0 ? start : start + gw, g0 = gs > 0 ? start + wm : start;
      const mx = m0 + wm / 2, mz = W(sb + dm / 2);
      const wall = pickR(WALL), roof = pickR(ROOF);
      pickMap.body[put('body', mx, Y0 + hw / 2, mz, wm, hw, dm, 0, wall)] = hi;
      put('base', mx, Y0 + 0.22, mz, wm + 0.14, 0.44, dm + 0.14, 0, '#8d8478');
      const hip = R() < 0.38;
      const rh = Math.min(dm * (hip ? 0.3 : 0.34), 3.4);
      if (hip) pickMap.roofH[put('roofH', mx, Y0 + hw, mz, wm + 0.8, rh, dm + 0.8, 0, roof)] = hi;
      else pickMap.roofG[put('roofG', mx, Y0 + hw, mz, wm + 0.8, rh, dm + 0.8, 0, roof)] = hi;
      const fz = W(sb) - dirIn * 0.05, bz = W(sb + dm) + dirIn * 0.05;
      /* 車庫（屋脊垂直街道）或旁邊的停車位 */
      let dx, cv;
      if (garage) {
        const gx = g0 + gw / 2, gd = 6.2, gv = sb + 0.5 + gd / 2;
        pickMap.gbody[put('gbody', gx, Y0 + 1.55, W(gv), gw, 3.1, gd, 0, wall)] = hi;
        put('roofS', gx, Y0 + 3.1, W(gv), gd + 0.5, 1.2, gw + 0.5, Math.PI / 2, roof);
        put('gdoor', gx, Y0 + 1.2, W(sb + 0.5) - dirIn * 0.06, 3.0, 2.3, 0.1, 0, pickR(['#f2f2f2', '#d9d4c7', '#8a6a4e', '#5d666d']));
        dx = gx; cv = Math.max(2.5, sb + 0.5 - 2.6);
        conc(dx - 1.6, dx + 1.6, ...zr(0, sb + 0.5));
      } else {
        dx = gs > 0 ? ub - 2.1 : ua + 2.1; cv = sb + 1.6;
        conc(dx - 1.6, dx + 1.6, ...zr(0, sb + 3.8));
      }
      const dk = road.id + ':' + dirIn;
      (drives[dk] || (drives[dk] = [])).push([dx - 2, dx + 2]);
      /* 門、台階、窗戶、門燈 */
      put('door', mx, Y0 + 1.08, fz, 1.05, 2.15, 0.12, 0, pickR(DOOR));
      put('step', mx, Y0 + 0.1, W(sb - 0.45), 1.9, 0.2, 0.9, 0, '#bdb8ae');
      conc(mx - 0.65, mx + 0.65, ...zr(0, sb - 0.9));
      const win = (x, y, z, ry) => wins.push({ hi, i: put('win', x, y, z, 1.15, 1.3, 0.1, ry, '#8fa6b6'), r: R(), warm: R() < 0.8 });
      const yA = Y0 + 1.6, yB = Y0 + 4.6;
      for (const k of [-0.3, 0.3]) win(mx + k * wm, yA, fz, 0);
      for (const k of [-0.3, 0, 0.3]) win(mx + k * wm, yA, bz, 0);
      if (floors === 2) for (const k of [-0.32, 0, 0.32]) { win(mx + k * wm, yB, fz, 0); win(mx + k * wm, yB, bz, 0); }
      for (const s of [-1, 1]) {
        const x = mx + s * (wm / 2 + 0.05);
        if (!(garage && s === gs)) win(x, yA, mz, Math.PI / 2);
        if (floors === 2) win(x, yB, mz, Math.PI / 2);
      }
      put('porch', mx + 0.95, Y0 + 2.4, fz - dirIn * 0.05, 0.2, 0.3, 0.16);
      put('glow', mx, 0.21, W(sb - 1.5), 5.5, 1, 5.5);
      if (R() < 0.35) { const ch = rh + 1; put('chim', mx + (R() < 0.5 ? -1 : 1) * wm * 0.28, Y0 + hw + ch / 2 - 0.2, mz, 0.8, ch, 0.8, 0, '#8b4a3c'); }
      if (floors === 2 && R() < 0.22) {
        const half = (dm + 0.8) / 2, a = Math.atan2(rh, half);
        put('solar', mx, Y0 + hw + rh / 2 + 0.12, W(sb - 0.4 + half / 2), wm * 0.55, 0.06, Math.hypot(rh, half) * 0.62, 0, null, -dirIn * a);
      }
      /* 前院：花圃、樹、信箱、圍籬 */
      qSoil.add(m0 + 0.3, m0 + wm - 0.3, ...zr(sb - 0.95, sb - 0.12), Y0 + 0.04, (x, z) => [x / 4, z / 4]);
      for (let x = m0 + 0.55; x < m0 + wm - 0.45; x += 0.55) { if (Math.abs(x - mx) < 1.1) continue; put('flower', x, Y0 + 0.3, W(sb - 0.52), 0.27, 0.27, 0.27, 0, pickR(FLOWER)); }
      for (const s of [-1, 1]) put('shrub', mx + s * (wm / 2 + 0.25), Y0 + 0.5, W(sb - 0.3), 0.6, 0.6, 0.6, 0, R() < 0.5 ? '#4f7f45' : '#3f6e3d');
      if (R() < 0.6) tree(mx + (dx < mx ? 1 : -1) * wm * 0.33, W(sb * 0.42), rr(0.75, 1.05));
      const mbx = dx + (dx < mx ? 2.2 : -2.2);
      put('post', mbx, Y0 + 0.55, W(0.7), 0.09, 1.1, 0.09, 0, '#4d4a45');
      put('mbox', mbx, Y0 + 1.18, W(0.7), 0.32, 0.3, 0.52, 0, pickR(['#2f4f7a', '#9c2f2f', '#2b2f33', '#f2f2f2', '#3f6f48']));
      const ft = R(), fzF = W(0.35);
      if (ft < 0.72) {
        const gaps = [[mx - 0.95, mx + 0.95], [dx - 1.9, dx + 1.9]].sort((p, q) => p[0] - q[0]);
        let a = ua + 0.3;
        const run = (x0, x1) => {
          if (ft < 0.42) for (let x = x0; x < x1 - 0.05; x += 2) { const l = Math.min(2, x1 - x); put('picket', x + l / 2, Y0 + 0.5, fzF, l, 1, 1); }
          else put('hedge', (x0 + x1) / 2, Y0 + 0.45, fzF, x1 - x0, 0.9, 0.7, 0, HEDGE);
        };
        for (const [g0_, g1_] of gaps.concat([[ub - 0.3, ub]])) { if (g0_ - a > 0.4) run(a, g0_); a = Math.max(a, g1_); }
      }
      /* 側邊：後院的木圍籬；街廓兩端是綠籬 */
      const [sz0, sz1] = zr(sb + dm * 0.45, depth - 0.15);
      if (!first) put('wood', ua, Y0 + 0.85, (sz0 + sz1) / 2, 0.1, 1.7, sz1 - sz0, 0, WOOD);
      if (first || last) { const [hz0, hz1] = zr(0.5, depth - 0.3); put('hedge', first ? ua + 0.35 : ub - 0.35, Y0 + 0.5, (hz0 + hz1) / 2, 0.7, 1.0, hz1 - hz0, 0, HEDGE); }
      /* 後院 */
      const vb0 = sb + dm + 0.3, vb1 = depth - 0.5;
      const yard = { x0: ua + 1, x1: ub - 1, z: zr(vb0 + 0.4, vb1 - 0.4) };
      let patio = null, pool = null, tramp = null, swing = null, dog = null;
      if (R() < 0.5) {
        patio = zr(sb + dm, sb + dm + 3);
        conc(mx - wm * 0.3, mx + wm * 0.3, patio[0], patio[1]);
        if (R() < 0.7) {
          const tx = mx + wm * 0.15, tz = W(sb + dm + 1.5);
          put('ttop', tx, Y0 + 0.75, tz, 0.55, 0.05, 0.55, 0, '#f2f2f2');
          put('pole', tx, Y0 + 0.38, tz, 0.05, 0.75, 0.05, 0, '#9aa0a6');
          for (const s of [-1, 1]) put('chair', tx + s * 0.95, Y0 + 0.42, tz, 0.48, 0.84, 0.48, 0, pickR(['#ffffff', '#3f6f48', '#2f5d8a', '#8a6a4e']));
          if (R() < 0.5) { put('pole', tx, Y0 + 1.25, tz, 0.035, 2.5, 0.035, 0, '#d9d4c7'); put('umb', tx, Y0 + 2.35, tz, 1.5, 0.55, 1.5, 0, pickR(['#e84a5f', '#2f9e6f', '#f2c14e', '#3a7bd5', '#ffffff'])); }
        }
      }
      const pv0 = patio ? sb + dm + 3.5 : vb0 + 0.6;
      if (R() < 0.36 && vb1 - pv0 >= 4.6) {
        const pw = Math.min(7.5, lotW - 5.5), pd = Math.min(4.2, vb1 - pv0 - 0.6);
        const pu = ua + 2.75 + pw / 2 + R() * Math.max(0, lotW - 5.5 - pw);
        const pc = pv0 + pd / 2 + 0.3;
        const [pz0, pz1] = zr(pc - pd / 2, pc + pd / 2);
        qWater.add(pu - pw / 2, pu + pw / 2, pz0, pz1, Y0 + 0.055, (x, z) => [x / 3, z / 3]);
        for (const z of [pz0 - 0.2, pz1 + 0.2]) put('coping', pu, Y0 + 0.08, z, pw + 0.8, 0.16, 0.4);
        for (const x of [pu - pw / 2 - 0.2, pu + pw / 2 + 0.2]) put('coping', x, Y0 + 0.08, (pz0 + pz1) / 2, 0.4, 0.16, pd);
        pool = { x0: pu - pw / 2, x1: pu + pw / 2, z0: pz0, z1: pz1 };
        if (pu + pw / 2 + 2.2 < ub - 0.4) for (const k of [-0.55, 0.55]) put('lounger', pu + pw / 2 + 1.3, Y0 + 0.25, (pz0 + pz1) / 2 + k * 1.6, 1.9, 0.3, 0.7, 0, '#f4f4f0');
      }
      const inPool = (x, z, m) => pool && x > pool.x0 - m && x < pool.x1 + m && z > pool.z0 - m && z < pool.z1 + m;
      if (!pool && R() < 0.24 && lotW > 14) {
        const x = U.clamp(mx + rr(-3, 3), ua + 2.5, ub - 2.5), z = W(vb1 - 2.3);
        put('tramp', x, Y0 + 0.85, z, 1.6, 0.05, 1.6);
        put('ring', x, Y0 + 0.88, z, 1.65, 1.65, 1.65, 0, pickR(['#3a7bd5', '#2f9e6f', '#e84a5f']));
        for (const [ox, oz] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) put('pole', x + ox, Y0 + 0.43, z + oz, 0.05, 0.86, 0.05, 0, '#2b2f33');
        tramp = [x, z];
      } else if (!pool && R() < 0.2 && lotW > 14) {
        const x = U.clamp(mx + rr(-3, 3), ua + 2.5, ub - 2.5), z = W(vb1 - 1.8);
        put('frame', x, Y0 + 2.3, z, 3.4, 0.1, 0.1, 0, '#c0643c');
        for (const s of [-1, 1]) for (const a of [-0.26, 0.26]) put('frame', x + s * 1.6, Y0 + 1.15, z - 1.17 * Math.sin(a), 0.09, 2.35, 0.09, 0, '#c0643c', a);
        swing = [];
        for (const s of [-1, 1]) { swing.push(swings.length); swings.push({ x: x + s * 0.75, y: Y0 + 2.3, z, ph: R() * 6, amp: 0.05, kid: null }); }
      }
      if (R() < 0.2) {
        const x = first ? ub - 1.6 : ua + 1.6, z = W(vb1 - 1.2);
        if (!inPool(x, z, 1.2)) {
          put('dogh', x, Y0 + 0.45, z, 1.1, 0.9, 1.3, 0, '#b9773f');
          put('roofS', x, Y0 + 0.9, z, 1.6, 0.6, 1.4, Math.PI / 2, '#7a3b2e');
          dog = { col: pickR(['#c8a165', '#3b3330', '#f0ead8', '#8a5a3c', '#d9b98a']) };
          yardDogs.push({ hi, yard, col: dog.col });
        }
      }
      if (R() < 0.16 && !tramp && !swing) {
        const x0 = ub - 5.2, [gz0] = zr(vb1 - 3.2, vb1 - 0.6);
        if (!inPool(x0 + 2, gz0 + 1.3, 0.8)) for (let k = 0; k < 3; k++) {
          qSoil.add(x0 + k * 1.4, x0 + k * 1.4 + 0.8, gz0, gz0 + 2.6, Y0 + 0.04, (x, z) => [x / 4, z / 4]);
          for (let j = 0; j < 4; j++) put('shrub', x0 + k * 1.4 + 0.4, Y0 + 0.25, gz0 + 0.35 + j * 0.62, 0.3, 0.26, 0.3, 0, '#5d9a48');
        }
      }
      for (let k = 0, n = R() < 0.5 ? 2 : 1; k < n; k++) {
        const x = rr(ua + 1.8, ub - 1.8), z = W(vb1 - 1.1);
        if (!inPool(x, z, 1.5) && !(tramp && Math.abs(x - tramp[0]) < 2.6) && !(swing && Math.abs(x - swings[swing[0]].x) < 3)) tree(x, z, rr(0.85, 1.2));
      }
      /* 住戶 */
      const adults = R() < 0.12 ? 1 : 2;
      const kids = R() < 0.25 ? 0 : R() < 0.55 ? 1 : R() < 0.85 ? 2 : 3;
      const grand = R() < 0.22 ? 1 : 0;
      const work = R() < 0.45 ? offices[Math.floor(R() * offices.length)] : null;
      const commute = kids > 0 || R() < 0.72;
      houses.push({
        i: hi, road, dirIn, zf, swZ, depth, x: mx, z: mz, wm, dm, hw, rh, sb, lotW, ua, ub, floors, wall, roof,
        door: [mx, W(sb - 0.4)], back: [mx, W(sb + dm + 0.4)], bed: [mx + rr(-2, 2), W(sb - 1.3)], yard, pool, patio: patio ? [mx, W(sb + dm + 1.5)] : null, tramp, swing, dog,
        car: { x: dx, z: W(cv), ry: dirIn > 0 ? Math.PI : 0, col: pickR(CARC), suv: R() < 0.3 }, carHome: true, carMoving: false,
        surname: pickR(SUR), adults, kids, grand, cat: R() < 0.2, work, workRole: adults === 1 ? '家長' : pickR(['爸爸', '媽媽']),
        net: pickR([100, 300, 500, 500, 1000]), devices: 3 + (adults + kids + grand) * 2 + Math.floor(R() * 6),
        commute, leave: rr(7.1, 8.7), ret: rr(17.2, 19.6), outing: R() < 0.4, out0: rr(9.5, 13), out1: rr(14.5, 18.5),
        wake: rr(5.8, 7.2), sleep: rr(22, 24.6), early: R() < 0.3,
      });
    }
    for (const b of BLOCKS) if (b.use === 'homes') homes(b);
    /* 門牌：沿街由西往東，街道北側（−z）單號、南側雙號 */
    for (const e of EW) for (const s of [1, -1]) {
      const list = houses.filter((h) => h.road === e && h.dirIn === s).sort((p, q) => p.x - q.x);
      list.forEach((h, k) => { h.num = s > 0 ? (k + 1) * 2 : k * 2 + 1; });
    }

    /* ---------- 大樓外牆貼圖（窗戶一格一格畫，夜晚另一張是亮燈的窗） ---------- */
    function facade(cellW, cellH, nx, ny, wallHex, drawCell) {
      const pw = 32, ph = Math.round(32 * cellH / cellW), Wd = pw * nx, Hd = ph * ny;
      const base = canvasTex(Wd, Hd, (g) => { g.fillStyle = wallHex; g.fillRect(0, 0, Wd, Hd); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { g.save(); g.translate(i * pw, j * ph); drawCell(g, pw, ph, null); g.restore(); } }, true);
      const lit = canvasTex(Wd, Hd, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, Wd, Hd); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (R2() < 0.55) { g.save(); g.translate(i * pw, j * ph); drawCell(g, pw, ph, R2() < 0.75 ? '#ffd38a' : '#d6ecff'); g.restore(); } }, true);
      const mats = [];
      return {
        mats,
        mk(len, hgt, tint) {
          const t = keep(base.clone()), e = keep(lit.clone());
          t.needsUpdate = e.needsUpdate = true;
          t.repeat.set(len / (cellW * nx), hgt / (cellH * ny));
          e.repeat.copy(t.repeat);
          const m = keep(new T.MeshStandardMaterial({ color: K.col(tint || '#ffffff'), map: t, emissive: K.col('#ffffff'), emissiveMap: e, emissiveIntensity: 0, roughness: 0.85, metalness: 0.05 }));
          mats.push(m);
          return m;
        },
      };
    }
    function bldg(fac, x0, x1, z0, z1, h, roofHex, tint, pick) {
      const mx = fac.mk(x1 - x0, h, tint), mz = fac.mk(z1 - z0, h, tint), rm = std(roofHex, { roughness: 0.9 });
      const m = add(new T.Mesh(unit, [mz, mz, rm, rm, mx, mx]), pick);
      m.scale.set(x1 - x0, h, z1 - z0);
      m.position.set((x0 + x1) / 2, Y0 + h / 2, (z0 + z1) / 2);
      return m;
    }
    const aptFac = facade(3.6, 3, 4, 4, '#e4d8c6', (g, w, h, lit) => {
      if (lit) { g.fillStyle = lit; g.fillRect(5, 4, w - 10, h - 11); return; }
      g.fillStyle = '#3d4f5e'; g.fillRect(5, 4, w - 10, h - 11);
      g.fillStyle = '#cfc8bd'; g.fillRect(3, h - 9, w - 6, 2.5); for (let x = 4; x < w - 3; x += 3) g.fillRect(x, h - 12, 0.8, 4);
      g.fillStyle = '#b9b0a4'; g.fillRect(0, h - 3, w, 3);
    });
    const schoolFac = facade(4, 3.6, 4, 3, '#efe6d2', (g, w, h, lit) => {
      if (lit) { g.fillStyle = lit; g.fillRect(3, 6, w - 6, 14); return; }
      g.fillStyle = '#4d6272'; g.fillRect(3, 6, w - 6, 14);
      g.fillStyle = '#f7f3ea'; g.fillRect(w / 2 - 0.6, 6, 1.2, 14); g.fillRect(3, 12.5, w - 6, 1);
      g.fillStyle = '#c0643c'; g.fillRect(0, 22, w, 4);
    });

    /* ---------- 集合住宅（新曜社區）：三棟公寓、頂樓水塔、中庭籃球場、遊戲場、停車場 ---------- */
    const P_APTS = { kind: 'place', id: 'apts' };
    const courtDraw = (g, x, y, w, h) => {
      g.fillStyle = '#c96f3b'; g.fillRect(x, y, w, h);
      g.fillStyle = '#2f7a5a'; g.fillRect(x + w * 0.06, y + h * 0.1, w * 0.88, h * 0.8);
      g.strokeStyle = '#f4f4f0'; g.lineWidth = 2;
      const ix = x + w * 0.06, iy = y + h * 0.1, iw = w * 0.88, ih = h * 0.8;
      g.strokeRect(ix, iy, iw, ih);
      g.beginPath(); g.moveTo(ix + iw / 2, iy); g.lineTo(ix + iw / 2, iy + ih); g.stroke();
      g.beginPath(); g.arc(ix + iw / 2, iy + ih / 2, ih * 0.14, 0, Math.PI * 2); g.stroke();
      for (const s of [0, 1]) {
        const kx = s ? ix + iw - iw * 0.2 : ix;
        g.strokeRect(kx, iy + ih * 0.33, iw * 0.2, ih * 0.34);
        g.beginPath(); g.arc(s ? ix + iw : ix, iy + ih / 2, ih * 0.45, s ? Math.PI / 2 : -Math.PI / 2, s ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
      }
    };
    const aptCourtT = canvasTex(280, 150, (g) => courtDraw(g, 0, 0, 280, 150));
    {
      const A = [[-242, -202, -70, -56, 27, '#ffffff'], [-242, -202, -22, -8, 21, '#f3e1dc'], [-188, -174, -66, -14, 33, '#e2ebf3']];
      for (const [x0, x1, z0, z1, h, tint] of A) {
        bldg(aptFac, x0, x1, z0, z1, h, '#7d8388', tint, P_APTS);
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lx = (x1 - x0) / 2, lz = (z1 - z0) / 2;
        put('aptTop', cx, Y0 + h + 1.4, cz, 4, 2.8, 4, 0, '#b9b0a4');
        for (let k = 0; k < 3; k++) {
          const tx = cx + (lx > lz ? (k - 1) * lx * 0.55 : 2.6), tz = cz + (lx > lz ? 2.6 : (k - 1) * lz * 0.55);
          put('tank', tx, Y0 + h + 1.5, tz, 1.1, 1.8, 1.1, 0, '#cfd3d6');
          put('tankLeg', tx, Y0 + h + 0.3, tz, 1.4, 0.6, 1.4, 0, '#5d666d');
        }
      }
      put('door', -222, Y0 + 1.2, -70.08, 2.4, 2.4, 0.12, 0, '#5d666d');
      put('door', -173.92, Y0 + 1.2, -40, 0.12, 2.4, 2.4, 0, '#5d666d');
      const ct = add(new T.Mesh(planeH, texM(aptCourtT, { roughness: 0.85 })), P_APTS);
      ct.scale.set(28, 1, 15); ct.position.set(-223, Y0 + 0.03, -39.5);
      for (const s of [-1, 1]) {
        const x = -223 + s * 13.2;
        put('hoopPole', x + s * 0.6, Y0 + 1.6, -39.5, 0.12, 3.2, 0.12, 0, '#4d565d');
        put('hoopBoard', x, Y0 + 3.15, -39.5, 0.08, 1.05, 1.8, 0, '#f4f4f0');
        put('ring', x - s * 0.35, Y0 + 3.0, -39.5, 0.24, 0.24, 0.24, 0, '#f0823a');
      }
      /* 遊戲場：溜滑梯、沙坑 */
      qSoil.add(-200, -191, -50, -42, Y0 + 0.04, (x, z) => [x / 4, z / 4]);
      put('play', -197, Y0 + 1.1, -47, 1.6, 2.2, 1.6, 0, '#f2c14e');
      put('play', -197, Y0 + 2.3, -47, 1.9, 0.3, 1.9, 0, '#e84a5f');
      put('play', -194.6, Y0 + 1.05, -47, 3.4, 0.12, 0.9, 0, '#3a7bd5', 0);
      put('play', -193, Y0 + 0.6, -44, 1.2, 1.2, 1.2, 0, '#43c59e');
      /* 停車場 */
      qAsph.add(-246, -200, -2, 9, Y0 + 0.03, (x, z) => [x / 8, z / 8]);
      for (let x = -246; x <= -200.5; x += 2.6) qPaint.add(x, x + 0.12, 3.5, 9, Y0 + 0.055);
      for (let x = -240; x < -160; x += 9) tree(x, 6.5 + (x > -200 ? 0 : 3.5));
      for (const [x, z] of [[-246, -40], [-246, -25], [-246, -50], [-205, -30], [-195, -26], [-160, -70], [-160, -50], [-160, -30], [-160, -8], [-200, -62], [-230, -1]]) tree(x, z);
      benches.push([-210, -30.5, 0], [-236, -30.5, 0]);
    }

    /* ---------- 廟口夜市：福安宮（土地公廟）與兩排攤位 ---------- */
    const P_TEMPLE = { kind: 'place', id: 'temple' }, P_NM = { kind: 'place', id: 'nightmkt' };
    const TX = -113.5;
    const mktG = new T.Group();
    root.add(mktG);
    const lanternM = keep(new T.MeshStandardMaterial({ color: K.col('#c0392b'), emissive: K.col('#ff5a3c'), emissiveIntensity: 0.2, roughness: 0.6 }));
    {
      pave(-143, -84, -75, BZ1);
      const plat = add(K.box(26, 0.8, 18, std('#a8a39a')), P_TEMPLE); plat.position.set(TX, 0.54, -63.5);
      const hall = add(K.box(18, 4.8, 11, std('#a33a2f', { roughness: 0.7 })), P_TEMPLE); hall.position.set(TX, 0.94 + 2.4, -64);
      const roofM = std('#d08a2e', { roughness: 0.55, metalness: 0.1 });
      const r1 = add(new T.Mesh(hipG, roofM), P_TEMPLE); r1.scale.set(24, 1.8, 15); r1.position.set(TX, 5.74, -64);
      const r2 = add(new T.Mesh(hipG, roofM), P_TEMPLE); r2.scale.set(14, 2.6, 8); r2.position.set(TX, 7.2, -64);
      for (const s of [-1, 1]) { const o = add(new T.Mesh(coneG, std('#3f8a5a'))); o.scale.set(0.35, 1.6, 0.35); o.rotation.z = s * 0.7; o.position.set(TX + s * 3.6, 10.1, -64); }
      for (const x of [-8, -4.8, -1.6, 1.6, 4.8, 8]) put('pillar', TX + x, 0.94 + 2.3, -57.4, 0.28, 4.6, 0.28, 0, '#b8322a');
      const dr = add(K.box(4, 3.4, 0.12, std('#6b2a22'))); dr.position.set(TX, 0.94 + 1.7, -58.45);
      for (let k = 0; k < 8; k++) { const l = add(new T.Mesh(icoG, lanternM)); l.scale.set(0.34, 0.42, 0.34); l.position.set(TX - 10.5 + k * 3, 5.3, -56.9); }
      const burner = add(new T.Mesh(cylG, std('#8a6a3a', { metalness: 0.5, roughness: 0.4 })), P_TEMPLE); burner.scale.set(0.9, 1.2, 0.9); burner.position.set(TX, 0.14 + 0.6, -50);
      const bt = add(new T.Mesh(coneG, std('#8a6a3a', { metalness: 0.5, roughness: 0.4 }))); bt.scale.set(1.1, 0.8, 1.1); bt.position.set(TX, 0.14 + 1.6, -50);
      /* 攤位：面向中間的走道 */
      const foods = atlas(NM_FOOD, 256, 64, 4, (g, s, w, h, i) => {
        g.fillStyle = ['#c0392b', '#f2c14e', '#2f5d8a', '#2f9e6f', '#e67e22', '#8e44ad', '#d35400', '#16a085'][i % 8]; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(0, 0, w, 6);
        label(g, s, w / 2, h / 2 + 2, s.length > 4 ? 30 : 38, i % 8 === 1 ? '#3a2a10' : '#ffffff', 900);
      });
      const signs = [];
      let k = 0;
      for (const s of [-1, 1]) for (let z = -44; z < 7; z += 3.4) {
        const sx = TX + s * 5;
        put('counter', sx, 0.14 + 0.5, z, 1.6, 1.0, 2.8, 0, R() < 0.5 ? '#c9ced2' : '#e0d6c2');
        put('canopy', sx, 2.6, z, 2.7, 0.12, 3.2, 0, pickR(['#d8443a', '#f2c14e', '#3a7bd5', '#2f9e6f', '#f08a3a', '#f4f4f0', '#c2410c', '#7c3aed']));
        put('bulb', sx - s * 0.8, 2.35, z, 0.12, 0.12, 0.12);
        for (const dz of [-1.45, 1.45]) put('stallPole', sx - s * 1.25, 1.3, z + dz, 0.06, 2.4, 0.06, 0, '#5d666d');
        signs.push({ x: sx - s * 1.38, y: 3.0, z, w: 2.9, h: 0.72, ry: -s * Math.PI / 2, uv: foods.uv(k % NM_FOOD.length) });
        k++;
      }
      const sm = signMesh(signs, keep(new T.MeshStandardMaterial({ map: foods.tex, roughness: 0.6, emissive: K.col('#ffffff'), emissiveMap: foods.tex, emissiveIntensity: 0 })), P_NM);
      root.remove(sm); mktG.add(sm);
      mktG.userData.signM = sm.material;
      /* 走道上方一串串的燈泡 */
      for (let z = -42; z < 6; z += 6.8) for (let j = 0; j <= 12; j++) { const u = j / 12; put('string', TX - 5.6 + u * 11.2, 3.7 - Math.sin(Math.PI * u) * 0.6, z, 0.1, 0.1, 0.1); }
      for (const [x, z] of [[-140, -60], [-140, -40], [-140, -20], [-140, 0], [-87, -60], [-87, -40], [-87, -20], [-87, 0], [-128, -70], [-99, -70]]) tree(x, z, rr(0.9, 1.15), 'r');
      benches.push([-132, -50, Math.PI / 2], [-95, -50, -Math.PI / 2]);
    }

    /* ---------- 好鄰居超市與停車場 ---------- */
    const P_SUPER = { kind: 'place', id: 'super' };
    const superStalls = [];
    let superSignM = null, superFrontM = null;
    {
      const frontT = canvasTex(420, 75, (g) => {
        g.fillStyle = '#e9e4da'; g.fillRect(0, 0, 420, 75);
        g.fillStyle = '#2f8f6f'; g.fillRect(0, 0, 420, 18);
        g.fillStyle = '#4d6272'; g.fillRect(14, 28, 392, 44);
        g.fillStyle = '#e9e4da'; for (let x = 14; x <= 406; x += 28) g.fillRect(x - 1, 28, 2, 44);
        g.fillStyle = '#9fc6d8'; g.fillRect(190, 36, 40, 36);
        g.fillStyle = '#f2c14e'; for (const x of [40, 96, 320, 376]) g.fillRect(x, 34, 18, 22);
      });
      const frontLit = canvasTex(420, 75, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 420, 75); g.fillStyle = '#fff2cf'; g.fillRect(14, 28, 392, 44); g.fillStyle = '#000'; for (let x = 14; x <= 406; x += 28) g.fillRect(x - 1, 28, 2, 44); });
      superFrontM = keep(new T.MeshStandardMaterial({ map: frontT, emissive: K.col('#ffffff'), emissiveMap: frontLit, emissiveIntensity: 0, roughness: 0.6 }));
      const sideM = std('#e9e4da'), roofM = std('#8f969b');
      const bd = add(new T.Mesh(unit, [sideM, sideM, roofM, roofM, superFrontM, sideM]), P_SUPER);
      bd.scale.set(42, 7.5, 28); bd.position.set(115, Y0 + 3.75, -58);
      const signT = canvasTex(512, 96, (g) => { g.fillStyle = '#2f8f6f'; rrect(g, 0, 0, 512, 96, 18); g.fill(); label(g, '好鄰居超市', 256, 52, 64, '#ffffff', 900); g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(40, 48, 22, 0, Math.PI * 2); g.fill(); });
      superSignM = keep(new T.MeshStandardMaterial({ map: signT, emissive: K.col('#ffffff'), emissiveMap: signT, emissiveIntensity: 0, roughness: 0.5, transparent: true }));
      const sg = add(new T.Mesh(planeV, superSignM), P_SUPER); sg.scale.set(16, 3, 1); sg.position.set(115, Y0 + 9.2, -43.9);
      const can = add(K.box(12, 0.3, 3, std('#2f8f6f'))); can.position.set(115, Y0 + 3.4, -42.5);
      for (const s of [-1, 1]) put('pillar', 115 + s * 5.6, Y0 + 1.65, -41.2, 0.15, 3.3, 0.15, 0, '#c9cdd1');
      conc(92, 141, -44, -40);
      qAsph.add(92, 141, -40, -8, Y0 + 0.03, (x, z) => [x / 8, z / 8]);
      qAsph.add(141, 143, -35, -13, Y0 + 0.03, (x, z) => [x / 8, z / 8]);
      const rows = [[-40, -35, 1], [-29, -24, -1], [-24, -19, 1], [-13, -8, -1]];
      for (const [z0, z1, face] of rows) {
        for (let k = 0; k <= 17; k++) qPaint.add(94 + k * 2.6 - 0.06, 94 + k * 2.6 + 0.06, z0 + 0.2, z1 - 0.2, Y0 + 0.055);
        for (let k = 0; k < 17; k++) superStalls.push({ x: 94 + k * 2.6 + 1.3, z: (z0 + z1) / 2, ry: face > 0 ? 0 : Math.PI, aisleZ: face > 0 ? z1 + 1 : z0 - 1, col: CARC[Math.floor(R() * CARC.length)], on: false });
      }
      put('cart', 136, Y0 + 0.5, -37, 0.1, 1, 3.2, 0, '#c9cdd1');
      put('cart', 134.5, Y0 + 0.5, -37, 0.1, 1, 3.2, 0, '#c9cdd1');
      for (const [x, z] of [[96, -2], [110, -2], [124, -2], [138, -2], [93, 6], [103, 6], [131, 6], [141, 6]]) tree(x, z, rr(0.9, 1.1), 'r');
      put('pylon', 140, Y0 + 3, 4, 0.6, 6, 2.6, 0, '#2f8f6f');
      lamps.push([117, -21.5, 0, 1], [101, -21.5, 0, -1], [133, -21.5, 0, -1]);
    }

    /* ---------- 新曜國小：教室大樓、操場跑道、圍牆與校門 ---------- */
    const P_SCHOOL = { kind: 'place', id: 'school' };
    {
      bldg(schoolFac, -27, 41, -137, -126, 11, '#8f969b', '#ffffff', P_SCHOOL);
      bldg(schoolFac, 30, 41, -126, -102, 11, '#8f969b', '#ffffff', P_SCHOOL);
      const fieldT = canvasTex(530, 310, (g) => {
        g.fillStyle = '#4f8a46'; g.fillRect(0, 0, 530, 310);
        g.strokeStyle = '#b5523b'; g.lineWidth = 34; rrect(g, 30, 30, 470, 250, 125); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.2;
        for (const o of [-17, -8.5, 0, 8.5, 17]) { rrect(g, 30 - o, 30 - o, 470 + 2 * o, 250 + 2 * o, 125 + o); g.stroke(); }
        g.lineWidth = 2; g.strokeRect(120, 70, 290, 170);
        g.beginPath(); g.moveTo(265, 70); g.lineTo(265, 240); g.stroke();
        g.beginPath(); g.arc(265, 155, 28, 0, Math.PI * 2); g.stroke();
        g.strokeRect(120, 115, 30, 80); g.strokeRect(380, 115, 30, 80);
      });
      const fd = add(new T.Mesh(planeH, texM(fieldT, { roughness: 1 })), P_SCHOOL);
      fd.scale.set(53, 1, 31); fd.position.set(0.5, Y0 + 0.03, -107.5);
      for (const x of [-14, 15]) {
        put('goal', x, Y0 + 1.1, -107.5 - 3.6, 0.12, 2.2, 0.12, 0, '#f4f4f0');
        put('goal', x, Y0 + 1.1, -107.5 + 3.6, 0.12, 2.2, 0.12, 0, '#f4f4f0');
        put('goal', x, Y0 + 2.2, -107.5, 0.12, 0.12, 7.3, 0, '#f4f4f0');
      }
      for (let x = -29; x < 43; x += 3) if (x < 33 || x >= 40) put('schoolWall', x + 1.5, Y0 + 0.65, -89.3, 3, 1.3, 0.3, 0, '#d9cfc0');
      for (const x of [33.5, 40]) put('schoolWall', x, Y0 + 1.2, -89.3, 0.8, 2.4, 0.8, 0, '#c0643c');
      put('flagPole', -20, Y0 + 4.5, -124, 0.08, 9, 0.08, 0, '#d9d4c7');
      put('flag', -19.1, Y0 + 8.4, -124, 1.8, 1.1, 0.03, 0, '#2f6fb3');
      for (let x = -25; x < 30; x += 7) tree(x, -91.5, rr(0.9, 1.1), 'r');
      for (const z of [-118, -110, -100]) tree(-27.5, z);
      put('door', 35.5, Y0 + 1.2, -101.92, 2.6, 2.4, 0.12, 0, '#4d6272');
      put('door', 0, Y0 + 1.2, -125.92, 3, 2.4, 0.12, 0, '#4d6272');
      lamps.push([-27, -96, 1, 0], [-27, -116, 1, 0]);
    }

    /* ---------- 湖濱公園：湖、環湖步道、涼亭、小碼頭、鴨子 ---------- */
    const P_LAKE = { kind: 'place', id: 'lake' };
    const LK = { x: -97, z: -175, rx: 26, rz: 12.5, wx: 23.5 }; // wx：湖面本身的半徑（湖岸有起伏，留空間給環湖步道）
    const ringPath = [];
    /** 環湖步道上離公園入口（湖的北側，角度 90°）最近的點；沿步道走 k0 → k1 取較短的方向 */
    const RING_IN = 10;
    const ringIdx = (k) => ((k % ringPath.length) + ringPath.length) % ringPath.length;
    const ringWay = (k0, k1) => {
      const n = ringPath.length, fw = ringIdx(k1 - k0), st = fw <= n / 2 ? 1 : -1, d = st > 0 ? fw : n - fw, out = [];
      for (let i = 0; i <= d; i++) out.push(ringPath[ringIdx(k0 + st * i)]);
      return out;
    };
    {
      const ell = (g, m, rx, rz, y, pick) => { const o = add(new T.Mesh(g, m), pick); o.rotation.x = -Math.PI / 2; o.scale.set(rx, rz, 1); o.position.set(LK.x, y, LK.z); return o; };
      ell(keep(new T.RingGeometry(0.86, 1, 72)), paverM, LK.rx + 6, LK.rz + 6, Y0 + 0.03);
      /* 湖岸不是正橢圓：半徑隨角度起伏，看起來才像天然的湖而不是泳池 */
      const wob = (a) => 1 + 0.05 * Math.sin(3 * a + 1.3) + 0.035 * Math.sin(5 * a + 0.4) + 0.02 * Math.sin(8 * a + 2.1);
      const blob = (rx, rz) => {
        const sh = new T.Shape();
        for (let k = 0; k <= 96; k++) { const a = k / 96 * Math.PI * 2, w = wob(a); if (k) sh.lineTo(Math.cos(a) * rx * w, Math.sin(a) * rz * w); else sh.moveTo(Math.cos(a) * rx * w, Math.sin(a) * rz * w); }
        return keep(new T.ShapeGeometry(sh, 2));
      };
      ell(blob(LK.wx + 1.8, LK.rz + 1.8), std('#b9a979', { roughness: 1 }), 1, 1, Y0 + 0.045);
      ell(blob(LK.wx + 0.7, LK.rz + 0.7), std('#7c8a5a', { roughness: 1 }), 1, 1, Y0 + 0.05);
      ell(blob(LK.wx, LK.rz), pondM, 1, 1, Y0 + 0.06, P_LAKE);
      const edge = (a, f) => [LK.x + Math.cos(a) * LK.wx * wob(a) * f, LK.z + Math.sin(a) * LK.rz * wob(a) * f];
      /* 蘆葦叢（避開小碼頭那一段） */
      for (let c = 0; c < 9; c++) {
        const a0 = 0.35 + c * 0.69 + rr(-0.12, 0.12);
        if (Math.abs(a0 - 2.15) < 0.35) continue;
        for (let k = 0; k < 9; k++) {
          const [x, z] = edge(a0 + rr(-0.07, 0.07), rr(0.9, 1.02)), h = rr(0.7, 1.5);
          put('pole', x, Y0 + h / 2, z, 0.035, h, 0.035, 0, pickR(['#6b8f3a', '#7f9a46', '#5c7a33']));
          if (R() < 0.5) put('pole', x, Y0 + h + 0.12, z, 0.07, 0.26, 0.07, 0, '#7a5a3a');
        }
      }
      /* 睡蓮葉、岸邊石頭 */
      for (let k = 0; k < 26; k++) {
        const a = R() * Math.PI * 2;
        if (Math.abs(a - 2.15) < 0.3) continue;
        const [x, z] = edge(a, rr(0.62, 0.86)), r = rr(0.35, 0.7);
        put('ttop', x, Y0 + 0.075, z, r, 0.02, r, 0, pickR(['#3f7a3a', '#4f8a43', '#356b34']));
        if (R() < 0.25) put('flower', x + r * 0.3, Y0 + 0.13, z, 0.12, 0.08, 0.12, 0, pickR(['#f6c6d8', '#ffffff', '#f4a6c0']));
      }
      for (let k = 0; k < 22; k++) {
        const a = R() * Math.PI * 2;
        if (Math.abs(a - 2.15) < 0.3) continue;
        const [x, z] = edge(a, rr(1.0, 1.07)), s = rr(0.25, 0.6);
        put('shrub', x, Y0 + s * 0.35, z, s * 1.2, s * 0.7, s, R() * 3, pickR(['#8d8a84', '#a19d95', '#77746e']));
      }
      for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; ringPath.push([LK.x + Math.cos(a) * (LK.rx + 6) * 0.93, LK.z + Math.sin(a) * (LK.rz + 6) * 0.93]); }
      put('deck', -112, Y0 + 0.28, -164, 2.2, 0.14, 7.2, 0, '#8a6a4e');
      for (const z of [-161, -164, -167]) for (const s of [-1, 1]) put('pole', -112 + s * 1.05, Y0 + 0.1, z, 0.1, 0.6, 0.1, 0, '#5a4636');
      /* 涼亭 */
      const gz = { x: -58, z: -175 };
      put('gazeboBase', gz.x, Y0 + 0.15, gz.z, 3, 0.3, 3, 0, '#b9b4aa');
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; put('pillar', gz.x + Math.cos(a) * 2.5, Y0 + 1.6, gz.z + Math.sin(a) * 2.5, 0.12, 2.9, 0.12, 0, '#f4f4f0'); }
      const gr = add(new T.Mesh(keep(new T.ConeGeometry(1, 1, 6)), std('#3f6f48')), P_LAKE); gr.scale.set(3.6, 1.8, 3.6); gr.position.set(gz.x, Y0 + 3.9, gz.z);
      for (let k = 0; k < 34; k++) {
        const a = R() * Math.PI * 2, d = rr(1.22, 1.45);
        const x = LK.x + Math.cos(a) * (LK.rx + 6) * d, z = LK.z + Math.sin(a) * (LK.rz + 6) * d;
        if (x < -141 || x > -53 || z < -197 || z > -153 || Math.hypot(x - gz.x, z - gz.z) < 5) continue;
        tree(x, z, rr(0.9, 1.3));
      }
      for (const a of [0.6, 1.4, 2.2, 3.6, 4.4, 5.3]) benches.push([LK.x + Math.cos(a) * (LK.rx + 6) * 1.06, LK.z + Math.sin(a) * (LK.rz + 6) * 1.06, Math.atan2(-Math.cos(a), -Math.sin(a))]);
      lamps.push([-97, -152.5, 0, -1], [-130, -175, 1, 0], [-64, -160, -1, 0]);
    }

    /* ---------- 社區運動中心：兩座籃球場、25 公尺泳池、會館 ---------- */
    const P_SPORT = { kind: 'place', id: 'sports' };
    {
      const courtT = canvasTex(280, 330, (g) => { g.fillStyle = '#8f969b'; g.fillRect(0, 0, 280, 330); courtDraw(g, 0, 10, 280, 150); courtDraw(g, 0, 175, 280, 150); });
      const ct = add(new T.Mesh(planeH, texM(courtT, { roughness: 0.85 })), P_SPORT);
      ct.scale.set(28, 1, 33); ct.position.set(-13, Y0 + 0.03, -242.5);
      for (const zc of [-234.5, -251]) for (const s of [-1, 1]) {
        const x = -13 + s * 13.2;
        put('hoopPole', x + s * 0.6, Y0 + 1.6, zc, 0.12, 3.2, 0.12, 0, '#4d565d');
        put('hoopBoard', x, Y0 + 3.15, zc, 0.08, 1.05, 1.8, 0, '#f4f4f0');
        put('ring', x - s * 0.35, Y0 + 3.0, zc, 0.24, 0.24, 0.24, 0, '#f0823a');
      }
      const fenceM = keep(new T.MeshStandardMaterial({ color: K.col('#7d8a93'), transparent: true, opacity: 0.3, depthWrite: false, metalness: 0.3, roughness: 0.6 }));
      for (const [x, z, sx, sz] of [[-13, -259.2, 28.4, 0.05], [-13, -225.8, 28.4, 0.05], [-27.2, -242.5, 0.05, 33.4], [1.2, -242.5, 0.05, 33.4]]) { const f = add(K.box(sx, 3, sz, fenceM)); f.position.set(x, Y0 + 1.5, z); }
      conc(7, 38, -251, -229);
      qWater.add(10, 35, -245, -234, Y0 + 0.055, (x, z) => [x / 3, z / 3]);
      for (let k = 1; k < 5; k++) qPaint.add(10.3, 34.7, -245 + k * 2.2 - 0.06, -245 + k * 2.2 + 0.06, Y0 + 0.075);
      for (const z of [-245.2, -233.8]) put('coping', 22.5, Y0 + 0.08, z, 25.8, 0.16, 0.4);
      for (const x of [9.8, 35.2]) put('coping', x, Y0 + 0.08, -239.5, 0.4, 0.16, 11);
      for (let k = 0; k < 6; k++) put('lounger', 12 + k * 4, Y0 + 0.2, -248.6, 0.7, 0.3, 1.9, 0, '#f4f4f0');
      bldg(aptFac, 8, 40, -261, -253, 4.5, '#5d666d', '#dfe9ef', P_SPORT);
      for (const [x, z] of [[-27, -218], [-10, -218], [5, -218], [20, -218], [38, -218], [40, -240], [3, -228], [3, -258]]) tree(x, z);
      benches.push([5, -238, Math.PI / 2], [5, -246, Math.PI / 2]);
    }

    /* ---------- 河堤綠帶：自行車道與一整排樹 ---------- */
    {
      const qBike = quads();
      for (const [x0, x1] of COLS) qBike.add(x0, x1, -284, -281, Y0 + 0.03, (x, z) => [x / 4, z / 4]);
      qBike.mesh(std('#a4553f', { roughness: 0.95 }));
      for (const [x0, x1] of COLS) for (let x = x0 + 4; x < x1 - 3; x += rr(6, 10)) { tree(x, -287.5 + rr(-0.8, 0.8)); if (R() < 0.6) tree(x + 3, -277.8, rr(0.8, 1.05)); }
      for (const x of [-200, -100, 0, 100, 200]) benches.push([x, -279.2, Math.PI]);
    }

    /* ---------- 大道對面街廓一樓的店面：玻璃櫥窗、遮雨棚、招牌 ---------- */
    const shopGlass = [];
    {
      const shopA = atlas(SHOPS, 256, 64, 4, (g, s, w, h, i) => {
        g.fillStyle = ['#2f3a44', '#f4f4f0', '#6b3f2a', '#2f6b4a', '#1f2f4f', '#8a2f2f', '#2f8f6f', '#3a6fb8'][i % 8]; g.fillRect(0, 0, w, h);
        label(g, s, w / 2, h / 2 + 2, s.length > 5 ? 28 : 36, i % 8 === 1 ? '#2b2f33' : '#ffffff', 900);
      });
      const signs = [];
      let k = 0;
      [[-70, -49], [-47, -29], [-27, -9], [-7, 10]].forEach(([z0, z1], i) => {
        const xf = -53 - (i % 2) * 3;
        const n = Math.max(2, Math.floor((z1 - z0 - 1) / 6)), w = (z1 - z0 - 1) / n;
        for (let j = 0; j < n; j++) {
          const zc = z0 + 0.5 + w * (j + 0.5);
          shopGlass.push(put('shopGlass', xf + 0.04, 1.6, zc, 0.06, 2.6, w - 0.9));
          put('awning', xf + 0.72, 3.15, zc, w - 0.4, 0.1, 1.5, Math.PI / 2, pickR(['#c0392b', '#2f9e6f', '#2f5d8a', '#e67e22', '#16a085', '#7a2f2f', '#f2c14e', '#5d666d']), 0.3);
          signs.push({ x: xf + 0.06, y: 3.95, z: zc, w: w - 1, h: 0.78, ry: Math.PI / 2, uv: shopA.uv(k % SHOPS.length) });
          if (k === 0) for (const dz of [-1.3, 1.3]) { put('ttop', xf + 1.1, 0.88, zc + dz, 0.45, 0.04, 0.45, 0, '#f2f2f2'); put('pole', xf + 1.1, 0.5, zc + dz, 0.04, 0.75, 0.04, 0, '#5d666d'); }
          k++;
        }
      });
      signMesh(signs, keep(new T.MeshStandardMaterial({ map: shopA.tex, roughness: 0.6 })));
    }

    /* ---------- 行道樹與路燈 ---------- */
    const nearBox = (r, a, m) => r.boxes.some((b) => { const [s0, s1] = along(b, r); return a > s0 - m && a < s1 + m; });
    const onDrive = (r, side, x) => (drives[r.id + ':' + side] || []).some(([x0, x1]) => x > x0 && x < x1);
    for (const r of EW) for (const side of [-1, 1]) {
      const z = r.c + side * (r.w / 2 + 0.8);
      let n = 0;
      for (let x = r.lo + 5; x < r.hi - 4; x += rr(11, 14)) {
        if (nearBox(r, x, 6) || onDrive(r, side, x)) continue;
        tree(x, z, rr(0.8, 1.0), 'r');
        if (n++ % 3 === (side > 0 ? 0 : 1)) lamps.push([x + 3, r.c + side * (r.w / 2 + 0.45), 0, -side]);
      }
    }
    for (const r of NS) for (const side of [-1, 1]) {
      const x = r.c + side * (r.w / 2 + (r.avenue ? 0.9 : 0.8));
      const hi = r.avenue ? -76 : r.id === 'M1' ? -88 : r.hi - 3;
      let n = 0;
      for (let z = r.lo + 5; z < hi; z += rr(11, 14)) {
        if (nearBox(r, z, 6)) continue;
        if (r.id === 'L2' && side < 0 && z > -37 && z < -10) continue;
        tree(x, z, rr(0.8, 1.0), 'r');
        if (n++ % 3 === (side > 0 ? 0 : 1)) lamps.push([r.c + side * (r.w / 2 + 0.45), z + 3, -side, 0]);
      }
    }

    /* ---------- 建立所有靜態的 InstancedMesh ---------- */
    qBase.mesh(lawnM);
    qLawn.mesh(lawnM);
    qPave.mesh(paverM);
    qAsph.mesh(asphM);
    qLaneEW.mesh(laneM);
    qLaneNS.mesh(laneM);
    qAve.mesh(aveM);
    qPaint.mesh(paintM);
    qConc.mesh(concM);
    qSoil.mesh(soilM);
    qWater.mesh(waterM);
    const matW = whiteM(), matS = shinyM();
    build('curb', unit, std('#b7bcc0'));
    build('hedge', unit, std('#ffffff', { roughness: 1 }));
    build('wood', unit, std(WOOD, { roughness: 0.9 }));
    const bodyIM = build('body', unit, matW, { kind: 'house', map: 'body' });
    build('gbody', unit, matW, { kind: 'house', map: 'gbody' });
    build('base', unit, matW);
    build('roofG', gableG, matS, { kind: 'house', map: 'roofG' });
    build('roofH', hipG, matS, { kind: 'house', map: 'roofH' });
    build('roofS', gableG, matS);
    build('gdoor', unit, matW);
    build('door', unit, matS);
    build('step', unit, matW);
    const winM = basic('#ffffff');
    const winIM = build('win', unit, winM);
    const porchM = basic('#6d7479');
    build('porch', unit, porchM);
    build('chim', unit, matW);
    build('solar', unit, std('#24324a', { roughness: 0.3, metalness: 0.5 }));
    build('flower', ico0, matW);
    build('shrub', ico0, std('#ffffff', { roughness: 1 }));
    build('post', unit, matW);
    build('mbox', unit, matS);
    build('picket', planeV, keep(new T.MeshStandardMaterial({ map: picketT, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.8 })));
    build('ttop', cylG, matW);
    build('pole', cylG, matS);
    build('chair', unit, matW);
    build('umb', coneG, matW);
    build('coping', unit, std('#f2f0ea'));
    build('lounger', unit, matW);
    build('tramp', cylG, std('#1f2327', { roughness: 0.7 }));
    build('ring', torusG, matS);
    build('frame', unit, matS);
    build('dogh', unit, matW);
    build('aptTop', unit, matW);
    build('tank', cylG, std('#cfd3d6', { metalness: 0.6, roughness: 0.35 }));
    build('tankLeg', unit, matW);
    build('hoopPole', unit, matS);
    build('hoopBoard', unit, matW);
    build('play', unit, matS);
    build('pillar', cylG, matW);
    build('counter', unit, matW);
    const canopyIM = build('canopy', unit, matW, P_NM);
    const bulbM = basic('#6d6250');
    const bulbIM = build('bulb', icoG, bulbM);
    build('stallPole', unit, matW);
    const stringIM = build('string', icoG, bulbM);
    for (const o of [canopyIM, bulbIM, stringIM]) { if (o) { root.remove(o); mktG.add(o); } }
    build('cart', unit, matS);
    build('pylon', unit, matW);
    build('goal', unit, matW);
    build('schoolWall', unit, matW);
    build('flagPole', cylG, matS);
    build('flag', unit, matW);
    build('deck', unit, matW);
    build('gazeboBase', keep(new T.CylinderGeometry(1, 1, 1, 6)), matW);
    const shopGlassM = basic('#ffffff');
    const shopIM = build('shopGlass', unit, shopGlassM);
    if (shopIM) for (let i = 0; i < I.shopGlass.length; i++) shopIM.setColorAt(i, CC('#5d7486'));
    build('awning', unit, matW);
    /* 路燈 */
    for (const [x, z, ax, az] of lamps) {
      put('lampPole', x, 3.2, z, 0.1, 6.4, 0.1);
      put('lampArm', x + ax * 1.1, 6.35, z + az * 1.1, Math.abs(ax) * 2.2 + 0.14, 0.12, Math.abs(az) * 2.2 + 0.14);
      put('lampHead', x + ax * 2.1, 6.2, z + az * 2.1, ax ? 0.9 : 0.45, 0.18, az ? 0.9 : 0.45);
      put('lampPool', x + ax * 2.1, 0.22, z + az * 2.1, 9, 1, 9);
    }
    const poleM = std('#4d565d', { metalness: 0.6, roughness: 0.4 });
    build('lampPole', cylG, poleM);
    build('lampArm', unit, poleM);
    const lampHeadM = basic('#6d7479');
    build('lampHead', unit, lampHeadM);
    const glowT = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,214,150,0.9)'); gr.addColorStop(1, 'rgba(255,214,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    const poolGlowM = keep(new T.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending }));
    build('lampPool', planeH, poolGlowM);
    const porchGlowM = keep(new T.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending }));
    build('glow', planeH, porchGlowM);
    /* 長椅 */
    for (const [x, z, ry] of benches) {
      put('bench', x, Y0 + 0.45, z, 1.8, 0.08, 0.5, ry, '#8a6a4e');
      put('bench', x - Math.sin(ry) * 0.22, Y0 + 0.75, z - Math.cos(ry) * 0.22, 1.8, 0.5, 0.06, ry, '#8a6a4e');
    }
    build('bench', unit, matW);
    /* 樹 */
    trees.forEach(([x, z, s, kind]) => {
      const y = Y0;
      put('trunk', x, y + 1.2 * s, z, 0.2 * s, 2.4 * s, 0.2 * s, 0, '#5a4636');
      if (kind === 'c') put('cone', x, y + 3.6 * s, z, 1.5 * s, 4.6 * s, 1.5 * s, 0, pickR(['#2f5d3a', '#355f3f', '#2a5434']));
      else put('crown', x, y + 3.3 * s, z, 1.9 * s, 1.7 * s, 1.9 * s, R() * 3, pickR(['#3f7f4a', '#4a8a52', '#367043', '#5a9458', '#6b9a4a', '#4f8f3a']));
    });
    build('trunk', cylG, std('#ffffff', { roughness: 0.9 }));
    build('crown', icoG, std('#ffffff', { roughness: 0.9 }));
    build('cone', coneG, std('#ffffff', { roughness: 0.9 }));

    /* ---------- 停在家門口 / 超市 / 公寓停車場的車 ---------- */
    const parkSpots = [];
    houses.forEach((h) => { h.spot = parkSpots.length; parkSpots.push({ x: h.car.x, z: h.car.z, ry: h.car.ry, col: h.car.col, suv: h.car.suv, on: true }); });
    superStalls.forEach((s) => { s.spot = parkSpots.length; parkSpots.push({ x: s.x, z: s.z, ry: s.ry, col: s.col, suv: R() < 0.3, on: false }); });
    const aptStalls = [];
    for (let x = -244.7; x < -201; x += 2.6) { const s = { spot: parkSpots.length }; aptStalls.push(s); parkSpots.push({ x, z: 6.3, ry: Math.PI, col: pickR(CARC), suv: R() < 0.3, on: R() < 0.7 }); }
    const NPK = parkSpots.length;
    const pkBody = dyn(unit, whiteM(), NPK, (i) => parkSpots[i].col);
    const pkCab = dyn(unit, std('#1d2730', { metalness: 0.4, roughness: 0.25 }), NPK);
    function drawParked() {
      parkSpots.forEach((p, i) => {
        if (!p.on) { hideI(pkBody, i); hideI(pkCab, i); return; }
        const h = p.suv ? 1.0 : 0.8, len = p.suv ? 4.7 : 4.4;
        setI(pkBody, i, p.x, Y0 + 0.35 + h / 2, p.z, 1.8, h, len, p.ry);
        setI(pkCab, i, p.x - Math.sin(p.ry) * 0.25, Y0 + 0.4 + h + 0.3, p.z - Math.cos(p.ry) * 0.25, 1.65, 0.62, len * 0.56, p.ry);
      });
      pkBody.instanceMatrix.needsUpdate = pkCab.instanceMatrix.needsUpdate = true;
    }

    /* ======================================================================
     * 居民
     * ====================================================================== */
    /* 人行道網路：每條道路兩側各一條「人行道中心線」，交會點當節點，找路用 Dijkstra */
    const SWL = [];
    for (const e of EW) { const off = e.w / 2 + SW / 2, lo = e.id === 'RE' ? 143 : e.lo; SWL.push({ ew: true, c: e.c - off, lo, hi: e.hi }, { ew: true, c: e.c + off, lo, hi: e.hi }); }
    for (const n of NS) { const off = n.w / 2 + (n.avenue ? 2 : SW / 2), hi = n.avenue ? BZ1 : n.id === 'M1' ? -86 : n.hi; SWL.push({ ew: false, c: n.c - off, lo: n.lo, hi }, { ew: false, c: n.c + off, lo: n.lo, hi }); }
    const nodes = [];
    SWL.forEach((L) => { L.nodes = []; });
    for (const A of SWL) if (A.ew) for (const B of SWL) if (!B.ew) {
      if (B.c >= A.lo - 0.01 && B.c <= A.hi + 0.01 && A.c >= B.lo - 0.01 && A.c <= B.hi + 0.01) { const k = nodes.length; nodes.push({ x: B.c, z: A.c, adj: [] }); A.nodes.push(k); B.nodes.push(k); }
    }
    const coordOn = (L, k) => (L.ew ? nodes[k].x : nodes[k].z);
    for (const L of SWL) {
      L.nodes.sort((p, q) => coordOn(L, p) - coordOn(L, q));
      for (let i = 1; i < L.nodes.length; i++) { const a = L.nodes[i - 1], b = L.nodes[i], d = coordOn(L, b) - coordOn(L, a); nodes[a].adj.push([b, d]); nodes[b].adj.push([a, d]); }
    }
    const lineAt = (ew, c, a) => SWL.find((L) => L.ew === ew && Math.abs(L.c - c) < 0.01 && L.lo - 0.01 <= a && L.hi + 0.01 >= a);
    const ptOn = (L, a) => (L.ew ? [a, L.c] : [L.c, a]);
    function swRoute(L1, a1, L2, a2) {
      if (L1 === L2) return [ptOn(L1, a1), ptOn(L2, a2)];
      const nb = (L, a) => { let lo = -1, hi = -1; for (const k of L.nodes) { if (coordOn(L, k) <= a) lo = k; else { hi = k; break; } } return [lo, hi].filter((k) => k >= 0); };
      const N = nodes.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
      for (const k of nb(L1, a1)) dist[k] = Math.abs(coordOn(L1, k) - a1);
      const tg = new Map(nb(L2, a2).map((k) => [k, Math.abs(coordOn(L2, k) - a2)]));
      let best = Infinity, bestK = -1;
      for (;;) {
        let u = -1, du = Infinity;
        for (let k = 0; k < N; k++) if (!done[k] && dist[k] < du) { du = dist[k]; u = k; }
        if (u < 0 || du >= best) break;
        done[u] = 1;
        if (tg.has(u) && du + tg.get(u) < best) { best = du + tg.get(u); bestK = u; }
        for (const [v, w] of nodes[u].adj) if (du + w < dist[v]) { dist[v] = du + w; prev[v] = u; }
      }
      if (bestK < 0) return null;
      const path = [];
      for (let k = bestK; k >= 0; k = prev[k]) path.unshift([nodes[k].x, nodes[k].z]);
      return [ptOn(L1, a1)].concat(path, [ptOn(L2, a2)]);
    }
    houses.forEach((h) => { h.sw = lineAt(true, h.swZ, h.x); });
    /** 起訖點：out = 從室內走到人行道上的那幾個點（最後一點在人行道上） */
    const epHouse = (h) => ({ out: [h.door, [h.x, h.swZ]], L: h.sw, a: h.x });
    const epPlace = (L, a, inner) => ({ out: inner.slice().reverse().concat([ptOn(L, a)]), L, a });
    const PL = {
      school: () => epPlace(lineAt(true, -87.5, 37), 37, [[37, -90.5], [37, -101.4]]),
      super: () => epPlace(lineAt(false, 144.5, -30), -30, [[141, -30], [116, -40.5], [115, -43.9]]),
      lake: () => epPlace(lineAt(true, -149.5, -97), -97, [[-97, -152.5], [-97, -157.4]]),
      market: () => (R() < 0.5 ? epPlace(lineAt(false, -144.5, -20), -20, [[-141, -20], [-116, -20]]) : epPlace(lineAt(true, -76.5, TX), TX, [[TX, -73], [TX, -46]])),
      apts: () => (R() < 0.5 ? epPlace(lineAt(false, -155.5, -40), -40, [[-158.5, -40], [-173.8, -40]]) : epPlace(lineAt(true, -76.5, -222), -222, [[-222, -73.5], [-222, -70.1]])),
      sports: () => epPlace(lineAt(true, -211.5, 24), 24, [[24, -214.5], [24, -227.5]]),
      green: () => { const x = pickR([-200, -100, 10, 100, 200]) + rr(-6, 6); return epPlace(lineAt(true, -273.5, x), x, [[x, -276.5], [x, -282.5]]); },
    };
    function trip(A, B) {
      const mid = A.L && B.L ? swRoute(A.L, A.a, B.L, B.a) : null;
      if (!mid) return null;
      return A.out.concat(mid.slice(1, -1), B.out.slice().reverse());
    }
    const randSpot = () => {
      for (let k = 0; k < 20; k++) {
        const L = SWL[Math.floor(Math.random() * SWL.length)];
        const a = U.rand(L.lo + 4, L.hi - 4);
        if (!L.ew && L.c > -50 && L.c < -30 && a > -70) continue;
        return { out: [ptOn(L, a)], L, a };
      }
      return null;
    };

    /* ---------- 人（一個人 = 褲子 + 上衣 + 頭三個 instance） ---------- */
    const MAXT = 260;
    const pantsG = keep(new T.CylinderGeometry(0.15, 0.13, 0.52, 8)); pantsG.translate(0, 0.26, 0);
    const shirtG = keep(new T.CylinderGeometry(0.19, 0.23, 0.78, 8)); shirtG.translate(0, 0.9, 0);
    const headG = keep(new T.SphereGeometry(0.13, 10, 8)); headG.translate(0, 1.47, 0);
    const hs = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    const tPants = dyn(pantsG, whiteM(), MAXT, (i) => PANTS[Math.floor(hs(i, 1) * PANTS.length)]);
    const tBody = dyn(shirtG, whiteM(), MAXT, (i) => SHIRT[Math.floor(hs(i, 2) * SHIRT.length)]);
    const tHead = dyn(headG, whiteM(), MAXT, (i) => SKIN[Math.floor(hs(i, 3) * SKIN.length)]);
    /* 頭髮：蓋住頭頂與後腦的半球，臉露在前面（+z 是正面） */
    const hairG = keep(new T.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56)); hairG.translate(0, 1.49, -0.018);
    const HAIR = ['#2a211c', '#3b2a20', '#1b1b1d', '#5a3b26', '#7a5230', '#c8a165', '#8a3b2a', '#d9d4cc'];
    const tHair = dyn(hairG, whiteM(), MAXT, (i) => HAIR[Math.floor(hs(i, 4) * HAIR.length)]);
    const PEOPLE = [tPants, tBody, tHead, tHair];
    const agents = [], free = [];
    for (let i = MAXT - 1; i >= 0; i--) free.push(i);
    const kindCount = {};
    /* 聊天泡泡（sprite） */
    const emoMats = EMO.map((e) => {
      const t = canvasTex(128, 128, (g) => {
        g.fillStyle = 'rgba(255,255,255,0.96)'; rrect(g, 8, 8, 112, 92, 30); g.fill();
        g.beginPath(); g.moveTo(52, 98); g.lineTo(64, 122); g.lineTo(76, 98); g.fill();
        g.strokeStyle = 'rgba(40,50,60,0.25)'; g.lineWidth = 3; rrect(g, 8, 8, 112, 92, 30); g.stroke();
        g.font = '62px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 57);
      });
      return keep(new T.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
    });
    const MAXB = 20, bubbles = [];
    for (let i = 0; i < MAXB; i++) { const s = new T.Sprite(emoMats[0]); s.visible = false; s.raycast = noop; s.scale.set(1.5, 1.5, 1); root.add(s); bubbles.push({ s, who: null }); }
    function bubble(a, emo, dur) {
      if (a.bub) { a.bub.s.material = emoMats[emo]; a.bub.left = dur; return; }
      const b = bubbles.find((x) => !x.who);
      if (!b) return;
      b.who = a; b.left = dur; b.s.material = emoMats[emo]; b.s.visible = true; a.bub = b;
    }
    const dropBubble = (a) => { if (a.bub) { a.bub.who = null; a.bub.s.visible = false; a.bub = null; } };

    /* 狗：散步時跟在主人旁邊；院子裡的狗白天在後院晃 */
    const MAXD = 40;
    const dBody = dyn(unit, whiteM(), MAXD, () => '#c8a165');
    const dHead = dyn(unit, whiteM(), MAXD, () => '#c8a165');
    const dogs = [], dogFree = [];
    for (let i = MAXD - 1; i >= 0; i--) dogFree.push(i);
    function newDog(col, owner, hy) {
      if (!dogFree.length) return null;
      const d = { slot: dogFree.pop(), owner, hy, x: owner ? owner.x : hy.yard.x0, z: owner ? owner.z : hy.yard.z[0], ry: 0, tgt: null, pause: 0, ph: Math.random() * 6 };
      dBody.setColorAt(d.slot, CC(col)); dHead.setColorAt(d.slot, CC(col));
      dBody.instanceColor.needsUpdate = dHead.instanceColor.needsUpdate = true;
      dogs.push(d);
      return d;
    }
    const dropDog = (d) => { const i = dogs.indexOf(d); if (i >= 0) dogs.splice(i, 1); hideI(dBody, d.slot); hideI(dHead, d.slot); dogFree.push(d.slot); };

    function spawn(kind, steps, opt) {
      if (!free.length || !steps || !steps.length) return null;
      opt = opt || {};
      const a = { kind, slot: free.pop(), steps, si: 0, x: 0, z: 0, ry: 0, pose: 'walk', sc: (opt.kid ? U.rand(0.6, 0.7) : U.rand(0.95, 1.05)) * 1.15, ph: Math.random() * 6, lo: opt.lo !== undefined ? opt.lo : U.rand(-0.7, 0.7), hidden: true, bub: null, dog: null };
      const s0 = steps.find((s) => s.pts || s.at);
      if (s0 && s0.pts) { a.x = s0.pts[0][0]; a.z = s0.pts[0][1]; } else if (s0) { a.x = s0.at[0]; a.z = s0.at[1]; }
      a.bx = a.x; a.bz = a.z;
      agents.push(a);
      kindCount[kind] = (kindCount[kind] || 0) + 1;
      return a;
    }
    function despawn(a) {
      dropBubble(a);
      if (a.dog) dropDog(a.dog);
      if (a.swing !== undefined) swings[a.swing].kid = null;
      for (const im of PEOPLE) hideI(im, a.slot);
      free.push(a.slot);
      kindCount[a.kind]--;
    }
    const go = (pts, v, pose, extra) => Object.assign({ t: 'go', pts, v: v || U.rand(1.15, 1.5), pose: pose || 'walk' }, extra || {});
    const stay = (dur, pose, extra) => Object.assign({ t: 'stay', dur, pose: pose || 'stand' }, extra || {});
    const wander = (box, dur, v, pose, extra) => Object.assign({ t: 'wander', box, dur, v, pose: pose || 'walk' }, extra || {});
    const rndHouse = () => houses[Math.floor(Math.random() * houses.length)];
    /** 去公園、球場多半是住附近的人：從離目的地最近的 30 戶裡挑（偶爾也有遠一點的） */
    const nearCache = new Map();
    const nearHouse = (x, z) => {
      if (Math.random() < 0.2) return rndHouse();
      const key = `${Math.round(x)},${Math.round(z)}`;
      let list = nearCache.get(key);
      if (!list) { list = houses.slice().sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 30); nearCache.set(key, list); }
      return list[Math.floor(Math.random() * list.length)];
    };
    const placeFor = () => {
      const r = Math.random();
      if (r < 0.22) return PL.super();
      if (r < 0.4) return PL.lake();
      if (r < 0.58 && mktOpen) return PL.market();
      if (r < 0.66 && !weekend && hour < 16) return PL.school();
      if (r < 0.76) return PL.apts();
      if (r < 0.88) return PL.sports();
      return PL.green();
    };

    /* 各種居民的出現方式 */
    const SPAWN = {
      errand() {
        const h = rndHouse(), home = epHouse(h), dest = Math.random() < 0.45 ? epHouse(rndHouse()) : placeFor();
        const back = Math.random() < 0.5;
        const pts = back ? trip(dest, home) : trip(home, dest);
        if (!pts) return;
        const v = U.rand(1.15, 1.5);
        spawn('errand', [go(pts, v)]);
        if (h.kids && Math.random() < 0.35) spawn('errand', [stay(0.9, 'stand', { hide: true }), go(pts, v)], { kid: true, lo: -0.5 });
      },
      dog() {
        const list = houses.filter((h) => h.dog);
        const h = list.length ? list[Math.floor(Math.random() * list.length)] : rndHouse();
        const home = epHouse(h), mid = randSpot();
        if (!mid) return;
        const a1 = trip(home, mid), a2 = trip(mid, home);
        if (!a1 || !a2) return;
        const a = spawn('dog', [go(a1.concat(a2.slice(1)), U.rand(1.0, 1.25))]);
        if (a) a.dog = newDog(h.dog ? h.dog.col : pickR(['#c8a165', '#3b3330', '#f0ead8', '#8a5a3c']), a, null);
      },
      jog() {
        if (Math.random() < 0.3) {
          const lake = PL.lake(), ent = trip(randSpot() || lake, lake);
          if (!ent) return;
          const loop = [];
          for (let k = 0; k <= ringPath.length * 2; k++) loop.push(ringPath[ringIdx(RING_IN + k)].slice());
          spawn('jog', [go(ent.concat(loop, ent.slice().reverse()), U.rand(2.6, 3.2), 'run')]);
          return;
        }
        const A = randSpot(), B = randSpot();
        if (!A || !B) return;
        const pts = trip(A, B);
        if (pts) spawn('jog', [go(pts, U.rand(2.6, 3.3), 'run')]);
      },
      chat() {
        const h = rndHouse(), k = houses.indexOf(h);
        const nb = houses[k + 1] && houses[k + 1].road === h.road && houses[k + 1].dirIn === h.dirIn ? houses[k + 1] : null;
        const mx = nb ? (h.x + nb.x) / 2 : h.x + 2;
        const P1 = [mx - 0.5, h.swZ], P2 = [mx + 0.5, h.swZ];
        const dur = U.rand(14, 30);
        const A = spawn('chat', [go([h.door, [h.x, h.swZ], P1]), stay(dur, 'talk', { ry: Math.PI / 2, talk: true }), go([P1, [h.x, h.swZ], h.door])], { lo: 0 });
        const o = nb || rndHouse();
        const way = nb ? [o.door, [o.x, o.swZ], P2] : trip(randSpot() || epHouse(o), { out: [P2], L: h.sw, a: P2[0] });
        if (!A || !way) return;
        const B = spawn('chat', [go(way), stay(dur + 2, 'talk', { ry: -Math.PI / 2, talk: true }), go(nb ? [P2, [o.x, o.swZ], o.door] : trip({ out: [P2], L: h.sw, a: P2[0] }, epHouse(o)) || [P2])], { lo: 0 });
        if (B) { A.mate = B; B.mate = A; B.ph = A.ph + Math.PI; }
      },
      garden() {
        const h = rndHouse();
        spawn('garden', [go([h.door, h.bed], 1.0), stay(U.rand(18, 45), 'bend'), go([h.bed, h.door], 1.0)], { lo: 0 });
      },
      tramp() {
        const list = houses.filter((h) => h.tramp);
        if (!list.length) return;
        const h = list[Math.floor(Math.random() * list.length)];
        spawn('tramp', [go([h.back, h.tramp], 1.3, 'run'), stay(U.rand(20, 50), 'bounce', { at: h.tramp }), go([h.tramp, h.back], 1.3, 'run')], { kid: true, lo: 0 });
      },
      swing() {
        const idx = swings.findIndex((s) => !s.kid);
        if (idx < 0) return;
        const sw = swings[idx], h = houses.find((x) => x.swing && x.swing.includes(idx));
        if (!h) return;
        const a = spawn('swing', [go([h.back, [sw.x, sw.z + 0.5]], 1.2, 'run'), stay(U.rand(20, 45), 'swing', { swing: idx }), go([[sw.x, sw.z + 0.5], h.back], 1.2, 'run')], { kid: true, lo: 0 });
        if (a) { a.swing = idx; sw.kid = a; }
      },
      swim() {
        const list = houses.filter((h) => h.pool);
        if (!list.length) return;
        const h = list[Math.floor(Math.random() * list.length)], p = h.pool;
        const zc = (p.z0 + p.z1) / 2 + U.rand(-0.8, 0.8), x0 = p.x0 + 0.7, x1 = p.x1 - 0.7;
        const laps = [];
        for (let k = 0; k < 3; k++) laps.push([x0, zc], [x1, zc]);
        spawn('swim', [go([h.back, [x0 - 1.2, zc]], 1.1), go(laps, 0.75, 'swim'), go([[x0 - 1.2, zc], h.back], 1.1)], { lo: 0, kid: Math.random() < 0.5 });
      },
      patio() {
        const list = houses.filter((h) => h.patio);
        if (!list.length) return;
        const h = list[Math.floor(Math.random() * list.length)];
        const n = 2 + Math.floor(Math.random() * 3), dur = U.rand(25, 50);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2, at = [h.patio[0] + Math.cos(a) * 1.5, h.patio[1] + Math.sin(a) * 1.2];
          spawn('patio', [go([h.back, at], 1.1), stay(dur + k, 'talk', { ry: Math.atan2(h.patio[0] - at[0], h.patio[1] - at[1]), talk: true, emo: [12, 8, 6, 0] }), go([at, h.back], 1.1)], { lo: 0, kid: h.kids > k - 1 && k >= 2 });
        }
      },
      recess() {
        const x = U.rand(-18, 26), door = [x < 4 ? 0 : 35.5, x < 4 ? -125.6 : -101.6];
        spawn('recess', [go([door, [x, -118]], 2.2, 'run'), wander([-23, 25, -121, -94], U.rand(18, 40), U.rand(2.0, 2.8), 'run', { idle: 'stand', emo: 2 }), go([[x, -118], door], 2.0, 'run')], { kid: true, lo: 0 });
      },
      toSchool() {
        const h = rndHouse(), pts = trip(epHouse(h), PL.school());
        if (!pts) return;
        spawn('school', [go(pts, 1.3)], { kid: true, lo: 0.4 });
        if (Math.random() < 0.4) spawn('school', [go(pts, 1.3)], { lo: -0.4 });
      },
      fromSchool() {
        const h = rndHouse(), pts = trip(PL.school(), epHouse(h));
        if (!pts) return;
        spawn('school', [go(pts, 1.25)], { kid: true, lo: 0.4 });
        if (Math.random() < 0.3) spawn('school', [go(pts, 1.25)], { lo: -0.4 });
      },
      lake() {
        const ent = PL.lake(), from = Math.random() < 0.7 ? epHouse(nearHouse(LK.x, LK.z)) : randSpot();
        const inP = from && trip(from, ent);
        if (!inP) return;
        /* 一律從入口接上環湖步道再沿著步道走（直線走過去會穿過湖面） */
        const dir = Math.random() < 0.5 ? 1 : -1, loop = [];
        for (let k = 0; k <= ringPath.length; k++) loop.push(ringPath[ringIdx(RING_IN + dir * k)]);
        const r = Math.random();
        if (r < 0.25) {
          const b = benches.filter((x) => Math.abs(x[1] - LK.z) < 30 && Math.abs(x[0] - LK.x) < 40);
          const bb = b[Math.floor(Math.random() * b.length)];
          if (bb) {
            const at = [bb[0] + Math.sin(bb[2]) * 0.15, bb[1] + Math.cos(bb[2]) * 0.15];
            const kb = ringIdx(Math.round(Math.atan2((bb[1] - LK.z) / (LK.rz + 6), (bb[0] - LK.x) / (LK.rx + 6)) / (Math.PI * 2) * ringPath.length));
            spawn('lake', [go(inP.concat(ringWay(RING_IN, kb), [at])), stay(U.rand(60, 150), 'sit', { ry: bb[2], at }), go([at].concat(ringWay(kb, RING_IN), inP.slice().reverse()))]);
            return;
          }
        }
        if (r < 0.35) { const at = [-112, -167.3]; spawn('lake', [go(inP.concat([[-112, -160.5], at])), stay(U.rand(60, 160), 'stand', { ry: Math.PI, emo: [15] }), go([at, [-112, -160.5]].concat(inP.slice().reverse()))]); return; }
        spawn('lake', [go(inP.concat(loop, inP.slice().reverse()))]);
      },
      shop() {
        const on = superStalls.filter((s) => s.on);
        if (!on.length) return;
        const s = on[Math.floor(Math.random() * on.length)];
        const pts = [[s.x + 1.6, s.z], [s.x + 1.6, s.aisleZ], [115, -41.5], [115, -43.9]];
        spawn('shop', [go(Math.random() < 0.5 ? pts : pts.slice().reverse())], { lo: 0 });
      },
      nm() {
        const ent = PL.market(), from = Math.random() < 0.6 ? epHouse(rndHouse()) : PL.apts();
        const inP = trip(from, ent);
        if (!inP) return;
        const pray = Math.random() < 0.15;
        const steps = [go(inP), wander([TX - 2.4, TX + 2.4, -44, 5], U.rand(20, 45), U.rand(0.8, 1.1), 'walk', { idle: 'stand', p0: 1.5, p1: 5, emo: 14 })];
        if (pray) steps.push(go([[TX, -46], [TX, -51.5]], 1.0), stay(5, 'bend', { ry: Math.PI, emo: [17] }), go([[TX, -51.5], [TX, -46]], 1.0));
        const outP = trip(ent, from);
        if (!outP) return;
        steps.push(go([[TX, -30], ent.out[0]].concat(outP.slice(1))));
        spawn('nm', steps);
      },
      hoops() {
        const apt = Math.random() < 0.4;
        const box = apt ? [-235, -211, -45, -34] : Math.random() < 0.5 ? [-25, -1, -240, -229] : [-25, -1, -256, -246];
        const ent = apt ? PL.apts() : PL.sports(), from = epHouse(nearHouse((box[0] + box[1]) / 2, (box[2] + box[3]) / 2));
        const inP = trip(from, ent);
        if (!inP) return;
        const at = [U.rand(box[0], box[1]), U.rand(box[2], box[3])];
        spawn('hoops', [go(inP.concat([at])), wander(box, U.rand(90, 240), U.rand(2, 2.8), 'run', { idle: 'hoop', p0: 0.8, p1: 2.5, emo: 13 }), go([at].concat(inP.slice().reverse()))]);
      },
      poolSwim() {
        const z = -244 + Math.floor(Math.random() * 5) * 2.2 + 1.1;
        const laps = [];
        for (let k = 0; k < 2; k++) laps.push([10.8, z], [34.2, z]);
        spawn('poolSwim', [go([[24, -250], [10, z - 0.9]], 1.1), go(laps, 0.85, 'swim'), go([[10, z - 0.9], [24, -250]], 1.1)], { lo: 0 });
      },
    };

    /* ---------- 時間：人數目標、亮燈、停車 ---------- */
    let hour = 9, weekend = false, night = 0, mktOpen = false, superOpen = true, tgt = {};
    const between = (h, a, b) => h >= a && h < b;
    function targets() {
      const h = hour, we = weekend, day = between(h, 7, 21);
      const kidsPlay = we ? between(h, 9, 12) || between(h, 14, 18.5) : between(h, 15.5, 19);
      const ERR = [1, 0, 0, 0, 0, 1, 3, 7, 9, 6, 6, 7, 9, 8, 7, 8, 10, 13, 13, 11, 8, 5, 3, 1];
      const o = {
        errand: ERR[Math.floor(h)] * (we ? 1.4 : 1),
        dog: between(h, 6, 9) || between(h, 17, 21) ? 6 : between(h, 9, 17) ? 2 : 0,
        jog: between(h, 5.5, 8.5) || between(h, 17.5, 21) ? 7 : day ? 1 : 0,
        chat: day ? (we ? 12 : 6) : between(h, 21, 22.5) ? 2 : 0,
        garden: between(h, 8, 11) || between(h, 15, 18) ? (we ? 7 : 3) : 0,
        tramp: kidsPlay ? 6 : 0,
        swing: kidsPlay ? 4 : 0,
        swim: between(h, 10, 17.5) ? (we ? 8 : 3) : 0,
        patio: we && (between(h, 11, 14) || between(h, 17, 20)) ? 14 : !we && between(h, 18, 20) ? 4 : 0,
        recess: !we && (between(h, 10, 10.6) || between(h, 12, 13.3)) ? 34 : !we && (between(h, 9, 9.8) || between(h, 14, 14.8)) ? 14 : 0,
        school: !we && (between(h, 7.1, 8.1) || between(h, 15.8, 17)) ? 14 : 0,
        lake: day ? (we ? 14 : 8) : between(h, 21, 22) ? 2 : 0,
        shop: superOpen ? (between(h, 17, 20) ? 10 : we ? 9 : 5) : 0,
        nm: mktOpen ? (we ? 46 : 32) : 0,
        hoops: (we && between(h, 9, 20)) || (!we && between(h, 16.5, 21)) ? 10 : 0,
        poolSwim: between(h, 9, 20) ? (we ? 8 : 4) : 0,
      };
      /* 街上要看起來熱鬧：散步、遛狗、聊天這些路人再多一些 */
      for (const k of ['errand', 'dog', 'jog', 'chat', 'garden', 'lake', 'shop']) o[k] = Math.round(o[k] * 1.5);
      return o;
    }
    const RATE = { recess: 5, nm: 3, school: 2, patio: 0.4, chat: 0.6 };

    /** 某戶的車現在應該在家嗎；fresh = 剛到出門 / 回家的時間（要開車動畫，不是直接變不見） */
    function carWanted(h) {
      if (!weekend && h.commute) return { want: !between(hour, h.leave, h.ret), fresh: between(hour - h.leave, 0, 0.7) || between(hour - h.ret, 0, 0.7) };
      if (weekend && h.outing) return { want: !between(hour, h.out0, h.out1), fresh: between(hour - h.out0, 0, 0.7) || between(hour - h.out1, 0, 0.7) };
      return { want: true, fresh: false };
    }
    const SUPER_OCC = [0, 0, 0, 0, 0, 0, 0, 0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.45, 0.4, 0.42, 0.5, 0.7, 0.85, 0.75, 0.55, 0.35, 0.2, 0];
    const DAYC = K.col('#8fa6b6'), DARKC = K.col('#1b2530'), WARMC = K.col('#ffd27a'), COOLC = K.col('#e6f0ff');
    const tc = new T.Color();
    function sync(t, nk) {
      hour = U.hourOf(t);
      weekend = U.isWeekend(t);
      night = nk;
      mktOpen = weekend ? hour >= 16 || hour < 0.5 : hour >= 17;
      superOpen = between(hour, 8, 23);
      tgt = targets();
      /* 窗戶：有人在家、還沒睡就亮燈（深夜只剩少數房間） */
      const hh = hour < 4 ? hour + 24 : hour;
      for (const w of wins) {
        const h = houses[w.hi];
        const awake = hh >= h.wake + (h.early ? 0 : 0.6) && hh < h.sleep;
        const away = !weekend && h.commute && between(hour, h.leave, h.ret);
        const lit = awake && !away && w.r < (hh > h.sleep - 1.2 ? 0.3 : 0.75);
        tc.copy(DAYC).lerp(lit ? (w.warm ? WARMC : COOLC) : DARKC, night);
        winIM.setColorAt(w.i, tc);
      }
      winIM.instanceColor.needsUpdate = true;
      lampHeadM.color.copy(K.col('#6d7479')).lerp(K.col('#ffe2a8'), night);
      poolGlowM.opacity = night * 0.55;
      porchM.color.copy(K.col('#6d7479')).lerp(K.col('#ffd9a0'), night);
      porchGlowM.opacity = night * 0.32;
      const late = hour >= 0.5 && hour < 5.5 ? 0.3 : 1;
      for (const m of aptFac.mats) m.emissiveIntensity = night * 0.95 * late;
      for (const m of schoolFac.mats) m.emissiveIntensity = !weekend && between(hour, 6.5, 18.5) ? night * 0.6 : 0;
      superSignM.emissiveIntensity = superOpen ? 0.25 + night * 1.2 : 0;
      superFrontM.emissiveIntensity = superOpen ? night * 0.9 : 0;
      lanternM.emissiveIntensity = 0.2 + night * 2.2;
      mktG.visible = mktOpen;
      bulbM.color.copy(K.col('#6d6250')).lerp(K.col('#ffe4a0'), Math.max(0.35, night));
      if (mktG.userData.signM) mktG.userData.signM.emissiveIntensity = night * 0.7;
      const shopOpen = between(hour, 8, 22.5);
      if (shopIM) {
        tc.copy(K.col('#5d7486')).lerp(shopOpen ? K.col('#ffe7b8') : K.col('#1b2530'), night);
        for (let i = 0; i < I.shopGlass.length; i++) shopIM.setColorAt(i, tc);
        shopIM.instanceColor.needsUpdate = true;
      }
      /* 家門口的車：上班時間開走、傍晚開回來 */
      let dirty = false;
      for (const h of houses) {
        if (h.carMoving) continue;
        const c = carWanted(h);
        if (c.want === h.carHome) continue;
        if (c.fresh && cars.length < MAXL - 6 && Math.random() < 0.35) { if (c.want) arrive(h); else depart(h); dirty = true; }
        else if (!c.fresh) { h.carHome = c.want; parkSpots[h.spot].on = c.want; dirty = true; }
      }
      /* 超市與公寓停車場 */
      const occ = superOpen ? SUPER_OCC[Math.floor(hour)] : 0;
      const want = Math.round(occ * superStalls.length), have = superStalls.filter((s) => s.on).length;
      if (want !== have) {
        const cand = superStalls.filter((s) => s.on === (want < have));
        const n = Math.min(cand.length, Math.max(1, Math.round(Math.abs(want - have) * (firstSync ? 1 : 0.15))));
        for (let k = 0; k < n; k++) { const s = cand.splice(Math.floor(Math.random() * cand.length), 1)[0]; s.on = !s.on; parkSpots[s.spot].on = s.on; }
        dirty = true;
      }
      const aptAway = !weekend && between(hour, 8, 18) ? 0.4 : 0.85;
      for (const s of aptStalls) { const want2 = hs(s.spot, 9) < aptAway; if (parkSpots[s.spot].on !== want2 && (firstSync || Math.random() < 0.05)) { parkSpots[s.spot].on = want2; dirty = true; } }
      if (dirty || firstSync) drawParked();
      if (firstSync) {
        firstSync = false;
        for (const d of yardDogs) newDog(d.col, null, d);
      }
    }
    let firstSync = true;

    /* ======================================================================
     * 車：社區道路（兩線道，靠右行駛），路口預約制，穿越大道要等大道的車
     * ====================================================================== */
    const laneP = (r, d, a) => (r.ew ? [a, r.c + d * 2] : [r.c - d * 2, a]);
    function nextBox(r, d, a) {
      let best = null;
      for (const b of r.boxes) {
        const [s0, s1] = along(b, r);
        if (d > 0 ? s0 >= a - 0.01 : s1 <= a + 0.01) if (!best || (d > 0 ? s0 < along(best, r)[0] : s1 > along(best, r)[1])) best = b;
      }
      return best;
    }
    const conts = (r, b, d) => { const [s0, s1] = along(b, r); return d > 0 ? r.hi > s1 + 0.5 : r.lo < s0 - 0.5; };
    function pathB() {
      const P = [], cum = [];
      return {
        P, cum,
        push(p) {
          if (P.length) { const q = P[P.length - 1], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 0.05) return; cum.push(cum[cum.length - 1] + d); } else cum.push(0);
          P.push(p);
        },
        s: () => (cum.length ? cum[cum.length - 1] : 0),
      };
    }
    const randChoice = (b, r, d, opts) => { let x = Math.random() * opts.reduce((s, o) => s + o.w, 0); for (const o of opts) { x -= o.w; if (x <= 0) return o; } return opts[0]; };
    /** 沿著道路開：遇到路口由 choose 決定直走或轉彎；stop = 開到某個位置就轉進車道 */
    function carRoute(pre, r, d, a, choose, stop) {
      const pb = pathB(), bx = [];
      for (const p of pre || []) pb.push(p);
      pb.push(laneP(r, d, a));
      for (let k = 0; k < 14; k++) {
        const b = nextBox(r, d, a);
        if (stop && stop.r === r && stop.d === d && (!b || (d > 0 ? stop.a <= along(b, r)[0] : stop.a >= along(b, r)[1]))) {
          pb.push(laneP(r, d, stop.a));
          for (const p of stop.post) pb.push(p);
          return { pb, bx };
        }
        if (!b) { pb.push(laneP(r, d, d > 0 ? r.hi : r.lo)); return { pb, bx }; }
        const [s0, s1] = along(b, r);
        pb.push(laneP(r, d, d > 0 ? s0 : s1));
        const e0 = pb.s();
        const opts = [];
        if (conts(r, b, d)) opts.push({ r, d, w: 0.62 });
        const o = r.ew ? b.n : b.e;
        if (!b.avenue) for (const cd of [1, -1]) if (conts(o, b, cd)) opts.push({ r: o, d: cd, w: 0.19 });
        if (!opts.length) return { pb, bx };
        const c = choose(b, r, d, opts);
        if (c.r === r) { a = d > 0 ? s1 : s0; pb.push(laneP(r, d, a)); }
        else {
          const [t0, t1] = along(b, c.r), na = c.d > 0 ? t1 : t0;
          const E = pb.P[pb.P.length - 1], X = laneP(c.r, c.d, na);
          const Kc = r.ew ? [X[0], E[1]] : [E[0], X[1]];
          for (const tt of [0.2, 0.4, 0.6, 0.8]) { const u = 1 - tt; pb.push([u * u * E[0] + 2 * u * tt * Kc[0] + tt * tt * X[0], u * u * E[1] + 2 * u * tt * Kc[1] + tt * tt * X[1]]); }
          pb.push(X);
          r = c.r; d = c.d; a = na;
        }
        bx.push({ b, s0: e0, s1: pb.s() });
      }
      return { pb, bx };
    }
    const ENTRY = [];
    for (const e of EW) { if (e.lo <= BX0) ENTRY.push([e, 1, BX0]); ENTRY.push([e, -1, BX1]); }
    for (const n of NS) if (!n.avenue) { ENTRY.push([n, 1, BZ0]); if (n.hi >= BZ1) ENTRY.push([n, -1, BZ1]); }
    const VT = {
      car: { len: 4.4, w: 1.8, h: 0.8, cab: 0.62, cabLen: 0.55, v: [7, 10] },
      suv: { len: 4.8, w: 1.9, h: 1.0, cab: 0.75, cabLen: 0.62, v: [7, 9.5] },
      van: { len: 5.2, w: 1.9, h: 1.5, cab: 0.5, cabLen: 0.85, v: [6.5, 8.5] },
      scooter: { len: 1.9, w: 0.7, h: 0.55, cab: 0, cabLen: 0, v: [7, 10], rider: true },
    };
    const MAXL = 44;
    const cBody = dyn(unit, whiteM(), MAXL, () => '#ffffff');
    const cCab = dyn(unit, std('#1d2730', { metalness: 0.4, roughness: 0.25 }), MAXL);
    const cHeadM = basic('#fff4d6'), cTailM = basic('#ff3b30');
    const cHead = dyn(unit, cHeadM, MAXL * 2), cTail = dyn(unit, cTailM, MAXL * 2);
    const rBody = dyn(shirtG, whiteM(), MAXL, (i) => SHIRT[Math.floor(hs(i, 5) * SHIRT.length)]);
    const rHelm = dyn(keep(new T.SphereGeometry(0.17, 10, 8).translate(0, 1.47, 0)), std('#ffffff', { roughness: 0.5 }), MAXL, (i) => ['#e8e8e8', '#2b2f33', '#b33a3a', '#f2c14e', '#2f5d8a'][Math.floor(hs(i, 6) * 5)]);
    const cars = [], carFree = [];
    for (let i = MAXL - 1; i >= 0; i--) carFree.push(i);
    function newCar(route, type, col, park) {
      if (!carFree.length || !route) return null;
      const vt = VT[type];
      const c = { slot: carFree.pop(), pa: { P: route.pb.P, cum: route.pb.cum, len: route.pb.s() }, bx: route.bx, vt, s: 0, v: 0, vmax: U.rand(vt.v[0], vt.v[1]), x: 0, z: 0, ry: 0, pi: 1, park };
      cBody.setColorAt(c.slot, CC(col));
      cBody.instanceColor.needsUpdate = true;
      posCar(c);
      cars.push(c);
      return c;
    }
    function posCar(c) {
      const pa = c.pa, s = U.clamp(c.s, 0, pa.len);
      while (c.pi < pa.cum.length - 1 && pa.cum[c.pi] < s) c.pi++;
      const i = c.pi, s0 = pa.cum[i - 1], L = (pa.cum[i] - s0) || 1, k = (s - s0) / L, A = pa.P[i - 1], B = pa.P[i];
      c.x = A[0] + (B[0] - A[0]) * k; c.z = A[1] + (B[1] - A[1]) * k;
      c.ry = Math.atan2(B[0] - A[0], B[1] - A[1]);
    }
    const carType = () => { const r = Math.random(); return r < 0.55 ? 'car' : r < 0.75 ? 'suv' : r < 0.8 ? 'van' : 'scooter'; };
    function through() {
      const [r, d, a] = ENTRY[Math.floor(Math.random() * ENTRY.length)];
      const p = laneP(r, d, a);
      if (cars.some((c) => Math.hypot(c.x - p[0], c.z - p[1]) < 12)) return;
      newCar(carRoute(null, r, d, a, randChoice), carType(), pickR(CARC.concat(['#f2c14e'])));
    }
    function depart(h) {
      const sp = h.car, d = h.dirIn, lane = laneP(h.road, d, sp.x + d * 2.5);
      const c = newCar(carRoute([[sp.x, sp.z], [sp.x, (sp.z + lane[1]) / 2]], h.road, d, sp.x + d * 2.5, randChoice), sp.suv ? 'suv' : 'car', sp.col, null);
      if (!c) return;
      h.carHome = false; h.carMoving = true; c.house = h;
      parkSpots[h.spot].on = false;
    }
    function arrive(h) {
      const sp = h.car, d = h.dirIn, r = h.road;
      const stop = { r, d, a: sp.x - d * 3, post: [[sp.x, (sp.z + laneP(r, d, sp.x)[1]) / 2], [sp.x, sp.z]] };
      let route;
      if (d > 0 ? r.lo <= BX0 : r.hi >= BX1) route = carRoute(null, r, d, d > 0 ? BX0 : BX1, (b, rr_, dd, opts) => opts.find((o) => o.r === rr_) || opts[0], stop);
      else {
        const L2 = NS.find((n) => n.id === 'L2');
        route = carRoute(null, L2, -1, BZ1, (b, rr_, dd, opts) => opts.find((o) => o.r === r && o.d === d) || opts.find((o) => o.r === rr_) || opts[0], stop);
      }
      const c = newCar(route, sp.suv ? 'suv' : 'car', sp.col, h);
      if (!c) { h.carHome = true; parkSpots[h.spot].on = true; return; }
      h.carMoving = true; c.house = h;
    }
    function finishCar(c, i) {
      for (const q of c.bx) if (q.b.owner === c) q.b.owner = null;
      if (c.house) {
        c.house.carMoving = false;
        if (c.park) { c.house.carHome = true; parkSpots[c.house.spot].on = true; drawParked(); }
      }
      for (const im of [cBody, cCab, rBody, rHelm]) hideI(im, c.slot);
      for (const im of [cHead, cTail]) { hideI(im, c.slot * 2); hideI(im, c.slot * 2 + 1); }
      carFree.push(c.slot);
      cars.splice(i, 1);
    }
    /** 大道上的車這個距離內煞不住（v²/14 ≈ 7 m/s² 減速，再留一點餘裕） */
    const noStop = (d, v) => d < v * v / 14 + 0.8;
    /**
     * 大道上沒有車在路口、也沒有車快到了，社區的車才能穿越。
     * 等太久（patient）就只避開「已經煞不住」的車：路口會掛上請求（b.req），其他大道車會在路口前停下來讓它過。
     */
    function cityClear(b, patient) {
      if (!city || !city.cars) return true;
      for (const c of city.cars()) {
        const dir = city.LANES[c.li].dir, half = c.vt.len / 2;
        if (c.z + half > b.z0 - 0.5 && c.z - half < b.z1 + 0.5) return false;
        const front = c.z + dir * half, d = dir > 0 ? b.z0 - front : front - b.z1;
        if (d < 0) continue;
        if (patient ? noStop(d, c.v) : d < c.v * 1.7 + 5) return false;
      }
      return true;
    }
    if (city && city.ext) {
      /* 大道的車：前面的路口被社區車預約了就停下來；有社區車在等（req）而且還煞得住，也停下來讓它過 */
      city.ext.yieldAt = (dir, front, v) => {
        let best = Infinity;
        for (const b of aveBoxes) {
          if (!b.owner && !b.req) continue;
          const d = dir > 0 ? b.z0 - front : front - b.z1;
          if (d < -0.05) continue;
          if (!b.owner && noStop(d, v || 0)) continue;
          best = Math.min(best, d - 1);
        }
        return best;
      };
    }
    const CARR = [0.1, 0.06, 0.05, 0.05, 0.06, 0.12, 0.3, 0.75, 0.9, 0.6, 0.5, 0.5, 0.55, 0.5, 0.5, 0.55, 0.65, 0.85, 0.9, 0.7, 0.5, 0.35, 0.25, 0.15];
    let carAcc = 0;
    function tickCars(dt) {
      carAcc += dt * CARR[Math.floor(hour)] * (weekend ? 0.75 : 1) * 0.45;
      if (carAcc >= 1) { carAcc = 0; if (cars.length < MAXL - 10) through(); }
      for (const b of aveBoxes) b.req = false;
      for (const c of cars) {
        let limit = Infinity;
        const fx = Math.sin(c.ry), fz = Math.cos(c.ry);
        for (const o of cars) {
          if (o === c) continue;
          const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz;
          if (f <= 0 || f > 18) continue;
          if (Math.abs(dx * fz - dz * fx) < 1.4) limit = Math.min(limit, f - (c.vt.len + o.vt.len) / 2 - 1.8);
        }
        for (const q of c.bx) {
          if (c.s - c.vt.len / 2 > q.s1 + 0.3) { if (q.b.owner === c) q.b.owner = null; continue; }
          if (c.s + c.vt.len / 2 >= q.s0 - 0.05) { if (!q.b.owner) q.b.owner = c; continue; }
          const dist = q.s0 - (c.s + c.vt.len / 2);
          if (dist < 2.5 + c.v * 0.9 && limit > dist && !q.b.owner && (!q.b.avenue || cityClear(q.b, c.wait > 3))) q.b.owner = c;
          if (q.b.owner !== c) { limit = Math.min(limit, dist - 0.4); if (q.b.avenue && c.wait > 3) q.b.req = true; }
          break;
        }
        if (c.park) limit = Math.min(limit, c.pa.len - c.s);
        c.wait = c.v < 0.3 ? (c.wait || 0) + dt : 0;
        const want = limit <= 0.25 ? 0 : Math.min(c.vmax, Math.sqrt(Math.max(0, limit) * 5));
        c.v += U.clamp(want - c.v, -7 * dt, 2.6 * dt);
        if (c.v < 0) c.v = 0;
        c.s += Math.min(c.v * dt, Math.max(0, limit));
        posCar(c);
      }
      for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i]; if (c.s >= c.pa.len - (c.park ? 0.3 : 0.01)) finishCar(c, i); }
      for (const c of cars) {
        const vt = c.vt, sc = c.slot;
        const vis = c.x >= BX0 && c.x <= BX1 && c.z >= BZ0 && c.z <= BZ1 ? 1 : 0;
        const sn = Math.sin(c.ry), cs = Math.cos(c.ry);
        setI(cBody, sc, c.x, 0.35 + vt.h / 2 + (vt.rider ? 0 : 0.1), c.z, vt.w * vis, vt.h * vis, vt.len * vis, c.ry);
        if (vt.cab) setI(cCab, sc, c.x - sn * vt.len * 0.06, 0.45 + vt.h + vt.cab / 2, c.z - cs * vt.len * 0.06, vt.w * 0.92 * vis, vt.cab * vis, vt.len * vt.cabLen * vis, c.ry);
        else hideI(cCab, sc);
        const lw = vt.rider ? 0 : vt.w / 2 - 0.25, hf = vt.len / 2 + 0.02;
        for (const [k, s] of [[0, -1], [1, 1]]) {
          if (vt.rider && k) { hideI(cHead, sc * 2 + k); hideI(cTail, sc * 2 + k); continue; }
          setI(cHead, sc * 2 + k, c.x + sn * hf + cs * lw * s, 0.62, c.z + cs * hf - sn * lw * s, 0.32 * vis, 0.14 * vis, 0.05 * vis, c.ry);
          setI(cTail, sc * 2 + k, c.x - sn * hf + cs * lw * s, 0.7, c.z - cs * hf - sn * lw * s, 0.26 * vis, 0.12 * vis, 0.05 * vis, c.ry);
        }
        if (vt.rider) { setI(rBody, sc, c.x - sn * 0.15, 0.2, c.z - cs * 0.15, vis, 0.85 * vis, vis, c.ry); setI(rHelm, sc, c.x - sn * 0.15, 0.2, c.z - cs * 0.15, vis, 0.85 * vis, vis, c.ry); }
        else { hideI(rBody, sc); hideI(rHelm, sc); }
      }
      for (const im of [cBody, cCab, cHead, cTail, rBody, rHelm]) im.instanceMatrix.needsUpdate = true;
    }

    /* ---------- 每幀 ---------- */
    const roadAt = (x, z) => EW.some((e) => Math.abs(z - e.c) < e.w / 2 && x >= e.lo && x <= e.hi) || NS.some((n) => Math.abs(x - n.c) < n.w / 2 && z >= n.lo && z <= n.hi);
    const SWINGL = 1.6;
    const sDyn = dyn(unit, std('#3a3f45'), Math.max(1, swings.length * 2));
    function tickAgent(a, dt) {
      const st = a.steps[a.si];
      if (!st) return false;
      if (st.t === 'go') {
        if (!st.L) {
          if (a.si > 0 && Math.hypot(st.pts[0][0] - a.bx, st.pts[0][1] - a.bz) > 0.3) st.pts = [[a.bx, a.bz]].concat(st.pts);
          st.L = []; for (let i = 1; i < st.pts.length; i++) st.L.push(Math.hypot(st.pts[i][0] - st.pts[i - 1][0], st.pts[i][1] - st.pts[i - 1][1])); st.seg = 0; st.d = 0; }
        a.hidden = false;
        st.d += st.v * dt;
        while (st.seg < st.L.length && st.d >= st.L[st.seg]) { st.d -= st.L[st.seg]; st.seg++; }
        if (st.seg >= st.L.length) { const p = st.pts[st.pts.length - 1]; a.x = p[0]; a.z = p[1]; a.bx = p[0]; a.bz = p[1]; a.si++; return a.si < a.steps.length; }
        const p0 = st.pts[st.seg], p1 = st.pts[st.seg + 1], ll = st.L[st.seg] || 1, k = st.d / ll;
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        a.ry = Math.atan2(dx, dz);
        a.bx = p0[0] + dx * k; a.bz = p0[1] + dz * k;
        a.x = a.bx + (dz / ll) * a.lo;
        a.z = a.bz - (dx / ll) * a.lo;
        a.pose = st.pose;
        return true;
      }
      if (st.t === 'stay') {
        if (st.left === undefined) {
          st.left = st.dur;
          if (st.ry !== undefined) a.ry = st.ry;
          if (st.at) { a.x = a.bx = st.at[0]; a.z = a.bz = st.at[1]; }
        }
        a.hidden = !!st.hide;
        a.pose = st.pose;
        st.left -= dt;
        if (st.talk || st.emo) {
          /* 兩個人輪流說話：泡泡亮 2.6 秒、停 2.6 秒，對方剛好相反 */
          const on = Math.sin(perfT * 1.2 + a.ph) > 0.15;
          if (on && !a.bub && (!a.mate || !a.mate.bub)) bubble(a, st.emo ? st.emo[Math.floor(Math.random() * st.emo.length)] : TALK[Math.floor(Math.random() * TALK.length)], 2.6);
        }
        if (st.left <= 0) { a.si++; dropBubble(a); }
        return a.si < a.steps.length || st.left > 0;
      }
      if (st.t === 'wander') {
        if (st.left === undefined) { st.left = st.dur; st.tgt = null; st.pause = 0; }
        a.hidden = false;
        st.left -= dt;
        if (st.left <= 0) { a.si++; dropBubble(a); return a.si < a.steps.length; }
        if (st.pause > 0) { st.pause -= dt; a.pose = st.idle || 'stand'; if (st.emo && Math.random() < dt * 0.15) bubble(a, st.emo, 2); return true; }
        if (!st.tgt) st.tgt = [U.rand(st.box[0], st.box[1]), U.rand(st.box[2], st.box[3])];
        const dx = st.tgt[0] - a.x, dz = st.tgt[1] - a.z, d = Math.hypot(dx, dz);
        if (d < 0.2) { st.tgt = null; st.pause = U.rand(st.p0 || 0.3, st.p1 || 1.5); return true; }
        const s = Math.min(d, st.v * dt);
        a.x += dx / d * s; a.z += dz / d * s;
        a.bx = a.x; a.bz = a.z;
        a.ry = Math.atan2(dx, dz);
        a.pose = st.pose;
        return true;
      }
      a.si++;
      return a.si < a.steps.length;
    }
    let perfT = 0, warm = false;
    const spawnAcc = {}, cullAcc = {}, camL = new T.Vector3();
    function cull(k) {
      camL.copy(api.camera.position);
      root.worldToLocal(camL);
      let best = null, bd = -1;
      for (const a of agents) {
        if (a.kind !== k) continue;
        const d = a.hidden ? 1e9 : Math.hypot(a.x - camL.x, a.z - camL.z);
        if (d > bd) { bd = d; best = a; }
      }
      if (!best) return;
      for (const a of best.mate && best.mate.kind === k ? [best, best.mate] : [best]) {
        const i = agents.indexOf(a);
        if (i >= 0) { despawn(a); agents.splice(i, 1); }
      }
    }
    /** 一打開畫面就該是熱鬧的街景：直接補滿各種居民與車流，並讓每個人先走過一段（不然大家會同時從家門口冒出來） */
    function warmStart() {
      for (const k in SPAWN) {
        if (k === 'toSchool' || k === 'fromSchool') continue;
        const want = Math.floor(tgt[k] || 0);
        for (let guard = want * 3; (kindCount[k] || 0) < want && guard > 0; guard--) SPAWN[k]();
      }
      for (let g = Math.floor((tgt.school || 0) / 2); g > 0; g--) (hour < 12 ? SPAWN.toSchool : SPAWN.fromSchool)();
      /* 每個人推進到整趟行程中隨機的一點（估計總時間 = 走路距離 / 速度 + 停留時間），一打開就有人已經在湖邊、球場上 */
      const plen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
      const est = (a) => a.steps.reduce((s, st) => s + (st.t === 'go' && st.pts ? plen(st.pts) / (st.v || 1.3) : st.dur || 0), 0);
      const done = new Set();
      for (const a of agents) {
        if (done.has(a)) continue;
        const n = Math.min(6000, Math.floor(Math.random() * 0.92 * est(a) / 0.1)), grp = a.mate ? [a, a.mate] : [a];
        for (const b of grp) {
          done.add(b);
          for (let i = 0; i < n; i++) if (!tickAgent(b, 0.1)) { b.gone = true; break; }
        }
      }
      for (let i = agents.length - 1; i >= 0; i--) if (agents[i].gone) { despawn(agents[i]); agents.splice(i, 1); }
      const wantCars = Math.round(CARR[Math.floor(hour)] * (weekend ? 0.75 : 1) * 16);
      for (let i = 0; i < 320; i++) {
        if (i % 12 === 0 && cars.length < wantCars) through();
        tickCars(0.1);
      }
    }
    function tick(dt, t) {
      if (dt <= 0) return;
      dt = Math.min(dt, 0.1);
      perfT = t;
      if (!warm && tgt.errand !== undefined) { warm = true; warmStart(); }
      /* 生成：每一種人低於目標人數就慢慢補（差越多補越快） */
      for (const k in SPAWN) {
        const want = k === 'toSchool' || k === 'fromSchool' ? 0 : tgt[k] || 0, have = kindCount[k] || 0;
        if (have >= want) { spawnAcc[k] = 0; continue; }
        spawnAcc[k] = (spawnAcc[k] || 0) + dt * (RATE[k] || 0.7) * (1 + (want - have) / 6);
        if (spawnAcc[k] >= 1) { spawnAcc[k] = 0; SPAWN[k](); }
      }
      if ((kindCount.school || 0) < (tgt.school || 0)) {
        spawnAcc.sch = (spawnAcc.sch || 0) + dt * 2;
        if (spawnAcc.sch >= 1) { spawnAcc.sch = 0; (hour < 12 ? SPAWN.toSchool : SPAWN.fromSchool)(); }
      }
      /* 人太多（時間快轉時，白天出門的人還沒走完就到半夜了）：先收掉在屋裡或離鏡頭最遠的 */
      for (const k in kindCount) {
        if (k === 'school') continue;
        const want = tgt[k] || 0, have = kindCount[k];
        if (have <= want + 2) { cullAcc[k] = 0; continue; }
        cullAcc[k] = (cullAcc[k] || 0) + dt * (have - want) / 10;
        if (cullAcc[k] >= 1) { cullAcc[k] = 0; cull(k); }
      }
      /* 人 */
      for (let i = agents.length - 1; i >= 0; i--) {
        const a = agents[i];
        if (!tickAgent(a, dt)) { despawn(a); agents.splice(i, 1); }
      }
      for (const a of agents) {
        if (a.hidden) { for (const im of PEOPLE) hideI(im, a.slot); if (a.bub) a.bub.s.visible = false; continue; }
        const s = a.sc;
        let y = roadAt(a.x, a.z) ? 0.03 : 0.15, sq = 1, bob = 0, lean = 0, x = a.x, z = a.z;
        switch (a.pose) {
          case 'walk': bob = Math.abs(Math.sin(t * 7 + a.ph)) * 0.05; sq = 1 - bob * 2; break;
          case 'run': bob = Math.abs(Math.sin(t * 11 + a.ph)) * 0.09; sq = 1 - bob; break;
          case 'bounce': y = Y0 + 0.88 + Math.abs(Math.sin(t * 3.1 + a.ph)) * 1.25; break;
          case 'swim': y = Y0 - 1.32 * s + Math.sin(t * 2.4 + a.ph) * 0.04; break;
          case 'sit': y = Y0 + 0.02; sq = 0.45; bob = -0.28 * s; break;
          case 'hoop': y += Math.max(0, Math.sin(t * 2.6 + a.ph)) * 0.6; break;
          case 'bend': lean = 0.45 + Math.sin(t * 1.5 + a.ph) * 0.1; break;
          case 'talk': bob = Math.abs(Math.sin(t * 2.2 + a.ph)) * 0.02; break;
          case 'swing': {
            const sw = swings[a.swing];
            if (sw) { const ang = Math.sin(t * 2.1 + sw.ph) * 0.55; x = sw.x; z = sw.z - Math.sin(ang) * SWINGL; y = sw.y - Math.cos(ang) * SWINGL - 0.25; sq = 0.5; bob = -0.25 * s; a.ry = Math.PI; }
            break;
          }
          default: break;
        }
        setI(tPants, a.slot, x, y, z, s, s * sq, s, a.ry, lean);
        setI(tBody, a.slot, x, y + bob, z, s, s, s, a.ry, lean);
        setI(tHead, a.slot, x, y + bob, z, s, s, s, a.ry, lean);
        setI(tHair, a.slot, x, y + bob, z, s, s, s, a.ry, lean);
        if (a.bub) { a.bub.left -= dt; if (a.bub.left <= 0) dropBubble(a); else { a.bub.s.visible = true; a.bub.s.position.set(x, y + 2.35 * s + bob, z); } }
      }
      for (const im of PEOPLE) im.instanceMatrix.needsUpdate = true;
      /* 狗 */
      const dogDay = between(hour, 7, 20);
      for (let i = dogs.length - 1; i >= 0; i--) {
        const d = dogs[i];
        let vis = true, moving = false;
        if (d.owner) {
          if (d.owner.hidden) vis = false;
          const f = 1.25, sd = 0.5;
          d.x = d.owner.x - Math.sin(d.owner.ry) * f + Math.cos(d.owner.ry) * sd;
          d.z = d.owner.z - Math.cos(d.owner.ry) * f - Math.sin(d.owner.ry) * sd;
          d.ry = d.owner.ry; moving = d.owner.pose === 'walk' || d.owner.pose === 'run';
        } else {
          vis = dogDay;
          if (d.pause > 0) d.pause -= dt;
          else {
            if (!d.tgt) { const y = d.hy.yard; d.tgt = [U.rand(y.x0, y.x1), U.rand(y.z[0], y.z[1])]; }
            const dx = d.tgt[0] - d.x, dz = d.tgt[1] - d.z, dd = Math.hypot(dx, dz);
            if (dd < 0.2) { d.tgt = null; d.pause = U.rand(1.5, 6); }
            else { const s = Math.min(dd, 1.3 * dt); d.x += dx / dd * s; d.z += dz / dd * s; d.ry = Math.atan2(dx, dz); moving = true; }
          }
        }
        if (!vis) { hideI(dBody, d.slot); hideI(dHead, d.slot); continue; }
        const y = (roadAt(d.x, d.z) ? 0.03 : 0.15) + (moving ? Math.abs(Math.sin(t * 12 + d.ph)) * 0.05 : 0);
        setI(dBody, d.slot, d.x, y + 0.34, d.z, 0.3, 0.28, 0.66, d.ry);
        setI(dHead, d.slot, d.x + Math.sin(d.ry) * 0.38, y + 0.55, d.z + Math.cos(d.ry) * 0.38, 0.24, 0.24, 0.3, d.ry);
      }
      dBody.instanceMatrix.needsUpdate = dHead.instanceMatrix.needsUpdate = true;
      /* 鞦韆、鴨子、水波 */
      swings.forEach((sw, i) => {
        const ang = sw.kid ? Math.sin(t * 2.1 + sw.ph) * 0.55 : Math.sin(t * 0.9 + sw.ph) * 0.04;
        setI(sDyn, i * 2, sw.x, sw.y - Math.cos(ang) * SWINGL / 2, sw.z - Math.sin(ang) * SWINGL / 2, 0.03, SWINGL, 0.03, 0, ang);
        setI(sDyn, i * 2 + 1, sw.x, sw.y - Math.cos(ang) * SWINGL, sw.z - Math.sin(ang) * SWINGL, 0.6, 0.06, 0.3, 0, ang);
      });
      sDyn.instanceMatrix.needsUpdate = true;
      ducks.forEach((dk, i) => {
        const a = t * dk.w + dk.ph, x = LK.x + dk.cx + Math.cos(a) * dk.r * 1.8, z = LK.z + dk.cz + Math.sin(a) * dk.r;
        const ry = Math.atan2(-Math.sin(a) * dk.r * 1.8 * Math.sign(dk.w), Math.cos(a) * dk.r * Math.sign(dk.w));
        setI(duckB, i, x, Y0 + 0.17, z, 0.28, 0.2, 0.45, ry);
        setI(duckH, i, x + Math.sin(ry) * 0.22, Y0 + 0.36, z + Math.cos(ry) * 0.22, 0.14, 0.16, 0.16, ry);
      });
      duckB.instanceMatrix.needsUpdate = duckH.instanceMatrix.needsUpdate = true;
      waterT.offset.set((t * 0.03) % 1, (t * 0.02) % 1);
      pondT.offset.set((t * 0.012) % 1, 0);
      tickCars(dt);
    }
    /* 湖上的鴨子 */
    const ducks = [];
    for (let i = 0; i < 7; i++) ducks.push({ cx: rr(-10, 10), cz: rr(-4, 4), r: rr(1.5, 4), w: (R() < 0.5 ? -1 : 1) * rr(0.08, 0.16), ph: R() * 6 });
    const duckB = dyn(unit, whiteM(), ducks.length, (i) => (i % 3 ? '#f4f4f0' : '#8a6a4e'));
    const duckH = dyn(unit, whiteM(), ducks.length, (i) => (i % 3 ? '#f4f4f0' : '#2f6b4a'));

    /* ---------- 點選：房子與地點的資訊卡 ---------- */
    const proxy = add(new T.Mesh(unit, keep(new T.MeshBasicMaterial({ visible: false }))));
    proxy.visible = false;
    const houseOf = (p) => { const m = pickMap[p.map]; return m && p.inst !== undefined ? houses[m[p.inst]] : null; };
    const AREA = {
      apts: [BX0, -157, -75, BZ1, 30], temple: [-126.5, -100.5, -72.5, -48, 10], nightmkt: [-120, -107, -46, 8, 4],
      super: [92, 143, -72, 8, 9], school: [-29, 43, -137, -89, 11], lake: [-143, -51, -199, -151, 4], sports: [-29, 43, -261, -213, 5],
    };
    function doing(h) {
      const hh = hour < 4 ? hour + 24 : hour;
      if (hh >= h.sleep || hh < h.wake) return '大家都睡了 💤';
      if (!weekend && h.commute && between(hour, h.leave, h.ret)) return h.kids ? '大人上班、小孩上學，家裡沒人' : '上班中，家裡沒人';
      if (hour < 8.5) return '準備早餐中';
      if (between(hour, 18, 20)) return '一家人在吃晚餐';
      if (hour >= 20) return h.kids ? '小孩寫功課、大人追劇' : '在客廳看電視';
      if (weekend && h.pool && between(hour, 10, 17)) return '週末在後院泳池玩水';
      if (weekend && h.patio && between(hour, 11, 14)) return '在後院烤肉';
      if (weekend && h.outing && between(hour, h.out0, h.out1)) return '全家出門玩了';
      return '在家';
    }
    function info(p) {
      if (p.kind === 'house') {
        const h = houseOf(p);
        if (!h) return null;
        const fam = [`${h.adults} 位大人`];
        if (h.kids) fam.push(`${h.kids} 個小孩`);
        if (h.grand) fam.push('阿公阿嬤同住');
        const pets = [h.dog ? '一隻狗' : '', h.cat ? '一隻貓' : ''].filter(Boolean).join('、');
        let job = '';
        if (h.work) {
          const fs = G.S && G.S.floors && G.S.floors[h.work.id];
          job = `${h.workRole}在新曜大樓 ${h.work.id}（${h.work.dept}）上班` + (fs && !fs.movedIn ? '，等著搬進新大樓' : '');
        }
        return [`${h.surname}家 · ${h.road.name} ${h.num} 號`, fam.join('、') + (pets ? ' · 養了' + pets : ''), `現在：${doing(h)}`, job,
          `家用網路：光纖 ${h.net}M · ${h.devices} 台裝置連網`, h.carMoving ? '🚗 車子正在路上' : h.carHome ? '' : '🚗 車子開出去了'];
      }
      if (p.kind === 'place') {
        const n = (kinds, b) => agents.filter((a) => kinds.includes(a.kind) && !a.hidden && (!b || (a.x >= b[0] && a.x <= b[1] && a.z >= b[2] && a.z <= b[3]))).length;
        const PARK = [-141, -53, -200, -150], COURTS = [-28, 2, -260, -225], POOL = [8, 37, -247, -232], APT_COURT = [-237, -209, -47, -32];
        switch (p.id) {
          case 'apts': return ['新曜社區（集合住宅）', '3 棟 · 共 236 戶 · 頂樓都有水塔', `中庭籃球場 · 遊戲場${n(['hoops'], APT_COURT) ? ` · ${n(['hoops'], APT_COURT)} 人在打球` : ''}`];
          case 'temple': return ['福安宮（土地公廟）', '社區的信仰中心，夜市就在廟口', night > 0.3 ? '晚上屋簷下的燈籠都點亮了' : ''];
          case 'nightmkt': return ['廟口夜市', mktOpen ? `營業中（${weekend ? '16' : '17'}:00 – 24:00）· ${n(['nm'])} 人在逛` : '白天休息，傍晚五點開市', '雞排、珍奶、蚵仔煎、臭豆腐… 共 30 攤'];
          case 'super': return ['好鄰居超市', superOpen ? '營業中（08:00 – 23:00）' : '打烊了（08:00 開門）', `停車場 ${superStalls.filter((s) => s.on).length} / ${superStalls.length} 格`, n(['shop']) ? `${n(['shop'])} 位客人進出中` : ''];
          case 'school': {
            const st = weekend ? '假日，校園開放給社區運動' : between(hour, 10, 10.6) || between(hour, 12, 13.3) ? '下課時間，操場好熱鬧' : between(hour, 7.5, 16) ? '上課中' : between(hour, 16, 17) ? '放學了' : '放學後，校園很安靜';
            return ['新曜國小', '24 班 · 學生 620 人 · 200 公尺跑道', st, n(['recess']) ? `${n(['recess'])} 個小朋友在操場` : ''];
          }
          case 'lake': return ['湖濱公園', '環湖步道一圈約 150 公尺 · 涼亭 · 小碼頭 · 7 隻鴨子', `${n(['lake'], PARK)} 人在公園${n(['jog'], PARK) ? ' · 有人在慢跑' : ''}`];
          case 'sports': return ['社區運動中心', '籃球場 × 2 · 25 公尺戶外泳池', `${n(['hoops'], COURTS)} 人在打球 · ${n(['poolSwim'], POOL)} 人在游泳`];
          default: return null;
        }
      }
      return null;
    }
    function selBox(p) {
      if (p.kind === 'house') {
        const h = houseOf(p);
        if (!h) return null;
        return { x: h.x, y: Y0 + (h.hw + h.rh) / 2, z: h.z, sx: h.wm + 1.2, sy: h.hw + h.rh + 0.6, sz: h.dm + 1.2 };
      }
      const a = AREA[p.id];
      if (!a) return null;
      return { x: (a[0] + a[1]) / 2, y: a[4] / 2, z: (a[2] + a[3]) / 2, sx: a[1] - a[0], sy: a[4], sz: a[3] - a[2] };
    }
    function focusObj(p) {
      const b = selBox(p);
      if (!b) return null;
      proxy.position.set(b.x, b.y, b.z);
      proxy.scale.set(b.sx, b.sy, b.sz);
      proxy.updateMatrixWorld(true);
      return proxy;
    }
    const owns = (p) => !!p && (p.kind === 'house' || p.kind === 'place');

    /* 整個城鎮的範圍（鳥瞰取景、平移範圍用） */
    const boardBox = add(new T.Mesh(unit, keep(new T.MeshBasicMaterial({ visible: false }))));
    boardBox.scale.set(BX1 - BX0, 24, BZ1 - BZ0);
    boardBox.position.set((BX0 + BX1) / 2, 12, (BZ0 + BZ1) / 2);
    boardBox.visible = false;
    const panBox = add(new T.Mesh(unit, keep(new T.MeshBasicMaterial({ visible: false }))));
    panBox.scale.set(BX1 - BX0, 60, BZ1 - BZ0 + 20);
    panBox.position.set((BX0 + BX1) / 2, 20, (BZ0 + BZ1) / 2 + 10);
    panBox.visible = false;

    root.userData.town = { houses, agents, cars, boxes, dogs, kindCount, swRoute, SWL, nodes, dbg: () => ({ hour, weekend, tgt, spawnAcc }) };
    return {
      obj: root, sync, tick, info, owns, selBox, focusObj, board: boardBox, pan: panBox,
      stats: () => ({ houses: houses.length, people: agents.length, cars: cars.length, dogs: dogs.length, kinds: Object.assign({}, kindCount), tgt }),
      dispose() {
        if (city && city.ext) city.ext.yieldAt = null;
        for (const x of own) if (x && x.dispose) x.dispose();
      },
    };
  };
})(window.G = window.G || {});
