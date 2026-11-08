const automator = require('miniprogram-automator');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  fs.mkdirSync('shots2', { recursive: true });
  const shot = async (n) => { try { await mp.screenshot({ path: 'shots2/' + n + '.png' }); } catch(e){ console.log('shot skip', n); } };
  const tap = async (el, label) => { if (!el) throw new Error('missing ' + label); await el.tap(); };
  const cur = () => mp.currentPage();

  // 0 clear cart
  await mp.reLaunch('/pages/cart/index');
  await sleep(1000);
  let page = await cur();
  const clearBtn = await page.$('.clear-btn');
  if (clearBtn) { await clearBtn.tap(); await sleep(500); }

  // 1 home add
  await mp.reLaunch('/pages/home/index');
  await sleep(1500);
  page = await cur();
  await tap(await page.$('.add-btn'), '.add-btn');
  await sleep(600);
  const opts = await page.$$('.spec-opt');
  for (const o of opts) {
    const t = await o.text();
    if (t.indexOf('大份') === 0 || t.indexOf('中辣') === 0) { await o.tap(); await sleep(200); }
  }
  await tap(await page.$('.modal-btn'), '.modal-btn');
  await sleep(800);

  // 2 cart -> checkout
  await tap(await page.$('.cb-btn'), '.cb-btn');
  await sleep(1000);
  page = await cur();
  await tap(await page.$('.footer-btn'), 'cart checkout');
  await sleep(1500);
  page = await cur();
  console.log('checkout:', page.path);

  // 3 ensure address exists
  let addLink = await page.$('.btn-small');
  if (addLink) {
    await addLink.tap(); await sleep(1200);
    page = await cur();
    console.log('address-list:', page.path);
    await tap(await page.$('.btn-primary'), 'add address');
    await sleep(1200);
    page = await cur();
    console.log('address-edit:', page.path);
    await page.setData({ name: '张三', phone: '13800000000', address: '厦门市思明区莲前西路1号', detail: '2号楼301' });
    await sleep(400);
    await tap(await page.$('.btn-primary'), 'save address');
    await sleep(1200);
    await mp.navigateBack();
    await sleep(1200);
    page = await cur();
    console.log('back to:', page.path);
  }

  page = await cur();
  if (page.path !== '/pages/checkout/index') { await mp.reLaunch('/pages/checkout/index'); await sleep(1500); page = await cur(); }
  const cd = await page.data();
  console.log('checkout data: type=', cd.fulfillmentType, 'addr=', cd.selectedAddress && cd.selectedAddress.address, 'goods=', cd.goodsTotal, 'fee=', cd.deliveryFee, 'payable=', cd.payable);
  await page.setData({ phone: '13800000000' });
  await sleep(300);
  await shot('checkout-delivery');

  // 4 submit
  await tap(await page.$('.submit-btn'), '.submit-btn');
  await sleep(4000);
  page = await cur();
  const od = await page.data();
  console.log('after submit:', page.path);
  if (od.order) console.log('order:', od.order.orderNo, 'status=', od.order.status, 'type=', od.order.fulfillmentType, 'addr=', od.order.addressText, 'fee=', od.order.deliveryFee, 'total=', od.order.totalAmount, 'points=', od.order.pointsEarned);
  await shot('order-detail-delivery');

  // 5 cancel
  const cancelBtn = await page.$('.btn-danger');
  if (cancelBtn) {
    await cancelBtn.tap(); await sleep(500);
    const ok = await page.$('.confirm-btn.ok');
    console.log('confirm modal:', !!ok);
    await tap(ok, 'confirm.ok');
    await sleep(1500);
    const after = (await cur()).data ? await (await cur()).data() : {};
    console.log('after cancel status:', after.order && after.order.status);
    await shot('order-cancelled');
  } else {
    console.log('no cancel button');
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e && (e.stack||e.message) || e); process.exit(1); });
