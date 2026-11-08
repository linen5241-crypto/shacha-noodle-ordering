/**
 * 商家端端到端：登录（手机号+开发验证码）→ 接单页 → 改状态
 * 用法: node merchant-flow.js
 */
const automator = require('miniprogram-automator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const failures = [];
const eq = (a, b, n) => { if (a === b) { pass++; console.log('  PASS ', n, '=', JSON.stringify(a)); } else { fail++; failures.push(n + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); console.log('  FAIL ', n, '期望', JSON.stringify(b), '实际', JSON.stringify(a)); } };
const ok = (v, n, extra) => { if (v) { pass++; console.log('  PASS ', n, extra !== undefined ? JSON.stringify(extra) : ''); } else { fail++; failures.push(n); console.log('  FAIL ', n); } };

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  // 清掉旧登录态，从游客开始
  try { await mp.callWxMethod('removeStorageSync', 'merchantToken'); } catch (e) {}

  console.log('\n=== 商家登录页 ===');
  await mp.reLaunch('/pages/merchant-login/index');
  await sleep(3000);
  let page = await mp.currentPage();
  eq(page.path, 'pages/merchant-login/index', '进入商家登录页');
  let d = await page.data();
  eq(d.checking, false, '自动登录尝试已结束（未绑定 → 显示表单）');
  await mp.screenshot({ path: 'shots/m1-login.png' });
  console.log('  SHOT  shots/m1-login.png');

  // 填手机号 → 获取验证码
  await page.setData({ phone: '13900000001' });
  await sleep(300);
  const codeBtn = await page.$('.code-btn');
  ok(codeBtn, '找到获取验证码按钮');
  await codeBtn.tap();
  await sleep(2500);
  d = await page.data();
  ok(d.devCode, '开发模式返回验证码', d.devCode);
  ok(d.countdown > 0, '倒计时已开始', d.countdown);

  // 填验证码 → 登录
  await page.setData({ code: d.devCode });
  await sleep(300);
  const loginBtn = await page.$('.login-btn');
  ok(loginBtn, '找到登录按钮');
  await loginBtn.tap();
  await sleep(3500);

  console.log('\n=== 接单页 ===');
  page = await mp.currentPage();
  eq(page.path, 'pages/merchant-orders/index', '登录后进入接单页');
  await sleep(2500);
  d = await page.data();
  ok(d.stats && Number(d.stats.todayOrders) >= 0, '今日概况已加载', JSON.stringify(d.stats));
  console.log('  订单数:', (d.orders || []).length, '当前标签:', d.activeTab);
  ok(Array.isArray(d.orders), '订单列表已加载', (d.orders || []).length);
  await mp.screenshot({ path: 'shots/m2-orders.png' });
  console.log('  SHOT  shots/m2-orders.png');

  // 若有待接单，接一单
  const target = (d.orders || []).find((o) => o.status === 'paid');
  if (target) {
    const before = target.status;
    const idx = d.orders.indexOf(target);
    const btns = await page.$$('.m-btn');
    ok(btns.length > 0, '存在操作按钮', btns.length);
    await btns[0].tap();
    await sleep(3000);
    d = await page.data();
    const after = (d.orders || []).find((o) => o.orderId === target.orderId);
    ok(!after || after.status !== 'paid', '接单后状态已推进', after ? after.status : '已移出列表');
    await mp.screenshot({ path: 'shots/m3-accepted.png' });
    console.log('  SHOT  shots/m3-accepted.png');
  } else {
    console.log('  SKIP  当前没有待接单，跳过接单动作');
  }

  console.log('\n' + '='.repeat(48));
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
