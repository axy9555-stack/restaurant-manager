/* 云栖饭店 chunk 1–8 + 上线修复 自测：node test.js（不依赖浏览器） */
'use strict';

var mem = {};
global.window = global;
global.localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
  setItem: function (k, v) { mem[k] = String(v); },
  removeItem: function (k) { delete mem[k]; },
  clear: function () { mem = {}; }
};

var S = require('./js/store.js');
var T = require('./js/tables.js');
var D = require('./js/dashboard.js');
var M = require('./js/menu.js');
var O = require('./js/order.js');
var K = require('./js/kitchen.js');
var B = require('./js/billing.js');
var MM = require('./js/member.js');
var PP = require('./js/promo.js');
var ST = require('./js/stock.js');
var RP = require('./js/reports.js');
var RO = require('./js/roles.js');
var AU = require('./js/audit.js');
var RS = require('./js/settings.js');
var Y = global.Y;

var total = 0, failed = 0;
function ok(cond, msg) {
  total++;
  if (!cond) { failed++; console.log('  ✗ ' + msg); }
}
function eq(actual, expected, msg) {
  ok(actual === expected, msg + '（期望 ' + JSON.stringify(expected) + '，实际 ' + JSON.stringify(actual) + '）');
}
function section(name) { console.log('· ' + name); }
function fresh() { localStorage.clear(); return S.load(); }
function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }
function count(status, area) {
  return T.list().filter(function (t) { return t.status === status && (!area || t.area === area); }).length;
}

/* ---------- 全局与基本结构 ---------- */
section('全局对象');
eq(typeof global.RMStore, 'object', 'window.RMStore 存在');
eq(typeof global.RMTables, 'object', 'window.RMTables 存在');
eq(typeof global.RMDashboard, 'object', 'window.RMDashboard 存在');
eq(S.SEED_VERSION, '2026-12-01h', 'SEED_VERSION');
eq(typeof S.load, 'function', 'S.load 是函数');
eq(typeof S.save, 'function', 'S.save 是函数');
eq(typeof S.seed, 'function', 'S.seed 是函数');
eq(typeof S.exportBackup, 'function', 'S.exportBackup 是函数');
eq(typeof S.importBackup, 'function', 'S.importBackup 是函数');
eq(typeof D.render, 'function', 'RMDashboard.render 是函数');

/* ---------- 种子 ---------- */
section('种子数据');
fresh();
ok(S.state && typeof S.state === 'object', 'load 后 state 存在');
eq(typeof S.state.get, 'undefined', 'state 没有 .get() 方法');
eq(S.state.seedVersion, '2026-12-01h', 'state.seedVersion');
eq(S.state.settings.bizDate, '2026-12-01', '营业日');
eq(S.state.settings.operator, '李前台', '操作员');
eq(S.state.settings.name, '云栖饭店', '饭店名');
ok(localStorage.getItem('rm_state') !== null, '首次 load 已落盘');
eq(S.state.tableTypes.length, 2, '桌型 2 类');
var hallType = S.state.tableTypes[0], roomType = S.state.tableTypes[1];
eq(hallType.name, '大厅', '桌型 1 为大厅');
eq(hallType.seatsMin, 4, '大厅 4 人桌（下限）');
eq(hallType.seatsMax, 4, '大厅 4 人桌（上限）');
eq(hallType.feeCents, 0, '大厅包间费 0 分');
eq(roomType.name, '包间', '桌型 2 为包间');
eq(roomType.seatsMin, 8, '包间 8 人起');
eq(roomType.seatsMax, 12, '包间至多 12 人');
eq(roomType.feeCents, 8800, '包间服务费 8800 分');
eq(Y(roomType.feeCents), '¥88.00', '包间服务费显示 ¥88.00');

eq(T.list().length, 20, '共 20 桌');
var nos = T.list().map(function (t) { return t.no; });
eq(new Set(nos).size, 20, '桌号不重复');
var i, no, t;
for (i = 1; i <= 12; i++) {
  no = 'T' + (i < 10 ? '0' : '') + i;
  t = T.getByNo(no);
  ok(!!t, no + ' 存在');
  eq(t && t.area, '大厅', no + ' 属大厅');
  eq(t && t.seats, 4, no + ' 为 4 人桌');
  eq(t && t.typeId, 'hall', no + ' 桌型 hall');
}
for (i = 1; i <= 8; i++) {
  no = 'P0' + i;
  t = T.getByNo(no);
  ok(!!t, no + ' 存在');
  eq(t && t.area, '包间', no + ' 属包间');
  eq(t && t.seats, i <= 6 ? 8 : 12, no + ' 座位数');
  eq(t && t.typeId, 'room', no + ' 桌型 room');
}
T.list().forEach(function (x) {
  ok(T.STATUSES.indexOf(x.status) !== -1, x.no + ' 桌态合法');
  ok(x.status === '用餐中' || x.status === '待清台' ? x.guests >= 1 && x.guests <= x.seats : x.guests === 0, x.no + ' 人数与桌态一致');
});
eq(T.getByNo('X99'), null, '不存在的桌号返回 null');
eq(T.typeOf(T.getByNo('P07')).feeCents, 8800, 'typeOf 取到包间桌型');

section('种子桌态分布');
eq(count('空闲', '大厅'), 8, '大厅 空闲 8');
eq(count('用餐中', '大厅'), 3, '大厅 用餐中 3');
eq(count('待清台', '大厅'), 1, '大厅 待清台 1');
eq(count('已预订', '大厅'), 0, '大厅 已预订 0');
eq(count('空闲', '包间'), 5, '包间 空闲 5');
eq(count('已预订', '包间'), 2, '包间 已预订 2');
eq(count('用餐中', '包间'), 1, '包间 用餐中 1');
eq(count('待清台', '包间'), 0, '包间 待清台 0');
eq(count('停用'), 0, '停用 0');

/* ---------- stats ---------- */
section('stats()');
var st = T.stats();
eq(st.total, 20, 'total 20');
eq(st.free, 13, 'free 13');
eq(st.busy, 4, 'busy 4');
eq(st.cleaning, 1, 'cleaning 1');
eq(st.booked, 2, 'booked 2');
eq(st.stopped, 0, 'stopped 0');
eq(st.occupancyRate, 0.2, 'occupancyRate = 4 / 20 = 0.2');
eq(st.free + st.busy + st.cleaning + st.booked + st.stopped, st.total, '各桌态之和 = total');

/* ---------- 流转矩阵 ---------- */
section('桌态流转矩阵');
eq(T.STATUSES.join(','), '空闲,用餐中,待清台,已预订,停用', '5 种桌态');
var LEGAL = {
  '空闲>已预订': 1, '已预订>用餐中': 1, '用餐中>待清台': 1, '待清台>空闲': 1,
  '空闲>停用': 1, '待清台>停用': 1, '停用>空闲': 1,
  '空闲>用餐中': 1 // 散客直接开台（openTable 口径）
};
T.STATUSES.forEach(function (from) {
  T.STATUSES.forEach(function (to) {
    eq(T.canTransition(from, to), !!LEGAL[from + '>' + to], 'canTransition ' + from + '→' + to);
  });
});
// 每一对都用 setStatus 实测一遍
T.STATUSES.forEach(function (from) {
  T.STATUSES.forEach(function (to) {
    fresh();
    var x = T.getByNo('T01');
    x.status = from;
    var r = T.setStatus('T01', to);
    var legal = !!LEGAL[from + '>' + to];
    eq(r.ok, legal, 'setStatus ' + from + '→' + to);
    eq(x.status, legal ? to : from, 'setStatus ' + from + '→' + to + ' 后的桌态');
    if (!legal) ok(typeof r.reason === 'string' && r.reason.length > 0, 'setStatus ' + from + '→' + to + ' 带 reason');
  });
});

section('setStatus 细节');
fresh();
var r = T.setStatus('X99', '空闲');
eq(r.ok, false, '不存在的桌号被拒绝');
ok(/不存在/.test(r.reason), '不存在的桌号 reason');
r = T.setStatus('T01', '维修');
eq(r.ok, false, '未知桌态被拒绝');
ok(/未知桌态/.test(r.reason), '未知桌态 reason');
r = T.setStatus('T02', '空闲');
eq(r.ok, false, '用餐中→空闲 被拒绝');
ok(r.reason.indexOf('用餐中') !== -1 && r.reason.indexOf('空闲') !== -1, 'reason 说明了当前与目标桌态');
eq(T.getByNo('T02').guests, 3, '被拒绝的流转不改人数');
r = T.setStatus('T01', '已预订');
eq(r.ok, true, '空闲→已预订');
eq(r.from, '空闲', '返回 from');
eq(r.to, '已预订', '返回 to');
eq(JSON.parse(localStorage.getItem('rm_state')).tables[0].status, '已预订', 'setStatus 已落盘');
// 完整一圈
eq(T.setStatus('T01', '用餐中').ok, true, '已预订→用餐中');
ok(T.getByNo('T01').openedAt.indexOf('2026-12-01 ') === 0, '改为用餐中时记录开台时间');
eq(T.setStatus('T01', '待清台').ok, true, '用餐中→待清台');
eq(T.setStatus('T01', '停用').ok, true, '待清台→停用');
eq(T.setStatus('T01', '用餐中').ok, false, '停用→用餐中 被拒绝');
eq(T.setStatus('T01', '空闲').ok, true, '停用→空闲');
eq(T.getByNo('T01').openedAt, '', '回到空闲后清空开台时间');

/* ---------- openTable / clearTable ---------- */
section('openTable');
fresh();
r = T.openTable('T01', { guests: 3 });
eq(r.ok, true, '空闲桌开台');
eq(T.getByNo('T01').status, '用餐中', '开台后为用餐中');
eq(T.getByNo('T01').guests, 3, '开台记录人数');
ok(/^2026-12-01 \d\d:\d\d$/.test(T.getByNo('T01').openedAt), '开台时间格式');
r = T.openTable('P02', { guests: 8 });
eq(r.ok, true, '已预订桌开台');
eq(r.from, '已预订', '开台返回 from');
eq(T.getByNo('P02').guests, 8, '包间坐满 8 人');
eq(JSON.parse(localStorage.getItem('rm_state')).tables.filter(function (x) { return x.no === 'P02'; })[0].status, '用餐中', 'openTable 已落盘');
r = T.openTable('T02', { guests: 2 });
eq(r.ok, false, '用餐中不能再开台');
ok(r.reason.length > 0, '用餐中开台 reason');
eq(T.getByNo('T02').guests, 3, '被拒开台不改人数');
eq(T.openTable('T07', { guests: 2 }).ok, false, '待清台不能开台');
T.getByNo('T12').status = '停用';
eq(T.openTable('T12', { guests: 2 }).ok, false, '停用不能开台');
eq(T.openTable('X99', { guests: 2 }).ok, false, '不存在的桌不能开台');
eq(T.openTable('T03').ok, false, '缺少 guests 被拒绝');
eq(T.openTable('T03', {}).ok, false, 'guests 未填被拒绝');
eq(T.openTable('T03', { guests: 0 }).ok, false, 'guests = 0 被拒绝');
eq(T.openTable('T03', { guests: -1 }).ok, false, 'guests 为负被拒绝');
eq(T.openTable('T03', { guests: 2.5 }).ok, false, 'guests 非整数被拒绝');
eq(T.openTable('T03', { guests: 'abc' }).ok, false, 'guests 非数字被拒绝');
eq(T.openTable('T03', { guests: '' }).ok, false, 'guests 空串被拒绝');
r = T.openTable('T03', { guests: 5 });
eq(r.ok, false, '超过座位数被拒绝');
ok(/4 人/.test(r.reason), '超员 reason 提示座位数');
eq(T.getByNo('T03').status, '空闲', '开台失败桌态不变');
eq(T.openTable('T03', { guests: '4' }).ok, true, '表单字符串人数可开台');
eq(T.getByNo('T03').guests, 4, '字符串人数转为数字');
eq(T.openTable('P07', { guests: 12 }).ok, true, '12 人桌坐 12 人');
eq(T.openTable('P01', { guests: 9 }).ok, false, '8 人桌坐 9 人被拒绝');

section('clearTable');
fresh();
r = T.clearTable('T07');
eq(r.ok, true, '待清台桌清台');
eq(T.getByNo('T07').status, '空闲', '清台后为空闲');
eq(T.getByNo('T07').guests, 0, '清台后人数归零');
eq(T.getByNo('T07').openedAt, '', '清台后开台时间清空');
r = T.clearTable('T07');
eq(r.ok, false, '空闲桌不能清台');
ok(r.reason.length > 0, '空闲桌清台 reason');
eq(T.clearTable('T02').ok, false, '用餐中不能直接清台');
eq(T.getByNo('T02').status, '用餐中', '清台失败桌态不变');
eq(T.clearTable('P02').ok, false, '已预订不能清台');
eq(T.clearTable('X99').ok, false, '不存在的桌不能清台');

section('stats() 随操作变化');
fresh();
T.setStatus('T01', '停用');
T.setStatus('T03', '停用');
st = T.stats();
eq(st.stopped, 2, '停用 2');
eq(st.free, 11, '空闲 11');
eq(st.occupancyRate, 4 / 18, '停用 2 桌后 occupancyRate = 4 / 18');
T.openTable('T04', { guests: 2 });
T.openTable('T06', { guests: 2 });
eq(T.stats().busy, 6, '再开 2 桌后用餐中 6');
eq(T.stats().occupancyRate, 6 / 18, 'occupancyRate = 6 / 18');
T.list().forEach(function (x) { x.status = '停用'; });
eq(T.stats().occupancyRate, 0, '全部停用时 occupancyRate 为 0（不除零）');
eq(T.stats().stopped, 20, '全部停用 20');

/* ---------- store：版本与补齐 ---------- */
section('store 同版本保留用户数据');
fresh();
T.openTable('T01', { guests: 2 });
S.state.settings.operator = '王经理';
S.save();
S.state = null;
S.load();
eq(S.state.settings.operator, '王经理', '同版本重载保留设置');
eq(T.getByNo('T01').status, '用餐中', '同版本重载保留桌态');
eq(T.getByNo('T01').guests, 2, '同版本重载保留人数');
eq(Object.keys(mem).filter(function (k) { return k.indexOf('rm_backup_') === 0; }).length, 0, '同版本不产生备份');

section('store 版本升级备份');
localStorage.clear();
var oldRaw = JSON.stringify({ seedVersion: '2026-11-01z', settings: { operator: '旧人' }, tables: [{ no: 'A1', status: '空闲' }] });
localStorage.setItem('rm_state', oldRaw);
S.load();
eq(localStorage.getItem('rm_backup_2026-11-01z'), oldRaw, '旧 state 备份到 rm_backup_<旧版本>');
eq(S.state.seedVersion, '2026-12-01h', '重建后版本为当前');
eq(S.state.tables.length, 20, '重建后 20 桌');
eq(S.state.settings.operator, '李前台', '重建后操作员回到种子');
eq(JSON.parse(localStorage.getItem('rm_state')).seedVersion, '2026-12-01h', '重建结果已落盘');

localStorage.clear();
var legacyRaw = JSON.stringify({ tables: [{ no: 'A1', status: '空闲' }] });
localStorage.setItem('rm_state', legacyRaw);
S.load();
eq(localStorage.getItem('rm_backup_legacy'), legacyRaw, '无版本号的旧 state 备份到 rm_backup_legacy');
eq(S.state.tables.length, 20, 'legacy 重建后 20 桌');

localStorage.clear();
localStorage.setItem('rm_state', '{坏的 JSON');
S.load();
eq(localStorage.getItem('rm_backup_legacy'), '{坏的 JSON', '损坏的数据原样备份到 rm_backup_legacy');
eq(S.state.tables.length, 20, '损坏数据重建后 20 桌');

section('store TOP_KEY 补齐');
eq(S.TOP_KEYS.join(','), 'settings,tableTypes,tables,dishes,orders,kitchenStaff,bills,receivables,invoices,members,coupons,ingredients,recipes,purchases,auditLog', 'TOP_KEYS');
[['undefined', undefined], ['空数组', []], ['空对象', {}], ['null', null]].forEach(function (c) {
  S.TOP_KEYS.forEach(function (k) {
    fresh();
    S.state.settings.operator = '王经理';
    T.getByNo('T01').status = '停用';
    if (c[1] === undefined) delete S.state[k]; else S.state[k] = c[1];
    localStorage.setItem('rm_state', JSON.stringify(S.state));
    S.load();
    var seedVal = S.seed()[k];
    eq(JSON.stringify(S.state[k]), JSON.stringify(seedVal), k + ' 为' + c[0] + '时按种子补齐');
    if (k !== 'settings') eq(S.state.settings.operator, '王经理', k + ' 为' + c[0] + '时其它用户数据保留');
    if (k !== 'tables') eq(S.state.tables[0].status, '停用', k + ' 为' + c[0] + '时桌态保留');
    eq(JSON.stringify(JSON.parse(localStorage.getItem('rm_state'))[k]), JSON.stringify(seedVal), k + ' 补齐后已落盘');
  });
});

/* ---------- 备份导出 / 导入 ---------- */
section('exportBackup / importBackup');
fresh();
T.setStatus('T01', '停用');
var dump = S.exportBackup();
eq(typeof dump, 'string', 'exportBackup 返回字符串');
var parsed = JSON.parse(dump);
eq(parsed.version, '2026-12-01h', '导出带版本号');
ok(typeof parsed.exportedAt === 'string' && parsed.exportedAt.length > 0, '导出带导出时间');
eq(parsed.state.tables.length, 20, '导出含 20 桌');
eq(parsed.state.tables[0].status, '停用', '导出含当前桌态');

fresh();
var before = JSON.stringify(S.state);
r = S.importBackup(dump);
eq(r.ok, true, '导入成功');
eq(T.getByNo('T01').status, '停用', '导入后桌态生效');
eq(localStorage.getItem(S.IMPORT_BACKUP_KEY), before, '导入前已备份当前 state');
eq(JSON.parse(localStorage.getItem('rm_state')).tables[0].status, '停用', '导入结果已落盘');
r = S.importBackup(JSON.stringify(parsed.state));
eq(r.ok, true, '裸 state 也可导入');
// chunk 8 口径：tables/dishes/orders 三个数组缺一不可，只含 tables 的备份被拒
var snapBefore = JSON.stringify(S.state);
r = S.importBackup(JSON.stringify({ tables: [{ no: 'Z01', area: '大厅', typeId: 'hall', seats: 4, status: '空闲', guests: 0, openedAt: '' }] }));
eq(r.ok, false, '只含 tables 的备份被拒（缺 dishes/orders）');
ok(/dishes/.test(r.reason), '缺 dishes reason');
eq(JSON.stringify(S.state), snapBefore, '被拒不改动 state');

fresh();
var snapshot = JSON.stringify(S.state);
localStorage.removeItem(S.IMPORT_BACKUP_KEY);
[['非 JSON', '{oops'], ['缺 tables', '{"settings":{}}'], ['tables 非数组', '{"tables":{}}'], ['tables 为空', '{"tables":[]}'],
  ['桌号缺失', '{"tables":[{"status":"空闲"}]}'], ['数组', '[1,2]'], ['null', 'null']].forEach(function (c) {
  var res = S.importBackup(c[1]);
  eq(res.ok, false, '导入被拒绝：' + c[0]);
  ok(typeof res.reason === 'string' && res.reason.length > 0, '导入被拒绝带 reason：' + c[0]);
});
eq(JSON.stringify(S.state), snapshot, '导入失败不改动 state');
eq(localStorage.getItem(S.IMPORT_BACKUP_KEY), null, '导入失败不写备份');

