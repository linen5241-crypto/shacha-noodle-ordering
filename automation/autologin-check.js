/**
 * 验证商家「绑定后免登录」：清掉本地 token 后重新进入登录页，
 * 应能凭微信 openid 直接进接单页，不再要求输验证码。
 * 前置：先跑过 merchant-flow.js（已完成手机号+验证码绑定）
 */
const automator = require('miniprogram-automator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const failures = [];
const ok = (v, n, e) => { if (v) { pass++; console.log('  PASS ', n, e !== undefined ? JSON.stringify(e) : ''); } else { fail++; failures.push(n); console.log('  FAIL ', n, e !== undefined ? JSON.stringify(e) : ''); } };

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });

  // 清掉本地登录态，模拟「第二天重新打开小程序」
  try { await mp.callWxMethod('removeStorageSync', 'merchantToken'); } catch (e) {}
  try { await mp.callWxMethod('removeStorageSync', 'merchantInfo'); } catch (e) {}

  console.log('\n=== 免登录 ===');
  await mp.reLaunch('/pages/merchant-login/index');
  await sleep(5000);

  const page = await mp.currentPage();
  ok(page.path === 'pages/merchant-orders/index', '自动进入接单页（免登录成功）', page.path);

  if (page.path === 'pages/merchant-orders/index') {
    const d = await page.data();
    ok(Array.isArray(d.orders), '接单页数据已加载', (d.orders || []).length);
    await mp.screenshot({ path: 'shots/w1-autologin.png' });
    console.log('  SHOT  shots/w1-autologin.png');
  }

  console.log('\n' + '='.repeat(48));
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
