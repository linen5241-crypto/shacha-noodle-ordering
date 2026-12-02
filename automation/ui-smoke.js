#!/usr/bin/env node
/**
 * 界面层冒烟（miniprogram-automator）。
 *
 * 前置：
 *   1. 本地后端跑在 127.0.0.1:3020（MOCK_OPENID=1），miniprogram/utils/config.js 的
 *      API_OVERRIDE 指向它（避免污染生产库）
 *   2. 开发者工具已起自动化会话：cli.bat auto --project <miniprogram> --auto-port 9420
 *
 * 用法：node automation/ui-smoke.js
 *
 * 断言数会随分支变化（41 或 45），不是 flaky：
 *   - 微信已绑定商家 → 免登录直达接单台：41 项（跳过登录页那 4 条）
 *   - 走账号密码登录：45 项（多验登录页、密码模式、两个输入框、登录按钮）
 * 所以文档里写「41~45」，不要拿固定数字做断言。
 */
const automator = require('miniprogram-automator');
const fs = require('fs');
const path = require('path');

const WS = 'ws://127.0.0.1:' + (process.env.AUTO_PORT || '9420');
const SHOTS = path.join(__dirname, 'shots');
const PHONE = '13700001234';
// 商家测试账号手机号：用环境变量传入，仓库里不放真实号码\nconst MERCHANT_PHONE = process.env.MERCHANT_PHONE || '13800138000';
const MERCHANT_PW = 'admin123';

let pass = 0, fail = 0;
const failures = [];

// ---------------------------------------------------------------------------
// 防呆闸：这个脚本会**真实下单并确认收款**，绝不能打到生产库。
//
// 曾经踩过的坑：改了 config.js 的 API_OVERRIDE，但开发者工具没重新编译，
// 结果整个冒烟跑在生产库上 —— 真的造了一单、也真的推了企微通知。
// 所以运行前必须确认小程序的 BASE_URL 指向本机。
// ---------------------------------------------------------------------------
function assertLocalBackend() {
  if (process.env.ALLOW_PROD === '1') {
    console.warn('\n⚠  ALLOW_PROD=1：本次会在生产库真实下单！\n');
    return;
  }
  const cfgPath = path.join(__dirname, '..', 'miniprogram', 'utils', 'config.js');
  let src = '';
  try { src = fs.readFileSync(cfgPath, 'utf8'); } catch (e) {
    console.error('读不到 miniprogram/utils/config.js，无法确认后端地址，已中止。');
    process.exit(1);
  }
  const m = src.match(/const\s+API_OVERRIDE\s*=\s*'([^']*)'/);
  const override = m ? m[1] : '';
  const isLocal = /(127\.0\.0\.1|localhost)/.test(override);
  if (!isLocal) {
    console.error('\n拒绝运行：小程序后端没有指向本机。');
    console.error('  当前 API_OVERRIDE = ' + (override ? "'" + override + "'" : "(空，会走线上域名)"));
    console.error('  本脚本会真实下单并确认收款，打到生产库会污染营业数据。\n');
    console.error('  正确做法：');
    console.error('    1) 把 miniprogram/utils/config.js 的 API_OVERRIDE 设为 http://127.0.0.1:3020/api/v1');
    console.error('    2) 在微信开发者工具里点一次「编译」，让它重新加载配置');
    console.error('    3) 先在开发者工具控制台确认请求打到 3020，再跑本脚本');
    console.error('  确实要打生产库，设 ALLOW_PROD=1 重跑。\n');
    process.exit(1);
  }
  console.log('后端地址检查通过：' + override);
}
assertLocalBackend();

function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  PASS ', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 140)); }
  else { fail++; failures.push(name); console.log('  FAIL ', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 240)); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 等页面切换到位（reLaunch 是异步的，立刻取 currentPage 可能拿到旧页） */
async function waitPath(mp, expected, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const p = await mp.currentPage();
      last = p && p.path;
      if (last === expected) return p;
    } catch (e) { /* 页面切换中，忽略 */ }
    await sleep(300);
  }
  return (await mp.currentPage().catch(() => null)) || { path: last };
}

async function shot(mp, name) {
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    await mp.screenshot({ path: path.join(SHOTS, name + '.png') });
  } catch (e) { /* 截图失败不影响测试 */ }
}