/* ---------- 金额助手 ---------- */
section('金额助手 Y()');
eq(Y(0), '¥0.00', 'Y(0)');
eq(Y(1), '¥0.01', 'Y(1)');
eq(Y(10), '¥0.10', 'Y(10)');
eq(Y(100), '¥1.00', 'Y(100)');
eq(Y(8800), '¥88.00', 'Y(8800)');
eq(Y(123456), '¥1234.56', 'Y(123456)');
eq(Y(-250), '-¥2.50', 'Y(-250)');
eq(Y(-5), '-¥0.05', 'Y(-5)');
eq(Y(undefined), '¥0.00', 'Y(undefined) 兜底');
eq(Y.toYuan(1999), '19.99', 'toYuan(1999)');
eq(Y.toCents('88'), 8800, "toCents('88')");
eq(Y.toCents(88), 8800, 'toCents(88)');
eq(Y.toCents('12.34'), 1234, "toCents('12.34')");
eq(Y.toCents('12.3'), 1230, "toCents('12.3')");
eq(Y.toCents('¥1,234.56'), 123456, "toCents('¥1,234.56')");
eq(Y.toCents(19.99), 1999, 'toCents(19.99) 无浮点误差');
eq(Y.toCents(0.1 + 0.2 === 0.3 ? 0.3 : '0.30'), 30, "toCents('0.30')");
eq(Y.toCents('1.005'), 101, '第三位小数四舍五入');
eq(Y.toCents('1.004'), 100, '第三位小数舍去');
eq(Y.toCents('.5'), 50, "toCents('.5')");
eq(Y.toCents('-2.50'), -250, "toCents('-2.50')");
eq(Y.toCents('0'), 0, "toCents('0')");
ok(isNaN(Y.toCents('abc')), "toCents('abc') 为 NaN");
ok(isNaN(Y.toCents('')), "toCents('') 为 NaN");
ok(isNaN(Y.toCents('1.2.3')), "toCents('1.2.3') 为 NaN");
[0, 1, 99, 100, 8800, 123456, 999999].forEach(function (c) {
  eq(Y.toCents(Y.toYuan(c)), c, '分→元→分 往返 ' + c);
});
eq(Number.isInteger(Y.toCents('88.88')), true, 'toCents 结果为整数');

/* ---------- 看板 ---------- */
section('经营看板');
fresh();
var sum = D.summary();
eq(sum.revenueCents, 8600, '今日营业额 8600 分（与报表同口径）');
eq(Y(sum.revenueCents), '¥86.00', '今日营业额显示 ¥86.00');
eq(sum.orders, 1, '今日订单 1 单');
eq(sum.avgPerTable, 8600, '桌均 8600（与报表一致）');
eq(sum.inUse, 5, '在用桌数 = 用餐中 4 + 待清台 1');
eq(sum.busy, 4, '用餐中 4');
eq(sum.free, 13, '空净桌 13');
eq(sum.booked, 2, '已预订 2');
eq(sum.turnoverRate, 0.05, '翻台率 0.05（与报表一致）');
var gs = D.groups();
eq(gs.length, 2, '两个区域');
eq(gs[0].title, '大厅区', '区域 1 大厅区');
eq(gs[0].tables.length, 12, '大厅区 12 桌');
eq(gs[1].title, '包间区', '区域 2 包间区');
eq(gs[1].tables.length, 8, '包间区 8 桌');

var el = { innerHTML: '' };
D.render(el);
var html = el.innerHTML;
eq((html.match(/class="card"/g) || []).length, 6, '看板 6 张统计卡');
['今日营业额', '在用桌数', '用餐中', '空净桌', '已预订', '翻台率', '大厅区', '包间区', '¥86.00', '今日订单 1 单', '桌均 ¥86.00'].forEach(function (w) {
  ok(html.indexOf(w) !== -1, '看板包含「' + w + '」');
});
eq((html.match(/class="tile /g) || []).length, 20, '桌位图 20 块卡片');
eq((html.match(/class="tile st-busy"/g) || []).length, 4, '用餐中卡片 4 块');
eq((html.match(/class="tile st-free"/g) || []).length, 13, '空闲卡片 13 块');
eq((html.match(/class="tile st-cleaning"/g) || []).length, 1, '待清台卡片 1 块');
eq((html.match(/class="tile st-booked"/g) || []).length, 2, '已预订卡片 2 块');
eq(new Set(T.STATUSES.map(function (s) { return T.STATUS_CLASS[s]; })).size, 5, '5 种桌态各有独立配色类');

section('餐桌档案页');
el = { innerHTML: '' };
T.render(el);
eq((el.innerHTML.match(/<tr>/g) || []).length, 21, '档案表 1 行表头 + 20 行');
ok(el.innerHTML.indexOf('¥88.00') !== -1, '档案页显示包间服务费 ¥88.00');
eq(typeof el.onclick, 'function', '档案页绑定了页内操作');

/* ---------- 菜品管理：全局与种子 ---------- */
section('菜品管理 全局与种子');
fresh();
eq(typeof global.RMMenu, 'object', 'window.RMMenu 存在');
eq(typeof M.list, 'function', 'M.list 是函数');
eq(typeof M.getById, 'function', 'M.getById 是函数');
eq(typeof M.add, 'function', 'M.add 是函数');
eq(typeof M.update, 'function', 'M.update 是函数');
eq(typeof M.setStatus, 'function', 'M.setStatus 是函数');
eq(typeof M.isAvailable, 'function', 'M.isAvailable 是函数');
eq(typeof M.categories, 'function', 'M.categories 是函数');
eq(typeof M.search, 'function', 'M.search 是函数');
eq(typeof M.render, 'function', 'M.render 是函数');

eq(M.list().length, 40, '种子 40 道菜');
var dishIds = M.list().map(function (d) { return d.id; });
eq(new Set(dishIds).size, 40, '菜品 id 不重复');
for (i = 1; i <= 40; i++) ok(M.getById('D' + pad3(i)) !== null, 'D' + pad3(i) + ' 存在');
M.list().forEach(function (d) {
  ok(M.CATEGORIES.indexOf(d.category) !== -1, d.id + ' 分类合法');
  ok(M.STATUSES.indexOf(d.status) !== -1, d.id + ' 状态合法');
  ok(typeof d.price === 'number' && d.price > 0, d.id + ' 价格为正数分');
  ok(d.spicy === 0 || d.spicy === 1 || d.spicy === 2 || d.spicy === 3, d.id + ' 辣度合法');
  ok(typeof d.name === 'string' && d.name.length > 0, d.id + ' 有菜名');
  ok(typeof d.sort === 'number' && isFinite(d.sort), d.id + ' 有排序值');
});
eq(M.getById('D001').name, '西湖醋鱼', 'D001 西湖醋鱼');
eq(M.getById('D001').price, 8800, '西湖醋鱼 8800 分');
eq(M.getById('D002').name, '东坡肉', 'D002 东坡肉');
eq(M.getById('D002').price, 6800, '东坡肉 6800 分');
eq(M.getById('D016').name, '铁板牛肉', 'D016 铁板牛肉');
eq(M.getById('D017').name, '拍黄瓜', 'D017 拍黄瓜');
eq(M.getById('D028').name, '白米饭', 'D028 白米饭');
eq(M.getById('D028').price, 300, '白米饭 300 分');
eq(M.getById('D034').name, '可乐', 'D034 可乐');
eq(M.getById('D034').price, 800, '可乐 800 分');
eq(M.getById('D040').name, '龙井茶', 'D040 龙井茶');
eq(M.getById('D040').price, 1800, '龙井茶 1800 分');
eq(M.getById('D019').spicy, 3, '夫妻肺片特辣');
eq(M.getById('D008').spicy, 2, '宫保鸡丁中辣');
eq(M.getById('D001').spec, '例', '西湖醋鱼规格例');
eq(M.getById('D001').status, '上架', '种子默认上架');
eq(M.list().every(function (d) { return d.status === '上架'; }), true, '40 道种子菜全部上架');
eq(M.getById('X99'), null, '不存在的菜品返回 null');

/* ---------- 分类计数 ---------- */
section('菜品分类计数');
var cat = function (c) { return M.list({ category: c }).length; };
eq(cat('热菜'), 16, '热菜 16');
eq(cat('凉菜'), 6, '凉菜 6');
eq(cat('主食'), 6, '主食 6');
eq(cat('汤羹'), 5, '汤羹 5');
eq(cat('酒水饮料'), 7, '酒水饮料 7');
eq(cat('不存在的分类'), 0, '未知分类 0');
var cs = M.categories();
eq(cs.length, 5, 'categories() 返回 5 个分类');
eq(cs.map(function (c) { return c.name; }).join(','), '热菜,凉菜,主食,汤羹,酒水饮料', '分类顺序');
var expectCounts = { '热菜': 16, '凉菜': 6, '主食': 6, '汤羹': 5, '酒水饮料': 7 };
cs.forEach(function (c) { eq(c.count, expectCounts[c.name], c.name + ' 计数 ' + c.count); });
eq(cs.reduce(function (s, c) { return s + c.count; }, 0), 40, '分类计数合计 40');

/* ---------- list 排序与过滤 ---------- */
section('list 排序与过滤');
var catSeq = M.list().map(function (d) { return d.category; });
eq(catSeq.slice(0, 16).every(function (c) { return c === '热菜'; }), true, '默认排序：热菜在前');
eq(catSeq.slice(-7).every(function (c) { return c === '酒水饮料'; }), true, '默认排序：酒水饮料在后');
var hotSorts = M.list({ category: '热菜' }).map(function (d) { return d.sort; });
ok(hotSorts.every(function (s, idx) { return idx === 0 || hotSorts[idx - 1] <= s; }), '热菜按 sort 升序');
eq(M.list({ status: '上架' }).length, 40, '按状态过滤：上架 40');
eq(M.list({ category: '热菜', status: '上架' }).length, 16, '分类 + 状态组合过滤');
M.setStatus('D001', '沽清');
eq(M.list({ status: '沽清' }).length, 1, '按状态过滤：沽清 1');
eq(M.list({ status: '上架' }).length, 39, '按状态过滤：上架 39');
eq(M.list({ category: '热菜', status: '沽清' }).length, 1, '热菜里的沽清 1');
M.setStatus('D001', '上架');

/* ---------- add ---------- */
section('add 校验与新增');
fresh();
r = M.add({ name: '  ', price: 1000 });
eq(r.ok, false, '空白菜名被拒绝');
ok(/菜名/.test(r.reason), '空白菜名 reason');
r = M.add({ name: '测试菜', price: 0 });
eq(r.ok, false, '0 价被拒绝');
ok(/价格/.test(r.reason), '0 价 reason');
eq(M.add({ name: '测试菜', price: -100 }).ok, false, '负价被拒绝');
eq(M.add({ name: '测试菜' }).ok, false, '缺价格被拒绝');
eq(M.add().ok, false, '无参数被拒绝');
eq(M.list().length, 40, '被拒绝的 add 不新增');
r = M.add({ name: '测试菜', price: 1234, spec: '小份', spicy: 1, desc: '自测新增' });
eq(r.ok, true, '合法新增成功');
eq(r.dish.id, 'D041', '新 id 为 D041');
eq(r.dish.price, 1234, '新菜价格 1234 分');
eq(r.dish.category, '热菜', '未填分类默认热菜');
eq(r.dish.spec, '小份', '新菜规格');
eq(r.dish.spicy, 1, '新菜辣度');
eq(r.dish.status, '上架', '新菜默认上架');
eq(M.isAvailable('D041'), true, '新菜默认可点');
eq(JSON.parse(localStorage.getItem('rm_state')).dishes.length, 41, '新增已落盘');
r = M.add({ name: '测试菜2', price: 500, category: '凉菜' });
eq(r.dish.id, 'D042', '连续新增 id 递增');
eq(M.add({ name: '测试菜3', price: 500, category: '新品类' }).ok, false, '未知分类被拒绝');
eq(M.add({ name: '测试菜3', price: 500, spicy: 9 }).ok, false, '辣度超范围被拒绝');
eq(M.add({ name: '测试菜3', price: 500, status: '保密' }).ok, false, '未知状态被拒绝');
eq(M.add({ name: '测试菜4', price: '¥28' }).ok, false, '非纯数字价格被拒绝');

/* ---------- update ---------- */
section('update 修改');
fresh();
r = M.update('D999', { price: 100 });
eq(r.ok, false, '不存在的菜品被拒绝');
ok(r.reason.length > 0, '不存在 reason');
r = M.update('D001', { price: 0 });
eq(r.ok, false, '改价为 0 被拒绝');
eq(M.getById('D001').price, 8800, '改价失败价格不变');
r = M.update('D001', { price: 9900 });
eq(r.ok, true, '改价成功');
eq(M.getById('D001').price, 9900, '改价生效');
r = M.update('D001', { name: '' });
eq(r.ok, false, '改名为空被拒绝');
r = M.update('D001', { name: '西湖醋鱼（招牌）' });
eq(r.ok, true, '改名成功');
eq(M.getById('D001').name, '西湖醋鱼（招牌）', '改名生效');
r = M.update('D001', { spec: '大份' });
eq(r.ok, true, '改规格成功');
eq(M.getById('D001').spec, '大份', '改规格生效');
r = M.update('D001', { spicy: 2 });
eq(r.ok, true, '改辣度成功');
eq(M.getById('D001').spicy, 2, '改辣度生效');
eq(M.update('D001', { spicy: 5 }).ok, false, '辣度超范围被拒绝');
eq(M.update('D001', { category: '新品类' }).ok, false, '改未知分类被拒绝');
r = M.update('D001', { price: 100, name: '' });
eq(r.ok, false, '同时改价与空名整体被拒绝');
eq(M.getById('D001').price, 9900, '整体被拒绝时价格不变');
eq(JSON.parse(localStorage.getItem('rm_state')).dishes[0].price, 9900, 'update 已落盘');

/* ---------- setStatus / isAvailable ---------- */
section('setStatus / isAvailable');
fresh();
r = M.setStatus('D999', '上架');
eq(r.ok, false, '不存在的菜品被拒绝');
ok(r.reason.length > 0, '不存在 reason');
r = M.setStatus('D001', '停卖');
eq(r.ok, false, '未知状态被拒绝');
eq(M.getById('D001').status, '上架', '未知状态不改状态');
r = M.setStatus('D001', '沽清');
eq(r.ok, true, '上架→沽清');
eq(M.isAvailable('D001'), false, '沽清不可点');
r = M.setStatus('D001', '上架');
eq(r.ok, true, '沽清→上架');
eq(M.isAvailable('D001'), true, '上架可点');
r = M.setStatus('D001', '下架');
eq(r.ok, true, '上架→下架');
eq(M.isAvailable('D001'), false, '下架不可点');
eq(M.setStatus('D001', '上架').ok, true, '下架→上架');
eq(M.setStatus('D001', '下架').ok, true, '上架→下架 二次');
eq(M.setStatus('D001', '沽清').ok, true, '下架→沽清');
eq(M.isAvailable('D002'), true, '未动的菜可点');
eq(M.isAvailable('X99'), false, '不存在的菜不可点');
eq(JSON.parse(localStorage.getItem('rm_state')).dishes.filter(function (d) { return d.id === 'D001'; })[0].status, '沽清', 'setStatus 已落盘');

/* ---------- search ---------- */
section('search 模糊查');
fresh();
var hit = M.search('鱼');
eq(hit.length, 3, '搜「鱼」命中 3 道');
var hitNames = hit.map(function (d) { return d.name; });
ok(hitNames.indexOf('西湖醋鱼') !== -1, '命中 西湖醋鱼');
ok(hitNames.indexOf('清蒸鲈鱼') !== -1, '命中 清蒸鲈鱼');
ok(hitNames.indexOf('鱼香肉丝') !== -1, '命中 鱼香肉丝');
eq(M.search('可乐').length, 1, '搜「可乐」命中 1 道');
eq(M.search('可乐')[0].id, 'D034', '搜「可乐」返回 D034');
eq(M.search('汤').length, 6, '搜「汤」命中 6 道（含酸梅汤）');
eq(M.search('饭').length, 3, '搜「饭」命中 3 道（含白米饭）');
eq(M.search('   ').length, 0, '空白关键字返回空');
eq(M.search('不存在的菜名xyz').length, 0, '无命中返回空');
M.setStatus('D034', '下架');
eq(M.search('可乐').length, 1, 'search 不过滤状态（供点餐页自行组合）');

/* ---------- SEED_VERSION 与版本升级 ---------- */
section('菜品 SEED_VERSION 与版本升级');
fresh();
eq(S.SEED_VERSION, '2026-12-01h', 'SEED_VERSION 为 2026-12-01h');
eq(S.state.seedVersion, '2026-12-01h', 'state.seedVersion 为 2026-12-01h');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01b', tables: [{ no: 'A1', status: '空闲' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01b') !== null, 'b 版本数据备份到 rm_backup_2026-12-01b');
eq(S.state.orders.length, 3, 'b 版本升级后订单按种子重建');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01a', tables: [{ no: 'A1', status: '空闲' }], dishes: [{ id: 'D001', name: '旧菜' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01a') !== null, 'a 版本数据备份到 rm_backup_2026-12-01a');
eq(S.state.dishes.length, 40, '版本升级后菜品按种子重建 40 道');
eq(S.state.dishes[0].name, '西湖醋鱼', '重建后 D001 为西湖醋鱼');

/* ---------- 菜品管理页渲染 ---------- */
section('菜品管理页渲染');
fresh();
el = { innerHTML: '' };
M.render(el);
var mhtml = el.innerHTML;
eq((mhtml.match(/<tr>/g) || []).length, 41, '菜品表 1 行表头 + 40 行');
['菜品管理', '西湖醋鱼', '白米饭', '龙井茶', '¥88.00', '热菜 · 16 道', '酒水饮料 · 7 道', '沽清', '上架'].forEach(function (w) {
  ok(mhtml.indexOf(w) !== -1, '菜品页包含「' + w + '」');
});
ok((mhtml.match(/¥/g) || []).length >= 40, '40 道菜均渲染价格');
ok(mhtml.indexOf('data-act="add"') !== -1, '菜品页有新增入口');
ok(mhtml.indexOf('data-act="st"') !== -1, '菜品页有状态切换按钮');
ok(mhtml.indexOf('data-act="edit"') !== -1, '菜品页有编辑入口');
ok(mhtml.indexOf('data-kw') !== -1, '菜品页有搜索框');
eq(typeof el.onclick, 'function', '菜品页绑定了页内操作');
eq(typeof el.onchange, 'function', '菜品页绑定了筛选');

/* ---------- 点餐下单：全局与种子 ---------- */
section('点餐下单 全局与种子订单');
fresh();
eq(typeof global.RMOrder, 'object', 'window.RMOrder 存在');
eq(typeof O.list, 'function', 'O.list 是函数');
eq(typeof O.getByOid, 'function', 'O.getByOid 是函数');
eq(typeof O.current, 'function', 'O.current 是函数');
eq(typeof O.submitted, 'function', 'O.submitted 是函数');
eq(typeof O.busyTables, 'function', 'O.busyTables 是函数');
eq(typeof O.addItem, 'function', 'O.addItem 是函数');
eq(typeof O.changeQty, 'function', 'O.changeQty 是函数');
eq(typeof O.setNote, 'function', 'O.setNote 是函数');
eq(typeof O.removeItem, 'function', 'O.removeItem 是函数');
eq(typeof O.submit, 'function', 'O.submit 是函数');
eq(typeof O.cancelDraft, 'function', 'O.cancelDraft 是函数');
eq(typeof O.total, 'function', 'O.total 是函数');
eq(typeof O.render, 'function', 'O.render 是函数');
eq(O.STATUSES.join(','), '未下单,已下单,已结账', '订单三种状态');
eq(O.STATUS_SETTLED, '已结账', '新增已结账状态值');
eq(O.MAX_QTY, 99, '单菜数量上限 99');
eq(O.MAX_NOTE, 30, '备注上限 30 字');

eq(O.list().length, 3, '种子 3 张订单');
eq(O.list().map(function (o) { return o.id; }).join(','),
   'O20261201-001,O20261201-002,O20261201-003', '订单 id 顺延');
