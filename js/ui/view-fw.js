/* 防火牆與資安：政策規則、網段規劃（VLAN / 子網路 / 訪客 / 內部分段）、資安服務、資安健檢 */
(function (G) {
  'use strict';
  const U = G.U, h = U.h, CAT = G.CAT, Q = G.Q, UI = G.UI;
  const V = { tab: 'rules', draft: { src: 'LAN', dst: 'INTERNET', svc: 'WEB', action: 'allow' } };
  G.Views.fw = V;
  const TABS = [['rules', '政策規則'], ['net', '網段規劃'], ['svc', '資安服務'], ['vuln', '弱點管理'], ['audit', '資安健檢']];
  V.TABS = TABS;
  const zc = (z) => h('span', { class: 'zone-chip zone-' + z }, z);

  V.mount = (el, param) => {
    if (param && TABS.some((t) => t[0] === param)) V.tab = param;
    V.el = el;
    const audit = G.Sec.audit();
    el.appendChild(h('div', { class: 'view-h' },
      h('div', {}, h('h2', {}, '防火牆與資安'), h('div', { class: 'desc' }, '防火牆由上而下比對規則，第一條符合的生效；都不符合就「預設拒絕」。區域：INTERNET 外網、LAN 員工、GUEST 訪客、SERVERS 內部伺服器、DMZ 對外服務。')),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', title: '跟著封包走一趟，看規則怎麼判斷', onclick: () => { G.Views.topo.startJourney(); UI.go('topo'); } }, '用封包旅程測試'),
        h('span', { class: 'chip ' + (audit.grade <= 'B' ? 'ok' : audit.grade === 'C' ? 'warn' : 'bad') }, `資安評分 ${audit.grade}（${audit.score}）`))));
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([k, t]) => h('button', { class: V.tab === k ? 'on' : '', 'data-hint': 'tab:fw:' + k, onclick: () => { V.tab = k; UI.refresh(); } }, t,
      k === 'audit' && audit.findings.some((f) => f.sev === 'crit' || f.sev === 'high') ? h('span', { class: 'count' }, String(audit.findings.filter((f) => f.sev === 'crit' || f.sev === 'high').length)) : null)));
    el.appendChild(tabs);
    if (!G.Sec.hasFirewall()) el.appendChild(h('div', { class: 'note warn', style: { marginBottom: '12px' } }, '機房裡還沒有安裝防火牆。規則要等防火牆上架並接好線路後才會生效；在那之前，內網等於直接暴露在網際網路上。'));
    if (V.tab === 'rules') rulesTab(el, audit);
    else if (V.tab === 'net') netTab(el);
    else if (V.tab === 'svc') svcTab(el);
    else if (V.tab === 'vuln') vulnTab(el);
    else auditTab(el, audit);
  };
  V.update = () => {
    const now = performance.now();
    if (now - (V.last || 0) < 3000) return;
    V.last = now;
    if (V.hitsEls) for (const [id, el] of V.hitsEls) el.textContent = fmtHits(G.S.ruleHits[id] || 0);
  };
  const fmtHits = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n)));

  /* ---------- 規則 ---------- */
  function rulesTab(el) {
    const s = G.S;
    const reqs = G.Sec.requirements();
    const reqCard = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '業務必要連線'), h('button', { class: 'btn ghost xs', onclick: () => UI.openKb('k-rules') }, '規則怎麼寫？')),
      h('div', { class: 'col', style: { gap: '6px' } }, reqs.map((r) => h('div', { class: 'row between small' },
        h('span', {}, h('span', { class: 'dot ' + (r.ok ? 'ok' : 'bad') }), ' ', r.text, h('div', { class: 'mono tiny dim', style: { marginLeft: '14px' } }, r.rule)),
        h('span', { class: 'chip ' + (r.ok ? 'ok' : 'bad') }, r.ok ? '已放行' : '被擋')))));
    const d = V.draft;
    const sel = (key, opts) => h('select', { id: 'rule-' + key, 'data-hint': 'fw-sel:' + key, onchange: (e) => { d[key] = e.target.value; } }, opts.map(([v, t]) => h('option', { value: v, selected: d[key] === v || null }, t)));
    const zones = Object.keys(G.ZONES).map((z) => [z, `${z}　${G.ZONES[z].name}`]);
    const svcs = Object.keys(G.SVC).map((k) => [k, `${k}　${G.SVC[k].name}（${G.SVC[k].port}）`]);
    const tmpl = [
      ['員工上網', { src: 'LAN', dst: 'INTERNET', svc: 'WEB', action: 'allow' }],
      ['員工 DNS', { src: 'LAN', dst: 'INTERNET', svc: 'DNS', action: 'allow' }],
      ['AD 轉送 DNS', { src: 'SERVERS', dst: 'INTERNET', svc: 'DNS', action: 'allow' }],
      ['客戶連官網', { src: 'INTERNET', dst: 'DMZ', svc: 'WEB', action: 'allow' }],
      ['官網查資料庫', { src: 'DMZ', dst: 'SERVERS', svc: 'SQL', action: 'allow' }],
      ['訪客上網', { src: 'GUEST', dst: 'INTERNET', svc: 'WEB', action: 'allow' }],
      ['訪客 DNS', { src: 'GUEST', dst: 'INTERNET', svc: 'DNS', action: 'allow' }],
      ['擋訪客進內網', { src: 'GUEST', dst: 'LAN', svc: 'ANY', action: 'deny' }],
      ['據點連 ERP', { src: 'WAN', dst: 'SERVERS', svc: 'SQL', action: 'allow' }],
      ['據點檔案', { src: 'WAN', dst: 'SERVERS', svc: 'SMB', action: 'allow' }],
      ['據點登入', { src: 'WAN', dst: 'SERVERS', svc: 'LDAP', action: 'allow' }],
      ['據點 DNS', { src: 'WAN', dst: 'SERVERS', svc: 'DNS', action: 'allow' }],
      ['據點分機', { src: 'WAN', dst: 'SERVERS', svc: 'SIP', action: 'allow' }],
      ['分機註冊', { src: 'LAN', dst: 'SERVERS', svc: 'SIP', action: 'allow' }],
      ['電信進 SBC', { src: 'INTERNET', dst: 'DMZ', svc: 'SIP', action: 'allow' }],
      ['SBC 轉交換機', { src: 'DMZ', dst: 'SERVERS', svc: 'SIP', action: 'allow' }],
      ['員工檔案', { src: 'LAN', dst: 'SERVERS', svc: 'SMB', action: 'allow' }],
      ['員工 ERP', { src: 'LAN', dst: 'SERVERS', svc: 'SQL', action: 'allow' }],
      ['智慧廁所感測器', { src: 'IOT', dst: 'SERVERS', svc: 'MQTT', action: 'allow' }],
    ].concat(Q.unlocked(CAT.fab) ? [
      ['工程師看 MES', { src: 'LAN', dst: 'OT', svc: 'WEB', action: 'allow' }],
      ['MES 連 ERP', { src: 'OT', dst: 'SERVERS', svc: 'SQL', action: 'allow' }],
      ['跳板機連機台', { src: 'DMZ', dst: 'OT', svc: 'RDP', action: 'allow' }],
    ] : []);
    const form = h('div', { class: 'card col', style: { gap: '10px' } },
      h('h3', {}, '新增規則'),
      h('div', { class: 'grid c4' },
        h('label', { class: 'field' }, h('span', {}, '來源區域'), sel('src', zones)),
        h('label', { class: 'field' }, h('span', {}, '目的區域'), sel('dst', zones)),
        h('label', { class: 'field' }, h('span', {}, '服務'), sel('svc', svcs)),
        h('label', { class: 'field' }, h('span', {}, '動作'), sel('action', [['allow', '允許 ALLOW'], ['deny', '拒絕 DENY']]))),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary', 'data-hint': 'fw-add', onclick: () => UI.res(G.Act.addRule(Object.assign({}, d))) }, '加到最下方'),
        h('button', { class: 'btn', onclick: () => UI.res(G.Act.addRule(Object.assign({ top: true }, d))) }, '加到最上方'),
        h('span', { class: 'small muted' }, '快速範本：'),
        tmpl.map(([t, r]) => h('button', { class: 'btn xs', 'data-hint': `fw-tpl:${r.src}>${r.dst}:${r.svc}`, onclick: () => UI.res(G.Act.addRule(Object.assign({}, r))) }, t))));
    el.appendChild(h('div', { class: 'grid c2', style: { marginBottom: '12px' } }, form, reqCard));
    V.hitsEls = new Map();
    const rows = s.fw.rules.map((r, i) => {
      const sh = G.Sec.shadowedBy(r);
      const hitEl = h('span', {}, fmtHits(s.ruleHits[r.id] || 0));
      V.hitsEls.set(r.id, hitEl);
      return h('tr', { style: { opacity: r.on ? 1 : 0.45 } },
        h('td', { class: 'mono' }, String(i + 1)),
        h('td', { class: 'z' }, zc(r.src)), h('td', { class: 'z' }, zc(r.dst)),
        h('td', { class: 'mono small' }, r.svc, h('div', { class: 'tiny dim' }, G.SVC[r.svc].port)),
        h('td', {}, h('span', { class: 'chip ' + (r.action === 'allow' ? 'ok' : 'bad') }, r.action === 'allow' ? '允許' : '拒絕'), sh ? h('span', { class: 'chip warn', title: `被規則 #${s.fw.rules.indexOf(sh) + 1} 遮蔽` }, '永不生效') : null, r.note ? h('div', { class: 'tiny dim' }, r.note) : null),
        h('td', { class: 'r mono small' }, hitEl),
        h('td', { class: 'r' }, h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '4px' } },
          h('button', { class: 'btn xs', disabled: i === 0 || null, onclick: () => G.Act.moveRule(r.id, -1), 'aria-label': '上移' }, '↑'),
          h('button', { class: 'btn xs', disabled: i === s.fw.rules.length - 1 || null, onclick: () => G.Act.moveRule(r.id, 1), 'aria-label': '下移' }, '↓'),
          h('button', { class: 'btn xs', onclick: () => UI.res(G.Act.updateRule(r.id, { on: !r.on })) }, r.on ? '停用' : '啟用'),
          h('button', { class: 'btn xs danger', onclick: () => UI.res(G.Act.deleteRule(r.id)) }, '刪除'))));
    });
    const defHit = h('span', {}, fmtHits(s.ruleHits.default || 0));
    V.hitsEls.set('default', defHit);
    rows.push(h('tr', {}, h('td', { class: 'mono dim' }, '—'), h('td', { class: 'z' }, zc('ANY')), h('td', { class: 'z' }, zc('ANY')), h('td', { class: 'mono small' }, 'ANY'),
      h('td', {}, h('span', { class: 'chip bad' }, '拒絕'), h('div', { class: 'tiny dim' }, '預設規則（隱含）')), h('td', { class: 'r mono small' }, defHit), h('td', {})));
    el.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, `防火牆政策（${s.fw.rules.length} 條）`), h('span', { class: 'small muted' }, '命中數：每條規則比對到的連線量（每日減半）')),
      h('div', { class: 'table-wrap' }, h('table', { class: 't rule-tbl' }, h('thead', {}, h('tr', {}, ['#', '來源', '目的', '服務', '動作', '命中', ''].map((x, i) => h('th', { class: i >= 5 ? 'r' : '' }, x)))), h('tbody', {}, rows)))));
  }

  /* ---------- 網段 ---------- */
  function netTab(el) {
    const s = G.S, sim = G.R.sim;
    const dh = sim ? sim.dhcp : { wifi: { need: 0, pool: 0 }, guest: { need: 0 }, wired: { worst: 0 } };
    const srvN = Q.devices('server').filter((d) => d.rack).length;
    const dmzN = Q.devices('server').filter((d) => { const z = G.Net.zones().get(d.id); return z && z.zone === 'DMZ'; }).length;
    const segs = [
      { k: 'wired', name: '員工有線（每層樓一個 VLAN）', vlan: '110–130', net: (p) => `10.1.<樓層>.0/${p}`, need: dh.wired.worst, sub: dh.wired.worstFloor ? `最多的樓層：${dh.wired.worstFloor}` : '', opts: [24, 23, 22, 21] },
      { k: 'wifi', name: '員工無線（全公司共用，由 WLC 集中）', vlan: '200', net: (p) => `10.64.0.0/${p}`, need: dh.wifi.need, sub: '筆電 + 手機', opts: [24, 23, 22, 21, 20, 19, 18, 17, 16] },
      { k: 'guest', name: '訪客無線', vlan: '300', net: (p) => `172.20.0.0/${p}`, need: s.fw.guestWifi ? dh.guest.need : 0, sub: s.fw.guestWifi ? '尖峰訪客裝置' : '訪客 Wi-Fi 未啟用', opts: [24, 23, 22, 21] },
      { k: 'servers', name: '內部伺服器區', vlan: '10', net: (p) => `10.0.10.0/${p}`, need: srvN, sub: '', opts: [26, 25, 24] },
      { k: 'dmz', name: 'DMZ', vlan: '20', net: (p) => `10.0.20.0/${p}`, need: dmzN, sub: '對外透過靜態 NAT', opts: [29, 28, 27] },
    ];
    /* IoT 獨立網段：智慧廁所的閘道器（感測器用 LoRaWAN / BLE 連到閘道器，不佔 IP） */
    const iotN = G.BLD.floors.filter((f) => G.Rest.hasIot(f.id)).length;
    if (s.fw.iotVlan) segs.push({ k: 'iot', name: 'IoT 裝置（智慧廁所閘道器）', vlan: '600', net: (p) => `10.60.0.0/${p}`, need: iotN, sub: '閘道設在防火牆（IOT 區域）', opts: [28, 27, 26, 25] });
    const toggles = h('div', { class: 'grid c2', style: { marginBottom: '12px' } },
      h('div', { class: 'card col', style: { gap: '8px' } },
        h('div', { class: 'row between' }, h('h3', {}, '訪客 Wi-Fi（Guest SSID）'), h('button', { class: 'btn ' + (s.fw.guestWifi ? 'on' : 'primary'), 'data-hint': 'guest-wifi', onclick: () => UI.res(G.Act.setGuestWifi(!s.fw.guestWifi)) }, s.fw.guestWifi ? '已啟用 · 關閉' : '啟用')),
        h('p', { class: 'small muted' }, '在所有 AP 上廣播獨立的訪客 SSID，對應獨立 VLAN 與網段，經防火牆的 GUEST 區域上網。記得寫規則：只允許 GUEST → INTERNET。'),
        h('button', { class: 'btn ghost xs', style: { alignSelf: 'flex-start' }, onclick: () => UI.openKb('k-guest') }, '訪客隔離')),
      h('div', { class: 'card col', style: { gap: '8px' } },
        h('div', { class: 'row between' }, h('h3', {}, '內部分段（LAN ⇄ SERVERS 經防火牆）'), h('button', { class: 'btn ' + (s.fw.segmentation ? 'on' : ''), 'data-hint': 'seg', onclick: () => {
          if (!s.fw.segmentation) UI.confirm('啟用內部分段', '啟用後，員工到內部伺服器的所有流量都要經過防火牆檢查。請先確認已允許 LAN → SERVERS 的 LDAP、DNS、SMB、SQL，而且防火牆效能足夠，否則全公司會登不進網域！', '啟用', () => UI.res(G.Act.setSegmentation(true)), 'warn');
          else UI.res(G.Act.setSegmentation(false));
        } }, s.fw.segmentation ? '已啟用 · 關閉' : '啟用')),
        h('p', { class: 'small muted' }, '讓勒索軟體無法從員工電腦直接橫向攻擊伺服器。代價是防火牆要承擔大量內部流量（流量會繞經防火牆再回到核心）。'),
        h('button', { class: 'btn ghost xs', style: { alignSelf: 'flex-start' }, onclick: () => UI.openKb('k-segment') }, '內部網段分割')),
      h('div', { class: 'card col', style: { gap: '8px' } },
        h('div', { class: 'row between' }, h('h3', {}, 'IoT 獨立網段（VLAN 600）'), h('button', { class: 'btn ' + (s.fw.iotVlan ? 'on' : ''), 'data-hint': 'iot-vlan', onclick: () => UI.res(G.Act.setIotVlan(!s.fw.iotVlan)) }, s.fw.iotVlan ? '已啟用 · 關閉' : '啟用')),
        h('p', { class: 'small muted' }, '智慧廁所的 IoT 閘道器與感測器韌體很少更新，常被駭客當成跳板。把它們放在獨立網段、閘道設在防火牆，只放行 IOT → SERVERS：MQTT（到 IoT 管理平台）。'),
        h('button', { class: 'btn ghost xs', style: { alignSelf: 'flex-start' }, onclick: () => UI.openKb('k-iot') }, 'IoT 與智慧建築')));
    el.appendChild(toggles);
    const rows = segs.map((g) => {
      const p = s.subnets[g.k];
      const pool = Q.hosts(p) - 1;
      const u = pool > 0 ? g.need / pool : 0;
      return h('tr', {},
        h('td', {}, h('b', {}, g.name), g.sub ? h('div', { class: 'tiny dim' }, g.sub) : null),
        h('td', { class: 'mono small' }, g.vlan),
        h('td', { class: 'mono small' }, g.net(p)),
        h('td', {}, h('select', { id: 'subnet-' + g.k, 'data-hint': 'subnet:' + g.k, onchange: (e) => UI.res(G.Act.setSubnet(g.k, parseInt(e.target.value, 10))) }, g.opts.map((o) => h('option', { value: o, selected: o === p || null }, `/${o}（${U.num(Q.hosts(o))}）`)))),
        h('td', { class: 'r mono small ' + (g.need > pool ? 'bad-t' : '') }, `${U.num(g.need)} / ${U.num(pool)}`),
        h('td', { style: { width: '18%' } }, h('div', { class: 'bar ' + (u > 1 ? 'bad' : u > 0.85 ? 'warn' : 'ok') }, h('i', { style: { width: Math.min(100, u * 100) + '%' } }))));
    });
    el.appendChild(h('div', { class: 'card', style: { marginBottom: '12px' } },
      h('div', { class: 'card-h' }, h('h3', {}, 'VLAN 與 IP 子網路'), h('div', { class: 'row' }, h('button', { class: 'btn ghost xs', onclick: () => UI.openKb('k-ip') }, 'CIDR 怎麼算'), h('button', { class: 'btn ghost xs', onclick: () => UI.openKb('k-vlan') }, 'VLAN'))),
      h('p', { class: 'small muted', style: { marginBottom: '8px' } }, 'DHCP 位址池 = 子網路可用位址 − 1（閘道）。需求超過可用數時，新裝置就拿不到 IP。前綴越小，位址越多（每少 1 就翻倍）。'),
      h('div', { class: 'table-wrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['網段', 'VLAN', '位址', '大小', '需求 / 可用', ''].map((x, i) => h('th', { class: i === 4 ? 'r' : '' }, x)))), h('tbody', {}, rows)))));
    /* 區域成員 */
    const zones = G.Net.zones();
    const members = {};
    for (const [id, z] of zones) { if (!z.linked) continue; (members[z.zone] = members[z.zone] || []).push(id); }
    const zname = { LAN: '員工內網 LAN', SERVERS: '伺服器區 SERVERS', DMZ: 'DMZ', EXPOSED: '⚠ 暴露在防火牆外', BYPASS: '⚠ 繞過防火牆', BRIDGED: '⚠ DMZ 與內網相連' };
    el.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '安全區域成員（依實際接線判定）')),
      Object.keys(members).length ? h('div', { class: 'col', style: { gap: '8px' } }, Object.entries(members).filter(([z]) => z !== 'ISOLATED').map(([z, ids]) => h('div', {},
        h('div', { class: 'small', style: { fontWeight: 600, color: ['EXPOSED', 'BYPASS', 'BRIDGED'].includes(z) ? 'var(--bad)' : 'var(--text)' } }, zname[z] || z),
        h('div', { class: 'row wrap', style: { marginTop: '4px' } }, ids.map((id) => h('span', { class: 'chip' }, Q.nodeName(id))))))) : h('div', { class: 'empty' }, '還沒有任何設備或樓層接上網路')));
  }

  /* ---------- 資安服務 ---------- */
  function svcTab(el) {
    const s = G.S;
    let total = 0;
    for (const id of Object.keys(s.services)) total += Q.monthlyServiceCost(id);
    el.appendChild(h('div', { class: 'note', style: { marginBottom: '12px' } }, `目前每月訂閱服務費用約 ${U.money(total)}（含資安、雲端與端點管理，每日結算）。依人數計費的服務以目前進駐人數計算（最少 500 人）。啟用時先收首月費用。`));
    const groups = {};
    /* 雲端、端點管理、異地備份在「據點」與「系統」頁管理；這裡只列資安防護 */
    for (const [id, svc] of Object.entries(CAT.services)) if (!['雲端', '端點管理'].includes(svc.group) && !['vault', 'cloudbk'].includes(id)) (groups[svc.group] = groups[svc.group] || []).push([id, svc]);
    const grid = h('div', { class: 'shop-grid' });
    for (const [grp, items] of Object.entries(groups)) {
      for (const [id, svc] of items) {
        const on = !!s.services[id];
        const locked = !Q.unlocked(svc);
        const cost = svc.perUser ? `NT$${svc.perUser} / 人 / 月（約 ${U.money(Q.monthlyServiceCost(id))}）` : svc.monthly ? `${U.money(svc.monthly)} / 月` : '免費';
        grid.appendChild(h('div', { class: 'card svc-card' + (locked ? ' prod locked-item' : '') },
          h('div', { class: 'row between' }, h('span', { class: 'label' }, grp), on ? h('span', { class: 'chip ok' }, '已啟用') : locked ? h('span', { class: 'chip' }, `第 ${svc.unlock} 章解鎖`) : null),
          h('b', {}, svc.name), h('p', { class: 'small muted' }, svc.desc), h('div', { class: 'mono small' }, cost),
          h('button', { class: 'btn ' + (on ? 'danger' : 'primary') + ' sm', 'data-hint': 'svc:' + id, disabled: locked || null, style: { alignSelf: 'flex-start' }, onclick: () => UI.res(on ? G.Act.unsubscribe(id) : G.Act.subscribe(id)) }, on ? '停用' : '啟用')));
      }
    }
    const t = CAT.training;
    const trOn = s.trainingUntil > s.time;
    grid.appendChild(h('div', { class: 'card svc-card' + (Q.unlocked(t) ? '' : ' prod locked-item') },
      h('div', { class: 'row between' }, h('span', { class: 'label' }, '人員'), trOn ? h('span', { class: 'chip ok' }, `有效至 ${U.stamp(s.trainingUntil)}`) : null),
      h('b', {}, t.name), h('p', { class: 'small muted' }, t.desc), h('div', { class: 'mono small' }, `${U.money(t.price)} / 次`),
      h('button', { class: 'btn primary sm', disabled: !Q.unlocked(t) || null, style: { alignSelf: 'flex-start' }, onclick: () => UI.res(G.Act.buyTraining()) }, '舉辦訓練')));
    el.appendChild(grid);
  }

  /* ---------- 弱點管理 ---------- */
  function vulnTab(el) {
    const s = G.S, VU = G.Vuln;
    const scanner = Q.roleServers('vscan').filter((d) => d.rack), up = VU.scannerUp();
    const known = VU.known().sort((a, b) => (b.kev - a.kev) || b.cvss - a.cvss);
    const cnt = (sev) => known.filter((x) => x.sev === sev).length;
    const overdue = known.filter((x) => VU.overdue(x)).length;
    const exp = VU.exposedCrit().filter((x) => x.known).length;
    const tile = (k, v, sub, cls) => h('div', { class: 'tile gauge' }, h('div', { class: 'k' }, k), h('div', { class: 'big ' + (cls || '') }, v), h('div', { class: 's small muted' }, sub || ''));
    if (!VU.active()) el.appendChild(h('div', { class: 'note info', style: { marginBottom: '10px' } }, '第八章起，伺服器與網路設備才會陸續出現需要修補的漏洞。'));
    el.appendChild(h('div', { class: 'tiles', style: { marginBottom: '12px' } },
      tile('弱點掃描', up ? '運作中' : scanner.length ? '停止' : '沒有', s.vuln.scanUntil > s.time ? `掃描中（${U.dur(s.vuln.scanUntil - s.time)}）` : s.vuln.lastScan ? `上次掃描 ${U.stamp(s.vuln.lastScan)}` : '每天 03:00 自動掃描', up ? 'ok-t' : 'warn-t'),
      tile('嚴重（CVSS ≥ 9）', String(cnt('crit')), 'SLA：7 天內修補', cnt('crit') ? 'bad-t' : 'ok-t'),
      tile('高（7～8.9）', String(cnt('high')), 'SLA：30 天內修補', cnt('high') ? 'warn-t' : ''),
      tile('超過 SLA', String(overdue), '修補期限已過', overdue ? 'bad-t' : ''),
      tile('對外設備的嚴重弱點', String(exp), '防火牆、路由器、SBC、SD-WAN、DMZ 官網', exp ? 'bad-t' : 'ok-t')));
    el.appendChild(h('div', { class: 'row wrap', style: { marginBottom: '10px' } },
      h('button', { class: 'btn primary', disabled: !up || s.vuln.scanUntil > s.time || null, onclick: () => UI.res(VU.scan()) }, '立即掃描'),
      h('button', { class: 'btn', 'data-hint': 'vuln-tonight', disabled: !known.length || null, onclick: () => UI.res(VU.patchAllTonight()) }, '嚴重與高風險：排入今晚的維護窗口'),
      h('button', { class: 'btn ghost xs', onclick: () => UI.openKb('k-vuln') }, G.KB.byId['k-vuln'] ? G.KB.byId['k-vuln'].title : '弱點管理'),
      h('button', { class: 'btn ghost xs', onclick: () => UI.openKb('k-patch') }, G.KB.byId['k-patch'] ? G.KB.byId['k-patch'].title : '修補')));
    if (!scanner.length) {
      el.appendChild(h('div', { class: 'note warn', style: { marginBottom: '12px' } }, h('b', {}, '看不見的弱點最危險　'), '沒有弱點掃描，就不知道哪些設備有沒修補的已知漏洞。部署一台弱點掃描伺服器（SV-1U 設為「弱點掃描」角色，或建立 VM）。',
        Q.unlocked(CAT.devices.VM) && G.VM.hosts().length ? h('button', { class: 'btn xs', style: { marginLeft: '6px' }, onclick: () => UI.res(G.VM.create('vscan')) }, '建立弱點掃描 VM') : null));
    }
    if (!known.length) { el.appendChild(h('div', { class: 'card empty' }, scanner.length ? '目前沒有已知的弱點。' : '（沒有掃描，所以什麼都看不到）')); return; }
    const sevCls = { crit: 'bad', high: 'warn', med: 'info', low: '' };
    const rows = known.slice(0, 60).map((x) => {
      const d = s.devices[x.dev], days = (s.time - x.since) / 1440, dt = VU.downtime(d);
      return h('tr', {},
        h('td', {}, h('b', {}, d.name), VU.exposed(d) ? h('span', { class: 'chip bad', style: { marginLeft: '4px', fontSize: '10px', padding: '0 5px' } }, '對外') : null),
        h('td', { class: 'small' }, x.name, h('div', { class: 'tiny dim mono' }, x.cve)),
        h('td', {}, h('span', { class: 'chip ' + sevCls[x.sev] }, `${x.cvss.toFixed(1)} ${VU.SEV[x.sev]}`), x.kev ? h('span', { class: 'chip bad', style: { marginLeft: '4px' } }, '已遭利用') : null, x.mitig ? h('span', { class: 'chip', style: { marginLeft: '4px' } }, '已暫時緩解') : null),
        h('td', { class: 'mono small ' + (VU.overdue(x) ? 'bad-t' : '') }, `${days.toFixed(1)} / ${VU.SLA[x.sev]} 天`),
        h('td', { class: 'r' }, x.patchAt ? h('span', { class: 'chip info' }, `排定 ${U.stamp(x.patchAt)}`) : h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '4px' } },
          h('button', { class: 'btn xs', title: dt ? `重開機會中斷約 ${dt} 分鐘` : '有備援，不會中斷', onclick: () => UI.res(VU.patch(d.id, true)) }, dt ? `立即（斷 ${dt} 分）` : '立即'),
          h('button', { class: 'btn xs primary', onclick: () => UI.res(VU.patch(d.id, false)) }, '今晚'))));
    });
    el.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, `已知弱點（${known.length}）`), h('span', { class: 'small muted' }, '依「已遭利用」與 CVSS 排序。VM 可先線上遷移、HA 的設備輪流修，就不會中斷。')),
      h('div', { class: 'table-wrap' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['設備', '弱點', '嚴重度', '天數 / SLA', ''].map((x, i) => h('th', { class: i === 4 ? 'r' : '' }, x)))), h('tbody', {}, rows)))));
  }

  /* ---------- 健檢 ---------- */
  function auditTab(el, audit) {
    const p = G.Sec.posture();
    const layers = [
      ['防火牆', p.fw], ['IPS', p.ips], ['URL 過濾', p.url], ['閘道防毒', p.gav], ['Geo-IP', p.geo], ['DDoS 清洗', p.ddos], ['WAF', p.waf],
      ['MFA', p.mfa], ['EDR', p.edr], ['郵件安全', p.mailsec], ['NAC', p.nac], ['內部分段', p.segmentation], ['訪客隔離', p.guestIsolated],
      ['SIEM', p.siem], ['NMS', p.nms], ['備份', p.backup], ['不可變備份', p.immutable], ['資安訓練', p.training],
      ['弱點掃描', p.vscan], ['端點管理', p.uem], ['BitLocker', p.bitlocker], ['SBC', p.sbc], ['CSPM', p.cspm],
    ];
    el.appendChild(h('div', { class: 'grid c2', style: { marginBottom: '12px' } },
      h('div', { class: 'card row', style: { gap: '18px' } },
        h('div', { class: 'grade ' + (audit.grade <= 'B' ? 'ok-t' : audit.grade === 'C' ? 'warn-t' : 'bad-t') }, audit.grade),
        h('div', {}, h('div', { class: 'mono', style: { fontSize: '20px', fontWeight: 600 } }, `${audit.score} / 100`), h('div', { class: 'small muted' }, `${audit.findings.length} 項發現。嚴重 −30、高 −15、中 −7、低 −3。`))),
      h('div', { class: 'card' }, h('div', { class: 'label', style: { marginBottom: '6px' } }, '縱深防禦'), h('div', { class: 'row wrap' }, layers.map(([t, on]) => h('span', { class: 'chip ' + (on ? 'ok' : '') }, (on ? '✓ ' : '· ') + t))))));
    const sevName = { crit: '嚴重', high: '高', med: '中', low: '低', info: '提示' };
    const sevCls = { crit: 'bad', high: 'bad', med: 'warn', low: 'info', info: '' };
    el.appendChild(h('div', { class: 'card' }, audit.findings.length ? audit.findings.map((f) => h('div', { class: 'finding' },
      h('div', {}, h('span', { class: 'chip ' + sevCls[f.sev] }, sevName[f.sev])),
      h('div', {}, h('b', {}, f.title), h('p', { class: 'small muted', style: { margin: '2px 0 4px' } }, f.detail), h('div', { class: 'small' }, h('span', { class: 'accent-t' }, '建議：'), f.fix),
        f.kb ? h('button', { class: 'btn ghost xs', style: { marginTop: '4px' }, onclick: () => UI.openKb(f.kb) }, '相關知識') : null))) : h('div', { class: 'empty' }, '沒有發現問題。做得好！')));
  }
})(window.G = window.G || {});
