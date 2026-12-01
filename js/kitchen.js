/* 云栖饭店 · 后厨出菜（KDS）：RMKitchen（数据 API + 后厨看板页）。
   依赖 RMStore、RMTables、RMMenu、RMOrder、Y()。
   出菜状态：每道已点菜 item.status ∈ '待做' | '制作中' | '已上菜'。
   只有「已下单」订单的菜进后厨队列；草稿单的菜不显示、不可操作。
   时间口径：waitedMin = 当前时间 − submittedAt（同营业日分钟差，最小 0）。
   now 可注入（便于测试）：Date / 'HH:MM' / 'YYYY-MM-DD HH:MM' / 当日分钟数，缺省用真实时钟。 */
(function (root) {
  'use strict';

  var PENDING = '待做';
  var COOKING = '制作中';
  var SERVED = '已上菜';
  var STATUSES = [PENDING, COOKING, SERVED];
  var DEFAULT_TIMEOUT_MIN = 15;

  function S() { return root.RMStore; }
  function T() { return root.RMTables; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function nowStamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return S().state.settings.bizDate + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 'YYYY-MM-DD HH:MM' → 当日分钟数；非法返回 null */
  function stampToMinutes(stamp) {
    var m = /^\d{4}-\d{2}-\d{2} (\d{2}):(\d{2})$/.exec(String(stamp || ''));
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
  }

  /* now 可注入口径：Date / 'HH:MM' / 'YYYY-MM-DD HH:MM' / 当日分钟数；缺省真实时钟 */
  function nowToMinutes(now) {
    if (now === undefined || now === null) {
      var d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    }
    if (now instanceof Date) return now.getHours() * 60 + now.getMinutes();
    if (typeof now === 'number' && isFinite(now)) return now;
    if (typeof now === 'string') {
      var m = /^(\d{1,2}):(\d{2})$/.exec(now.trim());
      if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
      return stampToMinutes(now);
    }
    return null;
  }

  function waitedMin(submittedAt, now) {
    var sub = stampToMinutes(submittedAt);
    var cur = nowToMinutes(now);
    if (sub === null || cur === null) return 0;
    return Math.max(0, cur - sub);
  }

  /* 在已下单订单里找某道菜；找不到或订单不存在返回 null */
  function findItem(orderId, dishId) {
    var orders = S().state.orders;
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      if (o.id !== orderId) continue;
      if (o.status !== '已下单') return { order: o, item: null, draft: o.status !== '已下单' };
      for (var j = 0; j < o.items.length; j++) {
        if (o.items[j].dishId === dishId) return { order: o, item: o.items[j], draft: false };
      }
      return { order: o, item: null, draft: false };
    }
    return null;
  }

  var K = {
    STATUSES: STATUSES,
    PENDING: PENDING,
    COOKING: COOKING,
    SERVED: SERVED,
    DEFAULT_TIMEOUT_MIN: DEFAULT_TIMEOUT_MIN,

    /* queue(now?)：已下单订单里未上菜的菜，按 submittedAt 升序（同刻按订单 id、菜 id） */
    queue: function (now) {
      var rows = [];
      S().state.orders.forEach(function (o) {
        if (o.status !== '已下单') return;
        o.items.forEach(function (it) {
          if (it.status === SERVED) return;
          rows.push({
            orderId: o.id, tableNo: o.tableNo, dishId: it.dishId,
            name: it.name, qty: it.qty, note: it.note, status: it.status,
            submittedAt: o.submittedAt, waitedMin: waitedMin(o.submittedAt, now)
          });
        });
      });
      rows.sort(function (a, b) {
        if (a.submittedAt !== b.submittedAt) return a.submittedAt < b.submittedAt ? -1 : 1;
        if (a.orderId !== b.orderId) return a.orderId < b.orderId ? -1 : 1;
        return a.dishId < b.dishId ? -1 : a.dishId > b.dishId ? 1 : 0;
      });
      return rows;
    },

    /* startCooking：待做 → 制作中 */
    startCooking: function (orderId, dishId) {
      var hit = findItem(orderId, dishId);
      if (!hit) return { ok: false, reason: '订单 ' + orderId + ' 不存在' };
      if (hit.draft) return { ok: false, reason: '草稿单的菜不能操作，请先下单' };
      if (!hit.item) return { ok: false, reason: '订单 ' + orderId + ' 里没有 ' + dishId + ' 这道菜' };
      var it = hit.item;
      if (it.status === SERVED) return { ok: false, reason: '「' + it.name + '」已上菜，不能再开始制作' };
      if (it.status === COOKING) return { ok: false, reason: '「' + it.name + '」已在制作中' };
      it.status = COOKING;
      S().save();
      return { ok: true, item: it, orderId: orderId };
    },

    /* serve：制作中 → 已上菜 */
    serve: function (orderId, dishId) {
      var hit = findItem(orderId, dishId);
      if (!hit) return { ok: false, reason: '订单 ' + orderId + ' 不存在' };
      if (hit.draft) return { ok: false, reason: '草稿单的菜不能操作，请先下单' };
      if (!hit.item) return { ok: false, reason: '订单 ' + orderId + ' 里没有 ' + dishId + ' 这道菜' };
      var it = hit.item;
      if (it.status === SERVED) return { ok: false, reason: '「' + it.name + '」已上菜，不能重复上菜' };
      if (it.status === PENDING) return { ok: false, reason: '「' + it.name + '」还没开始制作，请先「开始制作」' };
      it.status = SERVED;
      S().save();
      return { ok: true, item: it, orderId: orderId };
    },

    /* 催菜：待做/制作中可催，urgeCount+1 并记录 lastUrgeAt；已上菜不可催 */
    urge: function (orderId, dishId) {
      var hit = findItem(orderId, dishId);
      if (!hit) return { ok: false, reason: '订单 ' + orderId + ' 不存在' };
      if (hit.draft) return { ok: false, reason: '草稿单的菜不能催菜，请先下单' };
      if (!hit.item) return { ok: false, reason: '订单 ' + orderId + ' 里没有 ' + dishId + ' 这道菜' };
      var it = hit.item;
      if (it.status === SERVED) return { ok: false, reason: '「' + it.name + '」已上菜，不用催了' };
      it.urgeCount = (it.urgeCount || 0) + 1;
      it.lastUrgeAt = nowStamp();
      S().save();
      return { ok: true, urgeCount: it.urgeCount, item: it };
    },

    /* orderProgress(orderId)：按菜品行计（一道菜一行，与 queue 口径一致） */
    orderProgress: function (orderId) {
      var r = { total: 0, served: 0, cooking: 0, pending: 0, done: false };
      S().state.orders.forEach(function (o) {
        if (o.id !== orderId) return;
        o.items.forEach(function (it) {
          r.total++;
          if (it.status === SERVED) r.served++;
          else if (it.status === COOKING) r.cooking++;
          else if (it.status === PENDING) r.pending++;
        });
      });
      r.done = r.total > 0 && r.served === r.total;
      return r;
    },

    /* timeoutList(minutes?, now?)：已等 ≥ minutes 且未上菜的菜 */
    timeoutList: function (minutes, now) {
      var min = typeof minutes === 'number' && isFinite(minutes) ? minutes : DEFAULT_TIMEOUT_MIN;
      return K.queue(now).filter(function (row) { return row.waitedMin >= min; });
    },

    staff: function () {
      return (S().state.kitchenStaff || []).slice();
    }
  };

  /* ---------- 后厨看板页 ---------- */
  var ui = { error: '', notice: '' };

  var STATUS_CLASS = { '待做': 'st-cleaning', '制作中': 'st-busy', '已上菜': 'st-free' };
  var LATE_STYLE = ' style="color:#b3261e;font-weight:600"';

  K.renderKitchen = function (el, now) {
    var Y = root.Y;
    var staff = K.staff().map(function (p) {
      return '<span class="chip">' + esc(p.name) + ' · ' + esc(p.station) + '</span>';
    }).join('');

    var rows = K.queue(now);
    // 按桌分组（同一桌按下单时间排好序的行天然相邻）
    var groups = [];
    rows.forEach(function (row) {
      var last = groups[groups.length - 1];
      if (!last || last.tableNo !== row.tableNo) {
        last = { tableNo: row.tableNo, rows: [] };
        groups.push(last);
      }
      last.rows.push(row);
    });

    var groupHtml = groups.map(function (g) {
      var first = g.rows[0];
      var prog = K.orderProgress(first.orderId);
      var trs = g.rows.map(function (row) {
        var late = row.waitedMin >= DEFAULT_TIMEOUT_MIN;
        var btns = '';
        if (row.status === PENDING) {
          btns = '<button type="button" class="btn btn-primary" data-act="start" data-oid="' + esc(row.orderId) +
            '" data-id="' + esc(row.dishId) + '">开始制作</button>';
        } else if (row.status === COOKING) {
          btns = '<button type="button" class="btn btn-primary" data-act="serve" data-oid="' + esc(row.orderId) +
            '" data-id="' + esc(row.dishId) + '">上菜</button>';
        }
        btns += '<button type="button" class="btn" data-act="urge" data-oid="' + esc(row.orderId) +
          '" data-id="' + esc(row.dishId) + '">催菜</button>';
        return '<tr' + (late ? LATE_STYLE : '') + '>' +
          '<td class="mono">' + esc(row.dishId) + '</td>' +
          '<td>' + esc(row.name) + ' × ' + row.qty + '</td>' +
          '<td>' + (row.note ? esc(row.note) : '—') + '</td>' +
          '<td class="num"' + (late ? LATE_STYLE : '') + '>已等 ' + row.waitedMin + ' 分钟</td>' +
          '<td><span class="tag ' + STATUS_CLASS[row.status] + '">' + esc(row.status) + '</span></td>' +
          '<td class="actions">' + btns + '</td>' +
          '</tr>';
      }).join('');
      var tb = T().getByNo(g.tableNo);
      return '<div class="area"><h3>' + esc(g.tableNo) + (tb ? '（' + esc(tb.area) + '）' : '') +
        '<span class="muted"> · ' + esc(first.orderId) + ' · ' + esc(first.submittedAt.slice(11)) + ' 下单 · 已上 ' +
        prog.served + '/' + prog.total + '</span></h3>' +
        '<table class="grid"><thead><tr><th>编号</th><th>菜品</th><th>备注</th><th class="num">等待</th><th>状态</th><th>操作</th></tr></thead>' +
        '<tbody>' + trs + '</tbody></table></div>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>后厨出菜</h2><div class="chips">' + staff + '</div></div>' +
      '<div class="toolbar">' +
      '<span class="muted">待处理 ' + rows.length + ' 项</span>' +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      (groupHtml || '<div class="placeholder">后厨暂无待制作的菜品。</div>');

    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var oid = b.getAttribute('data-oid');
      var id = b.getAttribute('data-id');
      var res = null;
      ui.error = '';
      ui.notice = '';
      if (act === 'start') res = K.startCooking(oid, id);
      else if (act === 'serve') res = K.serve(oid, id);
      else if (act === 'urge') res = K.urge(oid, id);
      if (res && !res.ok) ui.error = res.reason;
      else if (res && act === 'serve') ui.notice = res.item.name + ' 已上菜（' + oid + '）';
      else if (res && act === 'start') ui.notice = res.item.name + ' 开始制作';
      else if (res && act === 'urge') ui.notice = res.item.name + ' 第 ' + res.urgeCount + ' 次催菜';
      K.renderKitchen(el, now);
    };
  };

  root.RMKitchen = K;
  if (typeof module !== 'undefined' && module.exports) module.exports = K;
})(typeof window !== 'undefined' ? window : globalThis);
