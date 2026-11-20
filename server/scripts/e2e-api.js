#!/usr/bin/env node
/**
 * 后端 API 端到端回归脚本
 *
 * 用法:
 *   node scripts/e2e-api.js                 # 默认 http://localhost:3000
 *   BASE_URL=http://127.0.0.1:3001 node scripts/e2e-api.js
 *
 * 分两部分：
 *   1) 核心回归 (PASS/FAIL) — 必须全绿，失败时退出码为 1
 *   2) 探针 (INFO) — 记录当前实现的行为，用于暴露已知问题，不影响退出码
 *
 * 每次运行会用一个新用户(code 带时间戳)，不会污染既有用户数据。
 */

const testEnv = require('./_test-env');
// 未显式指定后端时，由 _test-env 拉起受控测试服务（mock 身份、无推送配置）
let BASE = process.env.E2E_BASE || process.env.BASE_URL || '';
// 注意：BASE 要等 _test-env 拉起的服务就绪后才能确定，所以 API 也是 let
let API = BASE ? BASE + '/api/v1' : '';

let passed = 0;
let failed = 0;
const failures = [];

function pass(name, extra) {
  passed++;
  console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
}
function fail(name, detail) {
  failed++;
  failures.push(name + (detail ? ' — ' + detail : ''));
  console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`);
}
function info(name, detail) {
  console.log(`  INFO  ${name}${detail ? ' — ' + detail : ''}`);
}
function section(title) {
  console.log(`\n=== ${title} ===`);
}

function eq(actual, expected, name) {
  if (actual === expected) pass(name, `= ${JSON.stringify(actual)}`);
  else fail(name, `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
}
function truthy(value, name) {
  if (value) pass(name);
  else fail(name, `期望真值，实际 ${JSON.stringify(value)}`);
}
function close(actual, expected, name, tol = 0.005) {
  if (Math.abs(Number(actual) - Number(expected)) <= tol) pass(name, `= ${actual}`);
  else fail(name, `期望 ≈${expected}，实际 ${actual}`);
}

async function req(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* 非 JSON */ }
  return { status: res.status, json, text };
}

