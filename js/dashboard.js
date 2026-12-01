/* 云栖饭店 · 经营看板：RMDashboard.render(el)。依赖 RMStore、RMTables。 */
(function (root) {
  'use strict';

  var AREAS = [
    { name: '大厅', title: '大厅区' },
    { name: '包间', title: '包间区' }
  ];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 看板数据：桌数卡片用 RMTables，营收/翻台率/桌均与经营报表同一份数据、同一计算
     （RMReports.dailyRevenue / tableStats，只读） */
  function summary() {
    var st = root.RMTables.stats();
    var rep = root.RMReports;
    var rev = rep ? rep.dailyRevenue() : { bills: 0, revenue: 0 };
    var ts = rep ? rep.tableStats() : { turnover: 0, avgPerTable: 0 };
    return {
      revenueCents: rev.revenue,
      orders: rev.bills,
      avgPerTable: ts.avgPerTable,
      inUse: st.busy + st.cleaning, // 在用 = 用餐中 + 待清台（桌面被占、不可接客）
      busy: st.busy,
      free: st.free,
      booked: st.booked,
      turnoverRate: ts.turnover,
      stats: st
    };
  }

  function groups() {
    var list = root.RMTables.list();
    return AREAS.map(function (a) {
      return { name: a.name, title: a.title, tables: list.filter(function (t) { return t.area === a.name; }) };
    });
  }

  function render(el) {
    var T = root.RMTables, Y = root.Y, s = summary();
    var cards = [
      { label: '今日营业额', value: Y(s.revenueCents), hint: s.orders > 0 ? '今日订单 ' + s.orders + ' 单' : '尚无订单' },
      { label: '在用桌数', value: s.inUse, hint: '用餐中 + 待清台 / 共 ' + s.stats.total + ' 桌' },
      { label: '用餐中', value: s.busy, hint: '上座率 ' + Math.round(s.stats.occupancyRate * 100) + '%' },
      { label: '空净桌', value: s.free, hint: '可直接开台' },
      { label: '已预订', value: s.booked, hint: '待客人到店' },
      { label: '翻台率', value: s.turnoverRate.toFixed(2), hint: '桌均 ' + Y(s.avgPerTable) + ' / 当日结账 ' + s.orders + ' 单' }
    ].map(function (c) {
      return '<div class="card"><div class="card-label">' + c.label + '</div><div class="card-value">' + esc(c.value) +
        '</div><div class="card-hint">' + esc(c.hint) + '</div></div>';
    }).join('');

    var legend = T.STATUSES.map(function (st) {
      return '<span class="tag ' + T.STATUS_CLASS[st] + '">' + st + '</span>';
    }).join('');

    var areas = groups().map(function (g) {
      var tiles = g.tables.map(function (t) {
        return '<div class="tile ' + T.STATUS_CLASS[t.status] + '" title="' + esc(t.no + ' ' + t.status) + '">' +
          '<div class="tile-no">' + esc(t.no) + '</div>' +
          '<div class="tile-type">' + esc(t.area) + ' · ' + t.seats + ' 人桌</div>' +
          '<div class="tile-guests">' + (t.guests ? t.guests + ' / ' + t.seats + ' 人' : '— / ' + t.seats + ' 人') + '</div>' +
          '<div class="tile-status">' + esc(t.status) + '</div></div>';
      }).join('');
      return '<section class="area"><h3>' + g.title + ' <span class="muted">' + g.tables.length + ' 桌</span></h3>' +
        '<div class="tiles">' + tiles + '</div></section>';
    }).join('');

    el.onclick = null;
    el.onchange = null;
    el.innerHTML =
      '<div class="page-head"><h2>经营看板</h2><div class="chips">' + legend + '</div></div>' +
      '<div class="cards">' + cards + '</div>' + areas;
  }

  root.RMDashboard = { render: render, summary: summary, groups: groups };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RMDashboard;
})(typeof window !== 'undefined' ? window : globalThis);
