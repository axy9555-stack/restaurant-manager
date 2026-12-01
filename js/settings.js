/* 云栖饭店 · 系统设置：RMSettings（设置页）。依赖 RMStore、RMRoles。
   营业日只读展示（改营业日会清空当日数据，不提供修改入口）；
   操作员可改并保存；当前角色下拉切换（RMRoles.setRole）；
   恢复演示数据：两步行内确认，5 秒内二次点击才执行（清 localStorage 并刷新页面）。 */
(function (root) {
  'use strict';

  var SCRIPT_VERSION = '20261201i'; // 与 index.html 各 script 的 ?v= 一致

  function S() { return root.RMStore; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 恢复演示数据：清 localStorage 并刷新（Node 环境无 location 则只清数据） */
  function resetDemo() {
    try { root.localStorage.clear(); } catch (e) { /* ignore */ }
    if (root.location && typeof root.location.reload === 'function') root.location.reload();
  }

  var R = {
    SCRIPT_VERSION: SCRIPT_VERSION,

    renderSettings: function (el) {
      var ui = R._ui || (R._ui = { error: '', notice: '', confirming: false, deadline: 0 });
      var st = S().state.settings;
      var roles = root.RMRoles;
      var confirmVisible = ui.confirming && Date.now() < ui.deadline;

      var roleOptions = roles ? Object.keys(roles.ROLES) : [];
      var roleHtml = roleOptions.map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === roles.currentRole() ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');

      el.innerHTML =
        '<div class="page-head"><h2>系统设置</h2></div>' +
        '<div class="toolbar">' +
        (ui.notice ? '<span class="notice" role="status">' + esc(ui.notice) + '</span>' : '') +
        (ui.error ? '<span class="inline-error" role="alert">' + esc(ui.error) + '</span>' : '') +
        '</div>' +
        '<div class="area"><h3>基础信息</h3>' +
        '<div style="margin-bottom:8px">营业日 <b>' + esc(st.bizDate) + '</b>' +
        ' <span class="muted">（只读：修改营业日会清空当日数据，不提供修改入口）</span></div>' +
        '<span class="inline-form"><label>操作员 <input type="text" data-set-operator value="' + esc(st.operator) + '"></label>' +
        '<button type="button" class="btn btn-primary" data-act="op-save">保存操作员</button></span>' +
        '<div style="margin-top:10px" class="muted">种子版本 SEED_VERSION ' + esc(S().SEED_VERSION) +
        ' · 脚本版本 ?v=' + esc(R.SCRIPT_VERSION) + '</div>' +
        '</div>' +
        '<div class="area"><h3>当前角色</h3><span class="inline-form">' +
        '<label>角色 <select data-set-role>' + roleHtml + '</select></label>' +
        '<span class="muted">当前：' + esc(roles ? roles.currentRole() : '—') + '</span></span>' +
        '<div class="muted" style="margin-top:6px">切换后立即保存，影响各页面的权限判断（详见「权限角色」页）。</div>' +
        '</div>' +
        '<div class="area"><h3>恢复演示数据</h3>' +
        '<button type="button" class="btn ' + (confirmVisible ? 'btn-primary' : '') + '" data-act="reset">' +
        (confirmVisible ? '确认恢复？再点一次执行' : '恢复演示数据') + '</button>' +
        '<div class="muted" style="margin-top:6px">将清空本浏览器里的所有业务数据（含点单、结账、会员、库存），并按种子重建。' +
        (confirmVisible ? ' 5 秒内再点一次确认执行。' : '') + '</div>' +
        '</div>';

      el.onchange = function (e) {
        if (e.target.getAttribute && e.target.getAttribute('data-set-role') !== null) {
          var res = roles.setRole(e.target.value);
          ui.error = res.ok ? '' : res.reason;
          ui.notice = res.ok ? '当前角色已切换为「' + res.role + '」' : '';
          R.renderSettings(el);
        }
      };
      el.onclick = function (e) {
        var b = e.target.closest ? e.target.closest('button[data-act]') : null;
        if (!b) return;
        var act = b.getAttribute('data-act');
        ui.error = '';
        ui.notice = '';
        if (act === 'op-save') {
          var input = el.querySelector('[data-set-operator]');
          var name = input ? input.value.trim() : '';
          if (!name) {
            ui.error = '操作员姓名不能为空';
          } else {
            S().state.settings.operator = name;
            S().save();
            ui.notice = '操作员已保存为「' + name + '」';
          }
          R.renderSettings(el);
          return;
        }
        if (act === 'reset') {
          var now = Date.now();
          if (ui.confirming && now < ui.deadline) {
            // 二次确认命中：清数据并刷新（浏览器 reload，Node 测试环境只清数据）
            ui.confirming = false;
            ui.deadline = 0;
            resetDemo();
            return;
          }
          ui.confirming = true;
          ui.deadline = now + 5000;
          R.renderSettings(el);
          return;
        }
      };
    },

    /* 供测试复位内部确认状态 */
    _resetUi: function () {
      R._ui = { error: '', notice: '', confirming: false, deadline: 0 };
    }
  };

  root.RMSettings = R;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