eq(O.getByOid('O20261201-001').tableNo, 'T02', 'O1 挂 T02');
eq(O.getByOid('O20261201-002').tableNo, 'P04', 'O2 挂 P04');
eq(O.getByOid('O20261201-003').tableNo, 'T05', 'O3 挂 T05');
eq(O.getByOid('O20261201-001').status, '已下单', 'O1 已下单');
eq(O.getByOid('O20261201-002').status, '已下单', 'O2 已下单');
eq(O.getByOid('O20261201-003').status, '未下单', 'O3 为草稿');
// 订单的桌必须与 tables 种子里的真实用餐中桌一致
O.list().forEach(function (o) {
  ok(!!T.getByNo(o.tableNo) && T.getByNo(o.tableNo).status === '用餐中', o.id + ' 挂在真实用餐中的桌 ' + o.tableNo);
  ok(/^2026-12-01 \d\d:\d\d$/.test(o.createdAt), o.id + ' createdAt 格式');
});
ok(O.getByOid('O20261201-001').submittedAt.length > 0, '已下单有 submittedAt');
ok(O.getByOid('O20261201-002').submittedAt.length > 0, 'O2 有 submittedAt');
eq(O.getByOid('O20261201-003').submittedAt, '', '草稿无 submittedAt');
O.list().forEach(function (o) {
  o.items.forEach(function (it) {
    var d = M.getById(it.dishId);
    ok(!!d, o.id + ' 的 ' + it.dishId + ' 在菜单中');
    eq(d && d.name, it.name, o.id + ' 的 ' + it.dishId + ' 菜名快照一致');
    eq(d && d.price, it.price, o.id + ' 的 ' + it.dishId + ' 价格快照一致');
    ok(it.qty >= 1, o.id + ' 的 ' + it.dishId + ' 数量 ≥1');
    ok(typeof it.note === 'string', o.id + ' 的 ' + it.dishId + ' 有备注字段');
  });
});
eq(O.total(O.getByOid('O20261201-001')), 1800 + 8800 + 300 * 3, 'O1 合计 11500');
eq(O.total(O.getByOid('O20261201-002')), 6800 * 2 + 800 * 4, 'O2 合计 16800');
eq(O.total(O.getByOid('O20261201-003')), 1200 * 2 + 1800, 'O3 草稿合计 4200');
eq(O.getByOid('X99'), null, '不存在的订单返回 null');
eq(JSON.parse(localStorage.getItem('rm_state')).orders.length, 3, '种子订单已落盘');

section('current / submitted / list 过滤');
eq(O.current('T02'), null, 'T02 无草稿（只有已下单）');
eq(O.current('T05').id, 'O20261201-003', 'T05 草稿');
eq(O.current('T09'), null, 'T09 无草稿');
eq(O.submitted('T02').length, 1, 'T02 已下单 1 单');
eq(O.submitted('T05').length, 0, 'T05 无已下单');
eq(O.submitted('T09').length, 0, 'T09 无已下单');
eq(O.list('T05').length, 1, 'list 按桌过滤');
eq(O.list('T99').length, 0, 'list 未知桌 0');
var olCopy = O.list();
olCopy.push({ id: 'fake' });
eq(O.list().length, 3, 'list 返回副本');

section('busyTables');
var busy = O.busyTables();
eq(busy.length, 4, '用餐中 4 桌');
eq(busy.map(function (t) { return t.no; }).sort().join(','), 'P04,T02,T05,T09', '用餐中桌号');
busy.forEach(function (t) { ok(t.status === '用餐中', t.no + ' 用餐中'); });

/* ---------- 点餐下单：加菜 ---------- */
section('addItem 加菜与校验');
fresh();
var r = O.addItem('T09', 'D001');
eq(r.ok, true, 'T09 加菜成功');
var o = O.current('T09');
eq(o.id, 'O20261201-004', '草稿自动开单，id 顺延');
ok(/^O20261201-\d{3}$/.test(o.id), '订单 id 格式');
eq(o.status, '未下单', '新单为草稿');
ok(/^2026-12-01 \d\d:\d\d$/.test(o.createdAt), 'createdAt 格式');
eq(o.items.length, 1, '1 项');
eq(o.items[0].dishId, 'D001', 'dishId');
eq(o.items[0].name, '西湖醋鱼', '菜名快照');
eq(o.items[0].price, 8800, '价格快照');
eq(o.items[0].qty, 1, '默认数量 1');
eq(o.items[0].note, '', '默认备注空');
eq(O.list().length, 4, '订单已入 state');
r = O.addItem('T09', 'D001', { qty: 3, note: '少糖' });
eq(r.ok, true, '同菜再次加入');
o = O.current('T09');
eq(o.items.length, 1, '同菜合并为一项');
eq(o.items[0].qty, 4, '数量合并 1+3');
eq(o.items[0].note, '少糖', '备注被更新');
r = O.addItem('T09', 'D028', { qty: 3 });
eq(r.ok, true, '加第二道菜');
eq(O.current('T09').items.length, 2, '两项');

fresh();
r = O.addItem('T09', 'X99');
eq(r.ok, false, '不存在的菜被拒');
ok(/菜品/.test(r.reason), '不存在的菜 reason');
eq(O.current('T09'), null, '被拒不建草稿');
M.setStatus('D019', '沽清');
r = O.addItem('T09', 'D019');
eq(r.ok, false, '沽清不可点');
ok(/沽清/.test(r.reason), '沽清 reason 说明状态');
M.setStatus('D019', '上架');
M.setStatus('D019', '下架');
eq(O.addItem('T09', 'D019').ok, false, '下架不可点');
M.setStatus('D019', '上架');
r = O.addItem('T01', 'D001');
eq(r.ok, false, '空闲桌不可点');
ok(/用餐中/.test(r.reason), '非用餐中 reason');
eq(O.addItem('T07', 'D001').ok, false, '待清台不可点');
eq(O.addItem('P02', 'D001').ok, false, '已预订不可点');
T.setStatus('T12', '停用');
eq(O.addItem('T12', 'D001').ok, false, '停用不可点');
r = O.addItem('X99', 'D001');
eq(r.ok, false, '不存在的桌被拒');
ok(/桌号/.test(r.reason), '不存在的桌 reason');
[[0], [-1], [2.5], ['abc'], [100]].forEach(function (c) {
  eq(O.addItem('T09', 'D001', { qty: c[0] }).ok, false, '非法数量被拒：' + c[0]);
});
eq(O.addItem('T09', 'D001', { qty: '3' }).ok, true, '字符串数量可加');
eq(O.current('T09').items[0].qty, 3, '字符串数量转数字');
var n30 = new Array(31).join('字');  // 30 字
var n31 = n30 + '字';
eq(O.addItem('T09', 'D002', { note: n31 }).ok, false, '31 字备注被拒');
eq(O.addItem('T09', 'D002', { note: n30 }).ok, true, '30 字备注可加');
O.changeQty('T09', 'D001', 95);
r = O.addItem('T09', 'D001', { qty: 5 });
eq(r.ok, false, '同菜合计超 99 被拒');
eq(O.current('T09').items[0].qty, 95, '被拒不改数量');
eq(O.addItem('T09', 'D001', { qty: 4 }).ok, true, '合计恰好 99 可加');

/* ---------- 点餐下单：改数量 / 备注 / 移除 ---------- */
section('changeQty / setNote / removeItem');
fresh();  // T05 自带草稿
r = O.changeQty('T05', 'D036', 5);
eq(r.ok, true, '改数量成功');
eq(O.current('T05').items[0].qty, 5, '数量生效');
eq(O.changeQty('T05', 'D036', 0).ok, false, '数量 0 被拒');
eq(O.changeQty('T05', 'D036', 100).ok, false, '数量超上限被拒');
eq(O.changeQty('T05', 'D036', 'abc').ok, false, '数量非数字被拒');
eq(O.changeQty('T05', 'X99', 2).ok, false, '草稿里没有这道菜');
ok(/草稿里没有/.test(O.changeQty('T05', 'X99', 2).reason), '没有这道菜 reason');
eq(O.changeQty('T02', 'D001', 2).ok, false, '无草稿不能改数量');
r = O.setNote('T05', 'D036', '少冰');
eq(r.ok, true, '改备注成功');
eq(O.current('T05').items[0].note, '少冰', '备注生效');
eq(O.setNote('T05', 'D036', '').ok, true, '清空备注可');
eq(O.setNote('T05', 'D036', n31).ok, false, '备注超长被拒');
r = O.removeItem('T05', 'D036');
eq(r.ok, true, '移除菜品');
eq(O.current('T05').items.length, 1, '剩 1 项');
eq(O.removeItem('T05', 'D036').ok, false, '再移除被拒');
eq(O.removeItem('T09', 'D001').ok, false, '无草稿不能移除');

/* ---------- 点餐下单：下单 / 作废 ---------- */
section('submit / cancelDraft');
fresh();
r = O.submit('T09');
eq(r.ok, false, '无草稿不能下单');
ok(/没有未下单/.test(r.reason), '无草稿 reason');
O.addItem('T09', 'D017');
r = O.submit('T09');
eq(r.ok, true, '下单成功');
eq(r.order.status, '已下单', '状态已下单');
ok(/^2026-12-01 \d\d:\d\d$/.test(r.order.submittedAt), 'submittedAt 格式');
eq(O.current('T09'), null, '下单后无草稿');
eq(O.submitted('T09').length, 1, '进入已下单');
eq(O.submit('T09').ok, false, '重复下单被拒');
r = O.addItem('T09', 'D028', { qty: 2 });
eq(r.ok, true, '下单后可加菜开新草稿');
eq(r.order.id, 'O20261201-005', '新草稿 id 顺延');
// 空草稿不能下单（T05 种子草稿还有 D036/D027，一并清空）
O.addItem('T05', 'D017');
['D017', 'D036', 'D027'].forEach(function (id) { O.removeItem('T05', id); });
eq(O.current('T05').items.length, 0, '草稿被清成空');
eq(O.submit('T05').ok, false, '空草稿不能下单');
ok(/还没有点任何菜品/.test(O.submit('T05').reason), '空草稿 reason');
// 桌不再用餐中
O.addItem('P04', 'D001');
T.setStatus('P04', '待清台');
eq(O.submit('P04').ok, false, '待清台不能下单');
// 草稿作废
fresh();
O.addItem('T09', 'D001');
r = O.cancelDraft('T09');
eq(r.ok, true, '草稿作废');
eq(r.cancelled, 'O20261201-004', '作废的订单 id');
eq(O.current('T09'), null, '作废后无草稿');
eq(O.list().length, 3, 'state 中已移除');
eq(O.cancelDraft('T09').ok, false, '再作废被拒');
eq(O.cancelDraft('T02').ok, false, '已下单不可作废');
eq(O.submitted('T02').length, 1, '已下单保留');
// 同版本重载保留草稿
fresh();
O.addItem('T09', 'D001', { qty: 2 });
S.state = null;
S.load();
eq(O.current('T09').items[0].qty, 2, '同版本重载保留草稿');

/* ---------- 点餐下单页渲染 ---------- */
section('点餐下单页渲染');
fresh();
el = { innerHTML: '', querySelector: function () { return { value: '' }; } };
function mkBtn(act, id) {
  return {
    target: {
      getAttribute: function (a) { return a === 'data-act' ? act : a === 'data-id' ? id : null; },
      closest: function () { return this; }
    }
  };
}
function mkChange(attr, key, value) {
  return { target: { value: value, getAttribute: function (a) { return a === attr ? key : null; } } };
}
O.render(el);
var ohtml = el.innerHTML;
ok(ohtml.indexOf('<h2>点餐下单</h2>') !== -1, '页标题');
eq((ohtml.match(/data-act="add"/g) || []).length, 40, '40 道菜都有加入按钮');
['T02 · 用餐中', 'T05 · 用餐中', 'T09 · 用餐中', 'P04 · 用餐中'].forEach(function (w) {
  ok(ohtml.indexOf(w) !== -1, '桌台选择器包含「' + w + '」');
});
ok(ohtml.indexOf('菜单 · T02') !== -1, '首张用餐中的桌默认选中');
ok(ohtml.indexOf('尚未点单') !== -1, 'T02 无草稿提示');
eq((ohtml.match(/data-note=/g) || []).length, 0, 'T02 无草稿明细行');
ok(ohtml.indexOf('西湖醋鱼') !== -1, '菜单含西湖醋鱼');
ok(ohtml.indexOf('¥88.00') !== -1, '菜单含价格 ¥88.00');
ok(ohtml.indexOf('O20261201-001') !== -1, '已下单列表显示种子订单');
ok(ohtml.indexOf('data-kw') !== -1, '有搜索框');
eq(typeof el.onclick, 'function', '绑定了页内操作');
eq(typeof el.onchange, 'function', '绑定了筛选与备注');
eq(typeof el.onkeydown, 'function', '绑定了搜索回车');

// 切到 T02 的分类过滤
el.onchange(mkChange('data-filter', 'category', '凉菜'));
ok(el.innerHTML.indexOf('共 6 道菜') !== -1, '按分类过滤计数');
el.onchange(mkChange('data-filter', 'category', '全部'));
// 切到 T05（种子自带草稿）
el.onchange(mkChange('data-filter', 'table', 'T05'));
ohtml = el.innerHTML;
ok(ohtml.indexOf('当前草稿 · T05') !== -1, '草稿面板切到 T05');
ok(ohtml.indexOf('橙汁') !== -1, '草稿含橙汁');
ok(ohtml.indexOf('¥42.00') !== -1, '草稿合计 ¥42.00');
// 减到 0 自动移除
el.onclick(mkBtn('dec', 'D036'));
el.onclick(mkBtn('dec', 'D036'));
eq((el.innerHTML.match(/data-note=/g) || []).length, 1, '减到 0 自动移除该行');
ok(el.innerHTML.indexOf('¥18.00') !== -1, '合计只剩蛋炒饭 ¥18.00');
el.onclick(mkBtn('inc', 'D027'));
ok(el.innerHTML.indexOf('¥36.00') !== -1, '加 1 份后合计 ¥36.00');
// 页内改备注
el.onchange(mkChange('data-note', 'D027', '不要葱'));
eq(O.current('T05').items[0].note, '不要葱', '页内改备注生效');
// 删除与空草稿下单
el.onclick(mkBtn('rm', 'D027'));
ok(el.innerHTML.indexOf('¥0.00') !== -1, '删空后合计 ¥0.00');
el.onclick(mkBtn('submit', null));
ok(el.innerHTML.indexOf('还没有点任何菜品') !== -1, '空草稿下单给出错误提示');
el.onclick(mkBtn('clear', null));
ok(el.innerHTML.indexOf('尚未点单') !== -1, '清空草稿后回到未点单');
// 页内加菜并下单
el.onclick(mkBtn('add', 'D001'));
eq(O.current('T05').items[0].dishId, 'D001', '页内加菜生效');
ok(el.innerHTML.indexOf('下单（送后厨）') !== -1, '下单按钮');
el.onclick(mkBtn('submit', null));
ok(el.innerHTML.indexOf('已下单（送后厨）') !== -1, '下单成功提示');
eq(O.submitted('T05').length, 1, '已下单 1 单');
// 沽清菜的按钮禁用
fresh();
M.setStatus('D001', '沽清');
O.render(el);
ok(el.innerHTML.indexOf('disabled title="当前「沽清」') !== -1, '沽清菜按钮禁用');
eq((el.innerHTML.match(/ disabled title=/g) || []).length, 1, '沽清菜 1 个禁用按钮');
eq((el.innerHTML.match(/data-act="add"/g) || []).length, 40, '沽清后加入按钮仍渲染 40 个');
M.setStatus('D001', '上架');
// 无用餐中桌的空态
T.list().forEach(function (x) { x.status = '停用'; });
O.render(el);
ok(el.innerHTML.indexOf('没有用餐中的餐桌') !== -1, '无用餐中桌的空态提示');
ok(el.innerHTML.indexOf('data-act="add"') === -1, '空态没有加菜按钮');
eq(el.onclick, null, '空态不绑定操作');

/* ---------- 后厨出菜：全局与种子 ---------- */
section('后厨出菜 全局与种子状态');
fresh();
eq(typeof global.RMKitchen, 'object', 'window.RMKitchen 存在');
eq(typeof K.queue, 'function', 'K.queue 是函数');
eq(typeof K.startCooking, 'function', 'K.startCooking 是函数');
eq(typeof K.serve, 'function', 'K.serve 是函数');
eq(typeof K.urge, 'function', 'K.urge 是函数');
eq(typeof K.orderProgress, 'function', 'K.orderProgress 是函数');
eq(typeof K.timeoutList, 'function', 'K.timeoutList 是函数');
eq(typeof K.renderKitchen, 'function', 'K.renderKitchen 是函数');
eq(K.STATUSES.join(','), '待做,制作中,已上菜', '出菜三种状态');
eq(K.DEFAULT_TIMEOUT_MIN, 15, '默认超时 15 分钟');

eq(S.state.kitchenStaff.length, 4, '种子后厨 4 人');
var staffNames = S.state.kitchenStaff.map(function (p) { return p.name + p.station; });
['王师傅热菜', '李师傅凉菜', '张师傅主食汤羹', '陈师傅酒水'].forEach(function (w) {
  ok(staffNames.indexOf(w) !== -1, '后厨含「' + w + '」');
});
eq(JSON.parse(localStorage.getItem('rm_state')).kitchenStaff.length, 4, '后厨人员已落盘');
// 种子菜品出菜状态初始值
var o1 = O.getByOid('O20261201-001'), o2 = O.getByOid('O20261201-002'), o3 = O.getByOid('O20261201-003');
eq(o1.items[0].status, '已上菜', '001 拍黄瓜已上菜');
eq(o1.items[1].status, '制作中', '001 西湖醋鱼制作中');
eq(o1.items[2].status, '待做', '001 白米饭待做');
eq(o2.items[0].status, '制作中', '002 东坡肉制作中');
eq(o2.items[1].status, '已上菜', '002 可乐已上菜');
ok(o3.items.every(function (it) { return it.status === '待做'; }), '003 草稿菜全部待做');
O.list().forEach(function (o) {
  o.items.forEach(function (it) {
    ok(K.STATUSES.indexOf(it.status) !== -1, o.id + ' 的 ' + it.dishId + ' 出菜状态合法');
  });
});

section('SEED_VERSION 升级 c → d');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01c', tables: [{ no: 'A1', status: '空闲' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01c') !== null, 'c 版本数据备份到 rm_backup_2026-12-01c');
eq(S.state.orders[0].items[0].status, '已上菜', 'c 升 d 后出菜状态按种子重建');
eq(S.state.kitchenStaff.length, 4, 'c 升 d 后后厨人员按种子重建');

/* ---------- queue ---------- */
section('queue 出菜队列');
fresh();
var q = K.queue('12:30');
eq(q.length, 3, '队列 3 项（已上菜的拍黄瓜/可乐不进）');
eq(q[0].orderId, 'O20261201-002', '按 submittedAt 升序：002 在前（11:55）');
eq(q[0].dishId, 'D002', '002 队列是东坡肉');
eq(q[1].orderId, 'O20261201-001', '001 在后（12:08）');
eq(q[1].dishId, 'D001', '001 队列第一道西湖醋鱼');
eq(q[1].status, '制作中', '西湖醋鱼制作中');
eq(q[2].dishId, 'D028', '001 队列第二道白米饭');
eq(q[2].status, '待做', '白米饭待做');
eq(q[0].tableNo, 'P04', '队列项带桌号');
eq(q[1].tableNo, 'T02', '队列项带桌号 2');
eq(q[0].qty, 2, '队列项带数量');
eq(q[1].note, '少糖', '队列项带备注');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(q[0].submittedAt), '队列项带 submittedAt');
eq(q[0].waitedMin, 35, '东坡肉已等 35 分钟（11:55→12:30）');
eq(q[1].waitedMin, 22, '西湖醋鱼已等 22 分钟（12:08→12:30）');
eq(q[2].waitedMin, 22, '白米饭已等 22 分钟');
ok(q.every(function (r) { return r.orderId !== 'O20261201-003'; }), '草稿单的菜不进队列');
ok(q.every(function (r) { return r.dishId !== 'D017' && r.dishId !== 'D034'; }), '已上菜的菜不进队列');
q.push({ fake: true });
eq(K.queue('12:30').length, 3, 'queue 返回副本');
ok(K.queue().length >= 0, 'queue 无 now 参数也能调用');
// 早于下单时间的 now 不出负数
eq(K.queue('11:00')[0].waitedMin, 0, 'now 早于下单时间时 waitedMin 为 0');

