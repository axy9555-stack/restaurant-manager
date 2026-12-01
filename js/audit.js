/* 云栖饭店 · 审计日志：RMAudit（数据 API + 审计页）。依赖 RMStore。
   审计记录 { id: 'AU-YYYYMMDD-NNN', time, user(settings.operator), action, target, detail }。 */
(function (root) {
  'use strict';

  function S() { return root.RMStore; }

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

  function all() { return S().state.auditLog; }

  function nextId() {
    var p = 'AU-' + S().state.settings.bizDate.replace(/-/g, '') + '-';
    var max = 0;
    all().forEach(function (x) {
      if (x && typeof x.id === 'string' && x.id.indexOf(p) === 0) {
        var n = parseInt(x.id.slice(p.length), 10);
        if (isFinite(n) && n > max) max = n;
      }
    });
    return p + pad3(max + 1);
  }

  var A = {
    /* log(action, target, detail)：写一条审计记录并保存 */
    log: function (action, target, detail) {
      var rec = {
        id: nextId(),
        time: nowStamp(),
        user: S().state.settings.operator || '李前台',
        action: action,
        target: target === undefined || target === null ? '' : String(target),
        detail: detail === undefined || detail === null ? '' : String(detail)
      };
      all().push(rec);
      S().save();
      return { ok: true, record: rec };
    },

    /* query({ action?, user?, limit? })：按时间倒序 */
    query: function (opts) {
      opts = opts || {};
      var rows = all().filter(function (x) {
        return (!opts.action || x.action === opts.action) && (!opts.user || x.user === opts.user);
      }).slice().reverse();
      if (typeof opts.limit === 'number' && isFinite(opts.limit) && opts.limit >= 0) {
        rows = rows.slice(0, opts.limit);
      }
      return rows;
    },

    /* renderAudit(el)：审计日志表（新→旧） */
    renderAudit: function (el) {
      var rows = A.query();
      var body = rows.length ? rows.map(function (x) {
        return '<tr><td class="mono">' + esc(x.time) + '</td><td>' + esc(x.user) + '</td>' +
          '<td class="mono">' + esc(x.action) + '</td><td class="mono">' + esc(x.target) + '</td>' +
          '<td>' + esc(x.detail) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="empty">暂无审计记录</td></tr>';

      el.innerHTML =
        '<div class="page-head"><h2>审计日志</h2><span class="muted">共 ' + rows.length + ' 条（按时间倒序，只读）</span></div>' +
        '<table class="grid"><thead><tr><th>时间</th><th>操作员</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>' +
        '<tbody>' + body + '</tbody></table>';
    }
  };

  root.RMAudit = A;
  if (typeof module !== 'undefined' && module.exports) module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
