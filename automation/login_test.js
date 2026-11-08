const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  const logs = [];
  try { mp.on('console', (msg) => { logs.push(msg.type + ': ' + (msg.args ? msg.args.join(' ') : '')); }); } catch(e) { console.log('console hook fail', e.message); }
  await mp.callWxMethod('removeStorageSync', 'token');
  await mp.callWxMethod('removeStorageSync', 'user');
  await mp.reLaunch('/pages/profile/index');
  await sleep(1500);
  let page = await mp.currentPage();
  console.log('before:', JSON.stringify(await page.data()).slice(0, 200));
  const btn = await page.$('.btn-primary');
  console.log('login btn:', !!btn);
  if (btn) { await btn.tap(); await sleep(3000); }
  page = await mp.currentPage();
  const d = await page.data();
  console.log('after loggedIn:', d.loggedIn, 'user:', JSON.stringify(d.user), 'member:', d.member && d.member.points);
  console.log('logs:', logs.slice(-10));
  process.exit(0);
})().catch(e => { console.error('ERR', e && (e.stack||e.message) || e); process.exit(1); });
