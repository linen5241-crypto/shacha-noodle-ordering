const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  await mp.reLaunch('/pages/home/index');
  const page = await mp.currentPage();
  await sleep(1800);
  for (const s of ['.dish-card-item','.add-btn','.cart-bar','.cb-btn','.spec-modal']) {
    const one = await page.$(s); const many = await page.$$(s);
    console.log(s, '=>', !!one, many.length);
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
