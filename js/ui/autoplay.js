/* 自動破關：照著「💡 下一步」提示一步一步幫你操作（點提示標出的按鈕、選下拉選單、處理事件、等施工完成）。
 * 劇情模式做到這一章完成就停下來；沙盒模式一直做到沒有建議為止。
 * 每一步都是真的在畫面上操作，看著它做也能學到每個任務是怎麼完成的。按「停止自動」或 Esc 隨時停下來。
 */
(function (G) {
  'use strict';
  const U = G.U, h = U.h;
  const A = { on: false };
  G.Auto = A;

  const TICK = 350;        /* 每一下的間隔（毫秒） */
  const STUCK = 140;       /* 同一步至少點了這麼多下（約 50 秒）… */
  const STALL = 720;       /* …而且遊戲時間過了 12 小時都沒有進展，才算卡住，交給玩家（要累積時數的任務放寬到 72 小時，撐得過週末） */
  let timer = null, st = null, bar = null, barText = null;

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
    if (pick) G.Ev.act(inc.id, pick.id);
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
    if (key !== st.key) { st.key = key; st.same = 0; st.keyAt = s.time; } else st.same++;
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
      if (glow === st.lastEl && performance.now() - st.lastAt < 1500) return;
      /* 同一步裡同一個「動作」按鈕（採購、申請、套用…）最多按 8 次：這一步一直沒完成，就不要一直花錢重複做 */
      const hk = glow.getAttribute('data-hint') || '';
      if (!/^(nav|tab|floor|mode|wan-site|isp-prov|pn-cir|pn-inc):/.test(hk)) {
        const ck = (c.urgent ? key : st.base) + "|" + hk;
        st.clicks[ck] = (st.clicks[ck] || 0) + 1;
        if (st.clicks[ck] > 8) return;
      }
      st.lastEl = glow; st.lastAt = performance.now();
      if (glow.tagName === 'SELECT') pickOpt(glow, c);
      else if (glow instanceof SVGElement) glow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      else glow.click();
      G.UI.refresh();
      return;
    }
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
    A.on = true;
    st = { chapter: ch ? ch.id : null, key: '', same: 0, since: s.time, prog: 0, idle: 0, lastEl: null, lastAt: 0, clicks: {} };
    G.Hint.forced = true;
    G.Hint.skip.clear();
    bar = h('div', { class: 'auto-bar', role: 'status' },
      h('span', { class: 'auto-dot', 'aria-hidden': 'true' }),
      h('b', {}, '自動破關中'),
      barText = h('span', { class: 'auto-text' }, ''),
      h('button', { class: 'btn sm', onclick: () => A.stop('已停止自動破關。') }, '停止'));
    document.body.appendChild(bar);
    G.Hint.go();
    timer = setInterval(() => { try { tick(); } catch (e) { console.error(e); A.stop('自動破關發生錯誤，已停止。'); } }, TICK);
    G.bus.emit('auto', true);
  };
  A.stop = (msg) => {
    if (!A.on) return;
    A.on = false;
    clearInterval(timer); timer = null;
    G.Hint.forced = false;
    G.Hint.skip.clear();
    if (bar) { bar.remove(); bar = null; barText = null; }
    if (msg) G.UI.toast(msg, 'info');
    G.bus.emit('auto', false);
  };
  A.toggle = () => (A.on ? A.stop('已停止自動破關。') : A.start());
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && A.on) A.stop('已停止自動破關。'); });
})(window.G = window.G || {});