async function main() {
  if (!BASE) BASE = await testEnv.start();
  // 两种约定都可能：E2E_BASE 给主机名（老用法）或已含 /api/v1（_test-env 的返回）
  API = /\/api\/v1\/?$/.test(BASE) ? BASE.replace(/\/+$/, '') : BASE + '/api/v1';
  console.log(`目标: ${API}`);
  const health = await fetch(BASE + '/health');
  eq(health.status, 200, '健康检查 /health');

  // ---------- 1. 登录 ----------
  section('1. 用户登录 (mock 模式)');
  const uniq = 'e2e_' + Date.now();
  const login = await req('POST', '/auth/wx-login', { body: { code: uniq } });
  eq(login.status, 200, 'wx-login 返回 200');
  const token = login.json && login.json.data && login.json.data.token;
  truthy(token, '拿到 JWT token');
  if (!token) { await report(); return; }

  const me = await req('GET', '/auth/me', { token });
  eq(me.status, 200, 'auth/me 可用');
  eq(me.json.data.phone, null, '新用户 phone 为空');

  const badToken = await req('GET', '/auth/me', { token: 'garbage' });
  eq(badToken.status, 401, '非法 token 被拒 401');

  // ---------- 2. 门店与菜单 ----------
  section('2. 门店 / 分类 / 菜品');
  const store = await req('GET', '/store');
  eq(store.status, 200, 'GET /store');
  const storeData = store.json.data;
  truthy(storeData && storeData.name, '门店有名称: ' + (storeData && storeData.name));
  // 配送费是可运营配置（现在店里不收），用门店实际值做基数，别写死
  const EXPECT_DELIVERY_FEE = Number(storeData.deliveryFee || 0);
  close(storeData.minOrderAmount, 15, '起送金额 = 15.00');

  const cats = await req('GET', '/categories');
  eq(cats.status, 200, 'GET /categories');
  truthy(Array.isArray(cats.json.data) && cats.json.data.length >= 4, '分类数量 >= 4');

  const dishes = await req('GET', '/dishes');
  eq(dishes.status, 200, 'GET /dishes');
  const dishList = dishes.json.data;
  truthy(Array.isArray(dishList) && dishList.length >= 8, '菜品数量 >= 8: ' + (dishList && dishList.length));

  const noodle = dishList.find((d) => d.name === '经典沙茶面');
  const egg = dishList.find((d) => d.name === '加蛋');
  truthy(noodle, '找到「经典沙茶面」');
  truthy(egg, '找到「加蛋」');
  if (!noodle) { await report(); return; }
  close(noodle.price, 18, '经典沙茶面单价 = 18');

  // ---------- 3. 地址 ----------
  section('3. 收货地址');
  const addrCreate = await req('POST', '/addresses', {
    token,
    body: { name: '测试收货人', phone: '13900001111', address: '厦门市思明区测试路 1 号', detail: '2 栋 301', isDefault: 1 },
  });
  eq(addrCreate.status, 201, '新增地址');
  const addressId = addrCreate.json.data && (addrCreate.json.data.id || addrCreate.json.data.addressId);
  truthy(addressId, '拿到 addressId: ' + addressId);

  const addrList = await req('GET', '/addresses', { token });
  eq(addrList.status, 200, '地址列表');
  eq(addrList.json.data.length, 1, '地址数量 = 1');

  // ---------- 4. 自取下单 + 支付 + 积分 ----------
  section('4. 自取下单 → 支付 → 积分');
  const beforePoints = (await req('GET', '/member/summary', { token })).json.data;
  const order1 = await req('POST', '/orders', {
    token,
    body: {
      fulfillmentType: 'pickup',
      phone: '13900001111',
      items: [{ dishId: noodle.id, qty: 1, spec: '份量:大份,辣度:中辣' }],
    },
  });
  eq(order1.status, 201, '自取下单创建成功');
  const o1 = order1.json.data;
  truthy(o1 && o1.orderId, '拿到 orderId');
  close(o1.totalAmount, 24, '金额 = 18 + 6(大份) = 24（规格加价生效）');
  close(o1.deliveryFee, 0, '自取配送费 = 0');

  const pay1 = await req('POST', `/orders/${o1.orderId}/pay`, { token });
  eq(pay1.status, 200, '支付成功');
  eq(pay1.json.data.status, 'paid', '支付后状态 paid');
  truthy(pay1.json.data.mock === true, '当前为模拟支付');

  const detail1 = await req('GET', `/orders/${o1.orderId}`, { token });
  eq(detail1.json.data.payStatus, 'paid', '订单详情 payStatus=paid');
  eq(detail1.json.data.items[0].spec, '份量:大份,辣度:中辣', '规格已落库');

  const afterPoints = (await req('GET', '/member/summary', { token })).json.data;
  const gained = afterPoints.points - beforePoints.points;
  close(gained, 24, '积分增加 24（1 元 = 1 分）');

  const payAgain = await req('POST', `/orders/${o1.orderId}/pay`, { token });
  eq(payAgain.json.data.alreadyPaid, true, '重复支付幂等');
  const afterPoints2 = (await req('GET', '/member/summary', { token })).json.data;
  close(afterPoints2.points, afterPoints.points, '重复支付不重复发积分');

  const pointsLog = await req('GET', '/member/points', { token });
  eq(pointsLog.status, 200, '积分明细可查');
  truthy(pointsLog.json.data.length >= 1, '积分流水 >= 1 条');

  // ---------- 5. 配送下单 ----------
  section('5. 配送下单 → 配送费 + 地址快照');
  const order2 = await req('POST', '/orders', {
    token,
    body: {
      fulfillmentType: 'delivery',
      phone: '13900001111',
      addressId,
      items: [{ dishId: noodle.id, qty: 1, spec: '份量:大份' }],
    },
  });
  eq(order2.status, 201, '配送下单创建成功');
  const o2 = order2.json.data;
  close(o2.deliveryFee, EXPECT_DELIVERY_FEE, '配送费 = 门店配置(' + EXPECT_DELIVERY_FEE + ')');
  close(o2.totalAmount, 24 + EXPECT_DELIVERY_FEE, '总额 = 24 + 配送费');
  await req('POST', `/orders/${o2.orderId}/pay`, { token });
  const detail2 = await req('GET', `/orders/${o2.orderId}`, { token });
  truthy(detail2.json.data.addressText, '地址快照已保存: ' + detail2.json.data.addressText);
  eq(detail2.json.data.fulfillmentType, 'delivery', '履约类型 delivery');

  // ---------- 6. 订单列表 ----------
  section('6. 订单列表');
  const orders = await req('GET', '/orders', { token });
  eq(orders.status, 200, '订单列表');
  truthy(orders.json.data.length >= 2, '订单数量 >= 2: ' + orders.json.data.length);
  const filtered = await req('GET', '/orders?status=paid', { token });
  truthy(filtered.json.data.every((o) => o.status === 'paid'), '按状态过滤生效');

  // ---------- 7. 取消订单 ----------
  section('7. 取消订单');
  const order3 = await req('POST', '/orders', {
    token,
    body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: egg.id, qty: 2 }] },
  });
  eq(order3.status, 201, '创建待取消订单');
  const o3 = order3.json.data;
  const cancel = await req('POST', `/orders/${o3.orderId}/cancel`, { token });
  eq(cancel.status, 200, '取消成功');
  eq(cancel.json.data.status, 'cancelled', '状态变为 cancelled');
  const cancelAgain = await req('POST', `/orders/${o3.orderId}/cancel`, { token });
  eq(cancelAgain.status, 400, '重复取消被拒 400');

  // ---------- 8. 商家后台 ----------
  section('8. 商家后台');
  const adminLogin = await req('POST', '/admin/login', { body: { username: 'admin', password: 'admin123' } });
  eq(adminLogin.status, 200, 'admin/admin123 登录成功');
  const adminToken = adminLogin.json.data && adminLogin.json.data.token;
  truthy(adminToken, '拿到 admin token');

  const adminOrders = await req('GET', '/admin/orders?page=1&pageSize=5', { token: adminToken });
  eq(adminOrders.status, 200, '后台订单列表');
  truthy(adminOrders.json.data.total >= 3, '订单总数 >= 3: ' + adminOrders.json.data.total);

  const adminDetail = await req('GET', `/admin/orders/${o1.orderId}`, { token: adminToken });
  eq(adminDetail.status, 200, '后台订单详情');
  eq(adminDetail.json.data.orderId, o1.orderId, '后台详情 id 与用户端一致');

  const transition = await req('PUT', `/admin/orders/${o1.orderId}/status`, { token: adminToken, body: { status: 'preparing' } });
  eq(transition.status, 200, '状态流转 paid → preparing');
  const badStatus = await req('PUT', `/admin/orders/${o1.orderId}/status`, { token: adminToken, body: { status: 'nonsense' } });
  eq(badStatus.status, 400, '非法状态被拒 400');

  const stats = await req('GET', '/admin/stats', { token: adminToken });
  eq(stats.status, 200, '统计接口');
  truthy(stats.json.data.todayOrders >= 1, '今日订单数 >= 1');
  truthy(stats.json.data.todayRevenue > 0, '今日营业额 > 0');

  const userHitsAdmin = await req('GET', '/admin/orders', { token });
  eq(userHitsAdmin.status, 403, '普通用户 token 访问后台被拒 403');

  // ---------- 9. 越权与校验 ----------
  section('9. 越权与输入校验');
  const other = await req('POST', '/auth/wx-login', { body: { code: 'e2e_other_' + Date.now() } });
  const otherToken = other.json.data.token;
  const steal = await req('GET', `/orders/${o1.orderId}`, { token: otherToken });
  eq(steal.status, 404, '他人订单不可见 404');
  const stealCancel = await req('POST', `/orders/${o1.orderId}/cancel`, { token: otherToken });
  eq(stealCancel.status, 404, '他人订单不可取消 404');

  const noItems = await req('POST', '/orders', { token, body: { fulfillmentType: 'pickup', phone: '1', items: [] } });
  eq(noItems.status, 400, '空购物车被拒 400');
  const badType = await req('POST', '/orders', { token, body: { fulfillmentType: 'xxx', phone: '1', items: [{ dishId: 1, qty: 1 }] } });
  eq(badType.status, 400, '非法履约类型被拒 400');
  const noPhone = await req('POST', '/orders', { token, body: { fulfillmentType: 'pickup', items: [{ dishId: 1, qty: 1 }] } });
  eq(noPhone.status, 400, '缺手机号被拒 400');
  const noAddr = await req('POST', '/orders', { token, body: { fulfillmentType: 'delivery', phone: '13900001111', items: [{ dishId: 1, qty: 1 }] } });
  eq(noAddr.status, 400, '配送缺地址被拒 400');
  const badDish = await req('POST', '/orders', { token, body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: 999999, qty: 1 }] } });
  eq(badDish.status, 404, '不存在菜品被拒 404');

  // ---------- 10. 已修复缺陷的回归 ----------
  section('10. 缺陷修复回归');

  // 10.1 取消订单必须回滚库存
  const stockOf = async (id) => (await req('GET', '/dishes')).json.data.find((d) => d.id === id).stock;
  const stockBefore = await stockOf(egg.id);
  const stockProbe = await req('POST', '/orders', {
    token, body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: egg.id, qty: 3 }] },
  });
  const stockMid = await stockOf(egg.id);
  eq(stockMid, stockBefore - 3, '下单扣减库存 3 件');
  const cancelStock = await req('POST', `/orders/${stockProbe.json.data.orderId}/cancel`, { token });
  const stockAfter = await stockOf(egg.id);
  eq(cancelStock.status, 200, '取消订单成功');
  eq(stockAfter, stockBefore, '取消后库存已回滚到下单前');

  // 10.2 服务端必须校验起送金额
  const minProbe = await req('POST', '/orders', {
    token, body: { fulfillmentType: 'delivery', phone: '13900001111', addressId, items: [{ dishId: egg.id, qty: 1 }] },
  });
  eq(minProbe.status, 400, `低于起送价 ¥${storeData.minOrderAmount} 的配送单被服务端拒绝 400`);
  truthy(/起送/.test((minProbe.json && minProbe.json.message) || ''), '错误信息含「起送」: ' + (minProbe.json && minProbe.json.message));

  // 自取不受起送价限制
  const pickupCheap = await req('POST', '/orders', {
    token, body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: egg.id, qty: 1 }] },
  });
  eq(pickupCheap.status, 201, '自取不受起送金额限制');

  // 10.3 支付回调不得被伪造
  const fakeOrder = await req('POST', '/orders', {
    token, body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: egg.id, qty: 1 }] },
  });
  const fakeNo = fakeOrder.json.data.orderNo;
  const fakeNotify = await req('POST', '/pay/notify', { body: { resource: { out_trade_no: fakeNo } } });
  eq(fakeNotify.status, 403, '未配置支付时 /pay/notify 直接拒绝 403');
  const fakeDetail = await req('GET', `/orders/${fakeOrder.json.data.orderId}`, { token });
  eq(fakeDetail.json.data.payStatus, 'unpaid', '伪造回调后订单仍为 unpaid');

  const fakeNotify2 = await req('POST', '/pay/notify', {
    token: adminToken,
    body: { resource: { ciphertext: 'x', nonce: 'n', associated_data: 'a' } },
  });
  eq(fakeNotify2.status, 403, '带 admin token 也无法调用回调');

  // 10.4 已支付订单取消：标记待退款 + 回收积分
  const payPtsBefore = (await req('GET', '/member/summary', { token })).json.data.points;
  const stockPrePaid = await stockOf(noodle.id);
  const paidOrder = await req('POST', '/orders', {
    token, body: { fulfillmentType: 'pickup', phone: '13900001111', items: [{ dishId: noodle.id, qty: 1, spec: '份量:大份' }] },
  });
  const paidId = paidOrder.json.data.orderId;
  eq(await stockOf(noodle.id), stockPrePaid - 1, '下单扣减 1 件库存');
  await req('POST', `/orders/${paidId}/pay`, { token });
  const payPtsAfter = (await req('GET', '/member/summary', { token })).json.data.points;
  eq(payPtsAfter, payPtsBefore + 24, '支付后积分 +24');

  const cancelPaid = await req('POST', `/orders/${paidId}/cancel`, { token });
  eq(cancelPaid.status, 200, '已支付订单可取消');
  eq(cancelPaid.json.data.payStatus, 'refund_pending', '已支付订单取消后标记 refund_pending');
  eq(cancelPaid.json.data.refundPending, true, '返回 refundPending=true');
  eq(cancelPaid.json.data.pointsReverted, 24, '回收本单积分 24');
  const payPtsFinal = (await req('GET', '/member/summary', { token })).json.data.points;
  eq(payPtsFinal, payPtsBefore, '取消后积分回到支付前');
  eq(await stockOf(noodle.id), stockPrePaid, '已支付订单取消同样回滚库存');

  // 取消后订单详情 payStatus 与积分均已反映
  const paidDetail = await req('GET', `/orders/${paidId}`, { token });
  eq(paidDetail.json.data.payStatus, 'refund_pending', '订单详情显示 refund_pending');
  eq(paidDetail.json.data.pointsEarned, 0, '订单详情本单积分为 0');

  const cancelPaidAgain = await req('POST', `/orders/${paidId}/cancel`, { token });
  eq(cancelPaidAgain.status, 400, '已取消订单不可重复取消');

  // 10.5 积分流水应有一条 refund 记录
  const logs = (await req('GET', '/member/points', { token })).json.data;
  truthy(logs.some((l) => l.type === 'refund'), '积分流水包含 refund 记录');
  truthy(logs.some((l) => l.points < 0), '积分流水包含负分记录');

  await report();
}

async function report() {
  await testEnv.stop();
  console.log('\n' + '='.repeat(52));
  console.log(`结果: ${passed} 通过, ${failed} 失败`);
  if (failed) {
    console.log('\n失败项:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('全部核心用例通过');
  process.exit(0);
}

main().catch((err) => {
  console.error('\n脚本异常:', err);
  process.exit(1);
});
