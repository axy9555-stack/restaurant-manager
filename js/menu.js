/* 云栖饭店 · 菜品管理：RMMenu（数据 API + 菜品管理页）。依赖 RMStore、Y()。 */
(function (root) {
  'use strict';

  var CATEGORIES = ['热菜', '凉菜', '主食', '汤羹', '酒水饮料'];
  var STATUSES = ['上架', '下架', '沽清'];
  var SPICY = ['不辣', '微辣', '中辣', '特辣'];
  // 复用 index.html 里已有的桌态配色变量：上架=绿、下架=灰、沽清=黄
  var STATUS_CLASS = { '上架': 'st-free', '下架': 'st-stopped', '沽清': 'st-cleaning' };

  function S() { return root.RMStore; }
  function all() { return S().state.dishes; }

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 默认排序：分类顺序 → sort 升序 → id 兜底 */
  function byOrder(a, b) {
    var ca = CATEGORIES.indexOf(a.category), cb = CATEGORIES.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    if (a.sort !== b.sort) return (a.sort || 0) - (b.sort || 0);
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  // 校验助手：通过返回整理后的值，不通过返回 null
  function validPrice(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.round(n) : null;
  }
  function validSpicy(v) {
    var n = Number(v);
    return (n === 0 || n === 1 || n === 2 || n === 3) ? n : null;
  }

  var M = {
    CATEGORIES: CATEGORIES,
    STATUSES: STATUSES,
    SPICY: SPICY,

    /* list(filter?)：按分类/状态过滤，默认按分类 + sort 排序 */
    list: function (filter) {
      var f = filter || {};
      return all().filter(function (d) {
        return (!f.category || d.category === f.category) && (!f.status || d.status === f.status);
      }).sort(byOrder);
    },

    getById: function (id) {
      var arr = all();
      for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
      return null;
    },

    /* id 自动编 D + 三位序号（按现存最大号 +1） */
    nextId: function () {
      var max = 0;
      all().forEach(function (d) {
        var m = /^D(\d+)$/.exec(d.id);
        if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
      });
      return 'D' + pad3(max + 1);
    },

    /* add(dish)：name 必填、price > 0；返回 {ok, dish} / {ok:false, reason} */
    add: function (dish) {
      if (!dish || typeof dish !== 'object') return { ok: false, reason: '缺少菜品数据' };
      var name = typeof dish.name === 'string' ? dish.name.trim() : '';
      if (!name) return { ok: false, reason: '菜名必填' };
      var price = validPrice(dish.price);
      if (price === null) return { ok: false, reason: '价格必须大于 0（单位：分）' };
      var category = dish.category || CATEGORIES[0];
      if (CATEGORIES.indexOf(category) === -1) return { ok: false, reason: '未知分类：' + category };
      var spicy = dish.spicy === undefined || dish.spicy === '' ? 0 : validSpicy(dish.spicy);
      if (spicy === null) return { ok: false, reason: '辣度只能是 0–3（不辣/微辣/中辣/特辣）' };
      var status = dish.status || '上架';
      if (STATUSES.indexOf(status) === -1) return { ok: false, reason: '未知状态：' + status };
      var maxSort = 0;
      all().forEach(function (x) { if (x.category === category && (x.sort || 0) > maxSort) maxSort = x.sort || 0; });
      var d = {
        id: M.nextId(), name: name, category: category, price: price,
        spec: dish.spec === undefined || dish.spec === '' ? '例' : String(dish.spec),
        spicy: spicy, status: status, desc: dish.desc === undefined ? '' : String(dish.desc),
        sort: maxSort + 1
      };
      all().push(d);
      S().save();
      return { ok: true, dish: d };
    },

    /* update(id, patch)：整体校验通过才落修改，避免半套脏数据 */
    update: function (id, patch) {
      var d = M.getById(id);
      if (!d) return { ok: false, reason: '菜品 ' + id + ' 不存在' };
      if (!patch || typeof patch !== 'object') return { ok: false, reason: '缺少修改内容' };
      var next = {};
      if (patch.name !== undefined) {
        var name = typeof patch.name === 'string' ? patch.name.trim() : '';
        if (!name) return { ok: false, reason: '菜名必填' };
        next.name = name;
      }
      if (patch.price !== undefined) {
        var price = validPrice(patch.price);
        if (price === null) return { ok: false, reason: '价格必须大于 0（单位：分）' };
        next.price = price;
      }
      if (patch.spec !== undefined) next.spec = patch.spec === '' ? '例' : String(patch.spec);
      if (patch.spicy !== undefined) {
        var spicy = validSpicy(patch.spicy);
        if (spicy === null) return { ok: false, reason: '辣度只能是 0–3（不辣/微辣/中辣/特辣）' };
        next.spicy = spicy;
      }
      if (patch.category !== undefined) {
        if (CATEGORIES.indexOf(patch.category) === -1) return { ok: false, reason: '未知分类：' + patch.category };
        next.category = patch.category;
      }
      if (patch.desc !== undefined) next.desc = String(patch.desc);
      if (patch.sort !== undefined) {
        var sort = Number(patch.sort);
        if (!isFinite(sort)) return { ok: false, reason: '排序值必须是数字' };
        next.sort = Math.round(sort);
      }
      Object.keys(next).forEach(function (k) { d[k] = next[k]; });
      S().save();
      return { ok: true, dish: d };
    },

    /* setStatus：三态随时互切（与餐桌的流转矩阵不同，菜品无顺序约束） */
    setStatus: function (id, status) {
      var d = M.getById(id);
      if (!d) return { ok: false, reason: '菜品 ' + id + ' 不存在' };
      if (STATUSES.indexOf(status) === -1) return { ok: false, reason: '未知状态：' + status };
      d.status = status;
      S().save();
      return { ok: true, dish: d };
    },

    /* chunk 3 点餐时用：只有「上架」的菜可以点 */
    isAvailable: function (id) {
      var d = M.getById(id);
      return !!d && d.status === '上架';
    },

    categories: function () {
      return CATEGORIES.map(function (c) {
        return { name: c, count: all().filter(function (d) { return d.category === c; }).length };
      });
    },

    /* search(keyword)：按菜名模糊查，空白关键字返回空数组 */
    search: function (keyword) {
      var kw = typeof keyword === 'string' ? keyword.trim() : '';
      if (!kw) return [];
      return all().filter(function (d) { return d.name.indexOf(kw) !== -1; }).sort(byOrder);
    }
  };

  /* ---------- 菜品管理页 ---------- */
  var ui = { category: '全部', status: '全部', keyword: '', adding: false, editing: null, error: '', notice: '' };

  function opt(list, cur) {
    return list.map(function (v) {
      return '<option' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>';
    }).join('');
  }

  function spicyOptions(cur) {
    return SPICY.map(function (s, i) {
      return '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
  }

  function fieldVal(el, attr, key) {
    var n = el.querySelector('[' + attr + '="' + key + '"]');
    return n ? n.value : '';
  }

  function addFormHtml() {
    return '<span class="inline-form">' +
      '<label>菜名 <input type="text" data-f="name"></label>' +
      '<label>分类 <select data-f="category">' + opt(CATEGORIES, CATEGORIES[0]) + '</select></label>' +
      '<label>价格(元) <input type="number" min="0.01" step="0.01" data-f="price"></label>' +
      '<label>规格 <input type="text" data-f="spec" value="例"></label>' +
      '<label>辣度 <select data-f="spicy">' + spicyOptions(0) + '</select></label>' +
      '<label>简介 <input type="text" data-f="desc"></label>' +
      '<button type="button" class="btn btn-primary" data-act="add-ok">保存</button>' +
      '<button type="button" class="btn" data-act="add-cancel">取消</button></span>';
  }

  function editFormHtml(d) {
    return '<span class="inline-form">' +
      '<label>菜名 <input type="text" data-e="name" value="' + esc(d.name) + '"></label>' +
      '<label>价格(元) <input type="number" min="0.01" step="0.01" data-e="price" value="' + root.Y.toYuan(d.price) + '"></label>' +
      '<label>规格 <input type="text" data-e="spec" value="' + esc(d.spec) + '"></label>' +
      '<label>辣度 <select data-e="spicy">' + spicyOptions(d.spicy) + '</select></label>' +
      '<label>简介 <input type="text" data-e="desc" value="' + esc(d.desc) + '"></label>' +
      '<button type="button" class="btn btn-primary" data-act="edit-ok" data-id="' + esc(d.id) + '">保存</button>' +
      '<button type="button" class="btn" data-act="edit-cancel" data-id="' + esc(d.id) + '">取消</button></span>';
  }

  function actionsHtml(d) {
    var id = esc(d.id);
    if (ui.editing === d.id) return editFormHtml(d);
    var h = '';
    STATUSES.forEach(function (st) {
      if (st !== d.status) h += '<button type="button" class="btn" data-act="st" data-id="' + id + '" data-status="' + st + '">转' + st + '</button>';
    });
    h += '<button type="button" class="btn" data-act="edit" data-id="' + id + '">编辑</button>';
    return h;
  }

  M.render = function (el) {
    var Y = root.Y;
    var f = {};
    if (ui.category !== '全部') f.category = ui.category;
    if (ui.status !== '全部') f.status = ui.status;
    var rows = M.list(f);
    if (ui.keyword) rows = rows.filter(function (d) { return d.name.indexOf(ui.keyword) !== -1; });

    var catChips = M.categories().map(function (c) {
      return '<span class="chip">' + esc(c.name) + ' · ' + c.count + ' 道</span>';
    }).join('');

    var body = rows.map(function (d) {
      return '<tr>' +
        '<td class="mono">' + esc(d.id) + '</td>' +
        '<td>' + esc(d.name) + '</td>' +
        '<td>' + esc(d.category) + '</td>' +
        '<td class="num">' + Y(d.price) + '</td>' +
        '<td>' + esc(d.spec) + '</td>' +
        '<td>' + SPICY[d.spicy || 0] + '</td>' +
        '<td>' + esc(d.desc) + '</td>' +
        '<td><span class="tag ' + STATUS_CLASS[d.status] + '">' + esc(d.status) + '</span></td>' +
        '<td class="actions">' + actionsHtml(d) + '</td>' +
        '</tr>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>菜品管理</h2><div class="chips">' + catChips + '</div></div>' +
      '<div class="toolbar">' +
      '<label>分类 <select data-filter="category">' + opt(['全部'].concat(CATEGORIES), ui.category) + '</select></label>' +
      '<label>状态 <select data-filter="status">' + opt(['全部'].concat(STATUSES), ui.status) + '</select></label>' +
      '<input type="search" data-kw placeholder="按菜名搜索" value="' + esc(ui.keyword) + '">' +
      '<button type="button" class="btn" data-act="search">搜索</button>' +
      '<button type="button" class="btn btn-primary" data-act="add">新增菜品</button>' +
      '<span class="muted">共 ' + rows.length + ' 道菜</span>' +
      (ui.adding ? addFormHtml() : '') +
      (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
      (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
      '</div>' +
      '<table class="grid"><thead><tr><th>编号</th><th>菜名</th><th>分类</th><th class="num">价格</th><th>规格</th>' +
      '<th>辣度</th><th>简介</th><th>状态</th><th>操作</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="9" class="empty">没有符合条件的菜品</td></tr>') + '</tbody></table>';

    el.onchange = function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-filter');
      if (!f) return;
      ui[f] = e.target.value;
      M.render(el);
    };
    el.onkeydown = function (e) {
      if (e.key === 'Enter' && e.target.getAttribute && e.target.hasAttribute('data-kw')) {
        ui.keyword = e.target.value;
        M.render(el);
      }
    };
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id'), res = null;
      ui.error = '';
      ui.notice = '';
      if (act === 'add') { ui.adding = true; M.render(el); return; }
      if (act === 'add-cancel') { ui.adding = false; M.render(el); return; }
      if (act === 'edit') { ui.editing = id; M.render(el); return; }
      if (act === 'edit-cancel') { ui.editing = null; M.render(el); return; }
      if (act === 'search') {
        var inp = el.querySelector('input[data-kw]');
        ui.keyword = inp ? inp.value : '';
        M.render(el);
        return;
      }
      if (act === 'st') {
        res = M.setStatus(id, b.getAttribute('data-status'));
        if (res.ok) ui.notice = res.dish.id + ' 已改为「' + res.dish.status + '」';
      } else if (act === 'add-ok') {
        var priceCents = Y.toCents(fieldVal(el, 'data-f', 'price'));
        if (isNaN(priceCents) || priceCents <= 0) {
          ui.error = '请填写正确的价格（元）';
          M.render(el);
          return;
        }
        res = M.add({
          name: fieldVal(el, 'data-f', 'name'),
          category: fieldVal(el, 'data-f', 'category'),
          price: priceCents,
          spec: fieldVal(el, 'data-f', 'spec'),
          spicy: Number(fieldVal(el, 'data-f', 'spicy') || 0),
          desc: fieldVal(el, 'data-f', 'desc')
        });
        if (res.ok) { ui.adding = false; ui.notice = res.dish.id + ' ' + res.dish.name + ' 已新增'; }
      } else if (act === 'edit-ok') {
        var patch = {
          name: fieldVal(el, 'data-e', 'name'),
          spec: fieldVal(el, 'data-e', 'spec'),
          spicy: Number(fieldVal(el, 'data-e', 'spicy') || 0),
          desc: fieldVal(el, 'data-e', 'desc')
        };
        var priceText = fieldVal(el, 'data-e', 'price');
        if (priceText !== '') {
          var cents = Y.toCents(priceText);
          if (isNaN(cents) || cents <= 0) {
            ui.error = '请填写正确的价格（元）';
            M.render(el);
            return;
          }
          patch.price = cents;
        }
        res = M.update(id, patch);
        if (res.ok) { ui.editing = null; ui.notice = res.dish.name + ' 已保存'; }
      }
      if (res && !res.ok) ui.error = res.reason;
      M.render(el);
    };
  };

  root.RMMenu = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : globalThis);
