/* 云栖饭店 · 经营报表：RMReports（只读 API + 报表页）。
   依赖 RMStore、RMTables、RMOrder、RMBilling、RMMenu、Y()。
   本模块只读：所有 API 与页面渲染都不写 state（不调用 save、不改任何字段）。
   口径：当日 = settings.bizDate；revenue = 当日已结账单总额 + 挂账已结总额（未结不计）；
   翻台率 = 当日已结账单数 / 总桌数；桌均消费 = revenue / 当日已结账单数（单数 0 时为 0）。 */
(function (root) {
  'use strict';

  function S() { return root.RMStore; }
  function T() { return root.RMTables; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function today() { return S().state.settings.bizDate; }

  var METHODS = ['现金', '微信', '支付宝', '刷卡', '储值'];

  var R = {
    METHODS: METHODS,

    /* dailyRevenue()：{ bills, revenue, byMethod } */
    dailyRevenue: function () {
      var biz = today();
      var r = { bills: 0, revenue: 0, byMethod: { '现金': 0, '微信': 0, '支付宝': 0, '刷卡': 0, '储值': 0 } };
      S().state.bills.forEach(function (b) {
        if (b.status === '已结账' && typeof b.time === 'string' && b.time.indexOf(biz) === 0) {
          r.bills++;
          r.revenue += b.total || 0;
          if (R.METHODS.indexOf(b.method) !== -1) r.byMethod[b.method] += b.total || 0;
        }
      });
      // 挂账已结（未结不计），按结清方式计入
      S().state.receivables.forEach(function (rec) {
        if (rec.status === '已结') {
          r.revenue += rec.total || 0;
          var m = R.METHODS.indexOf(rec.method) !== -1 ? rec.method : '现金';
          r.byMethod[m] += rec.total || 0;
        }
      });
      return r;
    },

    /* dishRanking()：已下单 + 已结账订单的菜品销量，qty 降序（同量按菜 id 升序） */
    dishRanking: function () {
      var map = {};
      S().state.orders.forEach(function (o) {
        if (o.status !== '已下单' && o.status !== '已结账') return;
        o.items.forEach(function (it) {
          var k = it.dishId;
          if (!map[k]) map[k] = { dishId: it.dishId, name: it.name, qty: 0, revenue: 0 };
          map[k].qty += it.qty;
          map[k].revenue += (it.price || 0) * (it.qty || 0);
        });
      });
      return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
        if (a.qty !== b.qty) return b.qty - a.qty;
        return a.dishId < b.dishId ? -1 : a.dishId > b.dishId ? 1 : 0;
      });
    },

    /* tableStats()：{ total, busy, occupancyRate, turnover, avgPerTable } */
    tableStats: function () {
      var st = T().stats();
      var rev = R.dailyRevenue();
      var total = st.total;
      var turnover = total > 0 ? rev.bills / total : 0;
      var avg = rev.bills > 0 ? rev.revenue / rev.bills : 0;
      return {
        total: total,
        busy: st.busy,
        occupancyRate: total > 0 ? st.busy / total : 0,
        turnover: turnover,
        avgPerTable: avg
      };
    },

    /* renderReports(el)：只读渲染 */
    renderReports: function (el) {
      var Y = root.Y;
      var rev = R.dailyRevenue();
      var rank = R.dishRanking();
      var ts = R.tableStats();

      var methodHtml = R.METHODS.map(function (m) {
        return '<span class="chip">' + m + ' · ' + Y(rev.byMethod[m]) + '</span>';
      }).join(' ');

      var cards = [
        { label: '当日营收', value: Y(rev.revenue), hint: '已结账单 ' + rev.bills + ' 单' },
        { label: '上座率', value: Math.round(ts.occupancyRate * 100) + '%', hint: '用餐中 ' + ts.busy + ' / ' + ts.total + ' 桌' },
        { label: '翻台率', value: ts.turnover.toFixed(2), hint: '当日结账 ' + rev.bills + ' 单 / ' + ts.total + ' 桌' },
        { label: '桌均消费', value: Y(ts.avgPerTable), hint: '营收 / 当日结账单数' }
      ].map(function (c) {
        return '<div class="card"><div class="card-label">' + c.label + '</div>' +
          '<div class="card-value">' + esc(c.value) + '</div>' +
          '<div class="card-hint">' + esc(c.hint) + '</div></div>';
      }).join('');

      var rankRows = rank.length ? rank.map(function (d, i) {
        return '<tr><td class="num">' + (i + 1) + '</td><td class="mono">' + esc(d.dishId) + '</td>' +
          '<td>' + esc(d.name) + '</td><td class="num">' + d.qty + '</td>' +
          '<td class="num">' + Y(d.revenue) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="empty">当日暂无已点菜品</td></tr>';

      el.innerHTML =
        '<div class="page-head"><h2>经营报表</h2><span class="muted">营业日 ' + esc(today()) + '（只读，不改任何数据）</span></div>' +
        '<div class="cards">' + cards + '</div>' +
        '<div class="area"><h3>支付方式构成</h3><div class="chips">' + methodHtml + '</div></div>' +
        '<table class="grid"><thead><tr><th class="num">名次</th><th>编号</th><th>菜品</th><th class="num">销量</th>' +
        '<th class="num">营收</th></tr></thead><tbody>' + rankRows + '</tbody></table>';
    }
  };

  root.RMReports = R;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
