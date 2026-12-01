/* 云栖饭店 · 数据层：RMStore + 金额助手 Y()。浏览器与 Node 自测共用。 */
(function (root) {
  'use strict';

  var SEED_VERSION = '2026-12-01h';
  var STORAGE_KEY = 'rm_state';
  var BACKUP_PREFIX = 'rm_backup_';
  var IMPORT_BACKUP_KEY = BACKUP_PREFIX + 'manual';
  var TOP_KEYS = ['settings', 'tableTypes', 'tables', 'dishes', 'orders', 'kitchenStaff', 'bills', 'receivables', 'invoices', 'members', 'coupons', 'ingredients', 'recipes', 'purchases', 'auditLog'];

  /* ---------- 金额助手：一律整数分 ---------- */
  // Y(分) → '¥x.xx'
  function Y(cents) {
    var s = Y.toYuan(cents);
    return s.charAt(0) === '-' ? '-¥' + s.slice(1) : '¥' + s;
  }
  // 分 → 'x.xx'（字符串，不带符号 ¥）
  Y.toYuan = function (cents) {
    var n = Math.round(Number(cents));
    if (!isFinite(n)) n = 0;
    var neg = n < 0;
    n = Math.abs(n);
    var fen = n % 100;
    return (neg ? '-' : '') + Math.floor(n / 100) + '.' + (fen < 10 ? '0' : '') + fen;
  };
  // 元（数字或字符串，可带 ¥ 和千分位）→ 整数分；按字符串解析避免浮点误差，第三位小数四舍五入；非法返回 NaN
  Y.toCents = function (yuan) {
    var s = String(yuan == null ? '' : yuan).replace(/[¥,\s]/g, '');
    var m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[2] === '' && !m[3])) return NaN;
    var frac = ((m[3] || '') + '000').slice(0, 3);
    var cents = parseInt(m[2] || '0', 10) * 100 + parseInt(frac.slice(0, 2), 10);
    if (frac.charAt(2) >= '5') cents += 1;
    return m[1] && cents !== 0 ? -cents : cents;
  };

  /* ---------- 种子 ---------- */
  // 菜名, 分类, 价格(分), 规格, 辣度(0不辣/1微辣/2中辣/3特辣), 简介
  var DISH_SEED = [
    ['西湖醋鱼', '热菜', 8800, '例', 0, '招牌杭帮菜，糖醋芡汁'],
    ['东坡肉', '热菜', 6800, '例', 0, '慢火细焖，肥而不腻'],
    ['龙井虾仁', '热菜', 9800, '例', 0, '明前龙井配河虾仁'],
    ['叫化童鸡', '热菜', 7800, '只', 0, '荷叶黄泥裹烤'],
    ['糖醋排骨', '热菜', 5800, '例', 0, '酸甜口，冷热皆宜'],
    ['清蒸鲈鱼', '热菜', 8800, '例', 0, '现杀现蒸，葱姜提鲜'],
    ['红烧狮子头', '热菜', 4800, '例', 0, '手工细剁，砂锅慢炖'],
    ['宫保鸡丁', '热菜', 3800, '例', 2, '花生鸡丁，糊辣荔枝口'],
    ['鱼香肉丝', '热菜', 3600, '例', 1, '经典川味，咸甜酸辣'],
    ['麻婆豆腐', '热菜', 2800, '例', 2, '麻辣烫嫩，牛肉臊子'],
    ['干锅花菜', '热菜', 3200, '例', 1, '干香入味，五花肉煸香'],
    ['回锅肉', '热菜', 4200, '例', 2, '二刀肉，蒜苗豆瓣'],
    ['白灼虾', '热菜', 6800, '例', 0, '活虾白灼，蘸酱油碟'],
    ['蒜蓉粉丝蒸扇贝', '热菜', 5800, '只', 0, '蒜香浓郁，粉丝吸汁'],
    ['葱爆羊肉', '热菜', 5200, '例', 1, '大火爆炒，葱香去膻'],
    ['铁板牛肉', '热菜', 5800, '例', 1, '铁板现炙，嫩滑多汁'],
    ['拍黄瓜', '凉菜', 1800, '份', 0, '爽脆开胃'],
    ['凉拌木耳', '凉菜', 2200, '份', 0, '醋香微酸'],
    ['夫妻肺片', '凉菜', 3800, '份', 3, '红油麻辣，牛肉牛杂'],
    ['白切鸡', '凉菜', 4200, '半只', 0, '皮爽肉滑，姜葱蘸料'],
    ['皮蛋豆腐', '凉菜', 1600, '份', 0, '嫩豆腐拌皮蛋'],
    ['酱牛肉', '凉菜', 4800, '份', 0, '老汤酱制，切薄装盘'],
    ['扬州炒饭', '主食', 2800, '份', 0, '虾仁火腿蛋炒'],
    ['葱油拌面', '主食', 2200, '碗', 0, '葱油现熬'],
    ['手工水饺', '主食', 2600, '份', 0, '白菜猪肉馅'],
    ['小笼包', '主食', 2400, '笼', 0, '皮薄汁多'],
    ['蛋炒饭', '主食', 1800, '份', 0, '家常蛋炒'],
    ['白米饭', '主食', 300, '碗', 0, '东北大米'],
    ['西湖莼菜汤', '汤羹', 2800, '例', 0, '莼菜滑嫩'],
    ['酸辣汤', '汤羹', 2200, '例', 1, '胡椒酸辣开胃'],
    ['紫菜蛋花汤', '汤羹', 1600, '例', 0, '清淡快手汤'],
    ['老鸭汤', '汤羹', 3800, '例', 0, '砂锅炖足三小时'],
    ['番茄蛋汤', '汤羹', 1800, '例', 0, '家常番茄蛋花'],
    ['可乐', '酒水饮料', 800, '听', 0, '冰镇'],
    ['雪碧', '酒水饮料', 800, '听', 0, '冰镇'],
    ['橙汁', '酒水饮料', 1200, '杯', 0, '鲜榨'],
    ['啤酒', '酒水饮料', 1000, '瓶', 0, '冰镇'],
    ['矿泉水', '酒水饮料', 300, '瓶', 0, '常温/冰镇'],
    ['酸梅汤', '酒水饮料', 1000, '杯', 0, '熬制乌梅'],
    ['龙井茶', '酒水饮料', 1800, '壶', 0, '现泡明前龙井']
  ];

  function pad3(n) { return (n < 10 ? '00' : n < 100 ? '0' : '') + n; }

  function buildDishes() {
    return DISH_SEED.map(function (d, i) {
      return { id: 'D' + pad3(i + 1), name: d[0], category: d[1], price: d[2], spec: d[3], spicy: d[4], status: '上架', desc: d[5], sort: i + 1 };
    });
  }

  /* 订单种子：只挂在种子里「用餐中」的桌（T02 / T05 / P04）。
     订单：{ id, tableNo, status: 未下单|已下单, createdAt, submittedAt,
             items: [{ dishId, name, price(分快照), qty, note, status: 待做|制作中|已上菜 }] }
     出菜状态（chunk 4）：草稿单的菜不进后厨队列；已下单订单的菜按种子给初始出菜状态。 */
  function buildOrders() {
    return [
      {
        id: 'O20261201-001', tableNo: 'T02', status: '已下单',
        createdAt: '2026-12-01 12:05', submittedAt: '2026-12-01 12:08',
        items: [
          { dishId: 'D017', name: '拍黄瓜', price: 1800, qty: 1, note: '', status: '已上菜' },
          { dishId: 'D001', name: '西湖醋鱼', price: 8800, qty: 1, note: '少糖', status: '制作中' },
          { dishId: 'D028', name: '白米饭', price: 300, qty: 3, note: '', status: '待做' }
        ]
      },
      {
        id: 'O20261201-002', tableNo: 'P04', status: '已下单',
        createdAt: '2026-12-01 11:50', submittedAt: '2026-12-01 11:55',
        items: [
          { dishId: 'D002', name: '东坡肉', price: 6800, qty: 2, note: '', status: '制作中' },
          { dishId: 'D034', name: '可乐', price: 800, qty: 4, note: '', status: '已上菜' }
        ]
      },
      {
        id: 'O20261201-003', tableNo: 'T05', status: '未下单',
        createdAt: '2026-12-01 12:12', submittedAt: '',
        items: [
          { dishId: 'D036', name: '橙汁', price: 1200, qty: 2, note: '', status: '待做' },
          { dishId: 'D027', name: '蛋炒饭', price: 1800, qty: 1, note: '', status: '待做' }
        ]
      }
    ];
  }

  /* 收银种子（chunk 5）：历史已结账单、未结挂账、已开发票各 1 条。
     账单 { id, tableNo, orders, items, subtotal, discount, total, paid, change, method, time, status }
     挂账 { id, tableNo, total, company, contact, status: 未结|已结, method?, settledAt? }
     发票 { id, billId, title, amount, time, status: 已开|已作废 } */
  function buildBills() {
    return [
      {
        id: 'BL-20261201-001', tableNo: 'T09', orders: [], items: [],
        subtotal: 8600, discount: 0, total: 8600, paid: 8600, change: 0,
        method: '微信', time: '2026-12-01 11:30', status: '已结账'
      }
    ];
  }

  function buildReceivables() {
    return [
      { id: 'HZ-20261201-001', tableNo: 'P02', total: 24100, company: '宁波恒信贸易', contact: '王经理', status: '未结' }
    ];
  }

  function buildInvoices() {
    return [
      { id: 'FP-20261201-001', billId: 'BL-20261201-001', title: '宁波恒信贸易有限公司', amount: 8600, time: '2026-12-01 11:32', status: '已开' }
    ];
  }

  /* 会员/优惠券种子（chunk 6）。
     会员 { id, name, phone, points, balance(分), level }
     优惠券 { id, name, type: 满减|折扣, threshold(分,折扣券0), reduce(分,折扣券空), rate(折扣券1–9,满减券空),
              status: 未使用|已使用|已过期, memberId(空=通用券), validUntil } */
  function buildMembers() {
    function m(id, name, phone, points, balance) {
      var lv = points >= 20000 ? '钻石' : points >= 5000 ? '金卡' : points >= 1000 ? '银卡' : '普通';
      return { id: id, name: name, phone: phone, points: points, balance: balance, level: lv };
    }
    return [
      m('M001', '王建国', '13800000001', 25800, 50000),
      m('M002', '李晓梅', '13800000002', 8200, 20000),
      m('M003', '张伟', '13800000003', 1500, 0),
      m('M004', '刘芳', '13800000004', 320, 5000),
      m('M005', '陈强', '13800000005', 6100, 0),
      m('M006', '赵磊', '13800000006', 0, 0)
    ];
  }

  function buildCoupons() {
    return [
      { id: 'CP001', name: '满100减10', type: '满减', threshold: 10000, reduce: 1000, rate: null, status: '未使用', memberId: null, validUntil: '2026-12-31' },
      { id: 'CP002', name: '满200减30', type: '满减', threshold: 20000, reduce: 3000, rate: null, status: '未使用', memberId: null, validUntil: '2026-12-31' },
      { id: 'CP003', name: '8折券', type: '折扣', threshold: 0, reduce: null, rate: 8, status: '未使用', memberId: 'M001', validUntil: '2026-12-31' }
    ];
  }

  /* 库存种子（chunk 7）：原料 26 种、菜谱（每道菜 1–3 种原料）、进货记录 2 条。
     原料 { id, name, unit, stock(可小数), minStock(预警线), cost(最近进价,分/单位) }
     菜谱 recipes[菜 id] = [{ ingredientId, qty(每份消耗) }]
     进货单 { id: 'PU-YYYYMMDD-NNN', ingredientId, qty, cost, time } */
  function buildIngredients() {
    var rows = [
      ['IN001', '草鱼', '条', 30, 5, 2500],
      ['IN002', '五花肉', '斤', 80, 10, 1800],
      ['IN003', '虾仁', '斤', 25, 5, 6800],
      ['IN004', '童子鸡', '只', 20, 3, 3200],
      ['IN005', '排骨', '斤', 40, 8, 2800],
      ['IN006', '鲈鱼', '条', 15, 3, 3800],
      ['IN007', '猪肉馅', '斤', 30, 5, 1600],
      ['IN008', '鸡丁', '斤', 35, 5, 2200],
      ['IN009', '豆腐', '块', 60, 10, 200],
      ['IN010', '花菜', '斤', 40, 8, 600],
      ['IN011', '羊肉', '斤', 25, 5, 4200],
      ['IN012', '牛肉', '斤', 30, 5, 3800],
      ['IN013', '黄瓜', '斤', 50, 10, 400],
      ['IN014', '木耳', '斤', 10, 2, 2800],
      ['IN015', '大米', '斤', 200, 30, 300],
      ['IN016', '面粉', '斤', 100, 20, 350],
      ['IN017', '食用油', '升', 40, 5, 1200],
      ['IN018', '啤酒', '瓶', 120, 24, 500],
      ['IN019', '可乐', '瓶', 100, 20, 400],
      ['IN020', '龙井茶', '包', 30, 5, 1500],
      ['IN021', '雪碧', '瓶', 80, 20, 400],
      ['IN022', '橙汁', '瓶', 60, 10, 600],
      ['IN023', '矿泉水', '瓶', 150, 30, 150],
      ['IN024', '酸梅汤', '瓶', 50, 10, 500],
      ['IN025', '食醋', '瓶', 20, 3, 800],
      ['IN026', '鸡蛋', '个', 100, 20, 100]
    ];
    return rows.map(function (r) {
      return { id: r[0], name: r[1], unit: r[2], stock: r[3], minStock: r[4], cost: r[5] };
    });
  }

  function buildRecipes() {
    var rec = {};
    var def = [
      ['D001', [['IN001', 1], ['IN025', 0.1]]],
      ['D002', [['IN002', 1]]],
      ['D003', [['IN003', 0.5], ['IN020', 0.1]]],
      ['D004', [['IN004', 1]]],
      ['D005', [['IN005', 1], ['IN025', 0.1]]],
      ['D006', [['IN006', 1]]],
      ['D007', [['IN007', 0.5], ['IN026', 0.5]]],
      ['D008', [['IN008', 0.4], ['IN017', 0.05]]],
      ['D009', [['IN007', 0.4], ['IN025', 0.05]]],
      ['D010', [['IN009', 1], ['IN007', 0.2]]],
      ['D011', [['IN010', 1], ['IN002', 0.3]]],
      ['D012', [['IN002', 0.5]]],
      ['D013', [['IN003', 0.8]]],
      ['D014', [['IN003', 0.5]]],
      ['D015', [['IN011', 0.8]]],
      ['D016', [['IN012', 0.8]]],
      ['D017', [['IN013', 0.5]]],
      ['D018', [['IN014', 0.3], ['IN025', 0.05]]],
      ['D019', [['IN012', 0.4]]],
      ['D020', [['IN004', 0.5]]],
      ['D021', [['IN009', 1]]],
      ['D022', [['IN012', 0.6]]],
      ['D023', [['IN015', 0.5], ['IN026', 1]]],
      ['D024', [['IN016', 0.3], ['IN017', 0.02]]],
      ['D025', [['IN016', 0.4], ['IN007', 0.3]]],
      ['D026', [['IN016', 0.3], ['IN007', 0.3]]],
      ['D027', [['IN015', 0.4], ['IN026', 1]]],
      ['D028', [['IN015', 0.3]]],
      ['D029', [['IN013', 0.2]]],
      ['D030', [['IN007', 0.3], ['IN026', 0.5], ['IN025', 0.05]]],
      ['D031', [['IN026', 0.5]]],
      ['D032', [['IN004', 0.5]]],
      ['D033', [['IN026', 0.5]]],
      ['D034', [['IN019', 1]]],
      ['D035', [['IN021', 1]]],
      ['D036', [['IN022', 1]]],
      ['D037', [['IN018', 1]]],
      ['D038', [['IN023', 1]]],
      ['D039', [['IN024', 1]]],
      ['D040', [['IN020', 0.2]]]
    ];
    def.forEach(function (d) {
      rec[d[0]] = d[1].map(function (x) { return { ingredientId: x[0], qty: x[1] }; });
    });
    return rec;
  }

  function buildPurchases() {
    return [
      { id: 'PU-20261201-001', ingredientId: 'IN001', qty: 30, cost: 2500, time: '2026-12-01 09:00' },
      { id: 'PU-20261201-002', ingredientId: 'IN015', qty: 200, cost: 300, time: '2026-12-01 09:05' }
    ];
  }

  /* 审计种子（chunk 8）：2026-12-01 当天 10 条，时间 09:00–12:30 递增。
     审计记录 { id: 'AU-YYYYMMDD-NNN', time, user, action, target, detail } */
  function buildAuditLog() {
    function a(n, time, user, action, target, detail) {
      return { id: 'AU-20261201-' + pad3(n), time: '2026-12-01 ' + time, user: user, action: action, target: target, detail: detail };
    }
    return [
      a(1, '09:00', '李前台', 'table.open', 'T02', 'T02 开台 3 人'),
      a(2, '09:30', '李前台', 'member.topup', 'M002', 'M002 充值 ¥200.00'),
      a(3, '10:00', '李前台', 'promo.grant', 'CP003', 'CP003 8折券发放给 M001'),
      a(4, '10:30', '李前台', 'stock.purchase', 'IN001', 'IN001 草鱼入库 30 条'),
      a(5, '11:00', '李前台', 'role.switch', '前台', '角色切换为前台'),
      a(6, '11:30', '李前台', 'billing.checkout', 'BL-20261201-001', 'BL-20261201-001 结账 ¥86.00（微信）'),
      a(7, '12:00', '李前台', 'order.submit', 'O20261201-001', 'T02 下单 3 项'),
      a(8, '12:10', '王师傅', 'kitchen.start', 'O20261201-001/D001', '西湖醋鱼开始制作'),
      a(9, '12:20', '王师傅', 'kitchen.serve', 'O20261201-001/D017', '拍黄瓜已上菜'),
      a(10, '12:30', '李前台', 'backup.export', 'rm_state', '导出当日备份')
    ];
  }

  /* 后厨人员：仅展示，不参与出菜流转 */
  function buildKitchenStaff() {
    return [
      { id: 'K1', name: '王师傅', station: '热菜' },
      { id: 'K2', name: '李师傅', station: '凉菜' },
      { id: 'K3', name: '张师傅', station: '主食汤羹' },
      { id: 'K4', name: '陈师傅', station: '酒水' }
    ];
  }

  function seed() {
    var tables = [];
    var hallStatus = { T02: '用餐中', T05: '用餐中', T09: '用餐中', T07: '待清台' };
    var hallGuests = { T02: 3, T05: 4, T09: 2, T07: 4 };
    var hallOpened = { T02: '2026-12-01 11:40', T05: '2026-12-01 11:55', T09: '2026-12-01 12:10', T07: '2026-12-01 11:05' };
    var roomStatus = { P02: '已预订', P07: '已预订', P04: '用餐中' };
    var i, no;
    for (i = 1; i <= 12; i++) {
      no = 'T' + (i < 10 ? '0' : '') + i;
      tables.push({
        no: no, area: '大厅', typeId: 'hall', seats: 4,
        status: hallStatus[no] || '空闲',
        guests: hallGuests[no] || 0,
        openedAt: hallOpened[no] || ''
      });
    }
    for (i = 1; i <= 8; i++) {
      no = 'P0' + i;
      tables.push({
        no: no, area: '包间', typeId: 'room', seats: i <= 6 ? 8 : 12,
        status: roomStatus[no] || '空闲',
        guests: no === 'P04' ? 7 : 0,
        openedAt: no === 'P04' ? '2026-12-01 11:30' : ''
      });
    }
    return {
      seedVersion: SEED_VERSION,
      settings: { bizDate: '2026-12-01', operator: '李前台', name: '云栖饭店' },
      tableTypes: [
        { id: 'hall', name: '大厅', seatsMin: 4, seatsMax: 4, feeName: '包间费', feeCents: 0 },
        { id: 'room', name: '包间', seatsMin: 8, seatsMax: 12, feeName: '服务费', feeCents: 8800 }
      ],
      tables: tables,
      dishes: buildDishes(),
      orders: buildOrders(),
      kitchenStaff: buildKitchenStaff(),
      bills: buildBills(),
      receivables: buildReceivables(),
      invoices: buildInvoices(),
      members: buildMembers(),
      coupons: buildCoupons(),
      ingredients: buildIngredients(),
      recipes: buildRecipes(),
      purchases: buildPurchases(),
      auditLog: buildAuditLog()
    };
  }

  /* ---------- 工具 ---------- */
  function storage() {
    return root.localStorage;
  }
  // undefined / null / 空数组 / 空对象 都算缺失
  function isMissing(v) {
    if (v === undefined || v === null) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === 'object') return Object.keys(v).length === 0;
    return false;
  }
  function fillMissing(state) {
    var fresh = seed();
    var filled = [];
    TOP_KEYS.forEach(function (k) {
      if (isMissing(state[k])) {
        state[k] = fresh[k];
        filled.push(k);
      }
    });
    return filled;
  }

  var S = {
    SEED_VERSION: SEED_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_PREFIX: BACKUP_PREFIX,
    IMPORT_BACKUP_KEY: IMPORT_BACKUP_KEY,
    TOP_KEYS: TOP_KEYS,
    state: null,
    seed: seed,
    Y: Y,

    /* 读取：版本不同→备份旧数据并重建；同版本→保留用户数据并补齐缺失 TOP_KEY */
    load: function () {
      var raw = storage().getItem(STORAGE_KEY);
      var saved = null;
      if (raw !== null && raw !== undefined) {
        try { saved = JSON.parse(raw); } catch (e) { saved = null; }
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = null;
      }
      if (raw === null || raw === undefined) {
        S.state = seed();
        S.save();
      } else if (!saved || saved.seedVersion !== SEED_VERSION) {
        var oldVer = saved && typeof saved.seedVersion === 'string' && saved.seedVersion ? saved.seedVersion : 'legacy';
        storage().setItem(BACKUP_PREFIX + oldVer, raw);
        S.state = seed();
        S.save();
      } else {
        S.state = saved;
        if (fillMissing(S.state).length) S.save();
      }
      return S.state;
    },

    save: function () {
      S.state.seedVersion = SEED_VERSION;
      storage().setItem(STORAGE_KEY, JSON.stringify(S.state));
      return true;
    },

    /* 恢复出厂：当前数据先备份，再按种子重建 */
    reset: function () {
      if (S.state) storage().setItem(BACKUP_PREFIX + 'before_reset', JSON.stringify(S.state));
      S.state = seed();
      S.save();
      return S.state;
    },

    /* 手动备份（chunk 8）：导出 { version, exportedAt, state }；导入须含 tables/dishes/orders 三个数组，
       导入前把当前 state 备份到 rm_backup_manual */
    exportBackup: function () {
      return JSON.stringify({
        version: SEED_VERSION,
        exportedAt: new Date().toISOString(),
        state: S.state
      }, null, 2);
    },

    importBackup: function (text) {
      var data;
      try { data = JSON.parse(text); } catch (e) {
        return { ok: false, reason: '备份文件无效' };
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: '备份文件无效' };
      var next = data.state && typeof data.state === 'object' && !Array.isArray(data.state) ? data.state : data;
      var required = ['tables', 'dishes', 'orders'];
      for (var i = 0; i < required.length; i++) {
        if (!Array.isArray(next[required[i]])) return { ok: false, reason: '备份缺少 ' + required[i] + ' 数据' };
      }
      if (next.tables.length === 0) return { ok: false, reason: '备份中餐桌数据为空' };
      var bad = next.tables.some(function (t) { return !t || typeof t.no !== 'string' || !t.no; });
      if (bad) return { ok: false, reason: '备份中的餐桌数据缺少桌号' };
      if (S.state) storage().setItem('rm_backup_manual', JSON.stringify(S.state));
      S.state = JSON.parse(JSON.stringify(next));
      fillMissing(S.state);
      S.save();
      return { ok: true };
    }
  };

  root.RMStore = S;
  root.Y = Y;
  if (typeof module !== 'undefined' && module.exports) module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
