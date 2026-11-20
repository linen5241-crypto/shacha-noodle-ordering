/**
 * 测试环境助手：为 e2e 套件准备一个「配置干净」的后端。
 *
 * 为什么需要它
 * ------------
 * e2e-merchant / e2e-edge 里有几条断言依赖「未配置任何推送通道」：
 *   - 商家验证码走开发模式，devCode 直接返回
 *   - /admin/notify-test 在未配置时返回 400
 *
 * 但如果本机 `.env` 或数据库里已经配了企业微信 webhook，服务端就是「已配置」，
 * 验证码改走群机器人、notify-test 返回 200 —— 断言会莫名其妙失败。
 *
 * 而且配置有两层（库优先、.env 兜底），库为空会回落到 .env，
 * 所以**通过接口清空数据库并不能真正关掉**。唯一可靠的办法是让服务进程
 * 在启动时就没有这些环境变量。
 *
 * 做法
 * ----
 * 1. 显式指定 E2E_BASE 时，直接用（调用方自己负责环境）
 * 2. 否则 spawn 一个子进程服务，env 里把推送相关变量覆盖成空串
 *    （Node 里空串是「键存在、值为空」，dotenv 会跳过它，不会再用 .env 的值）
 * 3. 起来后再调 PUT /admin/store/notify 把库里的配置也清掉
 * 4. 退出时自动结束子进程
 *
 * 用法
 * ----
 *   const testEnv = require('./_test-env');
 *   const base = await testEnv.start();      // http://127.0.0.1:3311/api/v1
 *   ...
 *   await testEnv.stop();
 */
const { spawn } = require('child_process');
const path = require('path');

const SERVER_ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.TEST_PORT || 3311);
const BASE = 'http://127.0.0.1:' + PORT + '/api/v1';

let child = null;
let tail = [];          // 子进程最近输出，失败时打印
let ownServer = false;  // 是否由本模块拉起

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts) {
  const res = await fetch(url, opts);
  let json = null;
  try { json = await res.json(); } catch (e) { /* ignore */ }
  return { status: res.status, json };
}

async function waitReady(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await getJson(BASE + '/health');
      if (r.status === 200) return true;
    } catch (e) { /* 还没起来 */ }
    if (child && child.exitCode !== null) {
      throw new Error('测试服务启动后就退出了：\n' + tail.slice(-20).join('\n'));
    }
    await sleep(400);
  }
  throw new Error('测试服务 ' + timeoutMs + 'ms 内没起来：\n' + tail.slice(-20).join('\n'));
}

/** 清空数据库里的推送配置（否则库优先，仍算「已配置」） */
async function clearDbNotify() {
  const login = await getJson(BASE + '/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_PASSWORD || 'admin123' })
  }).catch(() => ({ status: 0 }));
  const token = login.json && login.json.data && login.json.data.token;
  if (!token) {
    console.warn('[test-env] 后台登录失败，无法清空库里的推送配置（断言可能受影响）');
    return false;
  }
  const put = await getJson(BASE + '/admin/store/notify', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ webhook: '', pushplus: '' })
  }).catch(() => ({ status: 0 }));
  if (put.status !== 200) {
    console.warn('[test-env] 清空库里的推送配置失败：HTTP ' + put.status);
    return false;
  }
  return true;
}

/**
 * 把在售菜品的库存补到至少 100。
 *
 * 为什么需要：e2e 会真的下单，下单会扣库存。同一个本地开发库反复跑测试，
 * 种子菜品的库存会被卖光，之后所有「下单」断言都会因为「库存不足」失败——
 * 看起来像代码坏了，其实是测试数据被耗尽。这里在启动时兜一下底，让套件可重复执行。
 *
 * 只调整库存低于 50 的在售菜品，不动价格/名称/分类。
 */
async function ensureDishStock() {
  const login = await getJson(BASE + '/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_PASSWORD || 'admin123' })
  }).catch(() => ({ status: 0 }));
  const token = login.json && login.json.data && login.json.data.token;
  if (!token) return false;

  const list = await getJson(BASE + '/admin/dishes', {
    headers: { Authorization: 'Bearer ' + token }
  }).catch(() => ({ status: 0 }));
  const dishes = (list.json && list.json.data) || [];
  let fixed = 0;
  for (const d of dishes) {
    if (String(d.status) !== 'on') continue;
    if (Number(d.stock) >= 50) continue;
    const r = await getJson(BASE + '/admin/dishes/' + d.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ stock: 100 })
    }).catch(() => ({ status: 0 }));
    if (r.status === 200) fixed += 1;
  }
  if (fixed) console.log('[test-env] 补库存：' + fixed + ' 个在售菜品库存已回补到 100');
  return true;
}

async function start() {
  // 1) 调用方显式指定了后端 —— 尊重它，但提醒一句
  if (process.env.E2E_BASE) {
    console.log('[test-env] 使用外部后端 ' + process.env.E2E_BASE + '（环境需自备干净配置）');
    return process.env.E2E_BASE;
  }

  // 2) 已经有服务在跑（可能是手工起的）——不抢占，直接用
  const existing = await getJson(BASE + '/health').catch(() => null);
  if (existing && existing.status === 200) {
    console.log('[test-env] 复用已在运行的 ' + BASE);
    return BASE;
  }

  // 3) 自己拉起一个
  ownServer = true;
  const env = {
    ...process.env,
    PORT: String(PORT),
    HOST: '127.0.0.1',
    NODE_ENV: 'test',
    // 关键：空串 = 键存在但值为空，dotenv 不会覆盖，推送即视为未配置
    MOCK_OPENID: '1',
    MERCHANT_WEBHOOK_URL: '',
    PUSHPLUS_TOKEN: '',
    SMS_PROVIDER: '',
    SMS_ACCESS_KEY_ID: '',
    SMS_ACCESS_KEY_SECRET: '',
    SMS_SIGN_NAME: '',
    SMS_TEMPLATE_CODE: ''
  };

  console.log('[test-env] 拉起受控测试服务 127.0.0.1:' + PORT + '（mock 身份 + 无推送配置）');
  child = spawn(process.execPath, ['src/index.js'], {
    cwd: SERVER_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  const push = (buf) => {
    String(buf).split(/\r?\n/).filter(Boolean).forEach((l) => {
      tail.push(l);
      if (tail.length > 200) tail.shift();
    });
  };
  child.stdout.on('data', push);
  child.stderr.on('data', push);

  await waitReady(30000);
  await clearDbNotify();
  await ensureDishStock();
  console.log('[test-env] 就绪：' + BASE);
  return BASE;
}

async function stop() {
  if (!ownServer || !child) return;
  try {
    child.kill();
    for (let i = 0; i < 20 && child.exitCode === null; i++) await sleep(100);
    if (child.exitCode === null) child.kill('SIGKILL');
  } catch (e) { /* ignore */ }
  child = null;
  ownServer = false;
}

module.exports = { start, stop, BASE, ensureDishStock };