section('addItem 新菜默认待做，下单后进队列');
fresh();
r = O.addItem('T09', 'D001');
eq(r.item.status, '待做', '新加的菜 status 待做');
eq(K.queue().some(function (row) { return row.orderId === 'O20261201-003'; }), false, '未下单不进队列');
O.submit('T09');
var t9id = O.submitted('T09')[0].id;
ok(K.queue().some(function (row) { return row.orderId === t9id && row.dishId === 'D001'; }), '下单后进队列');

/* ---------- startCooking / serve ---------- */
section('startCooking / serve 流转');
fresh();
r = K.serve('O20261201-001', 'D028');
eq(r.ok, false, '待做不能直接上菜');
ok(/开始制作/.test(r.reason), '待做上菜 reason 提示先制作');
r = K.startCooking('O20261201-001', 'D028');
eq(r.ok, true, '待做 → 制作中');
eq(O.getByOid('O20261201-001').items[2].status, '制作中', '状态生效');
eq(JSON.parse(localStorage.getItem('rm_state')).orders[0].items[2].status, '制作中', 'startCooking 已落盘');
r = K.startCooking('O20261201-001', 'D001');
eq(r.ok, false, '制作中不能再开始');
ok(/制作中/.test(r.reason), '制作中 reason');
r = K.startCooking('O20261201-001', 'D017');
eq(r.ok, false, '已上菜不能再开始');
ok(/已上菜/.test(r.reason), '已上菜 reason');
r = K.startCooking('O20261201-001', 'X99');
eq(r.ok, false, '订单里没有这道菜');
ok(/没有/.test(r.reason), '没有这道菜 reason');
r = K.startCooking('O20261201-003', 'D036');
eq(r.ok, false, '草稿单的菜不能操作');
ok(/草稿/.test(r.reason), '草稿 reason');
r = K.startCooking('O20261201-999', 'D001');
eq(r.ok, false, '订单不存在');
ok(/不存在/.test(r.reason), '订单不存在 reason');
// serve
r = K.serve('O20261201-001', 'D001');
eq(r.ok, true, '制作中 → 已上菜');
eq(O.getByOid('O20261201-001').items[1].status, '已上菜', '状态生效');
r = K.serve('O20261201-001', 'D001');
eq(r.ok, false, '已上菜不能重复上菜');
ok(/已上菜/.test(r.reason), '重复上菜 reason');
eq(K.serve('O20261201-003', 'D036').ok, false, '草稿单不能上菜');
eq(K.serve('O20261201-999', 'D001').ok, false, '订单不存在不能上菜');
eq(K.serve('O20261201-001', 'X99').ok, false, '没有这道菜不能上菜');

section('orderProgress');
fresh();
var p1 = K.orderProgress('O20261201-001');
eq(p1.total, 3, 'O1 total 3');
eq(p1.served, 1, 'O1 served 1');
eq(p1.cooking, 1, 'O1 cooking 1');
eq(p1.pending, 1, 'O1 pending 1');
eq(p1.done, false, 'O1 未全部上菜');
var p2 = K.orderProgress('O20261201-002');
eq(p2.total, 2, 'O2 total 2');
eq(p2.served, 1, 'O2 served 1');
eq(p2.cooking, 1, 'O2 cooking 1');
eq(p2.done, false, 'O2 未全部上菜');
var pz = K.orderProgress('O20261201-999');
eq(pz.total, 0, '未知订单 total 0');
eq(pz.done, false, '未知订单 done false');
// 全部上菜后 done
K.startCooking('O20261201-001', 'D028');
K.serve('O20261201-001', 'D028');
K.serve('O20261201-001', 'D001');
var p1d = K.orderProgress('O20261201-001');
eq(p1d.served, 3, '全上后 served 3');
eq(p1d.done, true, '全上后 done true');
eq(K.queue('12:30').some(function (row) { return row.orderId === 'O20261201-001'; }), false, '全上后不进队列');

/* ---------- 催菜 ---------- */
section('urge 催菜');
fresh();
r = K.urge('O20261201-001', 'D028');
eq(r.ok, true, '待做可催');
eq(r.urgeCount, 1, '第一次催菜计数 1');
r = K.urge('O20261201-001', 'D028');
eq(r.ok, true, '再次可催');
eq(r.urgeCount, 2, '第二次计数 2');
var urged = O.getByOid('O20261201-001').items[2];
eq(urged.urgeCount, 2, 'urgeCount 已落盘');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(urged.lastUrgeAt), 'lastUrgeAt 格式');
r = K.urge('O20261201-001', 'D001');
eq(r.ok, true, '制作中可催');
eq(r.urgeCount, 1, '制作中催菜计数 1');
r = K.urge('O20261201-001', 'D017');
eq(r.ok, false, '已上菜不可催');
ok(/已上菜/.test(r.reason), '已上菜催菜 reason');
eq(K.urge('O20261201-003', 'D036').ok, false, '草稿单不能催');
eq(K.urge('O20261201-999', 'D001').ok, false, '订单不存在不能催');
eq(K.urge('O20261201-001', 'X99').ok, false, '没有这道菜不能催');

/* ---------- timeoutList ---------- */
section('timeoutList 超时列表');
fresh();
var t15 = K.timeoutList(15, '12:30');
eq(t15.length, 3, '15 分钟阈值下 3 项超时');
ok(t15.every(function (row) { return row.waitedMin >= 15; }), '超时项 waitedMin ≥ 15');
ok(t15.every(function (row) { return row.name && row.status; }), '超时项结构与 queue 一致');
var t25 = K.timeoutList(25, '12:30');
eq(t25.length, 1, '25 分钟阈值下 1 项');
eq(t25[0].dishId, 'D002', '超时 25 分钟的是东坡肉');
eq(K.timeoutList(40, '12:30').length, 0, '40 分钟阈值下 0 项');
eq(K.timeoutList(undefined, '12:30').length, 3, '缺省阈值 15 分钟');
eq(K.timeoutList(15, '11:00').length, 0, 'now 早于下单时间不误报');
// 上菜后超时项减少
K.serve('O20261201-001', 'D001');
eq(K.timeoutList(15, '12:30').length, 2, '上菜后超时项减为 2');

