/* 自動破關：照著「💡 下一步」提示一步一步幫你操作（點提示標出的按鈕、選下拉選單、處理事件、等施工完成）。
 * 劇情模式做到這一章完成就停下來；沙盒模式一直做到沒有建議為止。
 * 每一步都是真的在畫面上操作，看著它做也能學到每個任務是怎麼完成的。按「停止自動」或 Esc 隨時停下來。
 * 速度可以切換「慢 / 標準 / 快」；「紀錄」列出自動做過的步驟、事件的應變和理由，停下來之後也能從選單打開。
 */
(function (G) {
  'use strict';
  const U = G.U, h = U.h;
  const A = { on: false };
  G.Auto = A;

  /* 速度：每一下的間隔（毫秒）、同一個按鈕兩次點擊至少隔多久。「慢」適合邊看邊學，「快」適合趕進度 */
  const SPEEDS = [['slow', '慢', 1100, 2400], ['normal', '標準', 350, 1500], ['fast', '快', 120, 1000]];
  const SPEED_KEY = 'infraops.auto.speed';
  const STUCK = 140;       /* 同一步至少點了這麼多下… */
  const STALL = 720;       /* …而且遊戲時間過了 12 小時都沒有進展，才算卡住，交給玩家（要累積時數的任務放寬到 72 小時，撐得過週末） */
  let timer = null, st = null, bar = null, barText = null, speedSeg = null, logBtn = null, logBox = null;

  A.speed = () => { const v = U.store.get(SPEED_KEY); return SPEEDS.some((x) => x[0] === v) ? v : 'normal'; };
  const sp = () => SPEEDS.find((x) => x[0] === A.speed());
  A.setSpeed = (k) => {
    U.store.set(SPEED_KEY, k);
    if (timer) { clearInterval(timer); timer = setInterval(run, sp()[2]); }
    drawSpeed();
  };
  function drawSpeed() {
    if (!speedSeg) return;
    U.clear(speedSeg);
    for (const [k, t] of SPEEDS) speedSeg.appendChild(h('button', { class: A.speed() === k ? 'on' : '', 'aria-pressed': A.speed() === k ? 'true' : 'false', onclick: () => A.setSpeed(k) }, t));
  }

  /* ---------- 自動紀錄：做了哪些步驟、事件怎麼應變、為什麼 ---------- */
  A.log = [];
  const ICON = { start: '▶', step: '•', urgent: '⚠', inc: '🚨', obj: '✔', stop: '■' };
  function note(kind, text, why) {
    const s = G.S;
    if (!s || !text) return;
    /* 同一句最近才記過（例如在兩個步驟之間來回）就不重複記 */
    if ((kind === 'step' || kind === 'urgent') && A.log.slice(-6).some((e) => e.text === text)) return;
    A.log.push({ t: s.time, kind, text, why: why || '' });
    if (A.log.length > 400) A.log.splice(0, A.log.length - 400);
    if (logBtn) logBtn.textContent = `紀錄 ${A.log.length}`;
    if (logBox) drawLog(logBox.querySelector('.auto-log-list'));
  }
  function logList(el) {
    for (const e of A.log.slice().reverse()) {
      el.appendChild(h('div', { class: 'al-row al-' + e.kind },
        h('span', { class: 'al-t' }, U.stamp(e.t)),
        h('span', { class: 'al-i', 'aria-hidden': 'true' }, ICON[e.kind] || '•'),
        h('span', { class: 'al-x' }, e.text, e.why ? h('span', { class: 'al-why' }, e.why) : null)));
    }
    return el;
  }
  function drawLog(el) { if (!el) return; U.clear(el); logList(el); }
  function toggleLog() {
    if (logBox) { logBox.remove(); logBox = null; return; }
    logBox = h('div', { class: 'auto-log', role: 'log', 'aria-label': '自動破關紀錄' },
      h('div', { class: 'auto-log-h' }, h('b', {}, '自動破關紀錄'), h('span', { class: 'small dim' }, '新的在上面；🚨 事件會附上為什麼這樣處理')),
      h('div', { class: 'auto-log-list' }));
    document.body.appendChild(logBox);
    drawLog(logBox.querySelector('.auto-log-list'));
  }
  /** 停下來之後，從選單也能回頭看自動做過什麼 */
  A.showLog = () => {
    if (!A.log.length) { G.UI.toast('還沒有自動破關的紀錄', 'info'); return; }
    G.UI.modal({ title: '自動破關紀錄', wide: true, blocking: true,
      body: [h('p', { class: 'small muted' }, '自動照著提示做過的步驟、處理過的事件（附上正確做法的理由）和完成的任務，新的在上面。'), logList(h('div', { class: 'auto-log-list', style: { maxHeight: '60vh' } }))],
      actions: [{ label: '清除紀錄', kind: 'ghost', onClick: () => { A.log = []; } }, { label: '關閉', kind: 'primary' }] });
  };
  G.bus.on('objective', (d) => { if (A.on && d && d.o) note('obj', '任務完成：' + d.o.text); });

  /** 下拉選單：從提示文字的「…」或「例如 /20」找出要選的選項 */
  function pickOpt(sel, c) {
    const want = [];
    /* 提示標在這個選單上的說明（例如「來源選「LAN」」）最準 */
    const p = (typeof c.step.path === 'function' ? c.step.path() : c.step.path) || [];
    const mine = p.find((x) => x && typeof x === 'object' && x.k === sel.getAttribute('data-hint'));
    const m0 = mine && (mine.t || '').match(/「([^」]+)」/);
    if (m0) want.push(m0[1]);
    const m1 = (c.step.short || '').match(/「([^」]+)」/);
    if (m1) want.push(m1[1]);
    const m2 = (c.step.text || '').match(/「例如 ([^」]+)」|例如 (\/\d+)/);
    if (m2) want.push(m2[1] || m2[2]);
    const choose = (o) => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const done = () => { try { return !!(c.step.done && c.step.done()); } catch (e) { return false; } };
    for (const w of want) {
      const o = [...sel.options].find((x) => x.value === w) || [...sel.options].find((x) => x.textContent.includes(w));
      if (!o || o.value === sel.value) continue;
      choose(o);
      return true;
    }
    /* 提示沒寫要選哪一個、或選了還不夠：一個一個試，選到這一步完成為止 */
    for (const o of [...sel.options]) {
      if (o.disabled || o.value === sel.value) continue;
      choose(o);
      if (done()) return true;
    }
    return false;
  }
  /** 事件：挑一個正確（沒有就中性）的應變行動 */
  function handleIncident(s, inc) {
    const def = G.INC[inc.type];
    if (Object.values(inc.acts).some((x) => !x.done)) return;
    const ok = (a) => !inc.acts[a.id] && (!a.avail || a.avail(s, inc));
    const pick = def.actions.find((a) => a.verdict === 'good' && ok(a)) || def.actions.find((a) => a.verdict === 'neutral' && ok(a));
    if (!pick) return;
    note('inc', `${def.name}：${pick.label}`, pick.explain || '');
    G.Ev.act(inc.id, pick.id);
  }
  const lastKey = (c) => {
    const p = (typeof c.step.path === 'function' ? c.step.path() : c.step.path) || [];
    const k = p.length ? p[p.length - 1] : null;
    return k && typeof k === 'object' ? k.k : k;
  };
  function say(text) { if (barText && barText.textContent !== text) barText.textContent = text; }

  function tick() {
    const s = G.S;
    if (!s || document.getElementById('title')) return A.stop('');
    if (s.gameOver) return A.stop('遊戲結束，自動破關停止。');
    if (st.chapter && s.flags['done-' + st.chapter]) {
      const last = s.chapter === G.Campaign.chapters.length - 1;
      return A.stop(`「${G.Campaign.chapters[s.chapter].title}」完成了！${last ? '劇情全部完成，看看結局吧。' : '看完章節結語後，可以再按「自動」繼續下一章。'}`);
    }
    /* 章節完成的對話框、測驗：交給玩家 */
    if (G.UI._doneOpen || document.querySelector('.quiz')) return A.stop('');
    /* 割接窗口的快轉中：等它跑完 */
    if (s.skipUntil && s.time < s.skipUntil) return;
    const c = G.Hint.current();
    if (!c) {
      st.idle++;
      if (s.mode === 'sandbox' && st.idle > 20) return A.stop('沙盒模式目前沒有建議的下一步了。');
      G.Engine.advance(5); G.UI.refresh();
      return;
    }
    st.idle = 0;
    const key = c.o.id + '#' + c.idx + '#' + (c.step.short || '') + '|' + (c.step.text || '').slice(0, 60) + (c.urgent ? '!' : '');
    /* 進展：換了一步、「累積 N 小時」的任務時數有增加，或任務面板上的進度（例如修補率）有變化 */
    let pv = '';
    try { pv = c.o.progress ? String(c.o.progress(s)) : ''; } catch (e) { pv = ''; }
    const prog = (s.objT[c.o.id] || 0) + '|' + pv;
    if (key !== st.key) {
      st.key = key; st.same = 0; st.keyAt = s.time;
      /* 等待的步驟不記（「等施工完成」之類），只記真的要動手的 */
      if (!c.step.wait && !/^inc:/.test(c.step.go || '')) {
        /* 每層樓都會出現的步驟（例如「新增上行到核心」）：補上是哪一層 */
        let t = c.step.short || c.step.text;
        const fl = typeof c.step.go === 'string' && c.step.go.match(/^floor:([^:]+)/);
        if (fl && !t.includes(fl[1])) t = fl[1] + '：' + t;
        note(c.urgent ? 'urgent' : 'step', t);
      }
    } else st.same++;
    /* 卡住的計時只看一般步驟：中間插進來處理的緊急狀況不會把計時歸零 */
    if (!c.urgent) {
      if (key !== st.base) { st.base = key; st.baseN = 0; st.since = s.time; st.prog = prog; st.clicks = {}; } else st.baseN++;
      if (prog !== st.prog) { st.prog = prog; st.since = s.time; }
    }
    say(c.step.text || c.step.short || '');
    /* 等待中先做後面的步驟：做不下去（例如還要等前面的施工）就暫時略過兩小時，換下一個 */
    if (c.ahead && st.same > 12) { G.Hint.skip.set(G.Hint.stepKey(c.step), s.time + 120); st.key = ''; st.base = ''; return; }
    const lk0 = lastKey(c);
    const stall = c.o.sustain || c.o.cond || c.step.wait || lk0 === 'speed-skip' ? STALL * 6 : STALL;
    const stuck = c.urgent ? st.same > STUCK && s.time - st.keyAt > STALL : st.baseN > STUCK && s.time - st.since > stall;
    if (stuck) return A.stop(`自動卡在這一步，請你手動完成：${c.step.text || c.step.short}`);

    /* 緊急事件：直接選正確的應變行動，再讓時間往前走 */
    if (c.urgent && /^inc:/.test(c.step.go || '')) {
      const inc = s.incidents.find((i) => 'inc:' + i.id === c.step.go);
      if (inc && inc.status === 'active') handleIncident(s, inc);
      G.Engine.advance(5); G.UI.refresh();
      return;
    }
    /* 等施工、等時間的步驟：關掉擋路的對話框，讓時間快轉 */
    const lk = lastKey(c);
    if (c.step.wait || lk === 'speed-skip' || lk === 'speed:1') {
      document.querySelectorAll('.modal-back').forEach((m) => { const b = m.querySelector('.btn.primary:not([disabled])'); if (b) b.click(); });
      G.Engine.advance(20); G.UI.refresh();
      return;
    }
    if (!G.Hint.isActive()) G.Hint.go();
    const glow = document.querySelector('.hint-glow');
    if (glow) {
      /* 同一個元素剛點過：等畫面反應，不要連點 */
      /* 點過了、這一步卻還沒完成：多半是要等時間（例如「滿意度維持 2 小時」），讓時間往前走 */
      if (st.same > 4) { G.Engine.advance(c.ahead || c.o.sustain || c.o.cond ? 20 : 5); G.UI.refresh(); }
      /* 畫面重畫後同一個按鈕會換成新的元素（勾選框尤其要小心：多點一次就取消了），所以也比對提示代號 */
      const hk = glow.getAttribute('data-hint') || '';
      if ((glow === st.lastEl || (hk && hk === st.lastHk)) && performance.now() - st.lastAt < sp()[3]) return;
      /* 這一步其實已經完成、只是光圈還沒移走：等提示更新 */
      if (typeof c.step.done === 'function') { let d = false; try { d = c.step.done(); } catch (e) { d = false; } if (d) return; }
      /* 同一步裡同一個「動作」按鈕（採購、申請、套用…）最多按 8 次：這一步一直沒完成，就不要一直花錢重複做 */
      if (!/^(nav|tab|floor|mode|wan-site|isp-prov|pn-cir|pn-inc):/.test(hk)) {
        const ck = (c.urgent ? key : st.base) + "|" + hk;
        st.clicks[ck] = (st.clicks[ck] || 0) + 1;
        if (st.clicks[ck] > 8) return;
      }
      st.lastEl = glow; st.lastHk = hk; st.lastAt = performance.now();
      if (glow.tagName === 'SELECT') pickOpt(glow, c);
      else if (glow instanceof SVGElement) glow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      else glow.click();
      G.UI.refresh();
      return;
    }
    /* 剛按完按鈕、提示還沒標到新開的對話框上（速度「快」時常見）：先等一下，別把它當成擋路的視窗關掉 */
    if (performance.now() - st.lastAt < 900) return;
    /* 沒有標示、但有對話框開著（例如章節開場、確認視窗）：按主要按鈕（不按危險的紅色按鈕） */
    const mods = document.querySelectorAll('.modal-back');
    const modal = mods[mods.length - 1];
    if (modal && st.same > 2) {
      const b = [...modal.querySelectorAll('.btn.primary:not([disabled])')].pop();
      if (b) { b.click(); return; }
      /* 剛剛照提示按的按鈕跳出確認視窗（例如啟用內部分段）：按確認；紅色的危險動作不按 */
      const ok = modal.querySelector('[data-hint="confirm-ok"]:not([disabled]):not(.danger)');
      if (ok && performance.now() - st.lastAt < 6000) { ok.click(); return; }
      /* 沒有主要按鈕的對話框（例如上一步留下來的選單）擋住了這一步：關掉它 */
      const x = modal.querySelector('button[aria-label="關閉"]');
      if (x) { x.click(); return; }
    }
    if (st.same % 6 === 5) G.Hint.go();
    if (st.same > 6) { G.Engine.advance(c.ahead || c.o.sustain || c.o.cond ? 20 : 5); G.UI.refresh(); }
  }

  A.start = () => {
    const s = G.S;
    if (!s || A.on) return;
    if (s.scen) { G.UI.toast('情境挑戰不能用自動破關', 'warn'); return; }
    if (s.mode === 'campaign' && s.won) { G.UI.toast('劇情已經全部完成了', 'info'); return; }
    const ch = s.mode === 'campaign' ? G.Campaign.chapters[s.chapter] : null;
    if (ch && s.flags['done-' + ch.id]) { G.UI.toast('這一章已經完成：按任務面板的「本章完成 → 繼續」前往下一章', 'info'); return; }
    if (A._s !== s) { A.log = []; A._s = s; }  /* 換了一局（新遊戲、讀檔）就重新記 */
    A.on = true;
    st = { chapter: ch ? ch.id : null, key: '', same: 0, since: s.time, prog: 0, idle: 0, lastEl: null, lastAt: 0, clicks: {} };
    G.Hint.forced = true;
    G.Hint.skip.clear();
    note('start', ch ? `開始自動：${ch.title}` : '開始自動（沙盒）');
    speedSeg = h('div', { class: 'seg auto-speed', role: 'group', 'aria-label': '自動速度' });
    bar = h('div', { class: 'auto-bar', role: 'status' },
      h('span', { class: 'auto-dot', 'aria-hidden': 'true' }),
      h('b', {}, '自動破關中'),
      barText = h('span', { class: 'auto-text' }, ''),
      speedSeg,
      logBtn = h('button', { class: 'btn sm', title: '看自動做了哪些步驟、為什麼這樣處理事件', onclick: toggleLog }, `紀錄 ${A.log.length}`),
      h('button', { class: 'btn sm', onclick: () => A.stop('已停止自動破關。') }, '停止'));
    drawSpeed();
    document.body.appendChild(bar);
    G.Hint.go();
    timer = setInterval(run, sp()[2]);
    G.bus.emit('auto', true);
  };
  function run() { try { tick(); } catch (e) { console.error(e); A.stop('自動破關發生錯誤，已停止。'); } }
  A.stop = (msg) => {
    if (!A.on) return;
    A.on = false;
    clearInterval(timer); timer = null;
    G.Hint.forced = false;
    G.Hint.skip.clear();
    note('stop', msg || '自動停止');
    if (bar) { bar.remove(); bar = null; barText = null; speedSeg = null; logBtn = null; }
    if (logBox) { logBox.remove(); logBox = null; }
    if (msg) G.UI.toast(msg, 'info');
    G.bus.emit('auto', false);
  };
  A.toggle = () => (A.on ? A.stop('已停止自動破關。') : A.start());
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && A.on) A.stop('已停止自動破關。'); });
})(window.G = window.G || {});
