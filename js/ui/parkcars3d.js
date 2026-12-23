/* B2 停車場的車流：停好的汽機車（跟街上同一套 Blender 模型），以及從車道進來、過閘門、停進車格、再開出去的車。
 * 由 parking3d 呼叫：M3.parkCars(ctx) → { obj, sync(o), tick(dt, k, t, peds), riders(people, t), … }
 *
 * 座標用平面圖（x 往東、y 往南，1 格 = 1 m），畫的時候才換成世界座標。方向 h：0 = 東、π/2 = 南。
 * 每台車照「路線」走：路線 = 每 0.2 m 一個點。會跟別人交錯的路段（轉彎、倒車、橫越對向）叫「佔用段」，
 * 要整段都沒有人才能開進去；一般車道上只要跟前車保持距離。車子只在不擋別人的地方等，所以不會互相卡死。
 */
(function (G) {
  'use strict';
  const U = G.U, M3 = G.M3;
  if (!M3) return;
  const PI = Math.PI, STEP = 0.2;
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const CAR = ['#f2f3f3', '#c8ccd0', '#2a2e33', '#8d949a', '#f2f3f3', '#1f3552', '#c0392b', '#d8d2c4', '#5b6770', '#f2f3f3', '#3b4a3f', '#7b1f24', '#3f6f8f'];
  const BIKE = ['#f2f3f3', '#c8ccd0', '#2a2e33', '#c0392b', '#3f6f8f', '#e8c547', '#8fb3c9', '#f2f3f3', '#6d8f5a'];

  /* 車道中心線：北側車道靠右行駛（往東 E、往西 WL），閘門前後進場 IN、出場 OUT；XC = 往南側停車格的通道 */
  const E = 9.4, WL = 7.5, IN = 4.55, OUT = 1.65, XC = 27.6, YS = 25.5, START = -2.4;

  /** 畫路線的筆：直走、轉彎（正 = 往右轉）、換檔（前進 ↔ 倒車）、標記佔用段 */
  function pen(x, y, h, back) {
    const X = [x], Y = [y], Hd = [h - (back ? PI : 0)], G2 = [back ? -1 : 1], man = [], cusp = [];
    let rest = STEP, gear = back ? -1 : 1, open = -1, gate = -1;
    const at = () => (X.length - 1) * STEP + STEP - rest;
    const go = (len, k) => {
      while (len > 1e-9) {
        const d = Math.min(len, rest);
        if (k) { const h2 = h + k * d; x += (Math.sin(h2) - Math.sin(h)) / k; y -= (Math.cos(h2) - Math.cos(h)) / k; h = h2; } else { x += Math.cos(h) * d; y += Math.sin(h) * d; }
        len -= d; rest -= d;
        if (rest < 1e-9) { X.push(x); Y.push(y); Hd.push(h - (gear < 0 ? PI : 0)); G2.push(gear); rest = STEP; }
      }
      return p;
    };
    const p = {
      x: () => x,
      line: (d) => go(d, 0),
      toX: (v) => go(Math.max(0, (v - x) * Math.sign(Math.cos(h))), 0),
      toY: (v) => go(Math.max(0, (v - y) * Math.sign(Math.sin(h))), 0),
      turn: (deg, R) => go(Math.abs(deg) * PI / 180 * R, Math.sign(deg) / R),
      /** 平移到旁邊 d 公尺（正 = 右邊），像換車道一樣走 S 形 */
      side(d, R) { const a = Math.acos(1 - Math.abs(d) / (2 * R)) * 180 / PI, s = Math.sign(d); return p.turn(s * a, R).turn(-s * a, R); },
      flip() { cusp.push(at()); h += gear * PI; gear = -gear; return p; },
      claim() { open = at(); return p; },
      free() { man.push([open, at()]); open = -1; return p; },
      gate() { gate = at(); return p; },
      end() {
        if (open >= 0) p.free();
        if (rest < STEP) { X.push(x); Y.push(y); Hd.push(h - (gear < 0 ? PI : 0)); G2.push(gear); }
        return { x: X, y: Y, h: Hd, g: G2, len: (X.length - 1) * STEP, man, cusp, gate };
      },
    };
    return p;
  }

  M3.parkCars = (ctx) => {
    const { T, L, wx, wz, gates, rampY, camL, near } = ctx;
    const TY = L.T, W = L.W, H = L.H;
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? TY.EXT : L.type[y * W + x]);
    const col = (hex) => new T.Color(hex);
    const CARC = CAR.map(col), BIKEC = BIKE.map(col);
    const inGate = gates.find((q) => q.lane === 'in'), outGate = gates.find((q) => q.lane === 'out');
    const STOP_IN = inGate.gx - 2.9, STOP_OUT = outGate.gx + 3;
    const NY = 9.15, NR = 3.6;   /* 停北側那一排：從這條線、用這個半徑轉進去 */

    /* ---------- 車格 ---------- */
    /* 每一格：中心、哪一區、能不能開車進出（reach）；柱子或牆擋住、轉不過去的格子，車子整天都停著不動 */
    const spots = L.spaces.map((sp, i) => {
      const c = (sp.x0 + sp.x1) / 2, y = (sp.y0 + sp.y1) / 2;
      const zone = y < 6 ? 'N' : y < 17 ? 'B' : y < 25 ? 'C' : 'D';
      const reach = zone === 'N' ? c < 64.2 : zone === 'B' ? c > 20 : zone === 'C' ? c > 7.3 && c < 20 : c > 7.3 && c < 25 && (c < 20 || c > 23);
      /* 旁邊就是柱子的車格，停的時候離柱子遠一點 */
      const py = { N: 6, B: 11, C: 22, D: 29 }[zone], off = (at(Math.round(sp.x0) - 1, py) === TY.PILLAR ? 0.12 : 0) - (at(Math.round(sp.x1) + 1, py) === TY.PILLAR ? 0.12 : 0);
      return { i, moto: false, zone, c: c + off + (hash(i * 5.3) - 0.5) * 0.06, y, dir: sp.dir, ev: sp.ev, reach, occ: null, busy: false, ord: hash(i * 7.3 + 1) };
    });
    const nCar = spots.length;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (at(x, y) !== TY.MOTO || at(x, y + 1) !== TY.MOTO || at(x, y - 1) === TY.MOTO) continue;
        const i = spots.length, front = [-1, 0, 1].some((d) => at(x + d, y - 1) === TY.PILLAR);
        spots.push({ i, moto: true, zone: 'M' + y, c: x + (hash(i * 3.7) - 0.5) * 0.14, y: y + 0.5, reach: !front && x < 69 && (y === 12 || ((y === 16 || y === 20) && x > 47)), occ: null, busy: false, tilt: (hash(i * 9.1) - 0.5) * 0.14, ord: hash(i * 5.9 + 2) });
      }
    }
    const byOrd = (a, b) => a.ord - b.ord;
    const carsDyn = spots.filter((s) => !s.moto && s.reach).sort(byOrd), carsFix = spots.filter((s) => !s.moto && !s.reach).sort(byOrd), bikes = spots.filter((s) => s.moto).sort(byOrd);

    /** 隨機一台車；沒辦法進出的格子停的是公司貨車、公務車和值夜班同事的車 */
    function newLook(s, moto) {
      if (moto) return { kind: 'scooter', col: BIKEC[Math.floor(Math.random() * BIKEC.length)] };
      if (s && s.zone === 'D' && s.c > 27 && s.i % 3 === 0) return { kind: 'van', col: CARC[0] };
      return { kind: Math.random() < 0.6 ? 'sedan' : 'suv', col: CARC[Math.floor(Math.random() * CARC.length)] };
    }
    /** 這一格可以怎麼停：nose = 車頭朝裡、back = 倒車入庫（有些位置只有一種停得進去也出得來） */
    function noseIn(s) {
      if (s.zone === 'N') return s.c < 35 ? true : Math.random() < 0.4;
      if (s.zone === 'B') return s.reach ? false : Math.random() < 0.5;
      if (s.zone === 'C' || s.zone === 'D') return s.reach && s.c > 19.6 ? false : Math.random() < 0.4;
      return true;
    }
    /** 停好之後的車頭方向 */
    const parkedH = (s, nose) => (s.moto ? PI / 2 : (s.dir === 'N') === nose ? -PI / 2 : PI / 2);

    /* ---------- 路線 ---------- */
    const lead = pen(START, IN, 0).toX(STOP_IN).gate().line(1).end();   /* 還沒決定停哪一格之前：從斜坡開到閘門前 */
    const intoAisle = (p) => p.toX(13.5).side(E - IN, 4);
    function inPath(s, nose) {
      const p = pen(START, IN, 0).toX(STOP_IN).gate(), c = s.c;
      if (s.moto) {
        intoAisle(p);
        if (s.zone === 'M12') return p.toX(c - 1.5).claim().turn(90, 1.5).toY(s.y).end();
        const a = s.y - 1.6;   /* 這一排前面的小走道（靠右那一側） */
        return p.toX(40.4).turn(90, 2).toY(a - 2).claim().turn(-90, 2).toX(45).free().toX(c - 2.56).claim().side(-0.5, 1.5).turn(90, 0.9).toY(s.y).end();
      }
      if (s.zone === 'N') {
        intoAisle(p);
        p.toX(c - 7.2).claim().side(NY - E, 12);   /* 先靠車道中間一點再轉，車尾才不會掃到後面的柱子 */
        return nose ? p.toX(c - NR).turn(-90, NR).toY(s.y).end() : p.toX(c + NR).flip().turn(90, NR).toY(s.y).end();
      }
      p.claim().toX(13.5).side(4, 4);   /* 這幾區要斜斜橫越兩條車道，從閘門開始整段一起佔 */
      if (s.zone === 'B') return p.side(-0.7, 7).toX(c + 4).flip().turn(-90, 4).toY(s.y).end();
      const q = s.zone === 'C' ? 90 : -90;
      p.side(-0.6, 4).toX(XC - 4).turn(90, 4).toY(YS - 4).turn(90, 4);
      return nose ? p.toX(c + 4).turn(q, 4).toY(s.y).end() : p.toX(c - 4).flip().turn(-q, 4).toY(s.y).end();
    }
    /** 從（x, 往北）斜斜左轉到出口閘門：先轉 deg 度、直走、再轉完 */
    function toGateNW(p, x) {
      const dx = x - STOP_OUT;
      if (dx < 4.7) return p.toY(OUT + dx).turn(-90, dx).gate();
      const deg = dx > 9 ? 49 : 45, a = deg * PI / 180, len = (dx - 4) / Math.sin(a);
      return p.toY(OUT + 4 + len * Math.cos(a)).turn(-deg, 4).line(len).turn(deg - 90, 4).gate();
    }
    const OA = Math.acos(1 - (WL - OUT) / 9);   /* 往出口的 S 彎：先大彎、再小彎，車尾才不會甩到對向 */
    function outPath(s, nose) {
      const c = s.c, leave = (p) => p.toX(STOP_OUT + 9 * Math.sin(OA)).turn(OA * 180 / PI, 5).turn(-OA * 180 / PI, 4).toX(STOP_OUT).gate().toX(START).end();
      if (s.moto) {
        if (s.zone === 'M12') return leave(pen(c, s.y, -PI / 2, true).claim().toY(E + 1.5).turn(90, 1.5).flip().side(E - WL, 3).free());
        const a = s.y - 1.6;
        return leave(pen(c, s.y, -PI / 2, true).claim().toY(a + 0.4).turn(90, 0.9).flip().side(0.3, 1.5).free().toX(44.8).turn(90, 1.2).toY(12).claim().toY(WL + 2).turn(-90, 2).free());
      }
      if (s.zone === 'N') {
        const p = nose ? pen(c, s.y, PI / 2, true).claim().toY(NY - NR).turn(-90, NR).flip().line(0.3) : pen(c, s.y, PI / 2).claim().toY(NY - NR).turn(90, NR);
        if (c < 33) return p.toX(STOP_OUT + 8).side(NY - OUT, 4).toX(STOP_OUT).gate().free().toX(START).end();   /* 離出口太近，直接轉出去 */
        return leave(p.side(NY - WL, 10).free());
      }
      let p;
      if (s.zone === 'B') p = pen(c, s.y, -PI / 2).claim();
      else if (nose) p = (s.zone === 'C' ? pen(c, s.y, PI / 2, true).claim().toY(YS - 4).turn(90, 4) : pen(c, s.y, -PI / 2, true).claim().toY(YS + 4).turn(-90, 4)).flip().toX(XC - 4).turn(-90, 4);
      else if (s.zone === 'D' && c > 22) p = pen(c, s.y, -PI / 2).claim().toY(YS + 4).side(27.5 - c, 4);
      else { const r = Math.min(4, (XC - c) / 2 - 0.1), f = s.zone === 'C'; p = pen(c, s.y, f ? PI / 2 : -PI / 2).claim().toY(YS + (f ? -r : r)).turn(f ? -90 : 90, r).toX(Math.max(c + r, XC - r)).turn(-90, r); }
      return toGateNW(p, p.x()).free().toX(START).end();
    }
    const cache = new Map();
    const path = (s, nose, out) => { const k = s.i * 4 + (nose ? 2 : 0) + (out ? 1 : 0); let p = cache.get(k); if (!p) cache.set(k, (p = out ? outPath(s, nose) : inPath(s, nose))); return p; };

    /* ---------- 畫 ---------- */
    const obj = new T.Group(), MOV = 18;
    const pick = (k) => ({ kind: k === 'scooter' ? 'moto' : 'car' });
    const still = M3.parked(T, spots.length, ['sedan', 'suv', 'van', 'scooter'], { near, pick });
    const moving = M3.vehicles(T, { kinds: ['sedan', 'suv', 'scooter'], max: MOV, glow: { head: col('#fff4d6'), tail: col('#ff3b30') }, near, pick });
    obj.add(still.obj, moving.obj);
    let dirty = true;
    const drawStill = () => {
      dirty = false;
      still.set(spots.filter((s) => s.occ).map((s) => ({ kind: s.occ.kind, col: s.occ.col, x: wx(s.c), y: 0, z: wz(s.y), ry: PI / 2 - parkedH(s, s.occ.nose) + (s.tilt || 0), id: s.i })));
    };
    const put = (s) => { s.occ = Object.assign(newLook(s, s.moto), { nose: noseIn(s) }); dirty = true; };
    const clear = (s) => { s.occ = null; dirty = true; };

    /* ---------- 行駛中的車 ---------- */
    const movers = [];
    const q = [0, 0, 0];
    const pos = (p, s, out) => {
      const f = U.clamp(s / STEP, 0, p.x.length - 1), i = Math.min(p.x.length - 2, Math.floor(f)), k = f - i;
      out[0] = p.x[i] + (p.x[i + 1] - p.x[i]) * k; out[1] = p.y[i] + (p.y[i + 1] - p.y[i]) * k; out[2] = p.h[i] + (p.h[i + 1] - p.h[i]) * k;
      return out;
    };
    /* 用幾個圓代表車身：汽車 3 個、機車 2 個 */
    const RC = 0.93, OFF = 1.45, RB = 0.36, OFB = 0.5;
    const A = [0, 0, 0], B = [0, 0, 0];
    function touch(a, am, b, bm) {
      const dx = a[0] - b[0], dy = a[1] - b[1];
      if (dx * dx + dy * dy > 26) return false;
      const r = (am ? RB : RC) + (bm ? RB : RC), na = am ? 2 : 3, nb = bm ? 2 : 3, ca = Math.cos(a[2]), sa = Math.sin(a[2]), cb = Math.cos(b[2]), sb = Math.sin(b[2]);
      for (let i = 0; i < na; i++) {
        const u = am ? (i * 2 - 1) * OFB : (i - 1) * OFF;
        for (let j = 0; j < nb; j++) { const v = bm ? (j * 2 - 1) * OFB : (j - 1) * OFF, x = dx + ca * u - cb * v, y = dy + sa * u - sb * v; if (x * x + y * y < r * r) return true; }
      }
      return false;
    }
    /**
     * 別人現在的位置、或別人已經佔用但還沒開完的路段，會不會碰到 a
     * lane = 我在一般車道上：對向也在一般車道上的車不算，兩條車道本來就錯得開，互相讓反而會卡死
     */
    function taken(m, a, lane) {
      for (const o of movers) {
        if (o === m) continue;
        if (!(lane && !o.cl && o.lane !== m.lane) && touch(a, m.moto, o.at, o.moto)) return true;
        if (o.cl) for (let s = o.s + 0.8; s < o.cl[1] + 0.4; s += 0.8) if (touch(a, m.moto, pos(o.path, s, B), o.moto)) return true;
      }
      return false;
    }
    /** 整段佔用段都沒有人（也沒有人正要煞車滑進來）才能開進去；最後多留一點空間，才不會停在路口上 */
    function canClaim(m, p, man) {
      const s1 = Math.min(p.len, man[1] + (man[1] < p.len - 1 && man[1] !== p.gate ? (m.moto ? 1.6 : 3) : 0));
      for (let s = man[0]; s <= s1; s += 0.6) {
        pos(p, s, A);
        if (taken(m, A)) return false;
        for (const o of movers) if (o !== m && !o.cl && o.v > 0.8 && touch(A, m.moto, pos(o.path, o.s + 1.6, B), o.moto)) return false;
      }
      return true;
    }
    let cool = 0;   /* 閘門前挑車格、車格裡要出來的車：每隔一小段時間才試一次 */
    const rnd = (a) => a[Math.floor(Math.random() * a.length)];
    /** 閘門前：挑一格現在開得過去的 */
    function assign(m) {
      const free = (m.moto ? bikes : carsDyn).filter((s) => s.reach && !s.occ && !s.busy);
      for (let n = 0; n < 4 && free.length; n++) {
        const s = rnd(free), nose = noseIn(s), p = path(s, nose, false);
        const all = p.man[0][0] < p.gate + 1;   /* 從閘門就要佔用的，其他的只要前面幾公尺是空的 */
        if (!canClaim(m, p, all ? p.man[0] : [p.gate, p.gate + 4])) continue;
        Object.assign(m, { path: p, spot: s, nose, cl: all ? p.man[0] : null, mi: all ? 1 : 0 });
        s.busy = true;
        return true;
      }
      return false;
    }
    /** 有一台停好的車要離開：馬上佔得到路才出來；主人已經走到車旁邊的（asks）優先 */
    function leave(moto) {
      /* 往北的機車通道一次只讓一台出來，才不會排隊排到堵住小走道的路口 */
      const lane1 = movers.some((m) => m.col), can = (s) => s.moto === moto && s.reach && s.occ && !s.busy && !(lane1 && s.moto && s.zone !== 'M12'), ask = asks.filter(can), list = (moto ? bikes : carsDyn).filter(can);
      for (let n = 0; n < 4 && list.length; n++) {
        const s = n < ask.length ? ask[n] : rnd(list), p = path(s, s.occ.nose, true), m = { moto, lane: 'out', path: p, s: 0, v: 0, hold: 0.9, cu: 0, mi: 1, cl: p.man[0], at: [0, 0, 0], wait: 0, col: s.moto && s.zone !== 'M12', look: s.occ, lk: moto ? M3.people.look({ rider: true, bag: 0.4 }) : null };
        pos(p, 0, m.at);
        if (!canClaim(m, p, p.man[0])) continue;
        movers.push(m);
        clear(s);
        if (asks.includes(s)) asks.splice(asks.indexOf(s), 1);
        return true;
      }
      return false;
    }
    function enter(moto) {
      const m = { moto, lane: 'in', path: lead, s: 0, v: 3, hold: 0, cu: 0, mi: 0, cl: null, at: [0, 0, 0], wait: 0, spot: null, look: newLook(null, moto), lk: moto ? M3.people.look({ rider: true, bag: 0.4 }) : null };
      pos(lead, 0, m.at);
      movers.push(m);
    }

    let open = false, ok = true, ready = false, fixAt = -9, fill = 0, want = 0, wantB = 0, stuck = 0;
    const asks = [];      /* 主人走到車旁邊、準備開走的車格 */
    const arrived = [];   /* 剛停好的車格：走路的人從這裡出發 */
    const count = (list) => { let n = 0; for (const s of list) if (s.occ) n++; return n; };

    /** 一小步（dt ≤ 0.05 秒） */
    function step(dt, peds) {
      cool -= dt;
      const tryNow = cool <= 0;
      if (tryNow) cool = 0.2;
      for (const g of gates) g.want = 0;
      for (const m of movers) {
        const p = m.path;
        let lim = p.len, walk = false;
        /* 閘門：開到停止線才比對車牌、抬桿 */
        if (p.gate >= 0 && !m.passed) {
          lim = Math.min(lim, p.gate);
          if (p.gate - m.s < 1.6 && ok) {
            const g = m.lane === 'in' ? inGate : outGate;
            if (m.lane === 'out' || m.spot || (tryNow && assign(m))) { g.want = 1; if (g.open > 0.9) m.passed = true; }
          }
        } else if (m.passed && m.s < p.gate + (m.moto ? 4 : 5.6)) (m.lane === 'in' ? inGate : outGate).want = 1;
        const P = m.path;
        if (m.cl && m.s > m.cl[1]) m.cl = null;
        if (m.col && m.mi === P.man.length && !m.cl) m.col = false;
        /* 前面的佔用段：佔到了才能開進去 */
        const nx = P.man[m.mi];
        if (!m.cl && nx && P !== lead) {
          if (nx[0] - m.s < 1 + m.v * 0.5 && canClaim(m, P, nx)) { m.cl = nx; m.mi++; } else lim = Math.min(lim, nx[0]);
        }
        /* 換檔（倒車入庫、倒車出庫）：停一下再走 */
        const cu = P.cusp[m.cu];
        if (cu !== undefined) { if (m.s > cu - 0.06) { m.cu++; m.hold = 0.45; m.s = cu; m.v = 0; } else lim = Math.min(lim, cu); }
        /* 看前方：一般車道看前車和別人佔用的路段；行人不管在哪裡都要讓 */
        const far = 1.2 + m.v * m.v * 0.16 + (m.moto ? 0.4 : 1);
        if (m.ghost > 0) m.ghost -= dt;
        else {
          for (let d = 0.6; d <= far; d += 0.6) {
            const s = m.s + d;
            if (s > P.len) break;
            pos(P, s, A);
            if ((!m.cl || s > m.cl[1]) && taken(m, A, true)) { lim = Math.min(lim, s - 0.6); break; }
          }
          if (peds && m.hold <= 0) {
            const g = P.g[Math.min(P.g.length - 1, Math.floor(m.s / STEP) + 1)], nose = m.moto ? 1 : 2.3, half = m.moto ? 0.55 : 1.15;
            for (let d = 0.4; d <= 2.6 && !walk; d += 0.7) {
              pos(P, Math.min(P.len, m.s + d), A);
              const c = Math.cos(A[2]) * g, n = Math.sin(A[2]) * g;
              for (let i = 0; i < peds.length; i += 2) {
                const x = peds[i] - A[0], y = peds[i + 1] - A[1], f = x * c + y * n;
                if (f > nose - 1.2 && f < nose + 0.3 && Math.abs(y * c - x * n) < half) { walk = true; lim = Math.min(lim, m.s + d - 0.4); break; }
              }
            }
          }
        }
        if (m.hold > 0) { m.hold -= dt; m.v = 0; continue; }
        const inMan = m.cl && m.s > m.cl[0] - 0.5, vMax = m.moto ? (inMan ? 2.2 : 4.4) : inMan ? 2 : 4;
        m.v = Math.min(vMax, m.v + 2.2 * dt, Math.sqrt(2 * 3 * Math.max(0, lim - m.s)));
        const ds = Math.min(m.v * dt, Math.max(0, lim - m.s));
        m.s += ds;
        m.roll = (m.roll || 0) + ds * P.g[Math.min(P.g.length - 1, Math.floor(m.s / STEP))];
        pos(P, m.s, m.at);
        /* 保險：真的卡太久就直接開過去（正常情況不會發生，stuck 計數給測試看） */
        const waiting = !ok || (m.lane === 'in' && P === lead);
        m.wait = ds > 0.002 || waiting ? 0 : m.wait + dt;
        if (m.wait > 40) { m.ghost = 3; m.wait = 0; stuck++; if (!m.cl && nx) { m.cl = nx; m.mi++; } }
      }
      for (let i = movers.length - 1; i >= 0; i--) {
        const m = movers[i];
        if (m.s < m.path.len - 0.03 || m.path === lead) continue;
        if (m.spot) { m.spot.occ = Object.assign(m.look, { nose: m.nose }); m.spot.busy = false; arrived.push(m.spot); if (arrived.length > 12) arrived.shift(); dirty = true; }
        movers.splice(i, 1);
      }
      for (const g of gates) g.open = U.clamp(g.open + (g.want ? 1 : -1) * dt * 1.6, 0, 1);
    }

    /** 直接補上或移走車子時，先挑開不進去的格子、離鏡頭遠一點的，比較不會看到車子憑空出現 */
    function quiet(list, ok) {
      let c = list.filter(ok);
      if (ready && c.some((s) => !s.reach)) c = c.filter((s) => !s.reach);
      if (!ready || c.length < 2) return c[0];
      let best = null, far = -1;
      for (let i = 0; i < 6; i++) { const s = rnd(c), d = Math.hypot(wx(s.c) - camL.x, wz(s.y) - camL.z); if (d > far) { far = d; best = s; } }
      return best;
    }
    /** 車位使用率變了：差一點點就讓車子真的開進來 / 開出去，差太多（快轉、跳時間）就直接補齊 */
    function balance(dt, busyHour) {
      for (const moto of [false, true]) {
        const list = moto ? bikes : carsDyn, slack = moto ? 7 : 4, w = moto ? wantB : want;
        let d = w - count(list);
        let room = 0;   /* 還有幾格是開得進去、沒有人要停的 */
        for (const s of list) if (s.reach && !s.occ && !s.busy) room++;
        for (const m of movers) if (m.moto === moto && m.lane === 'in') { d--; if (!m.spot) room--; }
        if (ready) {
          const last = movers.reduce((s, m) => (m.lane === 'in' && m.path === lead ? Math.min(s, m.s) : s), 99);
          if ((d > 0 || (!ok && busyHour)) && room > 0 && last > 7 && movers.length < MOV - 3 && Math.random() < dt * (moto ? 1.4 : 2.5)) { enter(moto); d--; }
          else if (d < 0 && movers.length < MOV - 4 && Math.random() < dt * (moto ? 1.5 : 2.5) && leave(moto)) d++;
          else if (d === 0 && busyHour && movers.length < 3 && Math.random() < dt * 0.03) leave(moto);   /* 平常時段偶爾也有人進出 */
        }
        const lim = ready ? slack : 0;
        for (let n = 0; (ok || !ready) && d > lim && n < 200; n++) { const s = quiet(list, (x) => !x.occ && !x.busy); if (!s || (ready && s.reach && --room < 0)) break; put(s); d--; }
        for (let n = 0; d < -lim && n < 200; n++) { const s = quiet(list, (x) => x.occ && !x.busy); if (!s) break; clear(s); d++; }
      }
      ready = true;
    }

    return {
      obj, spots, movers, arrived,
      stats: () => ({ cars: count(carsDyn) + count(carsFix), dyn: count(carsDyn), bikes: count(bikes), want, wantB, stuck, nCar, reach: [carsDyn.length, bikes.filter((s) => s.reach).length] }),
      path, pos,
      sync(o) {
        ok = o.ok;
        if (open && !o.open) { movers.length = 0; for (const s of spots) if (s.occ || s.busy) { s.busy = false; clear(s); } ready = false; fixAt = -9; }
        open = o.open; fill = open ? o.fill : 0;
        want = Math.round(fill * carsDyn.length); wantB = Math.round(Math.min(1, fill * 1.05) * bikes.length);
        /* 開不出來的那幾格：車子整天都在，只有使用率差很多時才換 */
        if (open && Math.abs(fill - fixAt) > 0.35) { fixAt = fill; const n = Math.round(Math.min(1, fill + 0.2) * carsFix.length); carsFix.forEach((s, i) => { if (i < n) { if (!s.occ) put(s); } else if (s.occ) clear(s); }); }
      },
      /** k = 遊戲速度倍率；peds = 行人位置 [x, y, x, y, …]（平面圖座標） */
      tick(dt, k, peds, busyHour) {
        if (open) balance(dt * k, busyHour);
        for (let left = Math.min(0.4, dt * k); left > 1e-6; left -= 0.05) step(Math.min(0.05, left), peds);
        if (dirty) drawStill();
        still.lod(camL);
        moving.begin(camL);
        for (const m of movers) {
          /* 上下坡：前後輪各在斜坡的哪個高度，車身就跟著傾斜 */
          const a = m.at, b = m.moto ? 0.63 : 1.38, c = Math.cos(a[2]) * b, yf = rampY(wx(a[0] + c)), yr = rampY(wx(a[0] - c));
          m.y = (yf + yr) / 2; m.pitch = Math.atan2(yf - yr, b * 2);
          moving.add(m.look.kind, wx(a[0]), m.y, wz(a[1]), PI / 2 - a[2], m.look.col, m.roll || 0, m.pitch);
        }
        moving.end();
      },
      /** 機車騎士（要在 people.begin() 和 end() 之間呼叫） */
      riders(people, t) { for (const m of movers) if (m.moto) people.rider(wx(m.at[0]), m.y || 0, wz(m.at[1]), PI / 2 - m.at[2], m.lk, t); },
      /** 行人下一步 (x, y) 會不會踩進車子：2 = 車身、1 = 正要開過去的地方 */
      blocks(x, y) {
        let r = 0;
        for (const m of movers) {
          const dx = x - m.at[0], dy = y - m.at[1];
          if (dx * dx + dy * dy > 36) continue;
          const c = Math.cos(m.at[2]), n = Math.sin(m.at[2]), f = dx * c + dy * n, s = Math.abs(dy * c - dx * n), hl = m.moto ? 1.1 : 2.5, hw = m.moto ? 0.6 : 1.2;
          if (Math.abs(f) < hl && s < hw) return 2;
          if (m.v < 0.3) continue;
          const g = m.path.g[Math.min(m.path.g.length - 1, Math.floor(m.s / STEP) + 1)];
          for (let d = 1; d <= 3; d += 1) { pos(m.path, m.s + d, q); const X = x - q[0], Y = y - q[1], C = Math.cos(q[2]), S = Math.sin(q[2]), F = (X * C + Y * S) * g; if (F > 0 && F < hl && Math.abs(Y * C - X * S) < hw) r = 1; }
        }
        return r;
      },
      /** 有人走到這一格的車旁邊了 */
      depart(s) { if (s.reach && s.occ && !asks.includes(s)) { asks.push(s); if (asks.length > 8) asks.shift(); } },
      charging: (i) => !!(spots[i] && spots[i].occ),
      dispose() { still.dispose(); moving.dispose(); },
    };
  };
})(window.G = window.G || {});
