const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  await mp.callWxMethod('removeStorageSync', 'token');
  await mp.callWxMethod('removeStorageSync', 'user');
  await mp.reLaunch('/pages/profile/index');
  await sleep(1500);
  let page = await mp.currentPage();
  const btn = await page.$('.btn-primary');
  console.log('btn found:', !!btn);
  await btn.tap();
  await sleep(2500);
  page = await mp.currentPage();
  const d = await page.data();
  console.log('loggedIn:', d.loggedIn, 'loginAt:', d.loginAt, 'loginError:', d.loginError, 'user:', JSON.stringify(d.user));
  process.exit(0);
})().catch(e => { console.error('ERR', e && (e.stack||e.message) || e); process.exit(1); });
