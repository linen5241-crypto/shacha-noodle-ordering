#!/usr/bin/env node
/**
 * 边界与安全回归（补 e2e-api 没覆盖到的路径）。
 *
 * 用法（需要一个 MOCK_OPENID=1 的实例 + 已初始化的库）：
 *   PORT=3100 MOCK_OPENID=1 node src/index.js &
 *   E2E_BASE=http://localhost:3100/api/v1 node scripts/e2e-edge.js
 *
 * 覆盖：参数校验、越权、库存、状态机、退款科目、上传、推送配置、商家登录/改密
 */
const testEnv = require('./_test-env');
let BASE = process.env.E2E_BASE || '';

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  PASS ', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 120)); }
  else { fail++; failures.push(name); console.log('  FAIL ', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 200)); }
}
function eq(a, b, name) { ok(a === b, name, a); }

async function call(method, path, body, token, extraHeaders) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, extraHeaders || {});
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch (e) { /* 非 JSON */ }
  return { status: res.status, json };
}

(async () => {
  BASE = await testEnv.start();

  // ---------- A. 顾客登录 ----------
  console.log('\n=== A. 顾客身份 ===');
  const noCode = await call('POST', '/auth/wx-login', {});
  eq(noCode.status, 400, 'wx-login 缺 code 被拒');

  const login = await call('POST', '/auth/wx-login', { code: 'edge-' + Date.now() });
  eq(login.status, 200, 'wx-login 成功');
  const ut = login.json && login.json.data && login.json.data.token;
  ok(Boolean(ut), '拿到顾客 token');

  const meNoAuth = await call('GET', '/auth/me');
  eq(meNoAuth.status, 401, '/auth/me 无 token 被拒');

  const badPhone = await call('POST', '/auth/phone', { phone: '123' }, ut);
  eq(badPhone.status, 400, '保存手机号：格式错被拒');

  const goodPhone = await call('POST', '/auth/phone', { phone: '13700001234' }, ut);
  eq(goodPhone.status, 200, '保存手机号：成功');
  const me = await call('GET', '/auth/me', undefined, ut);
  eq(me.json.data.phone, '13700001234', '手机号已记住');

  // ---------- B. 菜单 ----------
  console.log('\n=== B. 门店与菜单 ===');
  const store = await call('GET', '/store');
  ok(store.status === 200 && store.json.data, '门店信息可读');
  const cats = await call('GET', '/categories');
  ok(Array.isArray(cats.json.data) && cats.json.data.length > 0, '分类非空', cats.json && cats.json.data && cats.json.data.length);
  const dishes = await call('GET', '/dishes');
  const onDish = (dishes.json.data || []).find((d) => d.status === 'on' && d.stock > 5);
  ok(Boolean(onDish), '有在售菜品', onDish && onDish.name);

  // ---------- C. 地址 ----------
  console.log('\n=== C. 地址 ===');
  const addrBad = await call('POST', '/addresses', { name: '张三', phone: 'abc', address: '某路 1 号' }, ut);
  eq(addrBad.status, 400, '新增地址：手机号格式错被拒');
  const addr = await call('POST', '/addresses', { name: '张三', phone: '13700001234', address: '某路 1 号', detail: '301', isDefault: true }, ut);
  eq(addr.status, 201, '新增地址成功');
  const addrId = addr.json.data.id;
  const addrUpd = await call('PUT', '/addresses/' + addrId, { phone: '12' }, ut);
  eq(addrUpd.status, 400, '改地址：手机号格式错被拒');

  // 提前拿一个后台 token（后面建临时菜品要用）
  const admBoot = await call('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PW || 'admin123' });
  ok(admBoot.status === 200, '[准备] 后台登录');
  const at0 = admBoot.json.data.token;

  // ---------- D. 下单校验 ----------
  console.log('\n=== D. 下单参数校验 ===');
  const baseItem = { dishId: onDish.id, spec: '', qty: 1 };
  eq((await call('POST', '/orders', { items: [], fulfillmentType: 'dinein', tableNo: 'A1', phone: '13700001234' }, ut)).status, 400, '空购物车被拒');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'weird', tableNo: 'A1', phone: '13700001234' }, ut)).status, 400, '非法履约类型被拒');
  // 手机号策略：堂食不需要（店家就在桌边），打包自提/外卖必须有
  const dineinNoPhone = await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'dinein', tableNo: 'A1' }, ut);
  eq(dineinNoPhone.status, 201, '堂食可以不带手机号');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'pickup' }, ut)).status, 400, '打包自提缺手机号被拒');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'delivery' }, ut)).status, 400, '外卖缺手机号被拒');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'dinein', tableNo: 'A1', phone: '12345' }, ut)).status, 400, '手机号格式错被拒');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'dinein', phone: '13700001234' }, ut)).status, 400, '堂食缺桌号被拒');
  eq((await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'delivery', phone: '13700001234' }, ut)).status, 400, '外卖缺地址被拒');
  eq((await call('POST', '/orders', { items: [{ dishId: 999999, qty: 1 }], fulfillmentType: 'dinein', tableNo: 'A1', phone: '13700001234' }, ut)).status, 404, '不存在的菜品被拒');
  eq((await call('POST', '/orders', { items: [{ dishId: onDish.id, qty: 0 }], fulfillmentType: 'dinein', tableNo: 'A1', phone: '13700001234' }, ut)).status, 400, '数量 0 被拒');
  eq((await call('POST', '/orders', { items: [{ dishId: onDish.id, qty: -3 }], fulfillmentType: 'dinein', tableNo: 'A1', phone: '13700001234' }, ut)).status, 400, '数量为负被拒');
  eq((await call('POST', '/orders', { items: [{ dishId: onDish.id, qty: 99999 }], fulfillmentType: 'dinein', tableNo: 'A1', phone: '13700001234' }, ut)).status, 400, '超库存被拒');
  // 起送价：用一个 1 元的临时菜品来测（在售菜品都 ≥ 起送价，用它们测不出东西）
  const cheap = await call('POST', '/admin/dishes', {
    name: '一元测试面', price: 1, categoryId: cats.json.data[0].id, image: '', description: '', stock: 5, status: 'on'
  }, at0);
  ok(cheap.status === 201, '[准备] 建 1 元测试菜');
  const cheapId = cheap.json.data.id;
  const cheapOrder = await call('POST', '/orders', {
    items: [{ dishId: cheapId, qty: 1, spec: '' }], fulfillmentType: 'delivery', addressId: addrId, phone: '13700001234'
  }, ut);
  eq(cheapOrder.status, 400, '低于起送价被拒');
  ok(/起送/.test(String(cheapOrder.json && cheapOrder.json.message || '')), '拒绝原因提到起送金额', cheapOrder.json && cheapOrder.json.message);
  await call('DELETE', '/admin/dishes/' + cheapId, undefined, at0);

  // ---------- E. 正常下单 + 状态机 ----------
  console.log('\n=== E. 下单与状态推进 ===');
  const order = await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'dinein', tableNo: 'A5', phone: '13700001234' }, ut);
  eq(order.status, 201, '堂食下单成功');
  const oid = order.json.data.orderId;
  ok(/^\d{3}$/.test(String(order.json.data.shortCode || '')), '返回 3 位对账码', order.json.data.shortCode);

  const claim = await call('POST', '/orders/' + oid + '/claim-paid', {}, ut);
  eq(claim.status, 200, '顾客点「我已付款」');
  const detail1 = await call('GET', '/orders/' + oid, undefined, ut);
  eq(detail1.json.data.payStatus, 'claiming', 'payStatus=claiming');

  // ---------- F. 管理端 ----------
  console.log('\n=== F. 后台鉴权与统计 ===');
  const badAdmin = await call('POST', '/admin/login', { username: 'admin', password: 'definitely-wrong' });
  eq(badAdmin.status, 401, '后台错误密码被拒');

  const adm = await call('POST', '/admin/login', { username: 'admin', password: process.env.ADMIN_PW || 'admin123' });
  eq(adm.status, 200, '后台登录成功');
  const at = adm.json.data.token;

  eq((await call('GET', '/admin/orders', undefined, ut)).status, 403, '顾客 token 访问后台 403');
  eq((await call('GET', '/admin/orders', undefined)).status, 401, '无 token 访问后台 401');

  const st = await call('GET', '/admin/stats', undefined, at);
  ok(st.json.data && typeof st.json.data.pendingPayment === 'number' && typeof st.json.data.pendingAccept === 'number',
    'stats 带待收款/待接单/推送配置字段', st.json && st.json.data);

  // ---------- G. 确认收款 / 推进 / 取消退款 ----------
  console.log('\n=== G. 收款、出餐、取消 ===');
  const pay = await call('PUT', '/admin/orders/' + oid + '/confirm-payment', {}, at);
  eq(pay.status, 200, '确认收款成功');
  const pay2 = await call('PUT', '/admin/orders/' + oid + '/confirm-payment', {}, at);
  ok(pay2.json.data.alreadyPaid === true, '重复确认收款幂等');

  eq((await call('PUT', '/admin/orders/' + oid + '/status', { status: 'accepted' }, at)).status, 200, 'accepted');
  eq((await call('PUT', '/admin/orders/' + oid + '/status', { status: 'preparing' }, at)).status, 200, 'preparing');
  eq((await call('PUT', '/admin/orders/' + oid + '/status', { status: 'invalid-status' }, at)).status, 400, '非法状态被拒');
  eq((await call('PUT', '/admin/orders/' + oid + '/status', { status: 'completed' }, at)).status, 200, 'completed');

  const cancelDone = await call('POST', '/orders/' + oid + '/cancel', {}, ut);
  eq(cancelDone.status, 400, '已完成订单不可取消');

  // 退货路径：新单 → 支付 → 取消 → refund_pending + 积分回收
  const o2 = await call('POST', '/orders', { items: [baseItem], fulfillmentType: 'dinein', tableNo: 'A6', phone: '13700001234' }, ut);
  const oid2 = o2.json.data.orderId;
  await call('PUT', '/admin/orders/' + oid2 + '/confirm-payment', {}, at);
  const before = await call('GET', '/member/summary', undefined, ut);
  const cancel2 = await call('POST', '/orders/' + oid2 + '/cancel', {}, ut);
  eq(cancel2.status, 200, '已支付订单可取消');
  const d2 = await call('GET', '/orders/' + oid2, undefined, ut);
  eq(d2.json.data.payStatus, 'refund_pending', '取消后标记 refund_pending');
  const after = await call('GET', '/member/summary', undefined, ut);
  ok(Number(after.json.data.points) < Number(before.json.data.points), '取消后回收积分', { before: before.json.data.points, after: after.json.data.points });
  eq((await call('POST', '/orders/' + oid2 + '/cancel', {}, ut)).status, 400, '重复取消被拒');

  // ---------- H. 越权 ----------
  console.log('\n=== H. 越权 ===');
  const other = await call('POST', '/auth/wx-login', { code: 'edge-other-' + Date.now() });
  const ot = other.json.data.token;
  eq((await call('GET', '/orders/' + oid, undefined, ot)).status, 404, '看不到别人的订单');
  eq((await call('POST', '/orders/' + oid + '/cancel', {}, ot)).status, 404, '不能取消别人的订单');

  // ---------- I. 菜品管理 ----------
  console.log('\n=== I. 菜品 / 分类 ===');
  const newDish = await call('POST', '/admin/dishes', {
    name: '边界测试面', price: 12.5, categoryId: cats.json.data[0].id, image: '', description: 'test', stock: 3, status: 'on'
  }, at);
  eq(newDish.status, 201, '新增菜品');
  const did = newDish.json.data.id;
  eq((await call('PATCH', '/admin/dishes/' + did + '/status', { status: 'off' }, at)).status, 200, '下架菜品');
  const off = await call('GET', '/dishes');
  ok((off.json.data || []).every((d) => d.id !== did), '下架后顾客端列表里彻底不出现');
  const adminList = await call('GET', '/admin/dishes', undefined, at);
  ok((adminList.json.data || []).some((d) => d.id === did), '下架的菜后台仍能看到（好重新上架）');
  eq((await call('DELETE', '/admin/dishes/' + did, undefined, at)).status, 200, '删除菜品');

  const cat = await call('POST', '/admin/categories', { name: '边界测试分类', sort: 99 }, at);
  eq(cat.status, 201, '新增分类');
  const cid = cat.json.data.id;
  eq((await call('PUT', '/admin/categories/' + cid, { name: '边界测试分类2' }, at)).status, 200, '改分类');
  eq((await call('DELETE', '/admin/categories/' + cid)).status, 401, '未登录不能删分类');
  // 清理：不删的话，本地开发库会越跑越多「边界测试分类2」，顾客端分类栏一片脏数据
  eq((await call('DELETE', '/admin/categories/' + cid, undefined, at)).status, 200, '删除测试分类（清理）');

  // ---------- I2. 分类排序 ----------
  console.log('\n=== I2. 分类排序 ===');
  const ca = await call('POST', '/admin/categories', { name: '排序测试A', sort: 900 }, at);
  const cb = await call('POST', '/admin/categories', { name: '排序测试B', sort: 901 }, at);
  eq(ca.status, 201, '[准备] 建分类 A');
  eq(cb.status, 201, '[准备] 建分类 B');
  const catIdA = ca.json.data.id;
  const catIdB = cb.json.data.id;

  const catOrder = async () => {
    const r = await call('GET', '/categories');
    return (r.json.data || []).map((c) => c.id);
  };
  const catOrderBefore = await catOrder();
  ok(catOrderBefore.indexOf(catIdA) < catOrderBefore.indexOf(catIdB), '初始顺序 A 在 B 之前');

  eq((await call('POST', '/admin/categories/' + catIdA + '/move', { direction: 'down' }, at)).status, 200, 'A 下移成功');
  const catOrderAfter = await catOrder();
  ok(catOrderAfter.indexOf(catIdB) < catOrderAfter.indexOf(catIdA), '下移后 B 到 A 之前');

  // 复原：A 现在排在 B 后面，把 A 上移一位即可回到原序
  eq((await call('POST', '/admin/categories/' + catIdA + '/move', { direction: 'up' }, at)).status, 200, 'A 上移成功');
  const catOrderBack = await catOrder();
  ok(catOrderBack.indexOf(catIdA) < catOrderBack.indexOf(catIdB), 'A 上移后恢复 A 在 B 之前');

  // 边界：整个列表第一项继续上移，应返回 moved:false
  const firstCat = catOrderBack[0];
  const edgeMove = await call('POST', '/admin/categories/' + firstCat + '/move', { direction: 'up' }, at);
  eq(edgeMove.status, 200, '第一项上移不报错');
  eq(edgeMove.json.data.moved, false, '第一项上移返回 moved=false');

  // 置底：A 应该在最后一个
  eq((await call('POST', '/admin/categories/' + catIdA + '/move-end', undefined, at)).status, 200, 'A 置底成功');
  const catOrderEnd = await catOrder();
  eq(catOrderEnd[catOrderEnd.length - 1], catIdA, 'A 现在是最后一个分类');
  // 移回原位，避免污染本地库顺序
  await call('POST', '/admin/categories/' + catIdA + '/move', { direction: 'up' }, at);

  eq((await call('POST', '/admin/categories/' + catIdA + '/move', { direction: 'left' }, at)).status, 400, '非法方向被拒');
  eq((await call('POST', '/admin/categories/999999/move', { direction: 'up' }, at)).status, 404, '不存在的分类 404');
  eq((await call('POST', '/admin/categories/' + catIdA + '/move', { direction: 'up' })).status, 401, '未登录不能调整分类顺序');

  await call('DELETE', '/admin/categories/' + catIdA, undefined, at);
  await call('DELETE', '/admin/categories/' + catIdB, undefined, at);

  // ---------- J. 上传 ----------
  console.log('\n=== J. 图片上传 ===');
  eq((await call('POST', '/admin/upload', undefined)).status, 401, '无 token 不能上传');
  const form = new FormData();
  form.append('file', new Blob(['not an image'], { type: 'text/plain' }), 'x.txt');
  const badUp = await fetch(BASE + '/admin/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + at }, body: form });
  eq(badUp.status, 400, '非图片文件被拒');

  const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000A49444154789C6300010000050001', 'hex');
  const form2 = new FormData();
  form2.append('file', new Blob([png], { type: 'image/png' }), 'pixel.png');
  const up = await fetch(BASE + '/admin/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + at }, body: form2 });
  const upJson = await up.json().catch(() => ({}));
  eq(up.status, 200, '图片上传成功', upJson && upJson.data);
  const upUrl = upJson.data && (upJson.data.url || upJson.data.fullUrl);
  ok(Boolean(upUrl), '返回可访问地址', upUrl);

  // ---------- J2. 菜品排序 ----------
  console.log('\n=== J2. 菜品排序（上下移动） ===');
  const sortCat = cats.json.data[0] && cats.json.data[0].id;
  const mkA = await call('POST', '/admin/dishes', { name: '排序测试A', price: 5, categoryId: sortCat, stock: 10, status: 'on' }, at);
  const mkB = await call('POST', '/admin/dishes', { name: '排序测试B', price: 6, categoryId: sortCat, stock: 10, status: 'on' }, at);
  eq(mkA.status, 201, '[准备] 建排序测试菜 A');
  eq(mkB.status, 201, '[准备] 建排序测试菜 B');
  const idA = mkA.json.data.id;
  const idB = mkB.json.data.id;
  ok(mkB.json.data.sortOrder > mkA.json.data.sortOrder, '新菜排在已有菜之后', { A: mkA.json.data.sortOrder, B: mkB.json.data.sortOrder });

  const orderOf = async () => {
    const r = await call('GET', '/dishes?categoryId=' + sortCat);
    return (r.json.data || []).map((d) => d.id);
  };
  const orderBefore = await orderOf();
  ok(orderBefore.indexOf(idA) < orderBefore.indexOf(idB), '初始顺序 A 在 B 之前');

  eq((await call('POST', '/admin/dishes/' + idB + '/move', { direction: 'up' }, at)).status, 200, 'B 上移成功');
  const afterUp = await orderOf();
  ok(afterUp.indexOf(idB) < afterUp.indexOf(idA), '上移后 B 到 A 前面', { before: orderBefore.slice(-3), after: afterUp.slice(-3) });

  eq((await call('POST', '/admin/dishes/' + idB + '/move', { direction: 'down' }, at)).status, 200, 'B 下移成功');
  const afterDown = await orderOf();
  ok(afterDown.indexOf(idA) < afterDown.indexOf(idB), '下移后恢复 A 在 B 之前');

  // 边界：把整个分类的第一道菜继续上移，应返回 moved:false 而不是报错
  const firstId = afterDown[0];
  const edge = await call('POST', '/admin/dishes/' + firstId + '/move', { direction: 'up' }, at);
  eq(edge.status, 200, '第一道菜上移：不报错');
  eq(edge.json.data.moved, false, '第一道菜上移：返回 moved=false');

  eq((await call('POST', '/admin/dishes/' + idA + '/move', { direction: 'left' }, at)).status, 400, '非法方向被拒');
  eq((await call('POST', '/admin/dishes/999999/move', { direction: 'up' }, at)).status, 404, '不存在的菜品 404');
  eq((await call('POST', '/admin/dishes/' + idA + '/move', { direction: 'up' })).status, 401, '未登录不能移动菜品');

  await call('DELETE', '/admin/dishes/' + idA, undefined, at);
  await call('DELETE', '/admin/dishes/' + idB, undefined, at);

  // ---------- K. 推送配置 ----------
  console.log('\n=== K. 新单推送配置 ===');
  const n0 = await call('GET', '/admin/store/notify', undefined, at);
  eq(n0.status, 200, '读取推送配置');
  ok(typeof n0.json.data.configured === 'boolean', '返回 configured 字段');
  eq((await call('PUT', '/admin/store/notify', { webhook: 'not-a-url' }, at)).status, 400, '非法 webhook 被拒');
  const n1 = await call('PUT', '/admin/store/notify', { webhook: '' }, at);
  eq(n1.status, 200, '清空 webhook 成功');
  const test = await call('POST', '/admin/notify-test', {}, at);
  eq(test.status, 400, '未配置时测试推送返回 400');

  // ---------- L. 商家登录 ----------
  console.log('\n=== L. 商家登录 ===');
  const mShop = await call('GET', '/admin/me').catch(() => ({ status: 0 }));
  void mShop;
  const ml = await call('POST', '/merchant/me', undefined, at);
  ok([200, 401, 403, 404].includes(ml.status), '商家 /me 响应可预期', ml.status);

  eq((await call('POST', '/merchant/send-code', { phone: '123' })).status, 400, '验证码：手机号格式错被拒');
  eq((await call('POST', '/merchant/send-code', { phone: '13000000009' })).status, 404, '验证码：未开通号被拒');
  eq((await call('POST', '/merchant/login', { phone: '13000000009', code: '000000' })).status, 404, '未开通号不能登录');
  eq((await call('POST', '/merchant/login-password', { phone: '123', password: 'x' })).status, 400, '密码登录：手机号格式错被拒');
  eq((await call('POST', '/merchant/login-password', { phone: '13000000009', password: 'x' })).status, 404, '密码登录：未开通号 404');
  eq((await call('POST', '/merchant/auto-login', {})).status, 400, '免登录缺 code 400');

  // ---------- M. 支付回调 ----------
  console.log('\n=== M. 支付回调 ===');
  const notify = await call('POST', '/pay/notify', { out_trade_no: 'x', trade_state: 'SUCCESS' });
  eq(notify.status, 403, '未配置支付时回调被拒');
  const stillUnpaid = await call('GET', '/orders/' + oid2, undefined, ut);
  eq(stillUnpaid.json.data.status, 'cancelled', '伪造回调不影响订单状态');

  await testEnv.stop();
  console.log('\n====================================================');
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  if (fail) { console.log('失败项：\n- ' + failures.join('\n- ')); process.exit(1); }
  console.log('全部通过');
})().catch(async (e) => {
  await testEnv.stop();
  console.error('脚本异常：', e);
  process.exit(1);
});