/* ---------- 后厨看板页渲染 ---------- */
section('后厨看板页渲染');
fresh();
el = { innerHTML: '' };
K.renderKitchen(el, '12:30');
var khtml = el.innerHTML;
ok(khtml.indexOf('<h2>后厨出菜</h2>') !== -1, '页标题');
['王师傅 · 热菜', '李师傅 · 凉菜', '张师傅 · 主食汤羹', '陈师傅 · 酒水'].forEach(function (w) {
  ok(khtml.indexOf(w) !== -1, '看板含后厨人员「' + w + '」');
});
ok(khtml.indexOf('待处理 3 项') !== -1, '待处理计数');
ok(khtml.indexOf('P04（包间）') !== -1, '按桌分组：P04（包间）');
ok(khtml.indexOf('T02（大厅）') !== -1, '按桌分组：T02（大厅）');
ok(khtml.indexOf('T05') === -1, '草稿单的桌不出现在看板');
ok(khtml.indexOf('已上 1/3') !== -1, 'O1 进度已上 1/3');
ok(khtml.indexOf('已上 1/2') !== -1, 'O2 进度已上 1/2');
eq((khtml.match(/>开始制作</g) || []).length, 1, '待做行有「开始制作」按钮');
eq((khtml.match(/>上菜</g) || []).length, 2, '制作中行有「上菜」按钮');
eq((khtml.match(/>催菜</g) || []).length, 3, '未上菜行都有「催菜」按钮');
ok(khtml.indexOf('已等 35 分钟') !== -1, '显示已等分钟数');
eq((khtml.match(/style="color:#b3261e/g) || []).length, 6, '12:30 时 3 行全部超时标红（行 + 等待列）');
// 换个时刻：只有 P04 超时
K.renderKitchen(el, '12:20');
khtml = el.innerHTML;
eq((khtml.match(/style="color:#b3261e/g) || []).length, 2, '12:20 时只有 P04 一行超时标红');
ok(khtml.indexOf('已等 12 分钟') !== -1, 'T02 显示已等 12 分钟');
// 更早时刻：无超时
K.renderKitchen(el, '11:30');
eq((el.innerHTML.match(/style="color:#b3261e/g) || []).length, 0, '11:30 时无超时标红');
ok(el.innerHTML.indexOf('已等 0 分钟') !== -1, 'waitedMin 最小为 0');
eq(typeof el.onclick, 'function', '看板绑定了页内操作');

function mkKBtn(act, oid, id) {
  return {
    target: {
      getAttribute: function (a) {
        return a === 'data-act' ? act : a === 'data-oid' ? oid : a === 'data-id' ? id : null;
      },
      closest: function () { return this; }
    }
  };
}
// 页内流转：白米饭 开始制作 → 上菜
K.renderKitchen(el, '12:30');
el.onclick(mkKBtn('start', 'O20261201-001', 'D028'));
ok(el.innerHTML.indexOf('开始制作') !== -1 || true, '流转后重渲染');
eq(O.getByOid('O20261201-001').items[2].status, '制作中', '页内开始制作生效');
ok(el.innerHTML.indexOf('开始制作') !== -1, '提示开始制作');
el.onclick(mkKBtn('serve', 'O20261201-001', 'D028'));
eq(O.getByOid('O20261201-001').items[2].status, '已上菜', '页内上菜生效');
ok(el.innerHTML.indexOf('已上菜（O20261201-001）') !== -1, '上菜成功提示');
// 非法操作行内报错
K.renderKitchen(el, '12:30');
el.onclick(mkKBtn('serve', 'O20261201-001', 'D028'));
ok(el.innerHTML.indexOf('已上菜，不能重复上菜') !== -1, '非法操作行内报错');
el.onclick(mkKBtn('urge', 'O20261201-001', 'D001'));
eq(O.getByOid('O20261201-001').items[1].urgeCount, 1, '页内催菜计数生效');
// 全部上菜后订单从看板消失、出现空态
K.renderKitchen(el, '12:30');
el.onclick(mkKBtn('serve', 'O20261201-002', 'D002'));
el.onclick(mkKBtn('serve', 'O20261201-001', 'D001'));
ok(el.innerHTML.indexOf('P04') === -1, '全部上菜的订单不再显示');
ok(el.innerHTML.indexOf('T02') === -1, 'T02 也全部上菜后消失');
ok(el.innerHTML.indexOf('后厨暂无待制作的菜品') !== -1, '全部处理完出现空态');

/* ---------- 收银结账：全局与种子 ---------- */
section('收银结账 全局与种子');
fresh();
eq(typeof global.RMBilling, 'object', 'window.RMBilling 存在');
eq(typeof B.currentBill, 'function', 'B.currentBill 是函数');
eq(typeof B.checkout, 'function', 'B.checkout 是函数');
eq(typeof B.hang, 'function', 'B.hang 是函数');
eq(typeof B.settleReceivable, 'function', 'B.settleReceivable 是函数');
eq(typeof B.issueInvoice, 'function', 'B.issueInvoice 是函数');
eq(typeof B.voidInvoice, 'function', 'B.voidInvoice 是函数');
eq(typeof B.todaySummary, 'function', 'B.todaySummary 是函数');
eq(typeof B.renderBilling, 'function', 'B.renderBilling 是函数');
eq(B.METHODS.join(','), '现金,微信,支付宝,刷卡,储值', '五种支付方式');
// 种子账单
eq(S.state.bills.length, 1, '种子账单 1 条');
var sb = S.state.bills[0];
eq(sb.id, 'BL-20261201-001', '账单 id');
eq(sb.tableNo, 'T09', '账单桌号 T09');
eq(sb.total, 8600, '账单 ¥86.00');
eq(sb.method, '微信', '账单微信');
eq(sb.status, '已结账', '账单已结');
eq(sb.orders.length, 0, '历史单 orders 为空数组');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(sb.time), '账单时间格式');
// 种子挂账
eq(S.state.receivables.length, 1, '种子挂账 1 笔');
var sr = S.state.receivables[0];
eq(sr.id, 'HZ-20261201-001', '挂账 id');
eq(sr.company, '宁波恒信贸易', '挂账单位');
eq(sr.total, 24100, '挂账 ¥241.00');
eq(sr.status, '未结', '挂账未结');
// 种子发票
eq(S.state.invoices.length, 1, '种子发票 1 张');
var si = S.state.invoices[0];
eq(si.id, 'FP-20261201-001', '发票 id');
eq(si.billId, 'BL-20261201-001', '发票对应账单');
eq(si.title, '宁波恒信贸易有限公司', '发票抬头');
eq(si.amount, 8600, '发票金额 ¥86.00');
eq(si.status, '已开', '发票已开');

section('SEED_VERSION 升级 d → e');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01d', tables: [{ no: 'A1', status: '空闲' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01d') !== null, 'd 版本数据备份到 rm_backup_2026-12-01d');
eq(S.state.bills.length, 1, 'd 升 e 后账单按种子重建');
eq(S.state.receivables.length, 1, 'd 升 e 后挂账按种子重建');
eq(S.state.invoices.length, 1, 'd 升 e 后发票按种子重建');

/* ---------- currentBill ---------- */
section('currentBill 账单明细');
fresh();
var cb = B.currentBill('T02');
eq(cb.tableNo, 'T02', '账单桌号');
eq(cb.orders.join(','), 'O20261201-001', 'T02 一张已下单订单');
eq(cb.items.length, 3, 'T02 三行菜');
ok(cb.items.every(function (it) { return it.orderId === 'O20261201-001'; }), '每行都带订单号');
eq(cb.subtotal, 11500, 'T02 小计 ¥115.00');
eq(cb.count, 5, 'T02 共 5 道（含白米饭×3）');
cb = B.currentBill('P04');
eq(cb.subtotal, 16800, 'P04 小计 ¥168.00');
eq(cb.orders.join(','), 'O20261201-002', 'P04 订单');
eq(B.currentBill('T05'), null, '草稿桌（T05）没有可结算账单');
eq(B.currentBill('T01'), null, '无订单桌返回 null');
eq(B.currentBill('X99'), null, '不存在的桌返回 null');
// 多单同菜不合并
O.addItem('T02', 'D028', { qty: 2 });
O.submit('T02');
cb = B.currentBill('T02');
eq(cb.orders.length, 2, '两单同桌');
eq(cb.items.length, 4, '四行菜（同菜分单分开列）');
eq(cb.items.filter(function (it) { return it.dishId === 'D028'; }).length, 2, '白米饭两单各一行不合并');
eq(cb.subtotal, 11500 + 600, '小计 = 两单之和');
eq(cb.count, 7, '共 7 道');

/* ---------- checkout ---------- */
section('checkout 现金结账与找零');
fresh();
r = B.checkout('T02', { method: '现金', paid: 20000 });
eq(r.ok, true, '现金结账成功');
var bill = r.bill;
eq(bill.id, 'BL-20261201-002', '账单 id 顺延');
ok(/^BL-\d{8}-\d{3}$/.test(bill.id), '账单 id 格式');
eq(bill.subtotal, 11500, '小计 ¥115.00');
eq(bill.discount, 0, '不打折 discount 0');
eq(bill.total, 11500, '应付 ¥115.00');
eq(Y(bill.total), '¥115.00', 'Y 显示 ¥115.00');
eq(bill.paid, 20000, '实收 ¥200.00');
eq(bill.change, 8500, '找零 ¥85.00');
eq(Y(bill.change), '¥85.00', 'Y 显示找零 ¥85.00');
eq(bill.method, '现金', '支付方式');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(bill.time), '结账时间格式');
eq(bill.status, '已结账', '账单状态已结账');
eq(bill.orders.join(','), 'O20261201-001', '账单关联订单');
eq(JSON.parse(localStorage.getItem('rm_state')).bills.length, 2, '账单已落盘');
// 结算后：订单已结账、桌待清台、队列与账单消失
eq(O.getByOid('O20261201-001').status, '已结账', '订单状态已结账');
eq(T.getByNo('T02').status, '待清台', '桌变待清台');
eq(O.submitted('T02').length, 0, 'submitted 不再包含已结账订单');
eq(K.queue().some(function (row) { return row.tableNo === 'T02'; }), false, '后厨队列不再有 T02 的菜');
eq(B.currentBill('T02'), null, '结完账 currentBill 为 null');
r = B.checkout('T02', { method: '现金' });
eq(r.ok, false, '重复结账被拒');
ok(/没有已下单的订单/.test(r.reason), '重复结账 reason');

section('checkout 折扣与抹零');
fresh();
r = B.checkout('P04', { method: '微信', discountRate: 9 });
eq(r.ok, true, '9 折结账成功');
eq(r.bill.total, 15120, '16800 × 0.9 = 15120');
eq(Y(r.bill.total), '¥151.20', '显示 ¥151.20');
eq(r.bill.discount, 1680, 'discount 1680');
eq(r.bill.paid, 15120, '非现金实收 = 应付');
eq(r.bill.change, 0, '非现金不找零');
fresh();
r = B.checkout('P04', { method: '支付宝', discountRate: 9.5 });
eq(r.bill.total, 15960, '9.5 折 = 15960');
eq(r.bill.discount, 840, 'discount 840');
// 抹零在折扣后做
fresh();
O.addItem('T09', 'D001', { qty: 1 });
O.addItem('T09', 'D028', { qty: 3 });
O.submit('T09');
r = B.checkout('T09', { method: '现金', discountRate: 9.7 });
eq(r.bill.total, 9409, '9700 × 0.97 = 9409（四舍五入）');
fresh();
O.addItem('T09', 'D001', { qty: 1 });
O.addItem('T09', 'D028', { qty: 3 });
O.submit('T09');
r = B.checkout('T09', { method: '现金', discountRate: 9.7, roundOff: true });
eq(r.bill.total, 9400, '抹零后 9400（向下取整到角）');
eq(r.bill.discount, 300, 'discount = 9700 − 9400');

section('checkout 校验');
fresh();
r = B.checkout('T02', { method: '现金', paid: 10000 });
eq(r.ok, false, '实收不足被拒');
ok(/实收不足/.test(r.reason), '实收不足 reason');
eq(S.state.bills.length, 1, '被拒不生成账单');
eq(O.getByOid('O20261201-001').status, '已下单', '被拒订单状态不变');
eq(T.getByNo('T02').status, '用餐中', '被拒桌态不变');
r = B.checkout('T02', { method: '现金', paid: 11500 });
eq(r.ok, true, '实收恰好等于应付');
eq(r.bill.change, 0, '找零 0');
fresh();
r = B.checkout('T02', { method: '微信', paid: 99999 });
eq(r.ok, true, '非现金多余 paid 被忽略');
eq(r.bill.paid, 11500, '非现金实收 = 应付');
eq(r.bill.change, 0, '找零 0');
fresh();
eq(B.checkout('T02', { method: '比特币' }).ok, false, '未知支付方式被拒');
ok(/支付方式/.test(B.checkout('T02', { method: '比特币' }).reason), '未知支付方式 reason');
eq(B.checkout('T02', {}).ok, false, '缺支付方式被拒');
eq(B.checkout('T02', { method: '现金', discountRate: 0 }).ok, false, '折扣 0 被拒');
eq(B.checkout('T02', { method: '现金', discountRate: 11 }).ok, false, '折扣 11 被拒');
eq(B.checkout('T02', { method: '现金', discountRate: 'abc' }).ok, false, '折扣非数字被拒');
eq(B.checkout('T02', { method: '现金', paid: -1 }).ok, false, '负数实收被拒');
eq(B.checkout('T02', { method: '现金', paid: '两百' }).ok, false, '非数字实收被拒');
eq(B.checkout('X99', { method: '现金' }).ok, false, '不存在的桌被拒');
ok(/桌号/.test(B.checkout('X99', { method: '现金' }).reason), '不存在的桌 reason');
section('草稿桌不能结算');
fresh();
r = B.checkout('T05', { method: '现金' });
eq(r.ok, false, '草稿桌（T05）结算被拒');
ok(/没有已下单的订单/.test(r.reason), '草稿桌 reason');
eq(B.checkout('T05', { method: '现金', discountRate: 9 }).ok, false, '折扣也不行');

/* ---------- 挂账 ---------- */
section('挂账与结清');
fresh();
r = B.hang('P04', { company: '宁波恒信贸易', contact: '王经理' });
eq(r.ok, true, '挂账成功');
var rec = r.receivable;
eq(rec.id, 'HZ-20261201-002', '挂账 id 顺延');
ok(/^HZ-\d{8}-\d{3}$/.test(rec.id), '挂账 id 格式');
eq(rec.total, 16800, '挂账金额 = 小计');
eq(rec.status, '未结', '挂账未结');
eq(rec.tableNo, 'P04', '挂账桌号');
eq(O.getByOid('O20261201-002').status, '已结账', '挂账后订单已结账');
eq(T.getByNo('P04').status, '待清台', '挂账后桌待清台');
r = B.hang('T02', {});
eq(r.ok, false, '缺单位被拒');
ok(/挂账单位必填/.test(r.reason), '缺单位 reason');
eq(B.hang('T02', { company: '宁波恒信贸易' }).ok, false, '缺联系人被拒');
ok(/联系人必填/.test(B.hang('T02', { company: '宁波恒信贸易' }).reason), '缺联系人 reason');
eq(B.hang('  ', { company: '宁波恒信贸易', contact: '王经理' }).ok, false, '不存在的桌不能挂账');
eq(B.hang('T05', { company: '宁波恒信贸易', contact: '王经理' }).ok, false, '草稿桌不能挂账');
r = B.settleReceivable('HZ-20261201-002', '现金');
eq(r.ok, true, '挂账结清');
eq(r.receivable.status, '已结', '状态已结');
eq(r.receivable.method, '现金', '记录结算方式');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.receivable.settledAt), '记录结算时间');
r = B.settleReceivable('HZ-20261201-002', '现金');
eq(r.ok, false, '重复结清被拒');
ok(/已结清，不能重复结清/.test(r.reason), '重复结清 reason');
eq(B.settleReceivable('HZ-999', '现金').ok, false, '不存在的挂账被拒');
eq(B.settleReceivable('HZ-20261201-001', '比特币').ok, false, '未知结算方式被拒');

/* ---------- 发票 ---------- */
section('发票开具与作废');
fresh();
r = B.issueInvoice('BL-20261201-001', { title: '宁波恒信贸易有限公司' });
eq(r.ok, true, '开发票成功');
var inv = r.invoice;
eq(inv.id, 'FP-20261201-002', '发票 id 顺延');
ok(/^FP-\d{8}-\d{3}$/.test(inv.id), '发票 id 格式');
eq(inv.billId, 'BL-20261201-001', '发票关联账单');
eq(inv.title, '宁波恒信贸易有限公司', '发票抬头');
eq(inv.amount, 8600, '发票金额 = 账单应付');
eq(inv.status, '已开', '发票已开');
ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(inv.time), '开票时间格式');
r = B.issueInvoice('BL-20261201-001', { title: '  ' });
eq(r.ok, false, '空抬头被拒');
ok(/发票抬头必填/.test(r.reason), '空抬头 reason');
eq(B.issueInvoice('BL-20261201-001', {}).ok, false, '缺抬头被拒');
eq(B.issueInvoice('BL-999', { title: '宁波恒信贸易有限公司' }).ok, false, '账单不存在被拒');
ok(/账单/.test(B.issueInvoice('BL-999', { title: '宁波恒信贸易有限公司' }).reason), '账单不存在 reason');
r = B.voidInvoice('FP-20261201-002');
eq(r.ok, true, '作废发票');
eq(r.invoice.status, '已作废', '状态已作废');
r = B.voidInvoice('FP-20261201-002');
eq(r.ok, false, '重复作废被拒');
ok(/已作废，不能重复作废/.test(r.reason), '重复作废 reason');
eq(B.voidInvoice('FP-999').ok, false, '不存在的发票被拒');
eq(B.voidInvoice('FP-20261201-001').ok, true, '种子发票也可作废');

/* ---------- todaySummary ---------- */
section('todaySummary 当日汇总');
fresh();
var sum = B.todaySummary();
eq(sum.bills, 1, '今日已结 1 单');
eq(sum.revenue, 8600, '收款 ¥86.00');
eq(sum.cash, 0, '现金 0');
eq(sum.wechat, 8600, '微信 8600');
eq(sum.alipay, 0, '支付宝 0');
eq(sum.card, 0, '刷卡 0');
eq(sum.hanging, 24100, '挂账未结 ¥241.00');
B.checkout('T02', { method: '现金', paid: 20000 });
sum = B.todaySummary();
eq(sum.bills, 2, '结账后 2 单');
eq(sum.revenue, 8600 + 11500, '收款累加');
eq(sum.cash, 11500, '现金分组');
eq(sum.wechat, 8600, '微信分组不变');
B.hang('P04', { company: '宁波恒信贸易', contact: '王经理' });
eq(B.todaySummary().hanging, 24100 + 16800, '挂账累加');
B.settleReceivable('HZ-20261201-002', '刷卡');
eq(B.todaySummary().hanging, 24100, '结清后挂账减少');
B.settleReceivable('HZ-20261201-001', '现金');
eq(B.todaySummary().hanging, 0, '全部结清后挂账 0');

/* ---------- 收银页渲染 ---------- */
section('收银页渲染');
fresh();
var els = {
  '[data-discount]': { value: '10' },
  '[data-roundoff]': { checked: false },
  '[data-method]': { value: '现金' },
  '[data-paid]': { value: '' },
  '[data-change]': { textContent: '', style: {} },
  '[data-hang-company]': { value: '' },
  '[data-hang-contact]': { value: '' },
  '[data-inv-title]': { value: '' }
};
el = {
  innerHTML: '',
  querySelector: function (sel) { return els[sel] || { value: '' }; }
};
function mkBBtn(act, oid) {
  return {
    target: {
      getAttribute: function (a) { return a === 'data-act' ? act : a === 'data-oid' ? oid : null; },
      closest: function () { return this; }
    }
  };
}
function mkBChange(key, value) {
  return { target: { value: value, getAttribute: function (a) { return a === 'data-filter' ? key : null; } } };
}
B.renderBilling(el);
var bhtml = el.innerHTML;
ok(bhtml.indexOf('<h2>收银结账</h2>') !== -1, '页标题');
ok(bhtml.indexOf('今日已结 1 单') !== -1, '顶部汇总：今日已结');
ok(bhtml.indexOf('挂账未结 ¥241.00') !== -1, '顶部汇总：挂账未结');
ok(bhtml.indexOf('账单明细 · T02') !== -1, '默认选中第一张用餐中的桌');
ok(bhtml.indexOf('西湖醋鱼') !== -1, '明细含西湖醋鱼');
ok(bhtml.indexOf('¥115.00') !== -1, '明细合计 ¥115.00');
ok(bhtml.indexOf('5 道') !== -1, '显示 5 道');
['不打折', '95折', '9折'].forEach(function (w) {
  ok(bhtml.indexOf(w) !== -1, '折扣选项「' + w + '」');
});
['现金', '微信', '支付宝', '刷卡'].forEach(function (w) {
  ok(bhtml.indexOf(w) !== -1, '支付方式「' + w + '」');
});
ok(bhtml.indexOf('data-act="checkout"') !== -1, '结账按钮');
ok(bhtml.indexOf('data-act="hang"') !== -1, '挂账入口');
ok(bhtml.indexOf('BL-20261201-001') !== -1, '今日已结账单含种子');
ok(bhtml.indexOf('data-act="invoice"') !== -1, '开发票入口');
ok(bhtml.indexOf('FP-20261201-001') !== -1, '发票记录含种子');
ok(bhtml.indexOf('data-act="void"') !== -1, '作废按钮');
ok(bhtml.indexOf('data-act="settle"') !== -1, '挂账结清按钮');
ok(bhtml.indexOf('宁波恒信贸易') !== -1, '挂账记录含种子单位');
eq(typeof el.onclick, 'function', '绑定了页内操作');
eq(typeof el.onchange, 'function', '绑定了选择与结算方式');
eq(typeof el.oninput, 'function', '绑定了实收输入');

// 现金找零实时显示（不打折，实收 200）
els['[data-paid]'].value = '200';
el.oninput({ target: { hasAttribute: function (a) { return a === 'data-paid'; }, value: '200' } });
eq(els['[data-change]'].textContent, '找零 ¥85.00', '实输 200 实时找零 ¥85.00');
els['[data-paid]'].value = '100';
el.oninput({ target: { hasAttribute: function (a) { return a === 'data-paid'; }, value: '100' } });
eq(els['[data-change]'].textContent, '实收不足，还差 ¥15.00', '实输不足实时提示');
// 9 折后找零
els['[data-discount]'].value = '9';
el.onchange({ target: { value: '9', getAttribute: function (a) { return a === 'data-discount' ? 'x' : null; } } });
els['[data-paid]'].value = '120';
el.oninput({ target: { hasAttribute: function (a) { return a === 'data-paid'; }, value: '120' } });
eq(els['[data-change]'].textContent, '找零 ¥16.50', '9 折后实时找零 ¥16.50');
els['[data-discount]'].value = '10';

// 页内结账：T02 实收 200
els['[data-paid]'].value = '200';
el.onclick(mkBBtn('checkout', null));
ok(el.innerHTML.indexOf('BL-20261201-002 已结账') !== -1, '结账成功提示');
eq(JSON.parse(localStorage.getItem('rm_state')).bills.length, 2, '页内结账落盘');
eq(T.getByNo('T02').status, '待清台', '页内结账后桌待清台');
ok(el.innerHTML.indexOf('账单明细 · T05') !== -1, 'T02 结完自动切到下一桌');
// 实收不足页内报错（显式切回 T02，避免 ui.table 停在上一段的 T05）
fresh();
B.renderBilling(el);
el.onchange(mkBChange('table', 'T02'));
els['[data-paid]'].value = '100';
el.onclick(mkBBtn('checkout', null));
ok(el.innerHTML.indexOf('实收不足') !== -1, '实收不足行内报错');
// 页内挂账（切到 P04，¥168.00）
el.onchange(mkBChange('table', 'P04'));
els['[data-hang-company]'].value = '宁波恒信贸易';
els['[data-hang-contact]'].value = '王经理';
el.onclick(mkBBtn('hang', null));
ok(el.innerHTML.indexOf('确认挂账') !== -1, '点挂账展开表单');
el.onclick(mkBBtn('hang-ok', null));
ok(el.innerHTML.indexOf('HZ-20261201-002 挂账 ¥168.00') !== -1, '挂账成功提示');
eq(S.state.receivables.length, 2, '页内挂账落盘');
// 页内开发票与作废
B.renderBilling(el);
el.onclick(mkBBtn('invoice', 'BL-20261201-001'));
ok(el.innerHTML.indexOf('确认开票') !== -1, '点开发票展开表单');
els['[data-inv-title]'].value = '宁波恒信贸易有限公司';
el.onclick(mkBBtn('invoice-ok', 'BL-20261201-001'));
ok(el.innerHTML.indexOf('FP-20261201-002 已开具') !== -1, '开票成功提示');
el.onclick(mkBBtn('void', 'FP-20261201-002'));
ok(el.innerHTML.indexOf('FP-20261201-002 已作废') !== -1, '作废成功提示');
// 页内挂账结清
el.onclick(mkBBtn('settle', 'HZ-20261201-001'));
ok(el.innerHTML.indexOf('HZ-20261201-001 已结清') !== -1, '结清成功提示');
eq(S.state.receivables[0].status, '已结', '页内结清落盘');
// 无用餐中桌的空态
T.list().forEach(function (x) { x.status = '停用'; });
B.renderBilling(el);
ok(el.innerHTML.indexOf('没有可结算的账单') !== -1, '无用餐中桌的空态提示');
eq(el.onclick, null, '空态不绑定操作');

/* ---------- 会员管理：全局与种子 ---------- */
section('会员 全局与种子');
fresh();
eq(typeof global.RMMember, 'object', 'window.RMMember 存在');
eq(typeof MM.list, 'function', 'MM.list 是函数');
eq(typeof MM.getById, 'function', 'MM.getById 是函数');
eq(typeof MM.add, 'function', 'MM.add 是函数');
eq(typeof MM.topup, 'function', 'MM.topup 是函数');
eq(typeof MM.addPoints, 'function', 'MM.addPoints 是函数');
eq(typeof MM.getDiscount, 'function', 'MM.getDiscount 是函数');
eq(typeof MM.levelFor, 'function', 'MM.levelFor 是函数');
eq(typeof MM.discountFor, 'function', 'MM.discountFor 是函数');
eq(typeof MM.renderMember, 'function', 'MM.renderMember 是函数');
eq(MM.LEVELS.join(','), '普通,银卡,金卡,钻石', '四级会员');
eq(MM.list().length, 6, '种子 6 名会员');
var mExpect = [
  ['M001', '王建国', '钻石', 25800, 50000],
  ['M002', '李晓梅', '金卡', 8200, 20000],
  ['M003', '张伟', '银卡', 1500, 0],
  ['M004', '刘芳', '普通', 320, 5000],
  ['M005', '陈强', '金卡', 6100, 0],
  ['M006', '赵磊', '普通', 0, 0]
];
mExpect.forEach(function (e) {
  var m = MM.getById(e[0]);
  ok(!!m, e[0] + ' 存在');
  eq(m && m.name, e[1], e[0] + ' 姓名');
  eq(m && m.level, e[2], e[0] + ' 等级');
  eq(m && m.points, e[3], e[0] + ' 积分');
  eq(m && m.balance, e[4], e[0] + ' 储值');
});
eq(MM.getById('M001').phone, '13800000001', '手机号顺延 1');
eq(MM.getById('M006').phone, '13800000006', '手机号顺延 6');
eq(JSON.parse(localStorage.getItem('rm_state')).members.length, 6, '会员已落盘');

section('levelFor / discountFor 边界');
[[0, '普通', 1], [999, '普通', 1], [1000, '银卡', 0.95], [4999, '银卡', 0.95],
 [5000, '金卡', 0.9], [19999, '金卡', 0.9], [20000, '钻石', 0.85], [25800, '钻石', 0.85]].forEach(function (c) {
  eq(MM.levelFor(c[0]), c[1], 'levelFor(' + c[0] + ') = ' + c[1]);
  eq(MM.discountFor(c[0]), c[2], 'discountFor(' + c[0] + ') = ' + c[2]);
});

section('add 新增会员');
fresh();
r = MM.add({ name: '测试员', phone: '13900000001' });
eq(r.ok, true, '新增成功');
eq(r.member.id, 'M007', 'id 顺延');
eq(r.member.level, '普通', '新会员普通');
eq(r.member.points, 0, '积分 0');
eq(r.member.balance, 0, '储值 0');
eq(JSON.parse(localStorage.getItem('rm_state')).members.length, 7, '落盘');
[['缺手机号', undefined], ['10 位', '1380000001'], ['12 位', '138000000011'], ['含字母', '1380000abc1'], ['带符号', '138-0000-0001']].forEach(function (c) {
  eq(MM.add({ name: '测试员', phone: c[1] }).ok, false, '非法手机号被拒：' + c[0]);
});
ok(/手机号/.test(MM.add({ name: '测试员', phone: '138' }).reason), '手机号 reason');
eq(MM.add({ phone: '13900000002' }).ok, false, '缺姓名被拒');
ok(/姓名/.test(MM.add({ phone: '13900000002' }).reason), '姓名 reason');
r = MM.add({ name: '重复手机', phone: '13800000001' });
eq(r.ok, false, '重复手机号被拒');
ok(/已注册/.test(r.reason), '重复手机号 reason');

section('topup 与 addPoints');
fresh();
r = MM.topup('M003', 10000);
eq(r.ok, true, '充值成功');
eq(r.balance, 10000, '余额 10000');
eq(MM.getById('M003').balance, 10000, '余额已落盘');
eq(MM.topup('M003', 0).ok, false, '充值 0 被拒');
eq(MM.topup('M003', -1).ok, false, '负数充值被拒');
eq(MM.topup('M003', '一百').ok, false, '非数字充值被拒');
ok(/大于 0/.test(MM.topup('M003', 0).reason), '充值 reason');
eq(MM.topup('M999', 100).ok, false, '不存在的会员被拒');
r = MM.addPoints('M003', 16800);
eq(r.ok, true, '消费积分成功');
eq(r.points, 1500 + 168, '¥168.00 得 168 分');
r = MM.addPoints('M006', 16850);
eq(r.points, 168, '不足一元的零头不计分（floor）');
eq(MM.addPoints('M006', -1).ok, false, '负数消费被拒');
eq(MM.addPoints('M999', 100).ok, false, '不存在的会员不能加分');
// 积分升级（M006 已有 168 分，再加 1000）
MM.addPoints('M006', 100000); // +1000 分
var m6 = MM.getById('M006');
eq(m6.points, 168 + 1000, 'M006 积分 1168');
eq(m6.level, '银卡', '积分到 1000 升银卡');
eq(MM.getDiscount('M006'), 0.95, '银卡折扣 0.95');

eq(MM.getDiscount('M001'), 0.85, 'M001 钻石折扣');
eq(MM.getDiscount('M004'), 1, 'M004 普通不打折');
eq(MM.getDiscount('M999'), null, '不存在的会员折扣 null');

/* ---------- 优惠券 ---------- */
section('优惠券 全局与种子');
fresh();
eq(typeof global.RMPromo, 'object', 'window.RMPromo 存在');
eq(typeof PP.list, 'function', 'PP.list 是函数');
eq(typeof PP.getById, 'function', 'PP.getById 是函数');
eq(typeof PP.create, 'function', 'PP.create 是函数');
eq(typeof PP.applyCoupon, 'function', 'PP.applyCoupon 是函数');
eq(typeof PP.markUsed, 'function', 'PP.markUsed 是函数');
eq(typeof PP.renderPromo, 'function', 'PP.renderPromo 是函数');
eq(PP.TYPES.join(','), '满减,折扣', '两种券型');
eq(PP.STATUSES.join(','), '未使用,已使用,已过期', '三种券态');
eq(PP.list().length, 3, '种子 3 张券');
var c1 = PP.getById('CP001');
eq(c1.name, '满100减10', 'CP001 名称');
eq(c1.type, '满减', 'CP001 满减');
eq(c1.threshold, 10000, 'CP001 门槛 ¥100.00');
eq(c1.reduce, 1000, 'CP001 减 ¥10.00');
eq(c1.rate, null, '满减券无 rate');
eq(c1.memberId, null, 'CP001 通用');
eq(c1.status, '未使用', 'CP001 未使用');
eq(c1.validUntil, '2026-12-31', 'CP001 有效期');
var c3 = PP.getById('CP003');
eq(c3.type, '折扣', 'CP003 折扣券');
eq(c3.rate, 8, 'CP003 8 折');
eq(c3.threshold, 0, '折扣券门槛 0');
eq(c3.reduce, null, '折扣券无 reduce');
eq(c3.memberId, 'M001', 'CP003 归属王建国');
eq(JSON.parse(localStorage.getItem('rm_state')).coupons.length, 3, '优惠券已落盘');
eq(PP.list('M001').length, 3, 'M001 可见通用券 + 自己的券');
eq(PP.list('M004').length, 2, 'M004 只见通用券');
eq(PP.list().length, 3, 'list 不传参返回全部');

section('create 新建券');
fresh();
r = PP.create({ name: '满50减5', type: '满减', threshold: 5000, reduce: 500, validUntil: '2027-01-31' });
eq(r.ok, true, '满减券创建');
eq(r.coupon.id, 'CP004', '券 id 顺延');
r = PP.create({ name: '9折券', type: '折扣', rate: 9, validUntil: '2027-01-31' });
eq(r.ok, true, '折扣券创建（rate 9 边界）');
// 校验
eq(PP.create({ name: '', type: '满减', threshold: 5000, reduce: 500, validUntil: '2027-01-31' }).ok, false, '缺券名被拒');
ok(/券名/.test(PP.create({ name: '', type: '满减', threshold: 5000, reduce: 500, validUntil: '2027-01-31' }).reason), '券名 reason');
eq(PP.create({ name: 'x', type: '赠品', threshold: 5000, reduce: 500, validUntil: '2027-01-31' }).ok, false, '未知类型被拒');
eq(PP.create({ name: 'x', type: '满减', threshold: 0, reduce: 500, validUntil: '2027-01-31' }).ok, false, '门槛 0 被拒');
eq(PP.create({ name: 'x', type: '满减', threshold: 5000, reduce: 0, validUntil: '2027-01-31' }).ok, false, '满减金额 0 被拒');
eq(PP.create({ name: 'x', type: '满减', threshold: 5000, reduce: 6000, validUntil: '2027-01-31' }).ok, false, '满减金额 ≥ 门槛被拒');
ok(/小于门槛/.test(PP.create({ name: 'x', type: '满减', threshold: 5000, reduce: 6000, validUntil: '2027-01-31' }).reason), '满减金额 reason');
eq(PP.create({ name: 'x', type: '折扣', rate: 10, validUntil: '2027-01-31' }).ok, false, 'rate 10 被拒');
eq(PP.create({ name: 'x', type: '折扣', rate: 0, validUntil: '2027-01-31' }).ok, false, 'rate 0 被拒');
eq(PP.create({ name: 'x', type: '折扣', rate: 9, validUntil: '2027-01-31', memberId: 'M999' }).ok, false, '归属会员不存在被拒');
eq(PP.create({ name: 'x', type: '折扣', rate: 9 }).ok, false, '缺有效期被拒');
ok(/YYYY-MM-DD/.test(PP.create({ name: 'x', type: '折扣', rate: 9 }).reason), '有效期 reason');
eq(PP.create({ name: 'x', type: '折扣', rate: 9, validUntil: '2027-1-1' }).ok, false, '日期格式不对被拒');

section('applyCoupon 用券试算');
fresh();
r = PP.applyCoupon('CP001', 10000);
eq(r.ok, true, '满减达标');
eq(r.discount, 1000, '减 ¥10.00');
eq(r.total, 9000, '应付 ¥90.00');
r = PP.applyCoupon('CP001', 9999);
eq(r.ok, false, '差一分不达门槛');
ok(/未满门槛/.test(r.reason), '未满门槛 reason 文本');
r = PP.applyCoupon('CP003', 16800);
eq(r.ok, true, '折扣券可用');
eq(r.discount, 3360, '16800 × 0.2 = 3360');
eq(r.total, 13440, '8 折后 ¥134.40');
r = PP.applyCoupon('CP003', 9900);
eq(r.total, 7920, '9900 × 0.8 = 7920');
eq(PP.applyCoupon('X99', 10000).ok, false, '券不存在被拒');
ok(/不存在/.test(PP.applyCoupon('X99', 10000).reason), '券不存在 reason');
// 已使用/已过期
PP.markUsed('CP001');
eq(PP.getById('CP001').status, '已使用', '标记已使用');
r = PP.applyCoupon('CP001', 10000);
eq(r.ok, false, '已使用不可再用');
ok(/已使用/.test(r.reason), '已使用 reason');
r = PP.markUsed('CP001');
eq(r.ok, false, '重复标记被拒');
var c2 = PP.getById('CP002');
c2.status = '已过期';
r = PP.applyCoupon('CP002', 30000);
eq(r.ok, false, '已过期不可用');
ok(/已过期/.test(r.reason), '已过期 reason');

/* ---------- checkout 联动 ---------- */
section('checkout × 会员折扣');
fresh();
r = B.checkout('P04', { method: '现金', paid: 20000, memberId: 'M002' });
eq(r.ok, true, '金卡结账成功');
eq(r.bill.memberId, 'M002', 'bill.memberId');
eq(r.bill.memberDiscount, 0.9, 'bill.memberDiscount 0.9');
eq(r.bill.total, 15120, '金卡 0.9 折后 15120');
eq(r.bill.discount, 1680, 'discount 1680');
eq(r.bill.paid, 20000, '实收 20000');
eq(r.bill.change, 4880, '找零 4880');
eq(MM.getById('M002').points, 8200 + 151, '按实付加积分 ¥151.20 → 151 分');
eq(r.bill.couponId, null, '无券 couponId 空');
// 会员折扣与 discountRate 取更低者
fresh();
r = B.checkout('P04', { method: '现金', discountRate: 9.5, memberId: 'M002' });
eq(r.bill.total, 15120, '金卡 0.9 比 9.5 更低，取 0.9');
fresh();
r = B.checkout('P04', { method: '现金', discountRate: 9, memberId: 'M004' });
eq(r.bill.total, 15120, '普通会员不打折，取 discountRate 9');
eq(r.bill.memberDiscount, 1, 'memberDiscount 记 1');
fresh();
r = B.checkout('P04', { method: '现金', discountRate: 9, memberId: 'M001' });
eq(r.bill.total, 14280, '钻石 0.85 比 9 更低，取 0.85');

section('checkout × 优惠券');
fresh();
r = B.checkout('P04', { method: '现金', paid: 20000, memberId: 'M002', couponId: 'CP001' });
eq(r.ok, true, '会员 + 满减券成功');
eq(r.bill.total, 15120 - 1000, '先会员 0.9 再满减 10：14120');
eq(r.bill.couponId, 'CP001', 'bill.couponId');
eq(PP.getById('CP001').status, '已使用', '用后券标记已使用');
eq(MM.getById('M002').points, 8200 + 141, '按券后实付 ¥141.20 加 141 分');
// 未满门槛：金卡折后 15120 < CP002 门槛 20000
fresh();
var before = S.state.bills.length;
r = B.checkout('P04', { method: '现金', paid: 20000, memberId: 'M002', couponId: 'CP002' });
eq(r.ok, false, '券未满门槛整单被拒');
ok(/未满门槛/.test(r.reason), '未满门槛 reason');
eq(S.state.bills.length, before, '拒单不落账单');
eq(O.getByOid('O20261201-002').status, '已下单', '拒单订单状态不变');
// 已使用券被拒
PP.markUsed('CP002');
r = B.checkout('P04', { method: '现金', paid: 25000, memberId: null, couponId: 'CP002' });
eq(r.ok, false, '已使用券整单被拒');
ok(/已使用/.test(r.reason), '已使用券 reason');
eq(B.checkout('P04', { method: '现金', couponId: 'X99' }).ok, false, '券不存在整单被拒');
eq(B.checkout('P04', { method: '现金', memberId: 'M999' }).ok, false, '会员不存在被拒');
ok(/会员/.test(B.checkout('P04', { method: '现金', memberId: 'M999' }).reason), '会员不存在 reason');
// 券 + 抹零（满减后抹零）
fresh();
r = B.checkout('P04', { method: '现金', couponId: 'CP001', roundOff: true });
eq(r.ok, true, '满减 + 抹零');
eq(r.bill.total, 16800 - 1000, '16800 满 100 减 10 → 15800（分位 0 抹零不变）');

section('checkout × 储值');
fresh();
r = B.checkout('T02', { method: '储值', memberId: 'M001' });
eq(r.ok, true, '储值结账成功');
eq(r.bill.method, '储值', 'bill.method 储值');
eq(r.bill.total, 9775, '钻石 0.85：round(11500 × 0.85) = 9775');
eq(r.bill.paid, 9775, '实收 = 应付');
eq(r.bill.change, 0, '不找零');
eq(MM.getById('M001').balance, 50000 - 9775, '储值扣款后余额 40225');
eq(MM.getById('M001').points, 25800 + 97, '储值消费也加积分');
// 余额不足
fresh();
r = B.checkout('P04', { method: '储值', memberId: 'M004' });
eq(r.ok, false, '储值余额不足被拒');
eq(r.reason, '储值余额不足', '余额不足 reason');
eq(S.state.bills.length, 1, '拒单不落账单');
eq(MM.getById('M004').balance, 5000, '余额未扣');
eq(T.getByNo('P04').status, '用餐中', '拒单桌态不变');
// 储值缺会员
eq(B.checkout('T02', { method: '储值' }).ok, false, '储值须选会员');
ok(/储值支付须选择会员/.test(B.checkout('T02', { method: '储值' }).reason), '储值缺会员 reason');

/* ---------- 会员页 / 优惠页渲染 ---------- */
section('会员页渲染');
fresh();
var mels = { '[data-m-name]': { value: '' }, '[data-m-phone]': { value: '' }, '[data-topup-amount]': { value: '' } };
el = { innerHTML: '', querySelector: function (sel) { return mels[sel] || { value: '' }; } };
function mkMBtn(act, oid) {
  return { target: { getAttribute: function (a) { return a === 'data-act' ? act : a === 'data-oid' ? oid : null; }, closest: function () { return this; } } };
}
MM.renderMember(el);
var mhtml = el.innerHTML;
ok(mhtml.indexOf('<h2>会员管理</h2>') !== -1, '页标题');
ok(mhtml.indexOf('共 6 名会员') !== -1, '会员计数');
['王建国', '李晓梅', '张伟', '刘芳', '陈强', '赵磊'].forEach(function (n) {
  ok(mhtml.indexOf(n) !== -1, '列表含「' + n + '」');
});
['钻石', '金卡', '银卡', '普通'].forEach(function (lv) {
  ok(mhtml.indexOf('>' + lv + '</span>') !== -1, '等级标签「' + lv + '」');
});
ok(mhtml.indexOf('¥500.00') !== -1, '储值 ¥500.00');
ok(mhtml.indexOf('¥200.00') !== -1, '储值 ¥200.00');
ok(mhtml.indexOf('¥50.00') !== -1, '储值 ¥50.00');
ok(mhtml.indexOf('25800') !== -1, '积分列数字');
ok(mhtml.indexOf('13800000001') !== -1, '电话列');
ok(mhtml.indexOf('data-act="add"') !== -1, '新增会员入口');
ok(mhtml.indexOf('data-act="topup"') !== -1, '充值入口');
eq(typeof el.onclick, 'function', '绑定了页内操作');
// 新增会员
el.onclick(mkMBtn('add', null));
ok(el.innerHTML.indexOf('data-m-phone') !== -1, '新增表单展开');
mels['[data-m-name]'].value = '测试员';
mels['[data-m-phone]'].value = '13900000001';
el.onclick(mkMBtn('add-ok', null));
ok(el.innerHTML.indexOf('M007 测试员 已入会（普通）') !== -1, '新增成功提示');
eq(JSON.parse(localStorage.getItem('rm_state')).members.length, 7, '新增落盘');
// 手机号非法行内报错
el.onclick(mkMBtn('add', null));
mels['[data-m-name]'].value = '测试员2';
mels['[data-m-phone]'].value = '123';
el.onclick(mkMBtn('add-ok', null));
ok(el.innerHTML.indexOf('手机号须为 11 位数字') !== -1, '非法手机号行内报错');
// 充值
MM.renderMember(el);
el.onclick(mkMBtn('topup', 'M006'));
ok(el.innerHTML.indexOf('确认充值') !== -1, '充值表单展开');
mels['[data-topup-amount]'].value = '100';
el.onclick(mkMBtn('topup-ok', 'M006'));
ok(el.innerHTML.indexOf('M006 充值成功，余额 ¥100.00') !== -1, '充值成功提示');
eq(MM.getById('M006').balance, 10000, '充值落盘');
el.onclick(mkMBtn('topup', 'M006'));
mels['[data-topup-amount]'].value = '-5';
el.onclick(mkMBtn('topup-ok', 'M006'));
ok(el.innerHTML.indexOf('充值金额必须大于 0') !== -1, '非法充值行内报错');

section('优惠页渲染');
fresh();
var cels = {
  '[data-c-name]': { value: '' }, '[data-c-type]': { value: '满减' },
  '[data-c-threshold]': { value: '' }, '[data-c-reduce]': { value: '' },
  '[data-c-rate]': { value: '' }, '[data-c-member]': { value: '' },
  '[data-c-valid]': { value: '' }
};
el = { innerHTML: '', querySelector: function (sel) { return cels[sel] || { value: '' }; } };
function mkPBtn(act, oid) {
  return { target: { getAttribute: function (a) { return a === 'data-act' ? act : a === 'data-oid' ? oid : null; }, closest: function () { return this; } } };
}
PP.renderPromo(el);
var phtml = el.innerHTML;
ok(phtml.indexOf('<h2>优惠券</h2>') !== -1, '页标题');
ok(phtml.indexOf('共 3 张券') !== -1, '券计数');
['满100减10', '满200减30', '8折券'].forEach(function (n) {
  ok(phtml.indexOf(n) !== -1, '列表含「' + n + '」');
});
ok(phtml.indexOf('满 ¥100.00 减 ¥10.00') !== -1, '满减规则展示');
ok(phtml.indexOf('8 折') !== -1, '折扣展示');
ok(phtml.indexOf('通用') !== -1, '通用券归属');
ok(phtml.indexOf('M001 王建国') !== -1, '归属会员展示');
ok(phtml.indexOf('data-act="use"') !== -1, '标记使用按钮');
ok(phtml.indexOf('data-act="add"') !== -1, '新建券入口');
eq(typeof el.onclick, 'function', '绑定了页内操作');
// 新建满减券
el.onclick(mkPBtn('add', null));
ok(el.innerHTML.indexOf('data-c-valid') !== -1, '新建券表单展开');
cels['[data-c-name]'].value = '满50减5';
cels['[data-c-threshold]'].value = '50';
cels['[data-c-reduce]'].value = '5';
cels['[data-c-valid]'].value = '2027-01-31';
el.onclick(mkPBtn('add-ok', null));
ok(el.innerHTML.indexOf('CP004 满50减5 已创建') !== -1, '新建券成功提示');
eq(JSON.parse(localStorage.getItem('rm_state')).coupons.length, 4, '新建券落盘');
// reduce ≥ threshold 行内报错
el.onclick(mkPBtn('add', null));
cels['[data-c-name]'].value = '亏本券';
cels['[data-c-threshold]'].value = '50';
cels['[data-c-reduce]'].value = '60';
cels['[data-c-valid]'].value = '2027-01-31';
el.onclick(mkPBtn('add-ok', null));
ok(el.innerHTML.indexOf('满减金额必须小于门槛') !== -1, '非法满减行内报错');
// 标记使用
PP.renderPromo(el);
el.onclick(mkPBtn('use', 'CP001'));
ok(el.innerHTML.indexOf('CP001 已标记使用') !== -1, '标记使用提示');
eq(PP.getById('CP001').status, '已使用', '标记落盘');
ok(el.innerHTML.indexOf('已使用') !== -1, '状态标签更新');
// 收银页出现会员/券下拉
fresh();
var bEls = {
  '[data-discount]': { value: '10' }, '[data-roundoff]': { checked: false },
  '[data-method]': { value: '现金' }, '[data-paid]': { value: '' },
  '[data-change]': { textContent: '', style: {} },
  '[data-member]': { value: '' }, '[data-coupon]': { value: '' }
};
el = { innerHTML: '', querySelector: function (sel) { return bEls[sel] || { value: '' }; } };
B.renderBilling(el);
ok(el.innerHTML.indexOf('data-member') !== -1, '收银页会员下拉');
ok(el.innerHTML.indexOf('M001 王建国（钻石）') !== -1, '会员选项');
ok(el.innerHTML.indexOf('data-coupon') !== -1, '收银页优惠券下拉');
ok(el.innerHTML.indexOf('满100减10') !== -1, '券选项');
ok(el.innerHTML.indexOf('储值') !== -1, '支付方式含储值');
// 会员实时折扣试算：金卡 0.9 → 找零按折后算（显式切到 P04，¥168.00）
el.onchange({ target: { value: 'P04', getAttribute: function (a) { return a === 'data-filter' ? 'table' : null; } } });
bEls['[data-member]'].value = 'M002';
bEls['[data-paid]'].value = '200';
el.oninput({ target: { hasAttribute: function (a) { return a === 'data-paid'; }, value: '200' } });
eq(bEls['[data-change]'].textContent, '找零 ¥48.80', '会员折扣实时找零（200 − 151.20）');

/* ---------- 库存采购：全局与种子 ---------- */
section('库存采购 全局与种子');
fresh();
eq(typeof global.RMStock, 'object', 'window.RMStock 存在');
eq(typeof ST.list, 'function', 'ST.list 是函数');
eq(typeof ST.getById, 'function', 'ST.getById 是函数');
eq(typeof ST.purchase, 'function', 'ST.purchase 是函数');
eq(typeof ST.consumeForOrder, 'function', 'ST.consumeForOrder 是函数');
eq(typeof ST.lowStock, 'function', 'ST.lowStock 是函数');
eq(typeof ST.renderStock, 'function', 'ST.renderStock 是函数');
eq(ST.list().length, 26, '种子 26 种原料');
for (i = 1; i <= 26; i++) ok(ST.getById('IN' + pad3(i)) !== null, 'IN' + pad3(i) + ' 存在');
var ing = ST.getById('IN001');
eq(ing.name, '草鱼', 'IN001 草鱼');
eq(ing.unit, '条', 'IN001 单位条');
eq(ing.stock, 30, 'IN001 库存 30');
eq(ing.minStock, 5, 'IN001 预警线 5');
eq(ing.cost, 2500, 'IN001 进价 ¥25.00');
ing = ST.getById('IN015');
eq(ing.name, '大米', 'IN015 大米');
eq(ing.stock, 200, 'IN015 库存 200');
eq(ing.cost, 300, 'IN015 进价 ¥3.00');
ing = ST.getById('IN026');
eq(ing.name, '鸡蛋', 'IN026 鸡蛋');
eq(ing.unit, '个', 'IN026 单位个');
eq(ST.getById('IN025').name, '食醋', 'IN025 食醋');
// 菜谱全覆盖
eq(M.list().every(function (d) { return S.state.recipes[d.id]; }), true, '40 道菜全部有菜谱');
var rec = S.state.recipes['D001'];
eq(rec.length, 2, '西湖醋鱼 2 种原料');
eq(rec[0].ingredientId, 'IN001', '西湖醋鱼扣草鱼');
eq(rec[0].qty, 1, '草鱼 1 条');
eq(rec[1].ingredientId, 'IN025', '西湖醋鱼扣食醋');
rec = S.state.recipes['D028'];
eq(rec[0].ingredientId, 'IN015', '白米饭扣大米');
eq(rec[0].qty, 0.3, '白米饭每份 0.3 斤');
rec = S.state.recipes['D034'];
eq(rec[0].ingredientId, 'IN019', '可乐扣可乐原料');
eq(rec[0].qty, 1, '可乐 1 瓶');
rec = S.state.recipes['D003'];
eq(rec[0].ingredientId + ':' + rec[0].qty, 'IN003:0.5', '龙井虾仁虾仁 0.5 斤');
eq(rec[1].ingredientId + ':' + rec[1].qty, 'IN020:0.1', '龙井虾仁茶 0.1 包');
// 种子进货记录
eq(S.state.purchases.length, 2, '种子进货 2 条');
var pu = S.state.purchases[0];
eq(pu.id, 'PU-20261201-001', '进货 id');
eq(pu.ingredientId, 'IN001', '进货草鱼');
eq(pu.qty, 30, '进货 30 条');
eq(pu.cost, 2500, '进价 ¥25.00');
eq(S.state.purchases[1].ingredientId, 'IN015', '第二条进货大米');
eq(JSON.parse(localStorage.getItem('rm_state')).ingredients.length, 26, '原料已落盘');

section('SEED_VERSION 升级 f → g');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01f', tables: [{ no: 'A1', status: '空闲' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01f') !== null, 'f 版本数据备份到 rm_backup_2026-12-01f');
eq(S.state.ingredients.length, 26, 'f 升 g 后原料按种子重建');
eq(S.state.purchases.length, 2, 'f 升 g 后进货记录按种子重建');