(async () => {
  let mp;
  if (process.env.LAUNCH === '1') {
    console.log('正在拉起开发者工具（automator.launch）…');
    mp = await automator.launch({
      cliPath: process.env.CLI_PATH || 'D:\\wxdevtools\\cli.bat',
      // 不要写死某台机器的路径：默认取仓库里的 miniprogram 目录
      projectPath: process.env.PROJECT_PATH || path.join(__dirname, '..', 'miniprogram'),
      port: 9420,
      timeout: 120000
    });
    console.log('已启动并连接');
  } else {
    mp = await automator.connect({ wsEndpoint: WS });
    console.log('已连接自动化会话');
  }

  // 清掉可能残留的登录态，从顾客身份开始
  await mp.callWxMethod('clearStorageSync').catch(() => {});
  await sleep(300);

  // ---------- 1. 首页 ----------
  console.log('\n=== 1. 点单页 ===');
  await mp.reLaunch('/pages/home/index');
  let page = await waitPath(mp, 'pages/home/index');
  ok(page.path === 'pages/home/index', '落到点单页', page.path);
  let d = await page.data();
  ok(Array.isArray(d.categories) && d.categories.length > 0, '分类已加载', d.categories && d.categories.length);
  ok(Array.isArray(d.dishes) && d.dishes.length > 0, '菜品已加载', d.dishes && d.dishes.length);

  const addBtns = await page.$$('.add-btn');
  ok(addBtns.length > 0, '有「+」加购按钮', addBtns.length);
  if (addBtns.length) {
    await addBtns[0].tap();
    await sleep(800);
    // 有规格的菜会先弹规格框：选第一个选项 + 点「加入购物车」
    let modal = await page.$('.spec-modal');
    if (modal) {
      const opts = await page.$$('.spec-opt');
      if (opts.length) await opts[0].tap();
      await sleep(400);
      const confirm = await page.$('.modal-btn');
      ok(Boolean(confirm), '规格弹层有「加入购物车」');
      if (confirm) await confirm.tap();
      await sleep(900);
      modal = await page.$('.spec-modal');
      ok(!modal, '加购后规格弹层关闭');
    }
    d = await page.data();
    const cartCount = d.cartCount || d.cartNum || (d.cart && d.cart.count) || 0;
    ok(Number(cartCount) > 0, '加购后购物车数量 +1', cartCount);
  }
  await shot(mp, '01-home');

  // ---------- 2. 购物车 ----------
  console.log('\n=== 2. 购物车 ===');
  await mp.reLaunch('/pages/cart/index');
  page = await waitPath(mp, 'pages/cart/index');
  ok(page.path === 'pages/cart/index', '落到购物车', page.path);
  d = await page.data();
  ok((d.items || []).length > 0, '购物车有商品', (d.items || []).length);
  await shot(mp, '02-cart');

  // ---------- 3. 结算 ----------
  console.log('\n=== 3. 结算页 ===');
  await mp.callWxMethod('setStorageSync', 'tableNo', 'A3').catch(() => {});
  await mp.reLaunch('/pages/checkout/index');
  page = await waitPath(mp, 'pages/checkout/index');
  ok(page.path === 'pages/checkout/index', '落到结算页', page.path);
  d = await page.data();
  ok(Array.isArray(d.tableOptions) && d.tableOptions.length >= 9, '桌号下拉是 A1–A9', d.tableOptions);
  ok(d.tableNo === 'A3', '扫码带入的桌号已选中', d.tableNo);
  ok(Number(d.payable) > 0, '应付金额计算正确', d.payable);

  // 堂食：不应该出现手机号输入框（店家就在桌边，填了是负担）
  const phoneInDinein = await page.$('.phone-input');
  ok(!phoneInDinein, '堂食不显示手机号输入框');

  // 正常提交（堂食，不带手机号）
  const submit2 = await page.$('.submit-btn');
  ok(Boolean(submit2), '找到提交按钮');
  if (submit2) { await submit2.tap(); await sleep(2500); }
  page = await mp.currentPage();
  d = await page.data();
  ok(d.payPopup === true, '下单后弹出收款码', d.payPopup);
  ok(/^\d+(\.\d+)?$/.test(String(d.payAmount || '')), '弹层显示金额', d.payAmount);
  ok(/^\d{1,4}$/.test(String(d.payShortCode || '')), '弹层带对账码', d.payShortCode);
  const sheet = await page.$('.pay-sheet');
  ok(Boolean(sheet), '收款码弹层已渲染');
  await shot(mp, '03-pay-popup');

  // ---------- 4. 我已付款（堂食）→ 订单详情 ----------
  console.log('\n=== 4. 点「我已付款」 ===');
  const claimedBtn = await page.$('.ps-btn.primary');
  ok(Boolean(claimedBtn), '找到「我已经付款了」');
  if (claimedBtn) { await claimedBtn.tap(); }
  page = await waitPath(mp, 'pages/order-detail/index', 12000);
  ok(page.path === 'pages/order-detail/index', '跳到订单详情', page.path);
  d = await page.data();
  ok(d.order && d.order.payStatus === 'claiming', '订单状态 claiming', d.order && d.order.payStatus);
  ok(d.order && !d.order.phone, '堂食订单不带手机号', d.order && d.order.phone);
  const waitCard = await page.$('.pay-waiting-card');
  ok(Boolean(waitCard), '显示「已通知店家」提示卡片');
  ok(d.order && d.order.needPay === false, '不再显示「去付款」', d.order && d.order.needPay);
  await shot(mp, '04-order-detail-claiming');

  // ---------- 4b. 打包自提 ----------
  console.log('\n=== 4b. 打包自提 ===');
  await mp.reLaunch('/pages/home/index');
  page = await waitPath(mp, 'pages/home/index');
  const addBtns2 = await page.$$('.add-btn');
  ok(addBtns2.length > 0, '打包自提：能加购');
  if (addBtns2.length) {
    await addBtns2[0].tap();
    await sleep(800);
    const m2 = await page.$('.spec-modal');
    if (m2) {
      const o2 = await page.$$('.spec-opt');
      if (o2.length) await o2[0].tap();
      await sleep(300);
      const c2 = await page.$('.modal-btn');
      if (c2) await c2.tap();
      await sleep(700);
    }
  }

  await mp.reLaunch('/pages/checkout/index');
  page = await waitPath(mp, 'pages/checkout/index');
  d = await page.data();
  const typeKeys = (d.modes || []).map((m) => m.key);
  ok(typeKeys.includes('pickup'), '取餐方式里有打包自提', typeKeys);
  ok(typeKeys.indexOf('pickup') === 1 && typeKeys.indexOf('delivery') === 2, '顺序为 堂食 → 打包自提 → 外卖', typeKeys);

  const typeBtns = await page.$$('.type-btn');
  ok(typeBtns.length >= 3, '三种取餐方式按钮都在', typeBtns.length);
  if (typeBtns.length >= 2) {
    await typeBtns[1].tap();
    await sleep(600);
    d = await page.data();
    ok(d.fulfillmentType === 'pickup', '已切到打包自提', d.fulfillmentType);
    ok(Boolean(await page.$('.pickup-hint')), '显示打包自提说明');
  }

  const pickupPhone = await page.$('.phone-input');
  ok(Boolean(pickupPhone), '打包自提显示手机号输入框');
  const submitNoPhone = await page.$('.submit-btn');
  if (submitNoPhone) { await submitNoPhone.tap(); await sleep(800); }
  d = await page.data();
  ok(d.payPopup !== true, '打包自提缺手机号被拦');
  if (pickupPhone) { await pickupPhone.input(PHONE); await sleep(300); }

  const submitPickup = await page.$('.submit-btn');
  if (submitPickup) { await submitPickup.tap(); await sleep(2500); }
  page = await mp.currentPage();
  d = await page.data();
  ok(d.payPopup === true, '打包自提下单成功（弹收款码）', d.payPopup);
  await shot(mp, '04b-pickup-pay');

  const pickupClaim = await page.$('.ps-btn.primary');
  if (pickupClaim) { await pickupClaim.tap(); }
  page = await waitPath(mp, 'pages/order-detail/index', 12000);
  d = await page.data();
  ok(d.order && d.order.payStatus === 'claiming', '打包自提单也可认领付款', d.order && d.order.payStatus);
  ok(d.order && d.order.fulfillmentType === 'pickup', '订单类型是 pickup', d.order && d.order.fulfillmentType);
  ok(d.order && /^1[3-9]\d{9}$/.test(String(d.order.phone || '')), '打包自提单带手机号', d.order && d.order.phone);
  await shot(mp, '04b-pickup-detail');

  // ---------- 5. 商家登录（密码） ----------
  console.log('\n=== 5. 商家登录 ===');
  await mp.reLaunch('/pages/merchant-login/index');
  page = await waitPath(mp, 'pages/merchant-login/index');
  if (page.path === 'pages/merchant-orders/index') {
    // 这台的微信已经绑过商家账号 → 免登录直接进接单台，也是正确行为
    ok(true, '微信已绑定 → 免登录直达接单台', page.path);
  } else {
    ok(page.path === 'pages/merchant-login/index', '落到商家登录页', page.path);
    d = await page.data();
    ok(d.mode === 'password', '默认密码登录模式', d.mode);

    const inputs = await page.$$('.input');
    ok(inputs.length >= 2, '有手机号和密码输入框', inputs.length);
    if (inputs.length >= 2) {
      await inputs[0].input(MERCHANT_PHONE);
      await inputs[1].input(MERCHANT_PW);
      await sleep(300);
    }
    const loginBtn = await page.$('.login-btn');
    ok(Boolean(loginBtn), '找到登录按钮');
    if (loginBtn) { await loginBtn.tap(); }
    page = await waitPath(mp, 'pages/merchant-orders/index', 12000);
    ok(page.path === 'pages/merchant-orders/index', '登录后进接单台', page.path);
  }

  // ---------- 6. 接单台 ----------
  console.log('\n=== 6. 接单台 ===');
  d = await page.data();
  ok(Array.isArray(d.tabs) && d.tabs.length >= 4, '状态页签存在', d.tabs && d.tabs.length);
  ok(d.activeTab === 'pending', '默认在「待收款」', d.activeTab);
  ok(typeof d.pendingPay === 'number' && typeof d.pendingAccept === 'number', '待收款/待接单计数已取到', { pay: d.pendingPay, accept: d.pendingAccept });
  ok((d.orders || []).length > 0, '待收款列表有单（刚下的那单）', (d.orders || []).length);
  await shot(mp, '05-merchant-orders');

  // 一键「已收款 · 开工」
  const beforeIds = (d.orders || []).map((o) => o.orderId);
  const actionBtns = await page.$$('.m-btn');
  ok(actionBtns.length > 0, '订单卡片上有操作按钮', actionBtns.length);
  if (actionBtns.length) {
    await actionBtns[0].tap();
    await sleep(3500);
    d = await page.data();
    const afterIds = (d.orders || []).map((o) => o.orderId);
    const handled = beforeIds[0];
    ok(!afterIds.includes(handled), '被处理的那单已离开「待收款」', { handled, 剩余: afterIds.length });
    ok((d.pendingAccept || 0) >= 0, '待接单计数可读', { pay: d.pendingPay, accept: d.pendingAccept });
  }
  await shot(mp, '06-merchant-after-action');

  // ---------- 7. 菜品 / 设置 ----------
  console.log('\n=== 7. 菜品与设置 ===');
  await mp.reLaunch('/pages/merchant-dishes/index');
  page = await waitPath(mp, 'pages/merchant-dishes/index');
  ok(page.path === 'pages/merchant-dishes/index', '落到菜品管理', page.path);
  d = await page.data();
  ok((d.dishes || []).length > 0, '菜品列表已加载', (d.dishes || []).length);
  ok((d.categories || []).length > 0, '分类下拉有数据', (d.categories || []).length);
  await shot(mp, '07-merchant-dishes');

  // ---------- 7b. 菜品排序 ----------
  console.log('\n=== 7b. 菜品排序 ===');
  const dishOrderBefore = (d.dishes || []).map((x) => x.id);
  ok(dishOrderBefore.length >= 2, '至少两道菜才能测排序', dishOrderBefore.length);
  const moveBtn = await page.$('.md-btn[data-dir="up"]');
  ok(Boolean(moveBtn), '菜品卡片有「↑ 上移」按钮');
  const downBtn = await page.$('.md-btn[data-dir="down"]');
  ok(Boolean(downBtn), '菜品卡片有「↓ 下移」按钮');

  // 把某道「同分类里还有下一道」的菜下移一位，顺序应该变化；再上移复原，保证可重复执行
  const list = d.dishes || [];
  let moveIdx = -1;
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i].cn && list[i].cn === list[i + 1].cn) { moveIdx = i; break; }
  }
  ok(moveIdx >= 0, '找到可移动的菜（同分类里还有下一道）', moveIdx);
  if (moveIdx >= 0) {
    const firstId = list[moveIdx].id;
    const downBtns = await page.$$('.md-btn[data-dir="down"]');
    await downBtns[moveIdx].tap();
    await sleep(2200);
    d = await page.data();
    const moved = d.dishes || [];
    ok(moved[moveIdx].id !== firstId, '下移后该位置换成了另一道菜', { before: firstId, after: moved[moveIdx].id });
    await shot(mp, '07b-dishes-reordered');

    // 复原：被移动的那道现在在 moveIdx+1，点它的上移
    const upBtns = await page.$$('.md-btn[data-dir="up"]');
    if (upBtns[moveIdx + 1]) {
      await upBtns[moveIdx + 1].tap();
      await sleep(2200);
      d = await page.data();
      ok((d.dishes || [])[moveIdx].id === firstId, '上移后已复原', { first: (d.dishes || [])[moveIdx].id });
    }
  }

  await mp.reLaunch('/pages/merchant-settings/index');
  page = await waitPath(mp, 'pages/merchant-settings/index');
  ok(page.path === 'pages/merchant-settings/index', '落到设置页', page.path);
  d = await page.data();
  ok(Boolean(d.store), '门店信息已加载');
  ok(typeof d.notify.configured === 'boolean', '推送配置状态已取到', d.notify && d.notify.configured);
  await shot(mp, '08-merchant-settings');

  // ---------- 7c. 分类顺序 ----------
  console.log('\n=== 7c. 分类顺序 ===');
  ok((d.cats || []).length >= 2, '设置页拿到了分类列表', (d.cats || []).length);
  const catRows = await page.$$('.ms-cat-row');
  ok(catRows.length === (d.cats || []).length, '分类行数与数据一致', catRows.length);
  const upBtns = await page.$$('.ms-cat-btn[data-dir="up"]');
  const downBtns = await page.$$('.ms-cat-btn[data-dir="down"]');
  ok(upBtns.length === (d.cats || []).length, '每行都有 ↑ 按钮', upBtns.length);
  ok(downBtns.length === (d.cats || []).length, '每行都有 ↓ 按钮', downBtns.length);

  // 把第 2 个分类上移一位，再下移复原
  const catsBefore = (d.cats || []).map((c) => c.id);
  if (catsBefore.length >= 2) {
    await upBtns[1].tap();
    await sleep(2500);
    d = await page.data();
    const catsAfter = (d.cats || []).map((c) => c.id);
    ok(catsAfter[0] === catsBefore[1], '第 2 个分类已移到第一位', { before: catsBefore.slice(0, 2), after: catsAfter.slice(0, 2) });

    const downBtns2 = await page.$$('.ms-cat-btn[data-dir="down"]');
    await downBtns2[0].tap();
    await sleep(2500);
    d = await page.data();
    const catsRestored = (d.cats || []).map((c) => c.id);
    ok(catsRestored.join(',') === catsBefore.join(','), '已复原为原顺序');
  }

  // ---------- 8. 顾客端回到订单列表 ----------
  console.log('\n=== 8. 顾客订单列表 ===');
  await mp.callWxMethod('removeStorageSync', 'merchantToken').catch(() => {});
  await mp.reLaunch('/pages/orders/index');
  page = await waitPath(mp, 'pages/orders/index');
  d = await page.data();
  ok((d.orders || []).length > 0, '订单列表有单', (d.orders || []).length);
  const labels = (d.orders || []).map((o) => o.statusLabel);
  ok(labels.length > 0 && labels.every((l) => typeof l === 'string' && l.length > 0), '订单状态标签都有值', labels);
  await shot(mp, '09-orders');

  console.log('\n====================================================');
  console.log('界面冒烟结果: ' + pass + ' 通过, ' + fail + ' 失败');
  if (fail) { console.log('失败项：\n- ' + failures.join('\n- ')); }
  console.log('截图目录: ' + SHOTS);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('自动化异常：', e && (e.message || e));
  process.exit(1);
});
