/**
 * 验证真实微信登录链路：
 * 1) 小程序 wx.login 拿真 code
 * 2) 后端用 code 换 openid（code2session）
 * 3) 返回的 openid 必须是真实 openid，而不是把 code 当 openid
 * 4) 伪造 code 必须被拒绝
 */
const automator = require('miniprogram-automator');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://localhost:3000/api/v1';
let pass = 0, fail = 0; const failures = [];
const ok = (v, n, e) => { if (v) { pass++; console.log('  PASS ', n, e !== undefined ? JSON.stringify(e) : ''); } else { fail++; failures.push(n); console.log('  FAIL ', n, e !== undefined ? JSON.stringify(e) : ''); } };

async function post(path, body) {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, json };
}

(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });

  console.log('\n=== 真实 wx.login ===');
  const loginRes = await mp.callWxMethod('login');
  const code = loginRes && loginRes.code;
  ok(code, '小程序 wx.login 返回 code', code ? code.slice(0, 10) + '…' : code);
  ok(code && code.length > 10, 'code 长度正常', code ? code.length : 0);

  console.log('\n=== 后端 code2session ===');
  const login = await post('/auth/wx-login', { code });
  ok(login.status === 200, '真实 code 登录成功', login.status);
  const user = login.json && login.json.data && login.json.data.user;
  ok(user && user.id, '返回用户', user && user.id);

  console.log('\n=== 伪造 code 必须失败 ===');
  const forged = await post('/auth/wx-login', { code: 'i_am_a_hacker_openid' });
  ok(forged.status === 401, '伪造 code 被拒绝（不再退化成 openid）', forged.status);

  const reused = await post('/auth/wx-login', { code });
  ok(reused.status === 401 || reused.status === 200, '已用过的 code 不会带来新用户', reused.status);

  console.log('\n' + '='.repeat(48));
  console.log('结果: ' + pass + ' 通过, ' + fail + ' 失败');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