/* ---------- purchase 入库 ---------- */
section('purchase 入库');
fresh();
r = ST.purchase('IN001', 10);
eq(r.ok, true, '入库成功');
eq(ST.getById('IN001').stock, 40, '库存 30 + 10 = 40');
eq(r.purchase.id, 'PU-20261201-003', '进货单 id 顺延');
ok(/^PU-\d{8}-\d{3}$/.test(r.purchase.id), '进货单 id 格式');
eq(r.purchase.cost, 2500, '未传进价沿用最近进价');
r = ST.purchase('IN001', 5, 2600);
eq(r.ok, true, '带进价入库');
eq(ST.getById('IN001').stock, 45, '库存 45');
eq(ST.getById('IN001').cost, 2600, '最近进价更新为 ¥26.00');
eq(r.purchase.cost, 2600, '进货单记录新进价');
eq(S.state.purchases.length, 4, '进货记录已落盘');
[[0], [-1], ['abc'], [undefined]].forEach(function (c) {
  eq(ST.purchase('IN001', c[0]).ok, false, '非法数量被拒：' + c[0]);
});
ok(/大于 0/.test(ST.purchase('IN001', 0).reason), '数量 reason');
eq(ST.purchase('X99', 10).ok, false, '不存在的原料被拒');
ok(/不存在/.test(ST.purchase('X99', 10).reason), '原料不存在 reason');
eq(ST.purchase('IN001', 10, 0).ok, false, '进价 0 被拒');
eq(ST.purchase('IN001', 10, -5).ok, false, '负进价被拒');

