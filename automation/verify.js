/**
 * 小程序端到端验证（miniprogram-automator）
 *
 * 前置：
 *   1. 后端已启动 http://localhost:3000
 *   2. 开发者工具已开服务端口，并已执行
 *      cli.bat auto --project <miniprogram> --auto-port 9420
 *
 * 用法: node automation/verify.js
 *
 * 说明：不要调用 mp.close()，否则模拟器窗口会关闭。
 */

const automator = require('miniprogram-automator');
const fs = require('fs');

const WS = 'ws://127.0.0.1:9420';
const API = 'http://localhost:3000/api/v1';
const SHOTS = 'shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
const failures = [];

function ok(name, extra) {
  passed++;
  console.log(`  PASS  ${name}${extra !== undefined ? ' — ' + JSON.stringify(extra) : ''}`);
}
function bad(name, detail) {
  failed++;
  failures.push(name + ' — ' + detail);
  console.log(`  FAIL  ${name} — ${detail}`);
}
function eq(actual, expected, name) {
  if (actual === expected) ok(name, actual);
  else bad(name, `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
}
function truthy(v, name, extra) {
  if (v) ok(name, extra);
  else bad(name, `期望真值，实际 ${JSON.stringify(v)}`);
}
function section(t) {
  console.log(`\n=== ${t} ===`);
}

const MOCK_IDS = [101, 102, 201, 301, 302, 303, 401, 402];

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const mp = await automator.connect({ wsEndpoint: WS });
  console.log('已连接自动化会话');

  let shotN = 0;
  const shot = async (name) => {
    shotN++;
    const file = `${SHOTS}/${String(shotN).padStart(2, '0')}-${name}.png`;
    for (let i = 0; i < 2; i++) {
      try {
        await mp.screenshot({ path: file });
        console.log(`  SHOT  ${file}`);
        return file;
      } catch (e) {
        if (i === 1) console.log(`  SHOT-SKIP ${name}: ${e.message}`);
      }
    }
  };

  const goto = async (url, wait = 1800) => {
    await mp.reLaunch(url);
    await sleep(wait);
    return mp.currentPage();
  };

  // ---------- 0. 清空购物车 + 重置会话状态 ----------
  section('0. 清空购物车 / 重置取餐方式');
  // 清掉上次运行残留的取餐方式与桌号，保证从默认态开始
  try {
    await mp.callWxMethod('removeStorageSync', 'fulfillment');
    await mp.callWxMethod('removeStorageSync', 'tableNo');
  } catch (e) { /* 忽略 */ }
  let cartPage = await goto('/pages/cart/index', 1500);
  const clearBtn = await cartPage.$('.clear-btn');
  if (clearBtn) { await clearBtn.tap(); await sleep(800); }
  cartPage = await mp.currentPage();
  let cd = await cartPage.data();
  eq((cd.items || []).length, 0, '购物车已清空');

  // ---------- 1. 首页 ----------
  section('1. 首页（真实后端）');
  let page = await goto('/pages/home/index', 2500);
  eq(page.path, 'pages/home/index', '首页路径正确');
  let d = await page.data();

  eq((d.modes || []).length, 2, '取餐方式 2 项（自取默认隐藏）');
  eq(d.fulfillmentType, 'dinein', '默认取餐方式 = 堂食');
  eq((d.modes || [])[0].key, 'dinein', '堂食排在第一位');

  const cats = d.categories || [];
  eq(cats.length, 4, '分类数量 = 4（来自后端）');
  eq(cats[0].name, '热销推荐', '首个分类 = 热销推荐');

  let dishes = d.dishes || [];
  eq(dishes.length, 1, '「热销推荐」下 1 个菜品');
  eq(dishes[0].name, '经典沙茶面', '菜品名 = 经典沙茶面');
  truthy(MOCK_IDS.indexOf(dishes[0].id) < 0, '菜品 id 来自数据库而非 mock', dishes[0].id);
  await shot('home');

  // 切到「经典沙茶面」分类
  const catItems = await page.$$('.cat-item');
  truthy(catItems.length === 4, '分类侧栏 4 项', catItems.length);
  await catItems[1].tap();
  await sleep(1800);
  d = await page.data();
  eq((d.dishes || []).length, 2, '「经典沙茶面」分类下 2 个菜品');
  const mockInCat2 = (d.dishes || []).filter((x) => MOCK_IDS.indexOf(x.id) >= 0);
  eq(mockInCat2.length, 0, '该分类无 mock 菜品');

  // 回到热销
  await catItems[0].tap();
  await sleep(1500);
  page = await mp.currentPage();

  // 搜索（跨分类）
  const searchInput = await page.$('.search-input');
  truthy(searchInput, '存在搜索框');
  await searchInput.input('奶茶');
  await sleep(1800);
  d = await page.data();
  const found = (d.dishes || []).map((x) => x.name);
  eq(found.length, 1, '搜索「奶茶」命中 1 条');
  truthy(found[0] && found[0].indexOf('奶茶') >= 0, '命中「古茗奶茶」', found);
  eq((d.allDishesAll || []).length, 8, '搜索时加载到全部 8 个菜品（后端）');
  await shot('search');
  await searchInput.input('');
  await sleep(1500);
  d = await page.data();
  eq((d.dishes || []).length, 1, '清空搜索后回到当前分类 1 条');

  // ---------- 2. 规格弹窗 ----------
  section('2. 规格弹窗与加价');
  page = await mp.currentPage();
  const addBtn = await page.$('.add-btn');
  truthy(addBtn, '找到加购按钮');
  await addBtn.tap();
  await sleep(1000);

  d = await page.data();
  truthy(d.showModal === true, '规格弹窗已打开');
  truthy(d.currentDish && d.currentDish.name === '经典沙茶面', '弹窗菜品 = 经典沙茶面', d.currentDish && d.currentDish.name);

  const opts = await page.$$('.spec-opt');
  truthy(opts.length > 0, '规格选项渲染', opts.length + ' 个');
  let pickedBig = false;
  let pickedSpicy = false;
  for (const o of opts) {
    const t = (await o.text()) || '';
    if (!pickedBig && t.indexOf('大份') >= 0) { await o.tap(); await sleep(350); pickedBig = true; }
    else if (!pickedSpicy && t.indexOf('中辣') >= 0) { await o.tap(); await sleep(350); pickedSpicy = true; }
  }
  truthy(pickedBig, '选中「大份」');
  truthy(pickedSpicy, '选中「中辣」');

  const priceEl = await page.$('.modal-price');
  const priceText = priceEl ? await priceEl.text() : '';
  truthy(priceText.indexOf('24') >= 0, '弹窗价格 18 → 24（大份 +6）', priceText);
  d = await page.data();
  eq(Number(d.modalPrice), 24, 'modalPrice = 24');
  await shot('spec-modal');

  const modalBtn = await page.$('.modal-btn');
  await modalBtn.tap();
  await sleep(1300);
  d = await page.data();
  eq(d.cartCount, 1, '购物车数量 = 1');
  truthy(String(d.cartTotal).indexOf('24') >= 0, '购物车合计 = 24', d.cartTotal);
  await shot('home-with-cart');

  // ---------- 3. 购物车 ----------
  section('3. 购物车页');
  cartPage = await goto('/pages/cart/index', 1600);
  cd = await cartPage.data();
  eq((cd.items || []).length, 1, '购物车 1 个条目');
  const specText = (cd.items[0] || {}).spec || '';
  truthy(specText.indexOf('大份') >= 0, '规格已带入购物车', specText);

  const plus = await cartPage.$('.plus');
  truthy(plus, '找到 + 按钮');
  await plus.tap();
  await sleep(900);
  cd = await cartPage.data();
  eq(cd.items[0].qty, 2, '点 + 数量变 2');

  const minus = await cartPage.$('.qty-btn');
  if (minus) { await minus.tap(); await sleep(900); }
  cd = await cartPage.data();
  eq(cd.items[0].qty, 1, '点 - 数量回到 1');
  await shot('cart');

  // ---------- 4. 结算（自取）----------
  section('4. 结算页 → 堂食（默认）');
  cartPage = await mp.currentPage();
  const footerBtn = await cartPage.$('.footer-btn');
  truthy(footerBtn, '找到去结算按钮');
  await footerBtn.tap();
  await sleep(2200);
  page = await mp.currentPage();
  eq(page.path, 'pages/checkout/index', '进入结算页');

  d = await page.data();
  eq(d.fulfillmentType, 'dinein', '默认堂食');
  eq(Number(d.deliveryFee), 4, '配送费 4（来自后端 store）');
  eq(Number(d.minOrder), 15, '起送金额 15（来自后端 store）');
  const expectPay = Number((Number(d.goodsTotal) - Number(d.discountEstimate)).toFixed(2));
  eq(Number(d.payable), expectPay, '堂食应付 = 商品金额 - 会员优惠（无配送费）');
  await shot('checkout-dinein');

  // 桌号：模拟扫码带入后仍可手改
  const tableInput = await page.$('.table-input');
  truthy(tableInput, '存在桌号输入框');
  try { await tableInput.input('A12'); } catch (e) { await page.setData({ tableNo: 'A12' }); }
  await sleep(600);
  d = await page.data();
  eq(String(d.tableNo), 'A12', '桌号已填写');

  // 取餐方式应该是 堂食 + 外卖 两项
  const typeBtns = await page.$$('.type-btn');
  eq(typeBtns.length, 2, '取餐方式 2 项（堂食 / 外卖，自取默认隐藏）');

  const input = await page.$('.phone-input');
  if (input) {
    try { await input.input('13900001111'); } catch (e) { await page.setData({ phone: '13900001111' }); }
  } else {
    await page.setData({ phone: '13900001111' });
  }
  await sleep(600);
  d = await page.data();
  truthy(String(d.phone).length > 0, '手机号已填写', d.phone);

  // ---------- 5. 提交 → 付款页（线下收款） ----------
  section('5. 提交订单并进入付款页（线下收款）');
  const submit = await page.$('.submit-btn');
  truthy(submit, '找到提交按钮');
  await submit.tap();

  let payPage = null;
  for (let i = 0; i < 20; i++) {
    await sleep(700);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('pages/pay') >= 0) { payPage = p; break; }
  }
  truthy(payPage, '提交后进入付款页');
  if (!payPage) { await shot('submit-stuck'); report(); return; }

  await sleep(1200);
  let pd = await payPage.data();
  eq(Number(pd.amount), expectPay, '付款页金额与结算页一致');
  truthy(pd.order && pd.order.orderNo, '付款页显示订单号', pd.order && pd.order.orderNo);
  await shot('pay-page');

  const claimBtn = await payPage.$('.btn-primary');
  truthy(claimBtn, '存在「我已经付款了」按钮');
  const laterBtn = await payPage.$('.btn-ghost');
  truthy(laterBtn, '存在「稍后再说」按钮');
  await laterBtn.tap();

  let detailPage = null;
  for (let i = 0; i < 15; i++) {
    await sleep(600);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('order-detail') >= 0) { detailPage = p; break; }
  }
  truthy(detailPage, '进入订单详情');
  if (!detailPage) { await shot('submit-stuck'); report(); return; }

  await sleep(1500);
  let od = await detailPage.data();
  let order = od.order || {};
  eq(order.fulfillmentType, 'dinein', '履约类型 = dinein');
  eq(order.tableNo, 'A12', '桌号已写入订单');
  eq(order.fulfillmentText, '堂食', '取餐方式显示为堂食');
  eq(order.payStatus, 'unpaid', '未付款（线下收款流程）');
  eq(order.payStatusText, '待付款', '收款状态文案 = 待付款');
  eq(Number(order.totalAmount), expectPay, '订单金额与结算页一致');
  truthy(order.orderNo, '订单号存在', order.orderNo);
  eq(order.deliveryFee === undefined ? 0 : Number(order.deliveryFee), 0, '堂食无配送费');
  await shot('order-detail-unpaid');

  // ---------- 6. 订单列表 ----------
  section('6. 订单列表');
  const ordersPage = await goto('/pages/orders/index', 2200);
  const ol = await ordersPage.data();
  const list = ol.orders || ol.list || [];
  truthy(list.length >= 1, '订单列表非空', list.length);
  truthy((list[0] || {}).status === 'pending', '列表首条为待收款(pending)', (list[0] || {}).status);
  await shot('orders');

  // ---------- 7. 我的 / 会员 ----------
  section('7. 我的（会员卡）');
  const profilePage = await goto('/pages/profile/index', 3000);
  const profileData = await profilePage.data();
  const member = profileData.member || {};
  truthy(member.levelName !== undefined, '会员卡数据已加载', member.points);
  truthy(member.levelName, '等级名称存在', member.levelName);
  await shot('profile');

  // ---------- 8. 配送分支 ----------
  section('8. 配送分支（地址 + 配送费 + 快照）');
  const token = await mp.callWxMethod('getStorageSync', 'token');
  truthy(token, '小程序已登录并持有 token');

  // 用同一会话在后台建一个默认地址（地址表单 UI 另有覆盖，这里只验证配送结算）
  const addrRes = await fetch(API + '/addresses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ name: '张三', phone: '13900001111', address: '厦门市思明区沙茶面街 8 号', detail: '3 栋 502', isDefault: 1 }),
  });
  truthy(addrRes.status === 201, '通过同一用户创建收货地址', addrRes.status);

  // 再买一份
  await goto('/pages/home/index', 2500);
  page = await mp.currentPage();
  const addBtn2 = await page.$('.add-btn');
  await addBtn2.tap();
  await sleep(1000);
  const opts2 = await page.$$('.spec-opt');
  for (const o of opts2) {
    const t = (await o.text()) || '';
    if (t.indexOf('大份') >= 0) { await o.tap(); await sleep(400); break; }
  }
  const modalBtn2 = await page.$('.modal-btn');
  await modalBtn2.tap();
  await sleep(1300);

  cartPage = await goto('/pages/cart/index', 1800);
  const footerBtn2 = await cartPage.$('.footer-btn');
  await footerBtn2.tap();
  await sleep(2400);
  page = await mp.currentPage();
  eq(page.path, 'pages/checkout/index', '再次进入结算页');

  d = await page.data();
  eq(d.fulfillmentType, 'dinein', '再次进入仍是堂食（选择被记住）');

  // 切到外卖配送
  const typeBtns2 = await page.$$('.type-btn');
  await typeBtns2[1].tap();
  await sleep(1200);
  d = await page.data();
  eq(d.fulfillmentType, 'delivery', '切换到外卖配送');
  truthy(d.addressId, '已自动选中默认地址', d.addressId);
  eq(Number(d.deliveryFee), 4, '配送费 4');
  const expectDelivery = Number((Number(d.goodsTotal) - Number(d.discountEstimate) + Number(d.deliveryFee)).toFixed(2));
  eq(Number(d.payable), expectDelivery, '应付 = 商品 - 会员优惠 + 配送费');
  await shot('checkout-delivery-with-addr');

  const input2 = await page.$('.phone-input');
  if (input2) {
    try { await input2.input('13900001111'); } catch (e) { await page.setData({ phone: '13900001111' }); }
  } else {
    await page.setData({ phone: '13900001111' });
  }
  await sleep(600);

  const submit2 = await page.$('.submit-btn');
  await submit2.tap();
  let payPage2 = null;
  for (let i = 0; i < 20; i++) {
    await sleep(700);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('pages/pay') >= 0) { payPage2 = p; break; }
  }
  truthy(payPage2, '配送单提交后进入付款页');
  if (payPage2) {
    const later2 = await payPage2.$('.btn-ghost');
    if (later2) await later2.tap();
    await sleep(1500);
  }
  let detailPage2 = null;
  for (let i = 0; i < 15; i++) {
    await sleep(600);
    const p = await mp.currentPage();
    if (p && p.path.indexOf('order-detail') >= 0) { detailPage2 = p; break; }
  }
  truthy(detailPage2, '进入订单详情');
  if (detailPage2) {
    await sleep(1500);
    od = await detailPage2.data();
    order = od.order || {};
    eq(order.fulfillmentType, 'delivery', '履约类型 = delivery');
    eq(order.payStatus, 'unpaid', '配送单待收款');
    eq(Number(order.totalAmount), expectDelivery, '配送单金额与结算页一致');
    truthy(order.addressText, '地址快照已保存', order.addressText);
    await shot('order-detail-delivery');
  }

  report();
}

function report() {
  console.log('\n' + '='.repeat(52));
  console.log(`结果: ${passed} 通过, ${failed} 失败`);
  if (failed) {
    console.log('\n失败项:');
    failures.forEach((f) => console.log('  - ' + f));
  } else {
    console.log('小程序端到端全部通过');
  }
  // 不调用 mp.close()，否则模拟器窗口会被关闭
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('\n脚本异常:', err && err.message ? err.message : err);
  process.exit(1);
});
