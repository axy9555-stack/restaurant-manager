/* 云栖饭店 · 库存采购：RMStock（数据 API + 库存页）。依赖 RMStore、RMMenu、RMOrder、Y()。
   原料 { id: 'IN001', name, unit, stock(可小数), minStock(预警线), cost(最近进价,分/单位) }
   菜谱 recipes[菜 id] = [{ ingredientId, qty(每份消耗) }]（无菜谱的菜不扣库存）。
   consumeForOrder(orderId)：按订单菜品 × 菜谱扣库存，先全量校验，
   任一原料不足则整单不扣返回 { ok:false, reason:'「XX」库存不足' }。 */
(function (root) {
  'use strict';

  var EPS = 1e-9;

  function S() { return root.RMStore; }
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

  function all() { return S().state.ingredients; }

  /* 库存运算后归整到 6 位小数，消浮点尾差 */
  function round6(n) { return Math.round(n * 1e6) / 1e6; }

  function nextId() {
    var p = 'PU-' + S().state.settings.bizDate.replace(/-/g, '') + '-';
    var max = 0;
    S().state.purchases.forEach(function (x) {
      if (x && typeof x.id === 'string' && x.id.indexOf(p) === 0) {
        var n = parseInt(x.id.slice(p.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return p + pad3(max + 1);
  }

  var ST = {
    list: function () { return all().slice(); },

    getById: function (id) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    },

    /* purchase(id, qty, costCents?)：入库并记进货单；cost 传入时更新最近进价 */
    purchase: function (id, qty, costCents) {
      var ing = ST.getById(id);
      if (!ing) return { ok: false, reason: '原料 ' + id + ' 不存在' };
      if (typeof qty !== 'number' || !isFinite(qty) || qty <= 0) {
        return { ok: false, reason: '入库数量必须大于 0' };
      }
      var cost = ing.cost;
      if (costCents !== undefined && costCents !== null && costCents !== '') {
        if (typeof costCents !== 'number' || !isFinite(costCents) || costCents <= 0) {
          return { ok: false, reason: '进价必须大于 0' };
        }
        cost = costCents;
        ing.cost = cost;
      }
      ing.stock = round6(ing.stock + qty);
      var rec = { id: nextId(), ingredientId: id, qty: qty, cost: cost, time: nowStamp() };
      S().state.purchases.push(rec);
      S().save();
      return { ok: true, purchase: rec, ingredient: ing };
    },

    /* consumeForOrder(orderId)：整单校验后扣库存 */
    consumeForOrder: function (orderId) {
      var order = O() ? O().getByOid(orderId) : null;
      if (!order) return { ok: false, reason: '订单 ' + orderId + ' 不存在' };
      var recipes = S().state.recipes || {};
      var need = {}; // ingredientId → 数量
      order.items.forEach(function (it) {
        var rec = recipes[it.dishId];
        if (!rec) return; // 无菜谱的菜不扣库存
        rec.forEach(function (x) {
          need[x.ingredientId] = round6((need[x.ingredientId] || 0) + x.qty * it.qty);
        });
      });
      var ids = Object.keys(need);
      for (var i = 0; i < ids.length; i++) {
        var ing = ST.getById(ids[i]);
        var want = need[ids[i]];
        if (!ing || ing.stock + EPS < want) {
          return { ok: false, reason: '「' + (ing ? ing.name : ids[i]) + '」库存不足' };
        }
      }
      var consumed = ids.map(function (id) {
        var ing = ST.getById(id);
        ing.stock = round6(ing.stock - need[id]);
        return { ingredientId: id, qty: need[id] };
      });
      S().save();
      return { ok: true, consumed: consumed };
    },

    /* lowStock()：stock < minStock 的原料 */
    lowStock: function () {
      return all().filter(function (x) { return x.stock + EPS < x.minStock; });
    }
  };

  /* ---------- 库存页 ---------- */
  var ui = { error: '', notice: '' };
  var LOW_STYLE = ' style="color:#b3261e;font-weight:600"';

  ST.renderStock = function (el) {
    var Y = root.Y;
    var rows = ST.list();
    var low = ST.lowStock();
    var lowIds = {};
    low.forEach(function (x) { lowIds[x.id] = true; });
    var purchases = S().state.purchases.slice(-5).reverse();

    var ingRows = rows.map(function (x) {
      var isLow = !!lowIds[x.id];
      return '<tr' + (isLow ? LOW_STYLE : '') + '>' +
        '<td class="mono">' + esc(x.id) + '</td>' +
        '<td>' + esc(x.name) + '</td>' +
        '<td>' + esc(x.unit) + '</td>' +
        '<td class="num"' + (isLow ? LOW_STYLE : '') + '>' + x.stock + '</td>' +
        '<td class="num">' + x.minStock + '</td>' +
        '<td class="num">' + Y(x.cost) + '</td>' +
        '<td><span class="tag ' + (isLow ? 'st-busy' : 'st-free') + '">' + (isLow ? '库存不足' : '正常') + '</span></td>' +
        '</tr>';
    }).join('');

    var lowHtml = low.length
      ? low.map(function (x) {
        return '<div' + LOW_STYLE + '>「' + esc(x.name) + '」库存 ' + x.stock + ' ' + esc(x.unit) +
          '，低于预警线 ' + x.minStock + ' ' + esc(x.unit) + '</div>';
      }).join('')
      : '<div class="muted">暂无低库存原料。</div>';

    var puHtml = purchases.length ? purchases.map(function (p) {
      var ing = ST.getById(p.ingredientId);
      return '<div style="margin-bottom:8px"><b class="mono">' + esc(p.id) + '</b> · ' +
        esc(ing ? ing.name : p.ingredientId) + ' · ' + p.qty + ' ' + esc(ing ? ing.unit : '') +
        ' · ' + Y(p.cost) + '/' + esc(ing ? ing.unit : '') + ' · ' + esc(p.time) + '</div>';
    }).join('') : '<div class="muted">暂无进货记录。</div>';

    el.innerHTML =
      '<div class="page-head"><h2>库存采购</h2></div>' +
      '<div class="toolbar">' +
      '<span class="muted">共 ' + rows.length + ' 种原料 · 低库存 ' + low.length + ' 种</span>' +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<div class="area"><h3>入库</h3><span class="inline-form">' +
      '<label>原料 <select data-pu-ingredient>' +
      rows.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.id + ' ' + x.name + '（' + x.unit + '）') + '</option>'; }).join('') +
      '</select></label>' +
      '<label>数量 <input type="number" step="0.1" data-pu-qty></label>' +
      '<label>进价(元/单位，可不填) <input type="number" step="0.01" data-pu-cost></label>' +
      '<button type="button" class="btn btn-primary" data-act="purchase">确认入库</button></span></div>' +
      '<div class="area"><h3>低库存提醒</h3>' + lowHtml + '</div>' +
      '<table class="grid"><thead><tr><th>编号</th><th>名称</th><th>单位</th><th class="num">库存</th>' +
      '<th class="num">预警线</th><th class="num">最近进价</th><th>状态</th></tr></thead><tbody>' +
      ingRows + '</tbody></table>' +
      '<div class="area" style="margin-top:16px"><h3>最近进货</h3>' + puHtml + '</div>';

    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      ui.error = '';
      ui.notice = '';
      if (act === 'purchase') {
        var q = function (sel) { var n = el.querySelector(sel); return n ? n.value : ''; };
        var ingId = q('[data-pu-ingredient]');
        var qty = Number(q('[data-pu-qty]'));
        var costText = q('[data-pu-cost]');
        var cents = root.Y.toCents(costText);
        var res = ST.purchase(ingId, qty, isNaN(cents) ? undefined : cents);
        if (res.ok) {
          ui.notice = res.purchase.id + ' 入库 ' + res.ingredient.name + ' ' + res.purchase.qty + ' ' + res.ingredient.unit;
        } else {
          ui.error = res.reason;
        }
        ST.renderStock(el);
      }
    };
  };

  root.RMStock = ST;
  if (typeof module !== 'undefined' && module.exports) module.exports = ST;
})(typeof window !== 'undefined' ? window : globalThis);
