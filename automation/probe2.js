const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  await mp.reLaunch('/pages/home/index');
  const page = await mp.currentPage();
  await sleep(1500);
  // test callMethod
  const d = await page.data();
  const dish = (d.dishes || [])[0];
  console.log('dish:', dish && dish.name);
  try {
    await page.callMethod('onAddDish', { detail: { dish } });
    await sleep(600);
    const nd = await page.data();
    console.log('callMethod onAddDish -> showModal:', nd.showModal, 'currentDish:', nd.currentDish && nd.currentDish.name);
  } catch(e) { console.log('callMethod ERR', e.message); }
  // probe more selectors
  for (const s of ['scroll-view','.dish-info','.dish-name','.add-btn','.modal-btn','.spec-opt']) {
    const one = await page.$(s); const many = await page.$$(s);
    console.log(s, '=>', !!one, many.length);
  }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });

