/* 云栖饭店 · 收银结账：RMBilling（数据 API + 收银页）。
   依赖 RMStore、RMTables、RMOrder、RMKitchen、Y()。
   结算对象：一桌的全部「已下单」订单；草稿单（未下单）不能结算。
   规则：折扣后金额 = round(subtotal × discountRate / 10)（discountRate 1–10，9 = 9折）；
         会员折扣（chunk 6）与 discountRate 取更低者（更优惠）；优惠券在会员折扣之后套用，
         失败则整个 checkout 拒单不落单；抹零最后做（total 向下取整到角）；discount = subtotal − total；
         现金实收须 ≥ total，change = paid − total；其它方式 paid = total 不找零；
         储值从会员 balance 扣款，余额不足拒单。
         结算后各订单 status = '已结账'，桌改「待清台」，会员按实付加积分（¥1 = 1 分），券标记已使用。 */
(function (root) {
  'use strict';

  var METHODS = ['现金', '微信', '支付宝', '刷卡', '储值'];

  function S() { return root.RMStore; }
  function T() { return root.RMTables; }
  function O() { return root.RMOrder; }

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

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

  /* 'BL-20261201-NNN' 形 id：按前缀扫描现存最大号 +1（list 为对应 state 数组） */
  function nextId(list, prefix) {
    var p = prefix + S().state.settings.bizDate.replace(/-/g, '') + '-';
    var max = 0;
    list.forEach(function (x) {
      if (x && typeof x.id === 'string' && x.id.indexOf(p) === 0) {
        var n = parseInt(x.id.slice(p.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return p + pad3(max + 1);
  }

  function validMethod(m) {
    return typeof m === 'string' && METHODS.indexOf(m) !== -1 ? m : null;
  }

  /* 折扣：缺省 10；1–10 的数字（9 = 9折，9.5 = 95折） */
  function validRate(v) {
    if (v === undefined || v === null || v === '') return 10;
    var n = typeof v === 'string' && /^(\d+)(\.\d+)?$/.test(v.trim()) ? parseFloat(v) : v;
    if (typeof n !== 'number' || !isFinite(n) || n < 1 || n > 10) return null;
    return n;
  }

  function currentBill(tableNo) {
    var orders = O().submitted(tableNo); // 仅「已下单」，草稿/已结账都不算
    if (!orders.length) return null;
    var items = [];
    var count = 0;
    orders.forEach(function (o) {
      o.items.forEach(function (it) {
        items.push({ dishId: it.dishId, name: it.name, price: it.price, qty: it.qty, orderId: o.id });
        count += it.qty;
      });
    });
    var subtotal = orders.reduce(function (s, o) { return s + O().total(o); }, 0);
    return {
      tableNo: tableNo,
      orders: orders.map(function (o) { return o.id; }),
      items: items,
      subtotal: subtotal,
      count: count
    };
  }

  /* 结账/挂账共用：把该桌全部已下单订单置「已结账」，桌改「待清台」 */
  function closeOrdersAndTable(tableNo) {
    S().state.orders.forEach(function (o) {
      if (o.tableNo === tableNo && o.status === '已下单') o.status = '已结账';
    });
    var t = T().getByNo(tableNo);
    if (t && t.status === '用餐中') t.status = '待清台';
  }

  var B = {
    METHODS: METHODS,

    currentBill: currentBill,

    /* checkout(tableNo, opts)：现金结账 / 扫码 / 刷卡。
       opts = { method, discountRate?, roundOff?, paid?(分，仅现金有效) } */
    checkout: function (tableNo, opts) {
      opts = opts || {};
      var t = T().getByNo(tableNo);
      if (!t) return { ok: false, reason: '桌号 ' + tableNo + ' 不存在' };
      var orders = O().submitted(tableNo);
      if (!orders.length) {
        return { ok: false, reason: tableNo + ' 没有已下单的订单（未下单的草稿不能结算）' };
      }
      var method = validMethod(opts.method);
      if (!method) return { ok: false, reason: '请选择支付方式（现金/微信/支付宝/刷卡）' };
      var rate = validRate(opts.discountRate);
      if (rate === null) return { ok: false, reason: '折扣必须是 1–10 的数字（10 = 不打折）' };
      var roundOff = !!opts.roundOff;

      var cb = currentBill(tableNo);
      var subtotal = cb.subtotal;

      /* 会员折扣：与 discountRate 取更低者（更优惠） */
      var member = null, memberRate = null;
      if (opts.memberId) {
        member = root.RMMember ? root.RMMember.getById(opts.memberId) : null;
        if (!member) return { ok: false, reason: '会员 ' + opts.memberId + ' 不存在' };
        memberRate = root.RMMember.getDiscount(member.id);
        /* 会员率是乘数（0.9 = 9折），换到 1–10 刻度再比：取更低者（更优惠） */
        if (memberRate !== null && memberRate * 10 < rate) rate = memberRate * 10;
      }
      var total = Math.round(subtotal * rate / 10);

      /* 优惠券：在会员折扣之后套用，失败则整单拒掉 */
      var coupon = null;
      if (opts.couponId) {
        var cres = root.RMPromo ? root.RMPromo.applyCoupon(opts.couponId, total) : { ok: false, reason: '优惠券模块未加载' };
        if (!cres.ok) return cres;
        coupon = root.RMPromo.getById(opts.couponId);
        total = cres.total;
      }

      /* 抹零最后做 */
      if (roundOff) total = Math.floor(total / 10) * 10;
      var discount = subtotal - total;

      /* 储值余额校验 */
      if (method === '储值') {
        if (!member) return { ok: false, reason: '储值支付须选择会员' };
        if (member.balance < total) return { ok: false, reason: '储值余额不足' };
      }

      var paid, change;
      if (method === '现金') {
        if (opts.paid === undefined || opts.paid === null || opts.paid === '') {
          paid = total;
          change = 0;
        } else if (typeof opts.paid !== 'number' || !isFinite(opts.paid) || opts.paid < 0) {
          return { ok: false, reason: '实收金额不正确' };
        } else if (opts.paid < total) {
          return { ok: false, reason: '实收不足：还差 ' + root.Y(total - opts.paid) };
        } else {
          paid = opts.paid;
          change = paid - total;
        }
      } else {
        paid = total;
        change = 0;
      }

      var bill = {
        id: nextId(S().state.bills, 'BL-'),
        tableNo: tableNo,
        orders: cb.orders,
        items: cb.items,
        subtotal: subtotal,
        discount: discount,
        total: total,
        paid: paid,
        change: change,
        method: method,
        memberId: member ? member.id : null,
        couponId: coupon ? coupon.id : null,
        memberDiscount: member ? memberRate : null,
        time: nowStamp(),
        status: '已结账'
      };
      S().state.bills.push(bill);
      closeOrdersAndTable(tableNo);
      /* 储值扣款、消费积分与用券标记在结单成功后落地 */
      if (method === '储值') member.balance -= total;
      if (member) root.RMMember.addPoints(member.id, total);
      if (coupon) root.RMPromo.markUsed(coupon.id);
      S().save();
      return { ok: true, bill: bill };
    },

    /* 挂账：单位 + 联系人必填；total 即账单小计（不打折不抹零）；
       同样结掉订单并置桌待清台，待 chunk 6 会员/收款后 settleReceivable 结清 */
    hang: function (tableNo, opts) {
      opts = opts || {};
      var t = T().getByNo(tableNo);
      if (!t) return { ok: false, reason: '桌号 ' + tableNo + ' 不存在' };
      var orders = O().submitted(tableNo);
      if (!orders.length) {
        return { ok: false, reason: tableNo + ' 没有已下单的订单（未下单的草稿不能结算）' };
      }
      var company = typeof opts.company === 'string' ? opts.company.trim() : '';
      if (!company) return { ok: false, reason: '挂账单位必填' };
      var contact = typeof opts.contact === 'string' ? opts.contact.trim() : '';
      if (!contact) return { ok: false, reason: '联系人必填' };
      var cb = currentBill(tableNo);
      var rec = {
        id: nextId(S().state.receivables, 'HZ-'),
        tableNo: tableNo,
        total: cb.subtotal,
        company: company,
        contact: contact,
        status: '未结'
      };
      S().state.receivables.push(rec);
      closeOrdersAndTable(tableNo);
      S().save();
      return { ok: true, receivable: rec };
    },

    /* 挂账结清：status 未结 → 已结，记录结算方式与时间 */
    settleReceivable: function (id, method) {
      var rec = null;
      S().state.receivables.forEach(function (r) { if (r.id === id) rec = r; });
      if (!rec) return { ok: false, reason: '挂账记录 ' + id + ' 不存在' };
      if (rec.status !== '未结') return { ok: false, reason: rec.id + ' 已结清，不能重复结清' };
      var m = validMethod(method);
      if (!m) return { ok: false, reason: '请选择支付方式（现金/微信/支付宝/刷卡）' };
      rec.status = '已结';
      rec.method = m;
      rec.settledAt = nowStamp();
      S().save();
      return { ok: true, receivable: rec };
    },

    /* 给已结账单开发票：抬头必填 */
    issueInvoice: function (billId, opts) {
      opts = opts || {};
      var bill = null;
      S().state.bills.forEach(function (b) { if (b.id === billId) bill = b; });
      if (!bill) return { ok: false, reason: '账单 ' + billId + ' 不存在' };
      if (bill.status !== '已结账') return { ok: false, reason: '账单未结账，不能开发票' };
      var title = typeof opts.title === 'string' ? opts.title.trim() : '';
      if (!title) return { ok: false, reason: '发票抬头必填' };
      var inv = {
        id: nextId(S().state.invoices, 'FP-'),
        billId: billId,
        title: title,
        amount: bill.total,
        time: nowStamp(),
        status: '已开'
      };
      S().state.invoices.push(inv);
      S().save();
      return { ok: true, invoice: inv };
    },

    /* 作废发票；已作废再作废被拒 */
    voidInvoice: function (id) {
      var inv = null;
      S().state.invoices.forEach(function (x) { if (x.id === id) inv = x; });
      if (!inv) return { ok: false, reason: '发票 ' + id + ' 不存在' };
      if (inv.status !== '已开') return { ok: false, reason: inv.id + ' 已作废，不能重复作废' };
      inv.status = '已作废';
      S().save();
      return { ok: true, invoice: inv };
    },

    /* 当日结算汇总：按支付方式分组的金额 + 挂账未结总额 */
    todaySummary: function () {
      var biz = S().state.settings.bizDate;
      var s = { bills: 0, revenue: 0, cash: 0, wechat: 0, alipay: 0, card: 0, hanging: 0 };
      var key = { '现金': 'cash', '微信': 'wechat', '支付宝': 'alipay', '刷卡': 'card' };
      S().state.bills.forEach(function (b) {
        if (b.status === '已结账' && typeof b.time === 'string' && b.time.indexOf(biz) === 0) {
          s.bills++;
          s.revenue += b.total || 0;
          if (key[b.method]) s[key[b.method]] += b.total || 0;
        }
      });
      S().state.receivables.forEach(function (r) {
        if (r.status === '未结') s.hanging += r.total || 0;
      });
      return s;
    }
  };

  /* ---------- 收银页 ---------- */
  var ui = { table: '', error: '', notice: '', hangOpen: false, invoicingFor: null, settleMethod: {} };

  function opt(list, cur) {
    return list.map(function (v) {
      return '<option value="' + esc(v.value) + '"' + (v.value === cur ? ' selected' : '') + '>' + esc(v.label) + '</option>';
    }).join('');
  }

  var RATE_OPTIONS = [
    { value: '10', label: '不打折' },
    { value: '9.5', label: '95折' },
    { value: '9', label: '9折' }
  ];

  function readNum(el, sel, dft) {
    var n = el.querySelector(sel);
    if (!n) return dft;
    var v = Number(n.value);
    return isFinite(v) && n.value !== '' ? v : dft;
  }

  /* 用当前表单值实时算找零，写进 [data-change]（含会员折扣与优惠券试算） */
  function updateChange(el, paidEl) {
    var span = el.querySelector('[data-change]');
    if (!span) return;
    var cb = currentBill(ui.table);
    if (!cb) { span.textContent = ''; return; }
    var rate = readNum(el, '[data-discount]', 10);
    var memberEl = el.querySelector('[data-member]');
    if (memberEl && memberEl.value && root.RMMember) {
      var mm = root.RMMember.getById(memberEl.value);
      if (mm) {
        var mr = root.RMMember.getDiscount(mm.id);
        if (mr !== null && mr * 10 < rate) rate = mr * 10;
      }
    }
    var roundEl = el.querySelector('[data-roundoff]');
    var roundOff = !!(roundEl && roundEl.checked);
    var total = Math.round(cb.subtotal * rate / 10);
    var couponEl = el.querySelector('[data-coupon]');
    if (couponEl && couponEl.value && root.RMPromo) {
      var cr = root.RMPromo.applyCoupon(couponEl.value, total);
      if (cr.ok) total = cr.total;
    }
    if (roundOff) total = Math.floor(total / 10) * 10;
    var methodEl = el.querySelector('[data-method]');
    var method = methodEl && methodEl.value ? methodEl.value : '现金';
    if (method !== '现金') { span.textContent = '非现金支付无需找零'; span.style.color = ''; return; }
    var cents = paidEl ? root.Y.toCents(paidEl.value) : NaN;
    if (cents === null || isNaN(cents)) { span.textContent = '找零 —（不填按应付金额收）'; span.style.color = ''; return; }
    if (cents < total) {
      span.textContent = '实收不足，还差 ' + root.Y(total - cents);
      span.style.color = '#b3261e';
    } else {
      span.textContent = '找零 ' + root.Y(cents - total);
      span.style.color = '';
    }
  }

  B.renderBilling = function (el) {
    var Y = root.Y;
    var busy = O().busyTables();
    if (busy.length === 0) {
      el.innerHTML = '<div class="page-head"><h2>收银结账</h2></div>' +
        '<div class="placeholder">当前没有用餐中的餐桌，没有可结算的账单。</div>';
      el.onclick = el.onchange = el.oninput = null;
      return;
    }
    if (!busy.some(function (t) { return t.no === ui.table; })) ui.table = busy[0].no;

    var cb = currentBill(ui.table);
    var biz = S().state.settings.bizDate;
    var billsToday = S().state.bills.filter(function (b) {
      return typeof b.time === 'string' && b.time.indexOf(biz) === 0;
    });
    var sum = B.todaySummary();

    /* 账单明细：分订单列菜，不合并 */
    var detailHtml;
    if (!cb) {
      detailHtml = '<div class="muted">该桌暂无已下单的订单（草稿未下单不能结算）。</div>';
    } else {
      detailHtml = cb.orders.map(function (oid) {
        var o = O().getByOid(oid);
        var lines = o.items.map(function (it) {
          return '<tr><td>' + esc(it.name) + '</td><td class="num">' + it.qty + '</td>' +
            '<td class="num">' + Y(it.price) + '</td><td class="num">' + Y(it.price * it.qty) + '</td></tr>';
        }).join('');
        return '<b>' + esc(oid) + '</b>（' + esc(o.submittedAt.slice(11)) + ' 下单）' +
          '<table class="grid"><thead><tr><th>菜名</th><th class="num">数量</th><th class="num">单价</th><th class="num">小计</th></tr></thead>' +
          '<tbody>' + lines + '</tbody></table>';
      }).join('') +
      '<p style="margin:10px 0 0">合计 <b>' + Y(cb.subtotal) + '</b>（' + cb.count + ' 道，含 ' + cb.orders.length + ' 张订单）</p>';
    }

    var payHtml = cb ? '<span class="inline-form">' +
      '<label>折扣 <select data-discount>' + opt(RATE_OPTIONS, '10') + '</select></label>' +
      '<label><input type="checkbox" data-roundoff> 抹零</label>' +
      '<label>会员 <select data-member><option value="">不用会员</option>' +
      (S().state.members || []).map(function (m) {
        return '<option value="' + esc(m.id) + '">' + esc(m.id + ' ' + m.name + '（' + m.level + '）') + '</option>';
      }).join('') + '</select></label>' +
      '<label>优惠券 <select data-coupon><option value="">不用券</option>' +
      (S().state.coupons || []).filter(function (c) { return c.status === '未使用'; }).map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>支付方式 <select data-method>' +
      B.METHODS.map(function (m) { return '<option value="' + m + '"' + (m === '现金' ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
      '</select></label>' +
      '<label>现金实收(元) <input type="number" step="0.01" data-paid placeholder="现金支付时填写"></label>' +
      '<span data-change class="muted">找零 —</span>' +
      '<button type="button" class="btn btn-primary" data-act="checkout">结账</button></span>' : '';

    var hangHtml = ui.hangOpen
      ? '<span class="inline-form"><label>单位 <input type="text" data-hang-company placeholder="挂账单位"></label>' +
        '<label>联系人 <input type="text" data-hang-contact></label>' +
        '<button type="button" class="btn btn-primary" data-act="hang-ok">确认挂账</button>' +
        '<button type="button" class="btn" data-act="hang-cancel">取消</button></span>'
      : '<button type="button" class="btn" data-act="hang">挂账（单位记账）</button>';

    var billsHtml = billsToday.length ? billsToday.map(function (b) {
      var invForm = ui.invoicingFor === b.id
        ? '<span class="inline-form"><label>抬头 <input type="text" data-inv-title></label>' +
          '<button type="button" class="btn btn-primary" data-act="invoice-ok" data-oid="' + esc(b.id) + '">确认开票</button>' +
          '<button type="button" class="btn" data-act="invoice-cancel">取消</button></span>'
        : '<button type="button" class="btn" data-act="invoice" data-oid="' + esc(b.id) + '">开发票</button>';
      return '<div class="area" style="margin-bottom:10px"><b class="mono">' + esc(b.id) + '</b> · ' +
        esc(b.tableNo) + ' · ' + esc(b.time) + ' · <span class="tag st-free">已结账</span>' +
        ' · ' + esc(b.method) + ' · 应收 <b>' + Y(b.total) + '</b>' +
        (b.change ? ' · 找零 ' + Y(b.change) : '') + ' ' + invForm + '</div>';
    }).join('') : '<div class="muted">今日暂无已结账单。</div>';

    var invHtml = S().state.invoices.length ? S().state.invoices.map(function (inv) {
      return '<div style="margin-bottom:8px"><b class="mono">' + esc(inv.id) + '</b> · ' + esc(inv.title) +
        ' · ' + Y(inv.amount) + ' · ' + esc(inv.time) +
        ' · <span class="tag ' + (inv.status === '已开' ? 'st-free' : 'st-stopped') + '">' + esc(inv.status) + '</span>' +
        (inv.status === '已开' ? ' <button type="button" class="btn" data-act="void" data-oid="' + esc(inv.id) + '">作废</button>' : '') +
        '</div>';
    }).join('') : '<div class="muted">暂无发票。</div>';

    var recHtml = S().state.receivables.length ? S().state.receivables.map(function (r) {
      var open = r.status === '未结';
      return '<div style="margin-bottom:8px"><b class="mono">' + esc(r.id) + '</b> · ' + esc(r.company) +
        '（' + esc(r.contact) + '）· ' + esc(r.tableNo) + ' · ' + Y(r.total) +
        ' · <span class="tag ' + (open ? 'st-cleaning' : 'st-free') + '">' + esc(r.status) + '</span>' +
        (open ? ' <select data-settle="' + esc(r.id) + '">' +
          B.METHODS.map(function (m) { return '<option value="' + m + '"' + (m === (ui.settleMethod[r.id] || '现金') ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
          '</select> <button type="button" class="btn btn-primary" data-act="settle" data-oid="' + esc(r.id) + '">结清</button>'
          : (r.method ? ' · ' + esc(r.method) + ' · ' + esc(r.settledAt || '') : '')) +
        '</div>';
    }).join('') : '<div class="muted">暂无挂账。</div>';

    el.innerHTML =
      '<div class="page-head"><h2>收银结账</h2></div>' +
      '<div class="toolbar">' +
      '<label>桌台 <select data-filter="table">' +
      busy.map(function (t) {
        return '<option value="' + esc(t.no) + '"' + (t.no === ui.table ? ' selected' : '') + '>' +
          esc(t.no + ' · 用餐中 · ' + t.guests + ' 人') + '</option>';
      }).join('') +
      '</select></label>' +
      '<span class="muted">今日已结 ' + sum.bills + ' 单 · 收款 ' + Y(sum.revenue) + ' · 挂账未结 ' + Y(sum.hanging) + '</span>' +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<div class="area"><h3>账单明细 · ' + esc(ui.table) + '</h3>' + detailHtml + '</div>' +
      '<div class="area"><h3>结算</h3>' + payHtml + '</div>' +
      '<div class="area"><h3>挂账</h3>' + hangHtml + '</div>' +
      '<div class="area"><h3>今日已结账单</h3>' + billsHtml + '</div>' +
      '<div class="area"><h3>发票记录</h3>' + invHtml + '</div>' +
      '<div class="area"><h3>挂账记录</h3>' + recHtml + '</div>';

    el.onchange = function (e) {
      if (!e.target.getAttribute) return;
      var f = e.target.getAttribute('data-filter');
      if (f) { ui[f] = e.target.value; B.renderBilling(el); return; }
      var rid = e.target.getAttribute('data-settle');
      if (rid) { ui.settleMethod[rid] = e.target.value; return; }
      // 折扣 / 抹零 / 支付方式变化 → 重算找零
      updateChange(el);
    };
    el.oninput = function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-paid')) updateChange(el, e.target);
    };
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var oid = b.getAttribute('data-oid');
      ui.error = '';
      ui.notice = '';
      var res = null;
      if (act === 'checkout') {
        var paidText = el.querySelector('[data-paid]') ? el.querySelector('[data-paid]').value : '';
        var cents = root.Y.toCents(paidText);
        var memberSel = el.querySelector('[data-member]');
        var couponSel = el.querySelector('[data-coupon]');
        res = B.checkout(ui.table, {
          method: el.querySelector('[data-method]') ? el.querySelector('[data-method]').value : '',
          discountRate: readNum(el, '[data-discount]', 10),
          roundOff: !!(el.querySelector('[data-roundoff]') && el.querySelector('[data-roundoff]').checked),
          paid: isNaN(cents) ? undefined : cents,
          memberId: memberSel && memberSel.value ? memberSel.value : undefined,
          couponId: couponSel && couponSel.value ? couponSel.value : undefined
        });
        if (res.ok) {
          ui.notice = res.bill.id + ' 已结账，实收 ' + Y(res.bill.paid) +
            (res.bill.change ? '，找零 ' + Y(res.bill.change) : '');
        }
      } else if (act === 'hang') {
        ui.hangOpen = true;
        B.renderBilling(el);
        return;
      } else if (act === 'hang-cancel') {
        ui.hangOpen = false;
        B.renderBilling(el);
        return;
      } else if (act === 'hang-ok') {
        res = B.hang(ui.table, {
          company: el.querySelector('[data-hang-company]') ? el.querySelector('[data-hang-company]').value : '',
          contact: el.querySelector('[data-hang-contact]') ? el.querySelector('[data-hang-contact]').value : ''
        });
        if (res.ok) { ui.hangOpen = false; ui.notice = res.receivable.id + ' 挂账 ' + Y(res.receivable.total) + '（' + res.receivable.company + '）'; }
      } else if (act === 'invoice') {
        ui.invoicingFor = oid;
        B.renderBilling(el);
        return;
      } else if (act === 'invoice-cancel') {
        ui.invoicingFor = null;
        B.renderBilling(el);
        return;
      } else if (act === 'invoice-ok') {
        res = B.issueInvoice(oid, { title: el.querySelector('[data-inv-title]') ? el.querySelector('[data-inv-title]').value : '' });
        if (res.ok) { ui.invoicingFor = null; ui.notice = res.invoice.id + ' 已开具（' + res.invoice.title + '）'; }
      } else if (act === 'void') {
        res = B.voidInvoice(oid);
        if (res.ok) ui.notice = res.invoice.id + ' 已作废';
      } else if (act === 'settle') {
        res = B.settleReceivable(oid, ui.settleMethod[oid] || '现金');
        if (res.ok) ui.notice = res.receivable.id + ' 已结清（' + res.receivable.method + ' ' + Y(res.receivable.total) + '）';
      }
      if (res && !res.ok) ui.error = res.reason;
      B.renderBilling(el);
    };
  };

  root.RMBilling = B;
  if (typeof module !== 'undefined' && module.exports) module.exports = B;
})(typeof window !== 'undefined' ? window : globalThis);
