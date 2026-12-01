/* 云栖饭店 · 权限角色：RMRoles（数据 API + 角色页）。依赖 RMStore。
   6 个角色：店长（全部权限）、前台（开台/点餐/收银/会员）、后厨（后厨出菜/库存查看）、
   收银（收银/发票/挂账）、财务（报表/库存/发票）、审计（只读：报表 + 审计日志）。
   当前角色存于 settings.role（默认 '店长'），切换只改该字段并保存。 */
(function (root) {
  'use strict';

  function S() { return root.RMStore; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 权限点目录 */
  var PERMS = [
    'tables.open', 'order.add', 'order.submit', 'kitchen.serve', 'kitchen.urge',
    'billing.checkout', 'billing.invoice', 'billing.hang',
    'member.add', 'member.topup', 'stock.purchase', 'stock.view',
    'reports.view', 'audit.view', 'roles.switch'
  ];

  var ROLES = {
    '店长': PERMS.slice(),
    '前台': ['tables.open', 'order.add', 'order.submit', 'billing.checkout', 'billing.hang', 'member.add', 'member.topup'],
    '后厨': ['kitchen.serve', 'kitchen.urge', 'stock.view'],
    '收银': ['billing.checkout', 'billing.invoice', 'billing.hang'],
    '财务': ['reports.view', 'stock.view', 'stock.purchase', 'billing.invoice'],
    '审计': ['reports.view', 'audit.view']
  };

  var R = {
    PERMS: PERMS,
    ROLES: ROLES,

    /* currentRole()：settings.role，默认 '店长' */
    currentRole: function () {
      var role = S().state.settings.role;
      return ROLES[role] ? role : '店长';
    },

    /* setRole(name)：切换当前角色并保存 */
    setRole: function (name) {
      if (!ROLES[name]) return { ok: false, reason: '未知角色：' + name };
      S().state.settings.role = name;
      S().save();
      return { ok: true, role: name };
    },

    /* can(action)：当前角色是否拥有该权限点 */
    can: function (action) {
      var perms = ROLES[R.currentRole()];
      return !!perms && perms.indexOf(action) !== -1;
    }
  };

  /* ---------- 角色页 ---------- */
  R.renderRoles = function (el) {
    var ui0 = R._ui || (R._ui = { error: '', notice: '' });
    var cur = R.currentRole();
    var rows = Object.keys(ROLES).map(function (name) {
      var isCur = name === cur;
      var perms = ROLES[name];
      var label = name === '审计'
        ? '只读：报表查看 + 审计日志查看，其它一律无权'
        : perms.map(function (p) { return p; }).join('、');
      return '<tr' + (isCur ? ' style="background:#fdf3cf"' : '') + '>' +
        '<td><b>' + esc(name) + '</b>' + (isCur ? ' <span class="tag st-busy">当前角色</span>' : '') + '</td>' +
        '<td class="mono">' + perms.length + ' 项</td>' +
        '<td>' + esc(label) + '</td>' +
        '<td class="actions">' + (isCur ? '' : '<button type="button" class="btn" data-act="switch" data-oid="' + esc(name) + '">切换为该角色</button>') + '</td>' +
        '</tr>';
    }).join('');

    el.innerHTML =
      '<div class="page-head"><h2>权限角色</h2></div>' +
      '<div class="toolbar">' +
      '<label>当前角色 <select data-filter="role">' +
      Object.keys(ROLES).map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('') +
      '</select></label>' +
      '<span class="muted">切换只改 settings.role 并保存</span>' +
      (ui0.notice ? '<span class="notice" role="status">' + esc(ui0.notice) + '</span>' : '') +
      (ui0.error ? '<span class="inline-error" role="alert">' + esc(ui0.error) + '</span>' : '') +
      '</div>' +
      '<table class="grid"><thead><tr><th>角色</th><th>权限数</th><th>权限点</th><th>操作</th></tr></thead><tbody>' +
      rows + '</tbody></table>';

    el.onchange = function (e) {
      if (e.target.getAttribute && e.target.getAttribute('data-filter') === 'role') {
        var res = R.setRole(e.target.value);
        ui0.error = res.ok ? '' : res.reason;
        ui0.notice = res.ok ? '已切换为「' + res.role + '」' : '';
        R.renderRoles(el);
      }
    };
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act="switch"]') : null;
      if (!b) return;
      var res = R.setRole(b.getAttribute('data-oid'));
      ui0.error = res.ok ? '' : res.reason;
      ui0.notice = res.ok ? '已切换为「' + res.role + '」' : '';
      R.renderRoles(el);
    };
  };

  root.RMRoles = R;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
