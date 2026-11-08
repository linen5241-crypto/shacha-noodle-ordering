const automator = require('miniprogram-automator');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  fs.mkdirSync('shots', { recursive: true });
  const shot = async (n) => { try { await mp.screenshot({ path: 'shots/' + n + '.png' }); } catch(e){ console.log('shot skip', n); } };
  const tap = async (el, label) => { if (!el) throw new Error('missing ' + label); await el.tap(); };

  // 0. 清空购物车（cart 页 onClear 直接生效）
  await mp.reLaunch('/pages/cart/index');
  await sleep(1200);
  let cartPage = await mp.currentPage();
  const clearBtn = await cartPage.$('.clear-btn');
  if (clearBtn) { await clearBtn.tap(); await sleep(600); }
  console.log('0 cleared cart:', (await cartPage.data()).items.length);

  // 1. 首页
  await mp.reLaunch('/pages/home/index');
  let page = await mp.currentPage();
  await sleep(1600);
  let d = await page.data();
  console.log('1 home:', page.path, 'dishes:', (d.dishes||[]).length);

  // 2. 规格弹窗
  await tap(await page.$('.add-btn'), '.add-btn');
  await sleep(700);
  const opts = await page.$$('.spec-opt');
  for (const o of opts) {
    const t = await o.text();
    if (t.indexOf('大份') === 0 || t.indexOf('中辣') === 0) { await o.tap(); await sleep(250); }
  }
  console.log('2 price:', await (await page.$('.modal-price')).text());
  await shot('spec-modal');
  await tap(await page.$('.modal-btn'), '.modal-btn');
  await sleep(900);
  d = await page.data();
  console.log('3 cartCount:', d.cartCount, 'total:', d.cartTotal);
  await shot('home-cart');

  // 3. 购物车
  await tap(await page.$('.cb-btn'), '.cb-btn');
  await sleep(1200);
  page = await mp.currentPage();
  d = await page.data();
  console.log('4 cart:', page.path, 'items:', (d.items||[]).length, 'total:', d.total);
  await shot('cart');

  // 4. 结算
  await tap(await page.$('.footer-btn'), 'checkout');
  await sleep(1800);
  page = await mp.currentPage();
  console.log('5 checkout:', page.path);
  const tbs = await page.$$('.type-btn');
  if (tbs.length > 1) { await tbs[1].tap(); await sleep(500); }
  await page.setData({ phone: '13800000000' });
  await sleep(400);
  await shot('checkout');

  // 5. 提交 + 模拟支付
  await tap(await page.$('.submit-btn'), 'submit');
  await sleep(4500);
  page = await mp.currentPage();
  d = await page.data();
  console.log('6 result page:', page.path);
  if (d.order) console.log('   order:', d.order.orderNo, d.order.status, d.order.totalAmount);
  await shot('order-detail');

  // 6. 订单列表
  await mp.reLaunch('/pages/orders/index');
  await sleep(1800);
  page = await mp.currentPage();
  d = await page.data();
  console.log('7 orders:', page.path, 'count:', (d.orders||[]).length);
  await shot('orders');
  process.exit(0);
})().catch(e => { console.error('ERR', e && (e.stack||e.message) || e); process.exit(1); });
