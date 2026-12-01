/* 云栖饭店 · 优惠券：RMPromo（数据 API + 优惠页）。依赖 RMStore、RMMember、Y()。
   优惠券 { id: 'CP001', name, type: '满减'|'折扣', threshold(分,折扣券为 0),
            reduce(分,折扣券为 null), rate(折扣率 1–9,满减券为 null),
            status: '未使用'|'已使用'|'已过期', memberId(空 = 通用券), validUntil 'YYYY-MM-DD' }
   applyCoupon(couponId, subtotal)：满减 subtotal ≥ threshold 才减 reduce；
   折扣 total = round(subtotal × rate / 10)。已使用/已过期/未满门槛均拒。 */
(function (root) {
  'use strict';

  var TYPES = ['满减', '折扣'];
  var STATUSES = ['未使用', '已使用', '已过期'];

  function S() { return root.RMStore; }
  function M() { return root.RMMember; }

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function all() { return S().state.coupons; }

  function validDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null;
  }

  function validMoney(v) {
    var n = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? parseFloat(v) : v;
    return typeof n === 'number' && isFinite(n) ? Math.round(n) : null;
  }

  var P = {
    TYPES: TYPES,
    STATUSES: STATUSES,

    /* list(memberId?)：指定会员时返回通用券 + 该会员的券；不传返回全部 */
    list: function (memberId) {
      if (!memberId) return all().slice();
      return all().filter(function (c) {
        return !c.memberId || c.memberId === memberId;
      }).slice();
    },

    getById: function (id) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    },

    nextId: function () {
      var max = 0;
      all().forEach(function (c) {
        var t = /^CP(\d+)$/.exec(c.id);
        if (t) { var n = parseInt(t[1], 10); if (n > max) max = n; }
      });
      return 'CP' + pad3(max + 1);
    },

    /* create({ name, type, threshold, reduce, rate, memberId, validUntil }) */
    create: function (opts) {
      opts = opts || {};
      var name = typeof opts.name === 'string' ? opts.name.trim() : '';
      if (!name) return { ok: false, reason: '券名必填' };
      if (TYPES.indexOf(opts.type) === -1) return { ok: false, reason: '类型只能是 满减 或 折扣' };
      var memberId = opts.memberId ? opts.memberId : null;
      if (memberId && !M().getById(memberId)) return { ok: false, reason: '会员 ' + memberId + ' 不存在' };
      var validUntil = validDate(opts.validUntil);
      if (!validUntil) return { ok: false, reason: '有效期须为 YYYY-MM-DD 日期' };
      var c;
      if (opts.type === '满减') {
        var threshold = validMoney(opts.threshold);
        var reduce = validMoney(opts.reduce);
        if (threshold === null || threshold <= 0) return { ok: false, reason: '满减门槛必须大于 0' };
        if (reduce === null || reduce <= 0) return { ok: false, reason: '满减金额必须大于 0' };
        if (reduce >= threshold) return { ok: false, reason: '满减金额必须小于门槛' };
        c = { id: P.nextId(), name: name, type: '满减', threshold: threshold, reduce: reduce, rate: null, status: '未使用', memberId: memberId, validUntil: validUntil };
      } else {
        var rate = validMoney(opts.rate);
        if (rate === null || rate < 1 || rate > 9) return { ok: false, reason: '折扣率必须是 1–9 的数字（8 = 8折）' };
        c = { id: P.nextId(), name: name, type: '折扣', threshold: 0, reduce: null, rate: rate, status: '未使用', memberId: memberId, validUntil: validUntil };
      }
      all().push(c);
      S().save();
      return { ok: true, coupon: c };
    },

    /* applyCoupon(couponId, subtotalCents)：返回 { ok, discount, total } */
    applyCoupon: function (couponId, subtotalCents) {
      var c = P.getById(couponId);
      if (!c) return { ok: false, reason: '优惠券 ' + couponId + ' 不存在' };
      if (c.status === '已使用') return { ok: false, reason: '「' + c.name + '」已使用，不能再用' };
      if (c.status === '已过期') return { ok: false, reason: '「' + c.name + '」已过期，不能再用' };
      var sub = subtotalCents;
      if (typeof sub !== 'number' || !isFinite(sub) || sub < 0) return { ok: false, reason: '金额不正确' };
      if (c.type === '满减') {
        if (sub < c.threshold) return { ok: false, reason: '未满门槛：满 ' + root.Y(c.threshold) + ' 才可用「' + c.name + '」' };
        var total = sub - c.reduce;
        return { ok: true, discount: c.reduce, total: total };
      }
      var t = Math.round(sub * c.rate / 10);
      return { ok: true, discount: sub - t, total: t };
    },

    /* markUsed(id)：未使用 → 已使用 */
    markUsed: function (id) {
      var c = P.getById(id);
      if (!c) return { ok: false, reason: '优惠券 ' + id + ' 不存在' };
      if (c.status !== '未使用') return { ok: false, reason: '「' + c.name + '」当前为「' + c.status + '」，不能标记使用' };
      c.status = '已使用';
      S().save();
      return { ok: true, coupon: c };
    }
  };

  /* ---------- 优惠页 ---------- */
  var ui = { error: '', notice: '', addOpen: false };
  var STATUS_CLASS = { '未使用': 'st-free', '已使用': 'st-stopped', '已过期': 'st-cleaning' };

  P.renderPromo = function (el) {
    var Y = root.Y;
    var coupons = P.list();
    var members = M().list();
    var rows = coupons.map(function (c) {
      var rule = c.type === '满减' ? '满 ' + Y(c.threshold) + ' 减 ' + Y(c.reduce) : c.rate + ' 折';
      var owner = c.memberId ? (M().getById(c.memberId) ? esc(c.memberId + ' ' + M().getById(c.memberId).name) : esc(c.memberId)) : '通用';
      return '<tr><td class="mono">' + esc(c.id) + '</td><td>' + esc(c.name) + '</td>' +
        '<td>' + esc(c.type) + '</td><td>' + rule + '</td>' +
        '<td><span class="tag ' + STATUS_CLASS[c.status] + '">' + esc(c.status) + '</span></td>' +
        '<td>' + owner + '</td><td>' + esc(c.validUntil) + '</td>' +
        '<td class="actions">' + (c.status === '未使用'
          ? '<button type="button" class="btn" data-act="use" data-oid="' + esc(c.id) + '">标记使用</button>'
          : '') + '</td></tr>';
    }).join('');

    var memberOpts = '<option value="">通用券（不限会员）</option>' + members.map(function (m) {
      return '<option value="' + esc(m.id) + '">' + esc(m.id + ' ' + m.name) + '</option>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>优惠券</h2></div>' +
      '<div class="toolbar">' +
      '<span class="muted">共 ' + coupons.length + ' 张券</span>' +
      '<button type="button" class="btn btn-primary" data-act="add">新建券</button>' +
      (ui.addOpen
        ? '<span class="inline-form">' +
          '<label>名称 <input type="text" data-c-name></label>' +
          '<label>类型 <select data-c-type>' + P.TYPES.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('') + '</select></label>' +
          '<label>门槛(元) <input type="number" step="0.01" data-c-threshold></label>' +
          '<label>减(元) <input type="number" step="0.01" data-c-reduce></label>' +
          '<label>折扣(如 8) <input type="number" step="0.1" data-c-rate></label>' +
          '<label>归属 <select data-c-member>' + memberOpts + '</select></label>' +
          '<label>有效期 <input type="text" data-c-valid placeholder="YYYY-MM-DD"></label>' +
          '<button type="button" class="btn btn-primary" data-act="add-ok">保存</button>' +
          '<button type="button" class="btn" data-act="add-cancel">取消</button></span>'
        : '') +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<table class="grid"><thead><tr><th>编号</th><th>名称</th><th>类型</th><th>门槛 / 折扣</th>' +
      '<th>状态</th><th>归属</th><th>有效期</th><th>操作</th></tr></thead><tbody>' +
      rows + '</tbody></table>';

    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var id = b.getAttribute('data-oid');
      ui.error = '';
      ui.notice = '';
      var res = null;
      if (act === 'add') { ui.addOpen = true; P.renderPromo(el); return; }
      if (act === 'add-cancel') { ui.addOpen = false; P.renderPromo(el); return; }
      if (act === 'use') {
        res = P.markUsed(id);
        if (res.ok) ui.notice = res.coupon.id + ' 已标记使用';
      } else if (act === 'add-ok') {
        var q = function (sel) { var n = el.querySelector(sel); return n ? n.value : ''; };
        res = P.create({
          name: q('[data-c-name]'),
          type: q('[data-c-type]'),
          threshold: root.Y.toCents(q('[data-c-threshold]')),
          reduce: root.Y.toCents(q('[data-c-reduce]')),
          rate: q('[data-c-rate]') === '' ? undefined : Number(q('[data-c-rate]')),
          memberId: q('[data-c-member]'),
          validUntil: q('[data-c-valid]')
        });
        if (res.ok) { ui.addOpen = false; ui.notice = res.coupon.id + ' ' + res.coupon.name + ' 已创建'; }
      }
      if (res && !res.ok) ui.error = res.reason;
      P.renderPromo(el);
    };
  };

  root.RMPromo = P;
  if (typeof module !== 'undefined' && module.exports) module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
