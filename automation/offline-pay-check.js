/**
 * 线下收款全链路：
 * 顾客下单 → 付款页（长按识别）→ 点「我已付款」→ 订单变「待店家确认」
 * → 商家确认收款 → 订单变「已收款」并进入待接单
 */
const automator = require('miniprogram-automator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const API = 'http://localhost:3000/api/v1';
let pass = 0, fail = 0; const failures = [];
const ok = (v, n, e) => { if (v) { pass++; console.log('  PASS ', n, e !== undefined ? JSON.stringify(e) : ''); } else { fail++; failures.push(n); console.log('  FAIL ', n, e !== undefined ? JSON.stringify(e) : ''); } };
const eq = (a, b, n) => ok(a === b, n, a);

async function call(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, json };
}

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });

  // 清购物车
  console.log('\n=== 顾客下单 ===');
  let page = await mp.reLaunch('/pages/cart/index');
  await sleep(2000);
  page = await mp.currentPage();
  const clearBtn = await page.$('.clear-btn');
  if (clearBtn) { await clearBtn.tap(); await sleep(800); }

  page = await mp.reLaunch('/pages/home/index');
  await sleep(3000);
  page = await mp.currentPage();
  const addBtn = await page.$('.add-btn');
  ok(addBtn, '找到加购按钮');
  await addBtn.tap();
  await sleep(1200);
  const opts = await page.$$('.spec-opt');
  for (const o of opts) { if (((await o.text()) || '').indexOf('大份') >= 0) { await o.tap(); await sleep(400); break; } }
  const modalBtn = await page.$('.modal-btn');
  if (modalBtn) { await modalBtn.tap(); await sleep(1200); }

  page = await mp.navigateTo('/pages/cart/index');
  await sleep(1800);
  page = await mp.currentPage();
  const footer = await page.$('.footer-btn');
  ok(footer, '找到去结算按钮');
  await footer.tap();
  await sleep(2500);

  page = await mp.currentPage();
  eq(page.path, 'pages/checkout/index', '进入结算页');
  await page.setData({ phone: '13900001111', tableNo: 'D01' });
  await sleep(500);
  const submit = await page.$('.submit-btn');
  await submit.tap();

  console.log('\n=== 付款页 ===');
  let payPage = null;
  for (let i = 0; i < 20; i++) {
    await sleep(700);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('pages/pay') >= 0) { payPage = p; break; }
  }
  ok(payPage, '提交后进入付款页', payPage && payPage.path);
  if (!payPage) { report(); process.exit(1); }

  await sleep(1500);
  let d = await payPage.data();
  ok(Number(d.amount) > 0, '付款页显示金额', d.amount);
  eq(d.hasQr, true, '已配置收款码，展示二维码');
  ok(String(d.tip).length > 0, '显示付款提示', d.tip);
  const qrImg = await payPage.$('.qr-img');
  ok(qrImg, '找到收款码图片');
  await mp.screenshot({ path: 'shots/o1-pay-page.png' });
  console.log('  SHOT  shots/o1-pay-page.png');

  console.log('\n=== 顾客点「我已经付款」 ===');
  const claimBtn = await payPage.$('.btn-primary');
  ok(claimBtn, '找到「我已经付款了」按钮');
  await claimBtn.tap();

  let detailPage = null;
  for (let i = 0; i < 15; i++) {
    await sleep(700);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('order-detail') >= 0) { detailPage = p; break; }
  }
  ok(detailPage, '跳转到订单详情', detailPage && detailPage.path);
  if (!detailPage) { report(); process.exit(1); }

  await sleep(1500);
  let od = await detailPage.data();
  let order = od.order || {};
  eq(order.payStatus, 'claiming', '收款状态 = 待店家确认');
  eq(order.payStatusText, '待店家确认收款', '文案正确');
  const orderId = order.id || order.orderId;
  await mp.screenshot({ path: 'shots/o2-claiming.png' });
  console.log('  SHOT  shots/o2-claiming.png');

  console.log('\n=== 商家确认收款 ===');
  const admin = await call('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  ok(admin.status === 200, '商家登录成功');
  const token = admin.json.data.token;

  const pending = await call('GET', '/admin/orders?status=pending&pageSize=50', null, token);
  const list = (pending.json.data && (pending.json.data.list || pending.json.data)) || [];
  ok(Array.isArray(list) && list.length > 0, '待收款列表非空', list.length);
  const claimCount = list.filter((o) => o.payStatus === 'claiming').length;
  ok(claimCount > 0, '能识别出「顾客已声称付款」的订单', claimCount);

  const confirm = await call('PUT', '/admin/orders/' + orderId + '/confirm-payment', null, token);
  eq(confirm.status, 200, '商家确认收款成功');
  ok(confirm.json.data.pointsEarned !== undefined, '确认后发放积分', confirm.json.data.pointsEarned);

  const detail = await call('GET', '/admin/orders/' + orderId, null, token);
  eq(detail.json.data.payStatus, 'paid', '订单收款状态 = paid');
  eq(detail.json.data.status, 'paid', '订单状态推进到待接单');

  console.log('\n=== 顾客端同步 ===');
  await mp.reLaunch('/pages/order-detail/index?id=' + orderId);
  await sleep(3000);
  const p2 = await mp.currentPage();
  const d2 = await p2.data();
  eq(d2.order.payStatus, 'paid', '顾客端显示已收款');
  eq(d2.order.payStatusText, '已收款', '顾客端文案 = 已收款');
  await mp.screenshot({ path: 'shots/o3-paid.png' });
  console.log('  SHOT  shots/o3-paid.png');

  report();
})().catch((e) => { console.error('ERR', e && e.message); report(); process.exit(1); });

function report() {
  console.log('\n' + '='.repeat(52));
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  if (fail) failures.forEach((f) => console.log('  - ' + f));
  else console.log('线下收款全链路通过');
  process.exit(fail ? 1 : 0);
}
