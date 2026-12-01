/* 云栖饭店 · 点餐下单：RMOrder（数据 API + 点餐页）。依赖 RMStore、RMTables、RMMenu、Y()。
   订单模型（存于 state.orders）：
   { id: 'O<营业日>-NNN', tableNo, status: '未下单'|'已下单',
     createdAt, submittedAt, items: [{ dishId, name, price(分快照), qty, note }] }
   口径：每张「用餐中」的桌最多一张「未下单」草稿单；下单后转入已下单保留（收银 chunk 结算），
   同桌再加菜会开新草稿。菜名/价格在加入时快照，之后改菜价不影响已点订单。 */
(function (root) {
  'use strict';

  var STATUS_DRAFT = '未下单';
  var STATUS_SUBMITTED = '已下单';
  var STATUS_SETTLED = '已结账';
  var STATUSES = [STATUS_DRAFT, STATUS_SUBMITTED, STATUS_SETTLED];
  // 菜品状态配色（与 menu.js 内部映射一致；menu 未导出，这里自备一份）
  var DISH_STATUS_CLASS = { '上架': 'st-free', '下架': 'st-stopped', '沽清': 'st-cleaning' };
  var MAX_QTY = 99;
  var MAX_NOTE = 30;

  function S() { return root.RMStore; }
  function T() { return root.RMTables; }
  function M() { return root.RMMenu; }

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function all() { return S().state.orders; }

  function nowStamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return S().state.settings.bizDate + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  // 数量校验：正整数 1–99，通过返回数字，否则 null
  function validQty(v) {
    var n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? parseInt(v, 10) : v;
    if (typeof n !== 'number' || !isFinite(n) || Math.floor(n) !== n || n < 1 || n > MAX_QTY) return null;
    return n;
  }

  // 备注校验：字符串 ≤ 30 字，通过返回整理后的值，否则 null
  function validNote(v) {
    var s = v === undefined || v === null ? '' : String(v);
    return s.length <= MAX_NOTE ? s : null;
  }

  function nextOrderId() {
    var prefix = 'O' + S().state.settings.bizDate.replace(/-/g, '') + '-';
    var max = 0;
    all().forEach(function (o) {
      if (o && typeof o.id === 'string' && o.id.indexOf(prefix) === 0) {
        var n = parseInt(o.id.slice(prefix.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return prefix + pad3(max + 1);
  }

  function total(order) {
    var sum = 0;
    (order && order.items || []).forEach(function (it) {
      sum += (it.price || 0) * (it.qty || 0);
    });
    return sum;
  }

  var O = {
    STATUS_DRAFT: STATUS_DRAFT,
    STATUS_SUBMITTED: STATUS_SUBMITTED,
    STATUS_SETTLED: STATUS_SETTLED,
    STATUSES: STATUSES,
    DISH_STATUS_CLASS: DISH_STATUS_CLASS,
    MAX_QTY: MAX_QTY,
    MAX_NOTE: MAX_NOTE,

    /* list(tableNo?)：全部订单（默认按 id 升序），可按桌号过滤；返回副本 */
    list: function (tableNo) {
      return all().filter(function (o) {
        return !tableNo || o.tableNo === tableNo;
      }).slice();
    },

    getByOid: function (oid) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].id === oid) return arr[i];
      return null;
    },

    /* current(tableNo)：该桌当前的未下单草稿，没有则返回 null（不自动建单） */
    current: function (tableNo) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].tableNo === tableNo && arr[i].status === STATUS_DRAFT) return arr[i];
      }
      return null;
    },

    /* submitted(tableNo)：该桌已下单的订单（历史，供收银 chunk 使用） */
    submitted: function (tableNo) {
      return all().filter(function (o) {
        return o.tableNo === tableNo && o.status === STATUS_SUBMITTED;
      }).slice();
    },

    /* busyTables()：可点单的桌 = 种子/当前「用餐中」的桌 */
    busyTables: function () {
      return T().list().filter(function (t) { return t.status === '用餐中'; });
    },

    /* addItem(tableNo, dishId, opts)：向该桌草稿加菜，草稿不存在则自动开单。
       校验：桌须用餐中、菜须存在且上架、数量 1–99、备注 ≤30 字。同菜合并数量。 */
    addItem: function (tableNo, dishId, opts) {
      var t = T().getByNo(tableNo);
      if (!t) return { ok: false, reason: '桌号 ' + tableNo + ' 不存在' };
      if (t.status !== '用餐中') return { ok: false, reason: tableNo + ' 当前「' + t.status + '」，只有用餐中的桌可以点单' };
      var d = M().getById(dishId);
      if (!d) return { ok: false, reason: '菜品 ' + dishId + ' 不存在' };
      if (d.status !== '上架') return { ok: false, reason: '「' + d.name + '」当前为「' + d.status + '」，不能点单' };
      var qty = opts && opts.qty !== undefined ? validQty(opts.qty) : 1;
      if (qty === null) return { ok: false, reason: '数量必须是 1–' + MAX_QTY + ' 的整数' };
      var note = validNote(opts ? opts.note : '');
      if (note === null) return { ok: false, reason: '备注最多 ' + MAX_NOTE + ' 字' };

      var order = O.current(tableNo);
      var existing = null;
      if (order) order.items.forEach(function (it) { if (it.dishId === dishId) existing = it; });
      if (existing && existing.qty + qty > MAX_QTY) {
        return { ok: false, reason: '同一道菜合计数量不能超过 ' + MAX_QTY };
      }
      if (!order) {
        order = { id: nextOrderId(), tableNo: tableNo, status: STATUS_DRAFT, createdAt: nowStamp(), submittedAt: '', items: [] };
        all().push(order);
      }
      if (existing) {
        existing.qty += qty;
        existing.note = note;
      } else {
        order.items.push({ dishId: d.id, name: d.name, price: d.price, qty: qty, note: note, status: '待做' });
      }
      S().save();
      return { ok: true, order: order, item: existing || order.items[order.items.length - 1] };
    },

    /* changeQty(tableNo, dishId, qty)：改草稿里某道菜的数量 */
    changeQty: function (tableNo, dishId, qty) {
      var order = O.current(tableNo);
      if (!order) return { ok: false, reason: tableNo + ' 没有未下单的草稿' };
      var item = null;
      order.items.forEach(function (it) { if (it.dishId === dishId) item = it; });
      if (!item) return { ok: false, reason: '草稿里没有 ' + dishId + ' 这道菜' };
      var n = validQty(qty);
      if (n === null) return { ok: false, reason: '数量必须是 1–' + MAX_QTY + ' 的整数' };
      item.qty = n;
      S().save();
      return { ok: true, order: order, item: item };
    },

    /* setNote(tableNo, dishId, note)：改草稿里某道菜的备注（可为空） */
    setNote: function (tableNo, dishId, note) {
      var order = O.current(tableNo);
      if (!order) return { ok: false, reason: tableNo + ' 没有未下单的草稿' };
      var item = null;
      order.items.forEach(function (it) { if (it.dishId === dishId) item = it; });
      if (!item) return { ok: false, reason: '草稿里没有 ' + dishId + ' 这道菜' };
      var v = validNote(note);
      if (v === null) return { ok: false, reason: '备注最多 ' + MAX_NOTE + ' 字' };
      item.note = v;
      S().save();
      return { ok: true, order: order, item: item };
    },

    /* removeItem(tableNo, dishId)：从草稿移除一道菜 */
    removeItem: function (tableNo, dishId) {
      var order = O.current(tableNo);
      if (!order) return { ok: false, reason: tableNo + ' 没有未下单的草稿' };
      var idx = -1;
      order.items.forEach(function (it, i) { if (it.dishId === dishId) idx = i; });
      if (idx === -1) return { ok: false, reason: '草稿里没有 ' + dishId + ' 这道菜' };
      order.items.splice(idx, 1);
      S().save();
      return { ok: true, order: order, removed: dishId };
    },

    /* submit(tableNo)：草稿送后厨。至少 1 道菜；桌仍须用餐中。下单后同桌可开新草稿。 */
    submit: function (tableNo) {
      var t = T().getByNo(tableNo);
      if (!t) return { ok: false, reason: '桌号 ' + tableNo + ' 不存在' };
      if (t.status !== '用餐中') return { ok: false, reason: tableNo + ' 当前「' + t.status + '」，不能下单' };
      var order = O.current(tableNo);
      if (!order) return { ok: false, reason: tableNo + ' 没有未下单的草稿' };
      if (order.items.length === 0) return { ok: false, reason: '还没有点任何菜品，不能下单' };
      /* chunk 7：下单前按菜谱扣库存，任一原料不足则整单拒绝，订单保持草稿 */
      if (root.RMStock) {
        var consumed = root.RMStock.consumeForOrder(order.id);
        if (!consumed.ok) return { ok: false, reason: consumed.reason };
      }
      order.status = STATUS_SUBMITTED;
      order.submittedAt = nowStamp();
      S().save();
      return { ok: true, order: order };
    },

    /* cancelDraft(tableNo)：整单作废（只删未下单草稿，已下单的不可撤） */
    total: total,

    cancelDraft: function (tableNo) {
      var order = O.current(tableNo);
      if (!order) return { ok: false, reason: tableNo + ' 没有未下单的草稿' };
      var arr = all();
      arr.splice(arr.indexOf(order), 1);
      S().save();
      return { ok: true, cancelled: order.id };
    }
  };

  /* ---------- 点餐下单页 ---------- */
  var ui = { table: '', category: '全部', keyword: '', error: '', notice: '' };

  function opt(list, cur) {
    return list.map(function (v) {
      return '<option' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>';
    }).join('');
  }

  function itemsSummary(order) {
    return order.items.map(function (it) {
      return esc(it.name) + '×' + it.qty + (it.note ? '（' + esc(it.note) + '）' : '');
    }).join('、');
  }

  O.render = function (el) {
    var Y = root.Y, Tm = T(), Mm = M();
    var busy = O.busyTables();

    if (busy.length === 0) {
      el.innerHTML = '<div class="page-head"><h2>点餐下单</h2></div>' +
        '<div class="placeholder">当前没有用餐中的餐桌，先到「餐桌档案」开台，再回来点单。</div>';
      el.onclick = el.onchange = el.onkeydown = null;
      return;
    }
    if (!busy.some(function (t) { return t.no === ui.table; })) ui.table = busy[0].no;

    var table = Tm.getByNo(ui.table);
    var draft = O.current(ui.table);
    var subs = O.submitted(ui.table);
    var dishes = Mm.list(ui.category === '全部' ? {} : { category: ui.category });
    if (ui.keyword) dishes = dishes.filter(function (d) { return d.name.indexOf(ui.keyword) !== -1; });

    var dishRows = dishes.map(function (d) {
      var avail = Mm.isAvailable(d.id);
      return '<tr>' +
        '<td class="mono">' + esc(d.id) + '</td>' +
        '<td>' + esc(d.name) + '</td>' +
        '<td>' + esc(d.category) + '</td>' +
        '<td class="num">' + Y(d.price) + '</td>' +
        '<td>' + esc(d.spec) + '</td>' +
        '<td><span class="tag ' + DISH_STATUS_CLASS[d.status] + '">' + esc(d.status) + '</span></td>' +
        '<td class="actions"><button type="button" class="btn btn-primary" data-act="add" data-id="' + esc(d.id) + '"' +
        (avail ? '' : ' disabled title="当前「' + esc(d.status) + '」，不能点单"') + '>加入</button></td>' +
        '</tr>';
    }).join('');

    var draftHtml;
    if (!draft) {
      draftHtml = '<div class="muted">尚未点单，从上方菜单加菜。</div>';
    } else {
      var rows = draft.items.map(function (it) {
        return '<tr>' +
          '<td>' + esc(it.name) + '</td>' +
          '<td class="num">' + Y(it.price) + '</td>' +
          '<td class="num">' +
          '<button type="button" class="btn" data-act="dec" data-id="' + esc(it.dishId) + '">-</button>' +
          ' ' + it.qty + ' ' +
          '<button type="button" class="btn" data-act="inc" data-id="' + esc(it.dishId) + '">+</button>' +
          '</td>' +
          '<td class="num">' + Y(it.price * it.qty) + '</td>' +
          '<td><input type="text" data-note="' + esc(it.dishId) + '" value="' + esc(it.note) + '" placeholder="备注"></td>' +
          '<td class="actions"><button type="button" class="btn" data-act="rm" data-id="' + esc(it.dishId) + '">删除</button></td>' +
          '</tr>';
      }).join('');
      draftHtml =
        '<table class="grid"><thead><tr><th>菜名</th><th class="num">单价</th><th class="num">数量</th>' +
        '<th class="num">小计</th><th>备注</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p style="margin:10px 0 0">合计 <b>' + Y(total(draft)) + '</b>（' + draft.items.length + ' 项）</p>' +
        '<div style="margin-top:10px">' +
        '<button type="button" class="btn btn-primary" data-act="submit">下单（送后厨）</button>' +
        '<button type="button" class="btn" data-act="clear">清空草稿</button></div>';
    }

    var subHtml = subs.length ? subs.map(function (o) {
      return '<div class="area" style="margin-bottom:10px"><b class="mono">' + esc(o.id) + '</b> · ' +
        esc(o.submittedAt) + ' · <span class="tag st-busy">已下单</span><br>' +
        '<span class="muted">' + itemsSummary(o) + '</span><br>合计 <b>' + Y(total(o)) + '</b></div>';
    }).join('') : '<div class="muted">该桌暂无已下单的订单。</div>';

    el.innerHTML =
      '<div class="page-head"><h2>点餐下单</h2></div>' +
      '<div class="toolbar">' +
      '<label>桌台 <select data-filter="table">' +
      busy.map(function (t) {
        return '<option value="' + esc(t.no) + '"' + (t.no === ui.table ? ' selected' : '') + '>' +
          esc(t.no + ' · 用餐中 · ' + t.guests + ' 人') + '</option>';
      }).join('') +
      '</select></label>' +
      '<label>分类 <select data-filter="category">' + opt(['全部'].concat(Mm.CATEGORIES), ui.category) + '</select></label>' +
      '<input type="search" data-kw placeholder="按菜名搜索" value="' + esc(ui.keyword) + '">' +
      '<button type="button" class="btn" data-act="search">搜索</button>' +
      '<span class="muted">共 ' + dishes.length + ' 道菜</span>' +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<div class="area"><h3>菜单 · ' + esc(ui.table) + '（' + esc(table.area) + ' · ' + table.seats + ' 人桌 · ' + table.guests + ' 位）</h3>' +
      '<table class="grid"><thead><tr><th>编号</th><th>菜名</th><th>分类</th><th class="num">价格</th><th>规格</th><th>状态</th><th>操作</th></tr></thead>' +
      '<tbody>' + (dishRows || '<tr><td colspan="7" class="empty">没有符合条件的菜品</td></tr>') + '</tbody></table></div>' +
      '<div class="area"><h3>当前草稿 · ' + esc(ui.table) + (draft ? '（' + esc(draft.id) + '）' : '') + '</h3>' + draftHtml + '</div>' +
      '<div class="area"><h3>已下单 · ' + subs.length + ' 单</h3>' + subHtml + '</div>';

    el.onchange = function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-filter');
      if (f) { ui[f] = e.target.value; O.render(el); return; }
      var nd = e.target.getAttribute && e.target.getAttribute('data-note');
      if (nd) {
        var res = O.setNote(ui.table, nd, e.target.value);
        if (!res.ok) { ui.error = res.reason; O.render(el); }
      }
    };
    el.onkeydown = function (e) {
      if (e.key === 'Enter' && e.target.getAttribute && e.target.hasAttribute('data-kw')) {
        ui.keyword = e.target.value;
        O.render(el);
      }
    };
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      ui.error = '';
      ui.notice = '';
      if (act === 'search') {
        var inp = el.querySelector('input[data-kw]');
        ui.keyword = inp ? inp.value : '';
        O.render(el);
        return;
      }
      var res = null;
      if (act === 'add') res = O.addItem(ui.table, id, { qty: 1 });
      else if (act === 'inc') {
        var it = draft && draft.items.filter(function (x) { return x.dishId === id; })[0];
        res = it ? O.changeQty(ui.table, id, it.qty + 1) : { ok: false, reason: '草稿里没有这道菜' };
      } else if (act === 'dec') {
        var it2 = draft && draft.items.filter(function (x) { return x.dishId === id; })[0];
        if (it2 && it2.qty === 1) res = O.removeItem(ui.table, id);
        else res = it2 ? O.changeQty(ui.table, id, it2.qty - 1) : { ok: false, reason: '草稿里没有这道菜' };
      } else if (act === 'rm') res = O.removeItem(ui.table, id);
      else if (act === 'submit') res = O.submit(ui.table);
      else if (act === 'clear') res = O.cancelDraft(ui.table);
      if (res && !res.ok) ui.error = res.reason;
      else if (res && act === 'submit') ui.notice = res.order.id + ' 已下单（送后厨）';
      else if (res && act === 'clear') ui.notice = res.cancelled + ' 草稿已作废';
      O.render(el);
    };
  };

  root.RMOrder = O;
  if (typeof module !== 'undefined' && module.exports) module.exports = O;
})(typeof window !== 'undefined' ? window : globalThis);
