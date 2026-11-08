/**
 * 验证：暂停接单提示 + 商家入口放大 + 接单开关
 * 前置：门店已被设为暂停接单（accepting_orders = 0）
 */
const automator = require('miniprogram-automator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const failures = [];
const ok = (v, n, e) => { if (v) { pass++; console.log('  PASS ', n, e !== undefined ? JSON.stringify(e) : ''); } else { fail++; failures.push(n); console.log('  FAIL ', n, e !== undefined ? JSON.stringify(e) : ''); } };
const eq = (a, b, n) => ok(a === b, n, a);

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });

  console.log('\n=== 点单页：暂停接单提示 ===');
  await mp.reLaunch('/pages/home/index');
  await sleep(3500);
  let page = await mp.currentPage();
  let d = await page.data();
  ok(d.store && d.store.acceptingOrders === false, 'store.acceptingOrders = false', d.store && d.store.acceptingOrders);
  await mp.screenshot({ path: 'shots/p1-home-paused.png' });
  console.log('  SHOT  shots/p1-home-paused.png');
  const pausedBanner = await page.$('.pause-banner');
  ok(pausedBanner, '页面存在暂停接单提示条');

  console.log('\n=== 我的：商家入口 ===');
  await mp.switchTab('/pages/profile/index');
  await sleep(3000);
  page = await mp.currentPage();
  d = await page.data();
  console.log('  merchantToken 已登录:', d.isMerchant);
  ok(d.isMerchant === true, '识别为商家账号', d.isMerchant);
  const bigEntry = await page.$('.merchant-card');
  ok(bigEntry, '显示放大的商家入口（.merchant-card）');
  const title = bigEntry ? await bigEntry.text() : '';
  console.log('  入口文案:', JSON.stringify(title));
  await mp.screenshot({ path: 'shots/p2-profile-merchant.png' });
  console.log('  SHOT  shots/p2-profile-merchant.png');

  console.log('\n=== 接单页：暂停接单开关 ===');
  await mp.navigateTo('/pages/merchant-orders/index');
  await sleep(3500);
  page = await mp.currentPage();
  eq(page.path, 'pages/merchant-orders/index', '进入接单页');
  d = await page.data();
  ok(d.accepting === false, '接单页读到暂停状态', d.accepting);
  const acceptBar = await page.$('.accept-bar');
  ok(acceptBar, '存在暂停接单栏');
  const barText = acceptBar ? await acceptBar.text() : '';
  console.log('  状态文案:', JSON.stringify(barText));
  ok(barText.indexOf('已暂停接单') >= 0, '文案显示「已暂停接单」', barText);
  await mp.screenshot({ path: 'shots/p3-merchant-paused.png' });
  console.log('  SHOT  shots/p3-merchant-paused.png');

  console.log('\n' + '='.repeat(48));
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
