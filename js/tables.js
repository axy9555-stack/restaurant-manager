/* 云栖饭店 · 餐桌档案：RMTables（数据 API + 餐桌档案页）。依赖 RMStore。 */
(function (root) {
  'use strict';

  var STATUSES = ['空闲', '用餐中', '待清台', '已预订', '停用'];
  // 合法流转：空闲→已预订→用餐中→待清台→空闲；空闲/待清台→停用→空闲。
  // 空闲→用餐中 为散客直接开台（openTable 口径：空闲/已预订→用餐中）。
  var FLOW = {
    '空闲': ['已预订', '用餐中', '停用'],
    '已预订': ['用餐中'],
    '用餐中': ['待清台'],
    '待清台': ['空闲', '停用'],
    '停用': ['空闲']
  };
  var STATUS_CLASS = { '空闲': 'st-free', '用餐中': 'st-busy', '待清台': 'st-cleaning', '已预订': 'st-booked', '停用': 'st-stopped' };

  function S() { return root.RMStore; }
  function all() { return S().state.tables; }

  function canTransition(from, to) {
    return !!FLOW[from] && FLOW[from].indexOf(to) !== -1;
  }

  function nowStamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return S().state.settings.bizDate + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var T = {
    STATUSES: STATUSES,
    FLOW: FLOW,
    STATUS_CLASS: STATUS_CLASS,
    canTransition: canTransition,

    list: function () { return all().slice(); },

    getByNo: function (no) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].no === no) return arr[i];
      return null;
    },

    typeOf: function (t) {
      var types = S().state.tableTypes;
      for (var i = 0; i < types.length; i++) if (types[i].id === t.typeId) return types[i];
      return null;
    },

    setStatus: function (no, to) {
      var t = T.getByNo(no);
      if (!t) return { ok: false, reason: '桌号 ' + no + ' 不存在' };
      if (STATUSES.indexOf(to) === -1) return { ok: false, reason: '未知桌态：' + to };
      if (t.status === to) return { ok: false, reason: no + ' 已是「' + to + '」状态' };
      if (!canTransition(t.status, to)) {
        return { ok: false, reason: no + ' 当前「' + t.status + '」，不能直接改为「' + to + '」' };
      }
      var from = t.status;
      t.status = to;
      if (to === '空闲' || to === '停用' || to === '已预订') { t.guests = 0; t.openedAt = ''; }
      if (to === '用餐中' && !t.openedAt) t.openedAt = nowStamp();
      S().save();
      return { ok: true, table: t, from: from, to: to };
    },

    /* 开台：空闲/已预订→用餐中，人数 1..座位数 */
    openTable: function (no, opts) {
      var t = T.getByNo(no);
      if (!t) return { ok: false, reason: '桌号 ' + no + ' 不存在' };
      if (t.status !== '空闲' && t.status !== '已预订') {
        return { ok: false, reason: no + ' 当前「' + t.status + '」，只有空闲或已预订的桌可以开台' };
      }
      var raw = opts ? opts.guests : undefined;
      var guests = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? parseInt(raw, 10) : raw;
      if (typeof guests !== 'number' || !isFinite(guests) || Math.floor(guests) !== guests || guests < 1) {
        return { ok: false, reason: '请填写就餐人数（正整数）' };
      }
      if (guests > t.seats) {
        return { ok: false, reason: no + ' 是 ' + t.seats + ' 人桌，就餐人数不能超过 ' + t.seats + ' 人' };
      }
      var from = t.status;
      t.status = '用餐中';
      t.guests = guests;
      t.openedAt = nowStamp();
      S().save();
      return { ok: true, table: t, from: from, to: '用餐中' };
    },

    /* 清台：待清台→空闲 */
    clearTable: function (no) {
      var t = T.getByNo(no);
      if (!t) return { ok: false, reason: '桌号 ' + no + ' 不存在' };
      if (t.status !== '待清台') {
        return { ok: false, reason: no + ' 当前「' + t.status + '」，只有待清台的桌可以清台' };
      }
      return T.setStatus(no, '空闲');
    },

    stats: function () {
      var r = { total: 0, free: 0, busy: 0, cleaning: 0, booked: 0, stopped: 0, occupancyRate: 0 };
      var key = { '空闲': 'free', '用餐中': 'busy', '待清台': 'cleaning', '已预订': 'booked', '停用': 'stopped' };
      all().forEach(function (t) {
        r.total++;
        if (key[t.status]) r[key[t.status]]++;
      });
      var available = r.total - r.stopped;
      r.occupancyRate = available > 0 ? r.busy / available : 0;
      return r;
    }
  };

  /* ---------- 餐桌档案页 ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var ui = { area: '全部', status: '全部', opening: '', error: {}, notice: '' };

  function actionsHtml(t) {
    var no = esc(t.no), h = '';
    var btn = function (act, label, cls) {
      return '<button type="button" class="btn ' + (cls || '') + '" data-act="' + act + '" data-no="' + no + '">' + label + '</button>';
    };
    if (ui.opening === t.no) {
      return '<span class="inline-form"><label>人数 <input type="number" min="1" max="' + t.seats + '" value="' +
        Math.min(2, t.seats) + '" data-guests="' + no + '"></label>' +
        btn('open-ok', '确认开台', 'btn-primary') + btn('open-cancel', '取消') + '</span>';
    }
    if (t.status === '空闲') h = btn('open', '开台', 'btn-primary') + btn('book', '预订') + btn('stop', '停用');
    else if (t.status === '已预订') h = btn('open', '到店开台', 'btn-primary');
    else if (t.status === '用餐中') h = btn('finish', '离席待清');
    else if (t.status === '待清台') h = btn('clear', '清台', 'btn-primary') + btn('stop', '停用');
    else if (t.status === '停用') h = btn('enable', '启用');
    return h;
  }

  T.render = function (el) {
    var Y = root.Y;
    var rows = T.list().filter(function (t) {
      return (ui.area === '全部' || t.area === ui.area) && (ui.status === '全部' || t.status === ui.status);
    });
    var opt = function (list, cur) {
      return list.map(function (v) {
        return '<option' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>';
      }).join('');
    };
    var types = S().state.tableTypes.map(function (tp) {
      var seats = tp.seatsMin === tp.seatsMax ? tp.seatsMin + ' 人桌' : tp.seatsMin + '–' + tp.seatsMax + ' 人桌';
      return '<span class="chip">' + esc(tp.name) + ' · ' + seats + ' · ' + esc(tp.feeName) + ' ' + Y(tp.feeCents) + '</span>';
    }).join('');

    var body = rows.map(function (t) {
      var tp = T.typeOf(t);
      var err = ui.error[t.no];
      return '<tr>' +
        '<td class="mono">' + esc(t.no) + '</td>' +
        '<td>' + esc(t.area) + '</td>' +
        '<td>' + t.seats + ' 人桌</td>' +
        '<td class="num">' + (tp ? Y(tp.feeCents) : '—') + '</td>' +
        '<td><span class="tag ' + STATUS_CLASS[t.status] + '">' + esc(t.status) + '</span></td>' +
        '<td class="num">' + (t.guests ? t.guests + ' 人' : '—') + '</td>' +
        '<td>' + (t.openedAt ? esc(t.openedAt.slice(11)) : '—') + '</td>' +
        '<td class="actions">' + actionsHtml(t) + (err ? '<div class="inline-error" role="alert">' + esc(err) + '</div>' : '') + '</td>' +
        '</tr>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>餐桌档案</h2><div class="chips">' + types + '</div></div>' +
      '<div class="toolbar">' +
      '<label>区域 <select data-filter="area">' + opt(['全部', '大厅', '包间'], ui.area) + '</select></label>' +
      '<label>桌态 <select data-filter="status">' + opt(['全部'].concat(STATUSES), ui.status) + '</select></label>' +
      '<span class="muted">共 ' + rows.length + ' 桌</span>' +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      '</div>' +
      '<table class="grid"><thead><tr><th>桌号</th><th>区域</th><th>桌型</th><th class="num">包间/服务费</th><th>桌态</th>' +
      '<th class="num">人数</th><th>开台时间</th><th>操作</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="8" class="empty">没有符合条件的餐桌</td></tr>') + '</tbody></table>';

    el.onchange = function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-filter');
      if (!f) return;
      ui[f] = e.target.value;
      T.render(el);
    };
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var no = b.getAttribute('data-no'), act = b.getAttribute('data-act'), res = null;
      ui.error = {};
      ui.notice = '';
      if (act === 'open') { ui.opening = no; T.render(el); return; }
      if (act === 'open-cancel') { ui.opening = ''; T.render(el); return; }
      if (act === 'open-ok') {
        var input = el.querySelector('input[data-guests="' + no + '"]');
        res = T.openTable(no, { guests: input ? input.value : '' });
        if (res.ok) ui.opening = '';
      } else if (act === 'book') res = T.setStatus(no, '已预订');
      else if (act === 'finish') res = T.setStatus(no, '待清台');
      else if (act === 'clear') res = T.clearTable(no);
      else if (act === 'stop') res = T.setStatus(no, '停用');
      else if (act === 'enable') res = T.setStatus(no, '空闲');
      if (res && !res.ok) ui.error[no] = res.reason;
      else if (res) ui.notice = no + ' 已改为「' + res.to + '」';
      T.render(el);
    };
  };

  root.RMTables = T;
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
})(typeof window !== 'undefined' ? window : globalThis);