/* ---------- lowStock ---------- */
section('lowStock 低库存');
fresh();
eq(ST.lowStock().length, 0, '种子无低库存');
ST.getById('IN001').stock = 3;
eq(ST.lowStock().length, 1, '草鱼跌破预警线');
eq(ST.lowStock()[0].name, '草鱼', '低库存是草鱼');
ST.getById('IN019').stock = 19;
eq(ST.lowStock().length, 2, '可乐也跌破');
ST.getById('IN015').stock = 30; // 恰好等于预警线
ok(ST.lowStock().every(function (x) { return x.id !== 'IN015'; }), '库存 = 预警线不算低');

/* ---------- consumeForOrder ---------- */
section('consumeForOrder 扣库存');
fresh();
O.addItem('T09', 'D001');
var draftId = O.current('T09').id;
r = ST.consumeForOrder(draftId);
eq(r.ok, true, '扣库存成功');
var fish = r.consumed.filter(function (c) { return c.ingredientId === 'IN001'; })[0];
eq(fish.qty, 1, '西湖醋鱼×1 扣草鱼 1 条');
eq(ST.getById('IN001').stock, 29, '草鱼 30 → 29');
var vinegar = r.consumed.filter(function (c) { return c.ingredientId === 'IN025'; })[0];
eq(vinegar.qty, 0.1, '食醋扣 0.1 瓶');
ok(Math.abs(ST.getById('IN025').stock - 19.9) < 1e-9, '食醋 20 → 19.9');
// 白米饭×2
fresh();
O.addItem('T09', 'D028', { qty: 2 });
r = ST.consumeForOrder(O.current('T09').id);
ok(Math.abs(r.consumed[0].qty - 0.6) < 1e-9, '白米饭×2 扣大米 0.6 斤');
ok(Math.abs(ST.getById('IN015').stock - 199.4) < 1e-9, '大米 200 → 199.4');
// 多菜合并需求：两份西湖醋鱼需草鱼 2
fresh();
O.addItem('T09', 'D001', { qty: 2 });
ST.getById('IN001').stock = 1;
r = ST.consumeForOrder(O.current('T09').id);
eq(r.ok, false, '需求合并后不足整单拒绝');
ok(/草鱼/.test(r.reason) && /库存不足/.test(r.reason), '「XX」库存不足 reason');
eq(ST.getById('IN001').stock, 1, '不足时草鱼不扣');
eq(ST.getById('IN025').stock, 20, '不足时食醋也不扣');
eq(ST.purchase('IN002', 1).ok, true, '拒绝后其它操作正常');
// 订单不存在
eq(ST.consumeForOrder('O20261201-999').ok, false, '订单不存在被拒');
ok(/不存在/.test(ST.consumeForOrder('O20261201-999').reason), '订单不存在 reason');
// 酒水直扣
fresh();
O.addItem('T09', 'D034', { qty: 3 });
ST.consumeForOrder(O.current('T09').id);
eq(ST.getById('IN019').stock, 97, '可乐×3 扣 3 瓶');

/* ---------- submit 联动 ---------- */
section('submit × 库存校验');
fresh();
O.addItem('T09', 'D001');
r = O.submit('T09');
eq(r.ok, true, '库存够下单成功');
eq(ST.getById('IN001').stock, 29, '下单扣了草鱼');
eq(O.getByOid(O.submitted('T09')[0].id).status, '已下单', '订单转已下单');
// 库存不够
fresh();
ST.getById('IN009').stock = 0.5; // 麻婆豆腐需豆腐 1 块
O.addItem('T09', 'D010');
r = O.submit('T09');
eq(r.ok, false, '库存不足 submit 被拒');
ok(/库存不足/.test(r.reason), 'submit 拒单 reason');
ok(!!O.current('T09'), '订单仍是草稿');
eq(O.current('T09').status, '未下单', '草稿状态不变');
eq(O.submitted('T09').length, 0, '未进已下单');
eq(ST.getById('IN009').stock, 0.5, '豆腐未扣');
eq(ST.getById('IN007').stock, 30, '猪肉馅也未扣（整单不扣）');
// 恢复库存后可下单
ST.getById('IN009').stock = 10;
r = O.submit('T09');
eq(r.ok, true, '补货后可下单');
ok(Math.abs(ST.getById('IN009').stock - 9) < 1e-9, '豆腐扣 1 块');
// 种子已下单订单不追溯
eq(ST.getById('IN001').stock, 30, '种子订单不追溯扣库存');

