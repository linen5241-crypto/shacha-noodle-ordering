/**
 * 商家链路后端回归：暂停接单 + 商家登录 + 身份判定
 * 运行: node scripts/e2e-merchant.js
 */
require('dotenv').config();
const BASE = 'http://localhost:' + (process.env.PORT || 3000) + '/api/v1';

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  PASS ', name, extra === undefined ? '' : JSON.stringify(extra)); }
  else { fail++; failures.push(name); console.log('  FAIL ', name, extra === undefined ? '' : JSON.stringify(extra)); }
}
function eq(a, b, name) { ok(a === b, name, a); }

async function call(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch (e) { /* ignore */ }
  return { status: res.status, json };
}

const PHONE = process.env.MERCHANT_TEST_PHONE || '13900000001';

(async () => {
  console.log('\n=== 商家登录 ===');
  const adminLogin = await call('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  ok(adminLogin.status === 200 && adminLogin.json.data.token, '后台账号可登录');
  const adminToken = adminLogin.json.data.token;

  const stranger = await call('POST', '/merchant/send-code', { phone: '13000000000' });
  eq(stranger.status, 404, '未开通商家账号的手机号被拒');

  const badPhone = await call('POST', '/merchant/send-code', { phone: '123' });
  eq(badPhone.status, 400, '手机号格式错误被拒');

  const sent = await call('POST', '/merchant/send-code', { phone: PHONE });
  eq(sent.status, 200, '商家手机号可发验证码');
  const devCode = sent.json.data && sent.json.data.devCode;
  ok(devCode, '开发模式返回验证码', devCode);

  const wrongCode = await call('POST', '/merchant/login', { phone: PHONE, code: '000000', wxCode: 'openid_x' });
  eq(wrongCode.status, 400, '错误验证码被拒');

  const login = await call('POST', '/merchant/login', { phone: PHONE, code: devCode, wxCode: 'openid_e2e' });
  eq(login.status, 200, '正确验证码可登录');
  const mToken = login.json.data.token;
  ok(mToken, '拿到商家 token');

  const me = await call('GET', '/merchant/me', null, mToken);
  eq(me.status, 200, '商家可读自己的信息');
  eq(me.json.data.phone, PHONE, '手机号一致');

  const meNoToken = await call('GET', '/merchant/me');
  eq(meNoToken.status, 401, '无 token 读 /merchant/me 被拒');

  const userLogin = await call('POST', '/auth/wx-login', { code: 'e2e_user_merchant' });
  const userToken = userLogin.json.data.token;
  const meAsUser = await call('GET', '/merchant/me', null, userToken);
  eq(meAsUser.status, 403, '顾客 token 不能当商家 token 用');

  const auto = await call('POST', '/merchant/auto-login', { wxCode: 'openid_e2e' });
  eq(auto.status, 200, '已绑定微信可免登录');

  const autoUnknown = await call('POST', '/merchant/auto-login', { wxCode: 'openid_nobody' });
  eq(autoUnknown.status, 401, '未绑定微信免登录失败');

  console.log('\n=== 是否商家（用于显示入口） ===');
  const stHit = await call('POST', '/merchant/status', { wxCode: 'openid_e2e' });
  eq(stHit.status, 200, 'status 可访问');
  eq(stHit.json.data.isMerchant, true, '已绑定 openid 判定为商家');

  const stMiss = await call('POST', '/merchant/status', { wxCode: 'openid_miss' });
  eq(stMiss.json.data.isMerchant, false, '陌生 openid 判定为非商家');

  console.log('\n=== 暂停接单 ===');
  const storeBefore = await call('GET', '/store');
  ok(storeBefore.json.data.acceptingOrders !== undefined, 'store 返回 acceptingOrders', storeBefore.json.data.acceptingOrders);

  const pause = await call('PUT', '/admin/store/accepting', { accepting: false }, adminToken);
  eq(pause.status, 200, '商家可暂停接单');
  eq(pause.json.data.acceptingOrders, false, '暂停状态已写入');

  const paused = await call('GET', '/store');
  eq(paused.json.data.acceptingOrders, false, '顾客端能读到暂停状态');

  const orderWhilePaused = await call('POST', '/orders', {
    fulfillmentType: 'dinein', phone: '13900001111', tableNo: 'T01', items: [{ dishId: 1, qty: 1 }]
  }, userToken);
  eq(orderWhilePaused.status, 400, '暂停期间下单被服务端拒绝');
  ok(String(orderWhilePaused.json.message).indexOf('暂停') >= 0, '拒绝原因是暂停接单', orderWhilePaused.json.message);

  const resume = await call('PUT', '/admin/store/accepting', { accepting: true }, adminToken);
  eq(resume.json.data.acceptingOrders, true, '可恢复接单');

  const orderAfter = await call('POST', '/orders', {
    fulfillmentType: 'dinein', phone: '13900001111', tableNo: 'T01', items: [{ dishId: 1, qty: 1 }]
  }, userToken);
  eq(orderAfter.status, 201, '恢复后下单成功');

  const pauseNoAuth = await call('PUT', '/admin/store/accepting', { accepting: false });
  eq(pauseNoAuth.status, 401, '未登录不能改接单状态');

  console.log('\n' + '='.repeat(52));
  console.log('商家链路: ' + pass + ' 通过, ' + fail + ' 失败');
  if (fail) { failures.forEach((f) => console.log('  - ' + f)); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
