const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  await mp.reLaunch('/pages/profile/index');
  await sleep(1500);
  let page = await mp.currentPage();
  console.log('path:', page.path, 'loggedIn:', (await page.data()).loggedIn);
  const items = await page.$$('.menu-item');
  console.log('menu items:', items.length);
  if (items.length) {
    const t = await items[0].text();
    console.log('tap item:', t);
    await items[0].tap();
    await sleep(1500);
    console.log('after menu tap path:', (await mp.currentPage()).path);
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e && (e.stack||e.message) || e); process.exit(1); });