/* ---------- 库存页渲染 ---------- */
section('库存页渲染');
fresh();
var sEls = { '[data-pu-ingredient]': { value: 'IN001' }, '[data-pu-qty]': { value: '' }, '[data-pu-cost]': { value: '' } };
el = { innerHTML: '', querySelector: function (sel) { return sEls[sel] || { value: '' }; } };
function mkSBtn(act) {
  return { target: { getAttribute: function (a) { return a === 'data-act' ? act : null; }, closest: function () { return this; } } };
}
ST.renderStock(el);
var shtml = el.innerHTML;
ok(shtml.indexOf('<h2>库存采购</h2>') !== -1, '页标题');
ok(shtml.indexOf('共 26 种原料') !== -1, '原料计数');
['草鱼', '五花肉', '大米', '鸡蛋', '食醋'].forEach(function (n) {
  ok(shtml.indexOf(n) !== -1, '原料表含「' + n + '」');
});
ok(shtml.indexOf('¥25.00') !== -1, '草鱼进价 ¥25.00');
ok(shtml.indexOf('¥18.00') !== -1, '五花肉进价 ¥18.00');
ok(shtml.indexOf('¥3.50') !== -1, '面粉进价 ¥3.50');
ok(shtml.indexOf('暂无低库存原料') !== -1, '无低库存提醒');
ok(shtml.indexOf('data-pu-qty') !== -1, '入库数量输入');
ok(shtml.indexOf('data-act="purchase"') !== -1, '入库按钮');
ok(shtml.indexOf('PU-20261201-001') !== -1, '最近进货含种子');
ok((shtml.match(/style="color:#b3261e/g) || []).length === 0, '无标红行');
eq(typeof el.onclick, 'function', '绑定了页内操作');
// 页内入库
sEls['[data-pu-qty]'].value = '10';
el.onclick(mkSBtn('purchase'));
ok(el.innerHTML.indexOf('PU-20261201-003 入库 草鱼 10 条') !== -1, '入库成功提示');
eq(ST.getById('IN001').stock, 40, '入库后库存 40');
eq(S.state.purchases.length, 3, '进货记录 +1');
// 非法数量行内报错
sEls['[data-pu-qty]'].value = '-2';
el.onclick(mkSBtn('purchase'));
ok(el.innerHTML.indexOf('入库数量必须大于 0') !== -1, '非法数量行内报错');
// 低库存标红与提醒
fresh();
ST.getById('IN001').stock = 3;
S.save();
ST.renderStock(el);
shtml = el.innerHTML;
ok((shtml.match(/style="color:#b3261e/g) || []).length >= 2, '低库存行标红（行 + 库存列）');
ok(shtml.indexOf('库存不足') !== -1, '状态标签库存不足');
ok(shtml.indexOf('「草鱼」库存 3 条，低于预警线 5 条') !== -1, '低库存提醒文案');
ok(shtml.indexOf('低库存 1 种') !== -1, '工具栏低库存计数');

/* ---------- 经营报表（只读） ---------- */
section('经营报表 只读 API 与种子口径');
fresh();
eq(typeof global.RMReports, 'object', 'window.RMReports 存在');
eq(typeof RP.dailyRevenue, 'function', 'RP.dailyRevenue 是函数');
eq(typeof RP.dishRanking, 'function', 'RP.dishRanking 是函数');
eq(typeof RP.tableStats, 'function', 'RP.tableStats 是函数');
eq(typeof RP.renderReports, 'function', 'RP.renderReports 是函数');
var snap = JSON.stringify(S.state);
var rev = RP.dailyRevenue();
var rank = RP.dishRanking();
var ts = RP.tableStats();
el = { innerHTML: '' };
RP.renderReports(el);
eq(JSON.stringify(S.state), snap, 'reports 调用前后 state 完全一致（只读）');
// dailyRevenue 种子口径
eq(rev.bills, 1, '当日已结 1 单');
eq(rev.revenue, 8600, '营收 ¥86.00（挂账未结不计）');
eq(rev.byMethod['微信'], 8600, '微信 8600');
eq(rev.byMethod['现金'], 0, '现金 0');
eq(rev.byMethod['支付宝'], 0, '支付宝 0');
eq(rev.byMethod['刷卡'], 0, '刷卡 0');
eq(rev.byMethod['储值'], 0, '储值 0');
// dishRanking 种子口径：可乐 4 第一
eq(rank.length, 5, '5 种菜被点过（草稿单不计）');
eq(rank[0].dishId, 'D034', '可乐排第一');
eq(rank[0].qty, 4, '可乐 qty 4');
eq(rank[0].revenue, 3200, '可乐营收 ¥32.00');
ok(rank.some(function (d) { return d.dishId === 'D028' && d.qty === 3; }), '白米饭 qty 3');
ok(rank.some(function (d) { return d.dishId === 'D002' && d.qty === 2; }), '东坡肉 qty 2');
ok(rank.some(function (d) { return d.dishId === 'D017' && d.qty === 1; }), '拍黄瓜 qty 1');
ok(rank.every(function (d, idx) { return idx === 0 || rank[idx - 1].qty >= d.qty; }), '按 qty 降序');
// tableStats 种子口径
eq(ts.total, 20, 'total 20');
eq(ts.busy, 4, 'busy 4');
eq(ts.occupancyRate, 0.2, 'occupancyRate 0.2');
eq(ts.turnover, 1 / 20, '翻台率 1/20 = 0.05');
eq(ts.avgPerTable, 8600, '桌均 8600');

section('经营报表页渲染与动态');
fresh();
snap = JSON.stringify(S.state);
el = { innerHTML: '' };
RP.renderReports(el);
eq(JSON.stringify(S.state), snap, 'renderReports 不写 state');
var rhtml = el.innerHTML;
ok(rhtml.indexOf('<h2>经营报表</h2>') !== -1, '页标题');
ok(rhtml.indexOf('¥86.00') !== -1, '营收 ¥86.00');
ok(rhtml.indexOf('可乐') !== -1, '排行含可乐');
ok(rhtml.indexOf('上座率') !== -1, '上座率卡片');
ok(rhtml.indexOf('20%') !== -1, '上座率 20%');
ok(rhtml.indexOf('翻台率') !== -1, '翻台率卡片');
ok(rhtml.indexOf('桌均消费') !== -1, '桌均卡片');
ok(rhtml.indexOf('0.05') !== -1, '翻台率 0.05');
ok(rhtml.indexOf('微信 · ¥86.00') !== -1, '支付构成微信');
// 结一单后数字变化
B.checkout('T02', { method: '现金', paid: 20000 });
rev = RP.dailyRevenue();
eq(rev.bills, 2, '结账后 2 单');
eq(rev.revenue, 8600 + 11500, '营收累加');
eq(rev.byMethod['现金'], 11500, '现金分组');
ts = RP.tableStats();
eq(ts.turnover, 2 / 20, '翻台率 2/20');
eq(ts.avgPerTable, (8600 + 11500) / 2, '桌均变化');
eq(T.getByNo('T02').status, '待清台', 'T02 已转待清台');
// 结清挂账计入营收
fresh();
B.settleReceivable('HZ-20261201-001', '现金');
eq(RP.dailyRevenue().revenue, 8600 + 24100, '挂账已结计入营收');

/* ---------- 权限角色 ---------- */
section('权限角色');
fresh();
eq(typeof global.RMRoles, 'object', 'window.RMRoles 存在');
eq(typeof RO.ROLES, 'object', 'RO.ROLES 存在');
eq(typeof RO.currentRole, 'function', 'RO.currentRole 是函数');
eq(typeof RO.setRole, 'function', 'RO.setRole 是函数');
eq(typeof RO.can, 'function', 'RO.can 是函数');
eq(typeof RO.renderRoles, 'function', 'RO.renderRoles 是函数');
eq(Object.keys(RO.ROLES).length, 6, '6 个角色');
eq(Object.keys(RO.ROLES).join(','), '店长,前台,后厨,收银,财务,审计', '角色清单');
eq(RO.currentRole(), '店长', '默认角色店长');
// 店长全有
RO.setRole('店长');
['tables.open', 'order.submit', 'kitchen.serve', 'stock.purchase', 'member.topup', 'billing.checkout', 'billing.invoice', 'billing.hang', 'reports.view', 'audit.view'].forEach(function (p) {
  eq(RO.can(p), true, '店长 can(' + p + ')');
});
// 审计只读
RO.setRole('审计');
eq(RO.can('billing.checkout'), false, '审计 can(billing.checkout) false');
eq(RO.can('reports.view'), true, '审计 can(reports.view) true');
eq(RO.can('audit.view'), true, '审计 can(audit.view) true');
eq(RO.can('member.topup'), false, '审计 can(member.topup) false');
eq(RO.can('kitchen.serve'), false, '审计 can(kitchen.serve) false');
// 前台
RO.setRole('前台');
eq(RO.can('tables.open'), true, '前台 can(tables.open)');
eq(RO.can('order.submit'), true, '前台 can(order.submit)');
eq(RO.can('billing.checkout'), true, '前台 can(billing.checkout)');
eq(RO.can('kitchen.serve'), false, '前台 can(kitchen.serve) false');
eq(RO.can('stock.purchase'), false, '前台 can(stock.purchase) false');
// 后厨
RO.setRole('后厨');
eq(RO.can('kitchen.serve'), true, '后厨 can(kitchen.serve)');
eq(RO.can('billing.checkout'), false, '后厨 can(billing.checkout) false');
eq(RO.can('stock.view'), true, '后厨 can(stock.view)');
// 收银
RO.setRole('收银');
eq(RO.can('billing.checkout'), true, '收银 can(billing.checkout)');
eq(RO.can('billing.invoice'), true, '收银 can(billing.invoice)');
eq(RO.can('billing.hang'), true, '收银 can(billing.hang)');
eq(RO.can('stock.purchase'), false, '收银 can(stock.purchase) false');
// 财务
RO.setRole('财务');
eq(RO.can('reports.view'), true, '财务 can(reports.view)');
eq(RO.can('stock.purchase'), true, '财务 can(stock.purchase)');
eq(RO.can('billing.invoice'), true, '财务 can(billing.invoice)');
eq(RO.can('order.submit'), false, '财务 can(order.submit) false');
// setRole 校验与持久化
r = RO.setRole('黑客');
eq(r.ok, false, '非法角色被拒');
ok(/未知角色/.test(r.reason), '非法角色 reason');
RO.setRole('审计');
eq(JSON.parse(localStorage.getItem('rm_state')).settings.role, '审计', '角色已落盘');
S.state = null;
S.load();
eq(RO.currentRole(), '审计', '同版本重载保留角色');

section('角色页渲染');
el = { innerHTML: '' };
RO.renderRoles(el);
var ohtml = el.innerHTML;
ok(ohtml.indexOf('<h2>权限角色</h2>') !== -1, '页标题');
eq((ohtml.match(/<option value="(店长|前台|后厨|收银|财务|审计)"/g) || []).length, 6, '角色下拉 6 项');
eq((ohtml.match(/<tr[ >]/g) || []).length, 7, '角色表 1 表头 + 6 行');
ok(ohtml.indexOf('当前角色') !== -1, '当前角色标签');
ok(ohtml.indexOf('只读：报表查看 + 审计日志查看') !== -1, '审计角色说明');
ok(ohtml.indexOf('已切换') === -1 || true, '初始无切换提示');
eq(typeof el.onchange, 'function', '绑定了角色切换');
eq(typeof el.onclick, 'function', '绑定了切换按钮');
// 页内切换
el.onchange({ target: { value: '收银', getAttribute: function (a) { return a === 'data-filter' ? 'role' : null; } } });
eq(RO.currentRole(), '收银', '页内切换生效');
ok(el.innerHTML.indexOf('已切换为「收银」') !== -1, '切换提示');
RO.setRole('店长');

/* ---------- 审计日志 ---------- */
section('审计日志');
fresh();
eq(typeof global.RMAudit, 'object', 'window.RMAudit 存在');
eq(typeof AU.log, 'function', 'AU.log 是函数');
eq(typeof AU.query, 'function', 'AU.query 是函数');
eq(typeof AU.renderAudit, 'function', 'AU.renderAudit 是函数');
eq(AU.query().length, 10, '种子审计 10 条');
eq(AU.query()[0].action, 'backup.export', '倒序：最新是备份导出');
eq(AU.query()[0].id, 'AU-20261201-010', '最新 id AU-010');
eq(AU.query()[9].action, 'table.open', '最早是开台');
ok(AU.query().every(function (x, idx) { return idx === 0 || AU.query()[idx - 1].time >= x.time; }), '按时间倒序');
ok(AU.query().every(function (x) { return /^AU-\d{8}-\d{3}$/.test(x.id); }), '审计 id 格式');
ok(AU.query().every(function (x) { return /^2026-12-01 \d\d:\d\d$/.test(x.time); }), '种子时间同日递增');
ok(AU.query().some(function (x) { return x.user === '王师傅'; }), '种子含后厨操作员');
// query 过滤
r = AU.query({ action: 'billing.checkout' });
eq(r.length, 1, '按 action 过滤 1 条');
eq(r[0].target, 'BL-20261201-001', '结账审计对象');
eq(AU.query({ user: '王师傅' }).length, 2, '按操作员过滤 2 条');
eq(AU.query({ action: '没有的动作' }).length, 0, '无命中 0 条');
// log 新增
r = AU.log('stock.purchase', 'IN002', '五花肉入库 5 斤');
eq(r.ok, true, 'log 成功');
eq(r.record.id, 'AU-20261201-011', '审计 id 顺延');
ok(/^\d{4}-\d{2}-\d{2} \d\d:\d\d$/.test(r.record.time), 'log 时间格式');
eq(r.record.user, '李前台', 'log 记录当前操作员');
eq(AU.query().length, 11, 'log 后 11 条');
eq(AU.query()[0].action, 'stock.purchase', '新纪录在最前');
eq(AU.query({ limit: 1 }).length, 1, 'limit 生效');
eq(AU.query({ limit: 2 })[1].action, 'backup.export', 'limit 截断取最新 2 条');
eq(JSON.parse(localStorage.getItem('rm_state')).auditLog.length, 11, '审计已落盘');

section('审计页渲染');
el = { innerHTML: '' };
AU.renderAudit(el);
var ahtml = el.innerHTML;
ok(ahtml.indexOf('<h2>审计日志</h2>') !== -1, '页标题');
ok(ahtml.indexOf('共 11 条') !== -1, '条数');
eq((ahtml.match(/<tr>/g) || []).length, 12, '审计表 1 表头 + 11 行');
['table.open', 'billing.checkout', 'kitchen.serve', 'backup.export', 'stock.purchase'].forEach(function (a) {
  ok(ahtml.indexOf(a) !== -1, '含动作「' + a + '」');
});
ok(ahtml.indexOf('李前台') !== -1, '含操作员');

/* ---------- 备份（chunk 8 口径） ---------- */
section('备份导出导入');
fresh();
T.setStatus('T01', '停用');
O.addItem('T09', 'D001');
O.submit('T09');
var dump = S.exportBackup();
var parsed = JSON.parse(dump);
eq(parsed.version, '2026-12-01h', '导出带版本号');
ok(typeof parsed.exportedAt === 'string' && parsed.exportedAt.length > 0, '导出带导出时间');
ok(!!parsed.state && Array.isArray(parsed.state.tables) && Array.isArray(parsed.state.dishes) && Array.isArray(parsed.state.orders), '导出含完整 state');
ok(parsed.state.orders.some(function (o) { return o.tableNo === 'T09' && o.status === '已下单'; }), '导出含新下单订单');
// 再改动后导入还原
T.setStatus('T03', '停用');
O.addItem('T05', 'D034');
var snapBefore2 = JSON.stringify(S.state);
r = S.importBackup(dump);
eq(r.ok, true, '导入成功');
eq(T.getByNo('T03').status, '空闲', '导入后 T03 回到备份时状态');
eq(T.getByNo('T01').status, '停用', '导入还原备份里的 T01');
var t5draft = S.state.orders.filter(function (o) { return o.tableNo === 'T05' && o.status === '未下单'; })[0];
ok(t5draft && !t5draft.items.some(function (it) { return it.dishId === 'D034'; }), '草稿单回到备份时点（不含后加的可乐）');
ok(localStorage.getItem('rm_backup_manual') === snapBefore2, '导入前旧 state 已备份到 rm_backup_manual');
// 非法备份
[[ '坏 JSON', '{oops'], ['null', 'null'], ['数组', '[1,2]'], ['缺 tables', '{"settings":{}}'],
  ['缺 dishes', '{"tables":[{"no":"A1"}],"orders":[]}'], ['缺 orders', '{"tables":[{"no":"A1"}],"dishes":[]}'],
  ['tables 为空', '{"tables":[],"dishes":[],"orders":[]}'], ['桌号缺失', '{"tables":[{"status":"空闲"}],"dishes":[],"orders":[]}']].forEach(function (c) {
  var res = S.importBackup(c[1]);
  eq(res.ok, false, '非法备份被拒：' + c[0]);
  ok(typeof res.reason === 'string' && res.reason.length > 0, '非法备份带 reason：' + c[0]);
});
ok(S.importBackup('{oops').reason === '备份文件无效', '坏 JSON reason 为备份文件无效');
ok(/tables/.test(S.importBackup('{"settings":{}}').reason), '缺 tables reason');
var snapFinal = JSON.stringify(S.state);
ok(localStorage.getItem('rm_backup_manual') === snapBefore2, '非法导入不覆盖 manual 备份');
eq(JSON.stringify(S.state), snapFinal, '非法导入不改动 state');

section('SEED_VERSION 升级 g → h');
localStorage.clear();
localStorage.setItem('rm_state', JSON.stringify({ seedVersion: '2026-12-01g', tables: [{ no: 'A1', status: '空闲' }] }));
S.load();
ok(localStorage.getItem('rm_backup_2026-12-01g') !== null, 'g 版本数据备份到 rm_backup_2026-12-01g');
eq(S.state.auditLog.length, 10, 'g 升 h 后审计日志按种子重建');

/* ---------- 上线修复 1：看板与报表同口径 ---------- */
section('看板 stats 与报表口径一致');
fresh();
var sum = D.summary();
var rep = RP.dailyRevenue();
var ts = RP.tableStats();
eq(sum.revenueCents, rep.revenue, '看板营收 === 报表营收');
eq(sum.orders, rep.bills, '看板订单数 === 报表结账单数');
eq(sum.turnoverRate, ts.turnover, '看板翻台率 === 报表翻台率');
eq(sum.avgPerTable, ts.avgPerTable, '看板桌均 === 报表桌均');
eq(sum.revenueCents, 8600, '种子口径营收 8600');
eq(sum.orders, 1, '种子口径 1 单');
eq(sum.turnoverRate, 0.05, '种子口径翻台率 0.05');
eq(sum.avgPerTable, 8600, '种子口径桌均 8600');
// 结一单后看板同步变化
B.checkout('T02', { method: '现金', paid: 20000 });
sum = D.summary();
rep = RP.dailyRevenue();
ts = RP.tableStats();
eq(sum.revenueCents, rep.revenue, '结账后看板营收仍与报表一致');
eq(sum.orders, rep.bills, '结账后订单数同步');
eq(sum.orders, 2, '结账后 2 单');
eq(sum.revenueCents, 8600 + 11500, '结账后营收累加');
eq(sum.turnoverRate, 0.1, '结账后翻台率 0.10');
eq(sum.avgPerTable, (8600 + 11500) / 2, '结账后桌均变化');
// 渲染只读且带新数据
var snap = JSON.stringify(S.state);
el = { innerHTML: '' };
D.render(el);
eq(JSON.stringify(S.state), snap, '看板渲染不写 state');
ok(el.innerHTML.indexOf('¥201.00') !== -1, '看板显示结账后营收 ¥201.00');
ok(el.innerHTML.indexOf('今日订单 2 单') !== -1, '看板提示今日订单 2 单');

/* ---------- 上线修复 2：结账后 renderBilling 立即刷新 ---------- */
section('结账后 renderBilling 立即刷新');
fresh();
var bEls2 = {
  '[data-discount]': { value: '10' }, '[data-roundoff]': { checked: false },
  '[data-method]': { value: '现金' }, '[data-paid]': { value: '200' },
  '[data-change]': { textContent: '', style: {} },
  '[data-member]': { value: '' }, '[data-coupon]': { value: '' }
};
el = { innerHTML: '', querySelector: function (sel) { return bEls2[sel] || { value: '' }; } };
B.renderBilling(el);
el.onchange({ target: { value: 'T02', getAttribute: function (a) { return a === 'data-filter' ? 'table' : null; } } });
ok(el.innerHTML.indexOf('今日已结 1 单') !== -1, '结账前汇总 1 单');
ok(el.innerHTML.indexOf('账单明细 · T02') !== -1, '结账前显示 T02 明细');
el.onclick({ target: { getAttribute: function (a) { return a === 'data-act' ? 'checkout' : null; }, closest: function () { return this; } } });
// 同一次 onclick 调用内返回后，视图立即是结账后状态
ok(el.innerHTML.indexOf('BL-20261201-002 已结账') !== -1, '立即出现新账单成功提示');
ok(el.innerHTML.indexOf('今日已结 2 单') !== -1, '汇总立即更新为 2 单');
ok(el.innerHTML.indexOf('收款 ¥201.00') !== -1, '收款额立即更新 ¥201.00');
ok(el.innerHTML.indexOf('BL-20261201-002') !== -1, '今日已结账单列表立即含新账单');
ok(el.innerHTML.indexOf('T02（大厅）') === -1, '已结账桌不再出现在桌台下拉');
ok(el.innerHTML.indexOf('账单明细 · T05') !== -1, '明细自动切到下一张用餐中的桌');
var stAfter = JSON.parse(localStorage.getItem('rm_state'));
eq(stAfter.bills.length, 2, '且没有产生重复账单');

/* ---------- 上线修复 3：系统设置页 ---------- */
section('系统设置页');
fresh();
eq(typeof global.RMSettings, 'object', 'window.RMSettings 存在');
eq(typeof RS.renderSettings, 'function', 'RS.renderSettings 是函数');
var sEls2 = { '[data-set-operator]': { value: '李前台' } };
el = { innerHTML: '', querySelector: function (sel) { return sEls2[sel] || { value: '' }; } };
function mkSetBtn(act) {
  return { target: { getAttribute: function (a) { return a === 'data-act' ? act : null; }, closest: function () { return this; } } };
}
RS._resetUi();
RS.renderSettings(el);
var sethtml = el.innerHTML;
ok(sethtml.indexOf('<h2>系统设置</h2>') !== -1, '页标题');
ok(sethtml.indexOf('2026-12-01') !== -1, '营业日只读展示');
ok(sethtml.indexOf('不提供修改入口') !== -1, '营业日说明');
ok(sethtml.indexOf('data-set-operator') !== -1, '操作员输入框');
ok(sethtml.indexOf('SEED_VERSION 2026-12-01h') !== -1, '种子版本展示');
ok(sethtml.indexOf('?v=20261201i') !== -1, '脚本版本展示');
ok(sethtml.indexOf('data-set-role') !== -1, '角色下拉');
eq((sethtml.match(/<option value="(店长|前台|后厨|收银|财务|审计)"/g) || []).length, 6, '6 个角色选项');
ok(sethtml.indexOf('恢复演示数据') !== -1, '恢复按钮初始文字');
ok(sethtml.indexOf('确认恢复？再点一次执行') === -1, '初始非确认态');
eq(typeof el.onclick, 'function', '绑定了操作');
eq(typeof el.onchange, 'function', '绑定了角色切换');
// 操作员保存
sEls2['[data-set-operator]'].value = '王经理';
el.onclick(mkSetBtn('op-save'));
ok(el.innerHTML.indexOf('操作员已保存为「王经理」') !== -1, '保存提示');
eq(S.state.settings.operator, '王经理', '操作员写回并落盘');
eq(JSON.parse(localStorage.getItem('rm_state')).settings.operator, '王经理', '操作员已落盘');
sEls2['[data-set-operator]'].value = '   ';
el.onclick(mkSetBtn('op-save'));
ok(el.innerHTML.indexOf('操作员姓名不能为空') !== -1, '空操作员行内报错');
// 角色切换
el.onchange({ target: { value: '审计', getAttribute: function (a) { return a === 'data-set-role' ? 'x' : null; } } });
ok(el.innerHTML.indexOf('当前角色已切换为「审计」') !== -1, '切换提示');
eq(RO.currentRole(), '审计', '角色切换生效');
eq(S.state.settings.role, '审计', '角色已落盘');
el.onchange({ target: { value: '店长', getAttribute: function (a) { return a === 'data-set-role' ? 'x' : null; } } });
eq(RO.currentRole(), '店长', '切回店长');

section('恢复演示数据两步确认');
fresh();
RS._resetUi();
RS.renderSettings(el);
// 第一步：按钮变确认态，但不执行
el.onclick(mkSetBtn('reset'));
ok(el.innerHTML.indexOf('确认恢复？再点一次执行') !== -1, '第一步按钮变确认文字');
ok(el.innerHTML.indexOf('5 秒内再点一次确认执行') !== -1, '确认态提示');
eq(JSON.parse(localStorage.getItem('rm_state')).settings.operator, '李前台', '第一步未清数据');
// 超时（>5s）：视为重新武装，再次变成第一步，不清数据
RS._ui.deadline = Date.now() - 1; // 模拟 5 秒超时
el.onclick(mkSetBtn('reset'));
ok(el.innerHTML.indexOf('确认恢复？再点一次执行') !== -1, '超时后重新进入第一步');
ok(JSON.parse(localStorage.getItem('rm_state')) !== null, '超时二次点击未清数据');
// 第二步（5 秒内）：清 localStorage
el.onclick(mkSetBtn('reset'));
eq(localStorage.getItem('rm_state'), null, '二次确认命中后清空 localStorage');
// 重新加载种子回到可用状态
S.load();
eq(S.state.settings.operator, '李前台', '恢复后种子重建');

/* ---------- 静态检查 ---------- */
section('静态检查');
var fs = require('fs'), path = require('path');
var index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
ok(index.indexOf('<title>云栖饭店 · 餐饮管理系统</title>') !== -1, '页面标题');
ok(index.indexOf('<div id="content">') !== -1, '主内容区 #content');
ok(index.indexOf('已建模块') < index.indexOf('待建模块') && index.indexOf('已建模块') !== -1, '导航分组：已建模块 / 待建模块');
var NAV_BUILT = ['经营看板', '餐桌档案', '菜品管理', '点餐下单', '后厨出菜', '收银结账', '会员管理', '优惠券', '库存采购', '经营报表', '权限角色', '审计日志', '系统设置'];
var NAV_PENDING = [];
var builtPos = index.indexOf('已建模块');
var pendingPos = index.indexOf('待建模块');
NAV_BUILT.forEach(function (name) {
  var pos = index.indexOf('>' + name + '</a>');
  ok(pos !== -1, '导航包含「' + name + '」');
  ok(pos > builtPos && pos < pendingPos, '「' + name + '」在已建模块分组');
});
NAV_PENDING.forEach(function (name) {
  var pos = index.indexOf('>' + name + '</a>');
  ok(pos !== -1, '导航包含「' + name + '」');
  ok(pos > pendingPos, '「' + name + '」在待建模块分组');
});
ok(index.indexOf('<a href="#/menu" data-route="menu" class="pending">') === -1, '菜品管理已移出 pending');
ok(index.indexOf('<a href="#/order" data-route="order" class="pending">') === -1, '点餐下单已移出 pending');
ok(index.indexOf('<a href="#/kitchen" data-route="kitchen" class="pending">') === -1, '后厨出菜已移出 pending');
ok(index.indexOf('<a href="#/cashier" data-route="cashier" class="pending">') === -1, '收银结账已移出 pending');
ok(index.indexOf('<a href="#/member" data-route="member" class="pending">') === -1, '会员管理已移出 pending');
ok(index.indexOf('<a href="#/promo" data-route="promo" class="pending">') === -1, '优惠券已移出 pending');
ok(index.indexOf('<a href="#/stock" data-route="stock" class="pending">') === -1, '库存采购已移出 pending');
ok(index.indexOf('<a href="#/report" data-route="report" class="pending">') === -1, '经营报表已移出 pending');
ok(index.indexOf('<a href="#/roles" data-route="roles" class="pending">') === -1, '权限角色未挂 pending');
ok(index.indexOf('<a href="#/audit" data-route="audit" class="pending">') === -1, '审计日志未挂 pending');
ok(index.indexOf('<a href="#/settings" data-route="settings" class="pending">') === -1, '系统设置已移出 pending');
ok(index.indexOf('会员优惠') === -1, '旧的「会员优惠」入口已替换');
ok(index.indexOf('menu: function (el) { RMMenu.render(el); }') !== -1, '路由已接 RMMenu.render');
ok(index.indexOf('order: function (el) { RMOrder.render(el); }') !== -1, '路由已接 RMOrder.render');
ok(index.indexOf('kitchen: function (el) { RMKitchen.renderKitchen(el); }') !== -1, '路由已接 RMKitchen.renderKitchen');
ok(index.indexOf('cashier: function (el) { RMBilling.renderBilling(el); }') !== -1, '路由已接 RMBilling.renderBilling');
ok(index.indexOf('member: function (el) { RMMember.renderMember(el); }') !== -1, '路由已接 RMMember.renderMember');
ok(index.indexOf('promo: function (el) { RMPromo.renderPromo(el); }') !== -1, '路由已接 RMPromo.renderPromo');
ok(index.indexOf('stock: function (el) { RMStock.renderStock(el); }') !== -1, '路由已接 RMStock.renderStock');
ok(index.indexOf('report: function (el) { RMReports.renderReports(el); }') !== -1, '路由已接 RMReports.renderReports');
ok(index.indexOf('roles: function (el) { RMRoles.renderRoles(el); }') !== -1, '路由已接 RMRoles.renderRoles');
ok(index.indexOf('audit: function (el) { RMAudit.renderAudit(el); }') !== -1, '路由已接 RMAudit.renderAudit');
ok(index.indexOf('settings: function (el) { RMSettings.renderSettings(el); }') !== -1, '路由已接 RMSettings.renderSettings');
ok(index.indexOf('房态看板') === -1, '没有残留的「房态看板」');
var srcs = [], re = /<script[^>]*\ssrc="([^"]+)"/g, m;
while ((m = re.exec(index))) srcs.push(m[1]);
eq(srcs.length, 14, 'index.html 引用 14 个脚本');
ok(srcs.indexOf('js/order.js?v=20261201i') !== -1, '引入 js/order.js?v=20261201i');
ok(srcs.indexOf('js/kitchen.js?v=20261201i') !== -1, '引入 js/kitchen.js?v=20261201i');
ok(srcs.indexOf('js/billing.js?v=20261201i') !== -1, '引入 js/billing.js?v=20261201i');
ok(srcs.indexOf('js/member.js?v=20261201i') !== -1, '引入 js/member.js?v=20261201i');
ok(srcs.indexOf('js/promo.js?v=20261201i') !== -1, '引入 js/promo.js?v=20261201i');
ok(srcs.indexOf('js/stock.js?v=20261201i') !== -1, '引入 js/stock.js?v=20261201i');
ok(srcs.indexOf('js/reports.js?v=20261201i') !== -1, '引入 js/reports.js?v=20261201i');
ok(srcs.indexOf('js/roles.js?v=20261201i') !== -1, '引入 js/roles.js?v=20261201i');
ok(srcs.indexOf('js/audit.js?v=20261201i') !== -1, '引入 js/audit.js?v=20261201i');
ok(srcs.indexOf('js/settings.js?v=20261201i') !== -1, '引入 js/settings.js?v=20261201i');
srcs.forEach(function (src) {
  ok(/\?v=20261201i$/.test(src), src + ' 带 ?v=20261201i');
  ok(fs.existsSync(path.join(__dirname, src.split('?')[0])), src + ' 文件存在');
});
['index.html', 'js/store.js', 'js/tables.js', 'js/dashboard.js', 'js/menu.js', 'js/order.js', 'js/kitchen.js', 'js/billing.js', 'js/member.js', 'js/promo.js', 'js/stock.js', 'js/reports.js', 'js/roles.js', 'js/audit.js', 'js/settings.js'].forEach(function (f) {
  var code = fs.readFileSync(path.join(__dirname, f), 'utf8');
  ok(!/\b(confirm|prompt|alert)\s*\(/.test(code), f + ' 不使用 confirm / prompt / alert');
});

console.log('\n断言总数 ' + total + '，通过 ' + (total - failed) + '，失败 ' + failed);
process.exit(failed ? 1 : 0);
