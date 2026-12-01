/* 云栖饭店 · 会员管理：RMMember（数据 API + 会员页）。依赖 RMStore、Y()。
   会员 { id: 'M001', name, phone(11 位数字), points, balance(储值,分), level }
   等级按积分：普通 <1000（不打折）、银卡 ≥1000（9.5折）、金卡 ≥5000（9折）、钻石 ≥20000（8.5折）。
   积分只增不减，等级随当前积分实时计算（只升不降）。
   积分口径：消费 ¥1 = 1 分，addPoints 传入消费金额（分），points += floor(金额/100)。 */
(function (root) {
  'use strict';

  var LEVELS = ['普通', '银卡', '金卡', '钻石'];
  var DISCOUNTS = { '普通': 1, '银卡': 0.95, '金卡': 0.9, '钻石': 0.85 };

  function S() { return root.RMStore; }

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function all() { return S().state.members; }

  function levelFor(points) {
    var p = Number(points);
    if (!isFinite(p) || p < 0) p = 0;
    if (p >= 20000) return '钻石';
    if (p >= 5000) return '金卡';
    if (p >= 1000) return '银卡';
    return '普通';
  }

  function discountFor(points) {
    return DISCOUNTS[levelFor(points)];
  }

  function validPhone(v) {
    return typeof v === 'string' && /^\d{11}$/.test(v.trim()) ? v.trim() : null;
  }

  var M = {
    LEVELS: LEVELS,
    DISCOUNTS: DISCOUNTS,
    levelFor: levelFor,
    discountFor: discountFor,

    list: function () { return all().slice(); },

    getById: function (id) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    },

    nextId: function () {
      var max = 0;
      all().forEach(function (m) {
        var t = /^M(\d+)$/.exec(m.id);
        if (t) { var n = parseInt(t[1], 10); if (n > max) max = n; }
      });
      return 'M' + pad3(max + 1);
    },

    /* add({ name, phone })：姓名必填、手机号 11 位数字且不重复 */
    add: function (opts) {
      opts = opts || {};
      var name = typeof opts.name === 'string' ? opts.name.trim() : '';
      if (!name) return { ok: false, reason: '姓名必填' };
      var phone = validPhone(opts.phone);
      if (!phone) return { ok: false, reason: '手机号须为 11 位数字' };
      var dup = all().some(function (m) { return m.phone === phone; });
      if (dup) return { ok: false, reason: '该手机号已注册' };
      var m = { id: M.nextId(), name: name, phone: phone, points: 0, balance: 0, level: levelFor(0) };
      all().push(m);
      S().save();
      return { ok: true, member: m };
    },

    /* topup(id, amount)：储值充值，amount 为分且 > 0 */
    topup: function (id, amount) {
      var m = M.getById(id);
      if (!m) return { ok: false, reason: '会员 ' + id + ' 不存在' };
      if (typeof amount !== 'number' || !isFinite(amount) || amount <= 0) {
        return { ok: false, reason: '充值金额必须大于 0' };
      }
      m.balance += amount;
      S().save();
      return { ok: true, member: m, balance: m.balance };
    },

    /* addPoints(id, amountCents)：消费积分，¥1 = 1 分（floor(amountCents / 100)） */
    addPoints: function (id, amountCents) {
      var m = M.getById(id);
      if (!m) return { ok: false, reason: '会员 ' + id + ' 不存在' };
      if (typeof amountCents !== 'number' || !isFinite(amountCents) || amountCents < 0) {
        return { ok: false, reason: '消费金额不正确' };
      }
      m.points += Math.floor(amountCents / 100);
      m.level = levelFor(m.points);
      S().save();
      return { ok: true, member: m, points: m.points };
    },

    /* getDiscount(id)：会员折扣率（1 / 0.95 / 0.9 / 0.85）；会员不存在返回 null */
    getDiscount: function (id) {
      var m = M.getById(id);
      return m ? discountFor(m.points) : null;
    }
  };

  /* ---------- 会员页 ---------- */
  var ui = { error: '', notice: '', addOpen: false, topupFor: null };
  var LEVEL_CLASS = { '普通': 'st-free', '银卡': 'st-booked', '金卡': 'st-cleaning', '钻石': 'st-busy' };

  function opt(list, cur) {
    return list.map(function (v) {
      return '<option' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>';
    }).join('');
  }

  M.renderMember = function (el) {
    var Y = root.Y;
    var members = M.list();
    var rows = members.map(function (m) {
      var err = ui.errorFor === m.id ? ui.error : '';
      var ops;
      if (ui.topupFor === m.id) {
        ops = '<span class="inline-form"><label>金额(元) <input type="number" step="0.01" data-topup-amount></label>' +
          '<button type="button" class="btn btn-primary" data-act="topup-ok" data-oid="' + esc(m.id) + '">确认充值</button>' +
          '<button type="button" class="btn" data-act="topup-cancel" data-oid="' + esc(m.id) + '">取消</button></span>';
      } else {
        ops = '<button type="button" class="btn" data-act="topup" data-oid="' + esc(m.id) + '">充值</button>';
      }
      return '<tr><td class="mono">' + esc(m.id) + '</td><td>' + esc(m.name) + '</td>' +
        '<td class="mono">' + esc(m.phone) + '</td>' +
        '<td><span class="tag ' + LEVEL_CLASS[m.level] + '">' + esc(m.level) + '</span></td>' +
        '<td class="num">' + m.points + '</td><td class="num">' + Y(m.balance) + '</td>' +
        '<td class="actions">' + ops + (err ? '<div class="inline-error" role="alert">' + esc(err) + '</div>' : '') + '</td></tr>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>会员管理</h2></div>' +
      '<div class="toolbar">' +
      '<span class="muted">共 ' + members.length + ' 名会员</span>' +
      '<button type="button" class="btn btn-primary" data-act="add">新增会员</button>' +
      (ui.addOpen
        ? '<span class="inline-form"><label>姓名 <input type="text" data-m-name></label>' +
          '<label>手机号 <input type="text" data-m-phone></label>' +
          '<button type="button" class="btn btn-primary" data-act="add-ok">保存</button>' +
          '<button type="button" class="btn" data-act="add-cancel">取消</button></span>'
        : '') +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (!ui.errorFor && ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<table class="grid"><thead><tr><th>编号</th><th>姓名</th><th>电话</th><th>等级</th>' +
      '<th class="num">积分</th><th class="num">储值</th><th>操作</th></tr></thead><tbody>' +
      rows + '</tbody></table>';

    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var id = b.getAttribute('data-oid');
      ui.error = '';
      ui.notice = '';
      ui.errorFor = null;
      var res = null;
      if (act === 'add') { ui.addOpen = true; M.renderMember(el); return; }
      if (act === 'add-cancel') { ui.addOpen = false; M.renderMember(el); return; }
      if (act === 'topup') { ui.topupFor = id; M.renderMember(el); return; }
      if (act === 'topup-cancel') { ui.topupFor = null; M.renderMember(el); return; }
      if (act === 'add-ok') {
        res = M.add({
          name: el.querySelector('[data-m-name]') ? el.querySelector('[data-m-name]').value : '',
          phone: el.querySelector('[data-m-phone]') ? el.querySelector('[data-m-phone]').value : ''
        });
        if (res.ok) { ui.addOpen = false; ui.notice = res.member.id + ' ' + res.member.name + ' 已入会（' + res.member.level + '）'; }
      } else if (act === 'topup-ok') {
        var amtEl = el.querySelector('[data-topup-amount]');
        var cents = amtEl ? root.Y.toCents(amtEl.value) : NaN;
        res = M.topup(id, isNaN(cents) ? NaN : cents);
        if (res.ok) { ui.topupFor = null; ui.notice = id + ' 充值成功，余额 ' + root.Y(res.balance); }
        else { ui.error = res.reason; ui.errorFor = id; }
      }
      if (res && !res.ok && !ui.errorFor) ui.error = res.reason;
      M.renderMember(el);
    };
  };

  root.RMMember = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : globalThis);
