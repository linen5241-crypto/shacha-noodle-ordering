const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  await mp.reLaunch('/pages/home/index');
  const page = await mp.currentPage();
  await sleep(1500);
  const sels = ['.dish-card', 'dish-card', '.add-btn', '.spec-modal', '.cart-bar', 'cart-bar', '.cb-btn', '.dish-list', '.home'];
  for (const s of sels) {
    try { const one = await page.$(s); const many = await page.$$(s); console.log(s, '=> one:', !!one, 'many:', many.length); }
    catch(e) { console.log(s, 'ERR', e.message); }
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });

