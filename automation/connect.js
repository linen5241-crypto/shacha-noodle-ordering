const automator = require('miniprogram-automator');

(async () => {
  const miniProgram = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  console.log('connected');
  await miniProgram.reLaunch('/pages/home/index');
  const page = await miniProgram.currentPage();
  await page.waitFor(1500);
  console.log('path:', page.path);
  const data = await page.data();
  console.log('categories:', (data.categories || []).map(c => c.name));
  console.log('dishes count:', (data.dishes || []).length, (data.dishes||[]).map(d=>d.name).slice(0,5));
  await miniProgram.screenshot({ path: 'home.png' });
  console.log('screenshot saved');
  await miniProgram.close();
})().catch(e => { console.error('ERR', e && e.message || e); process.exit(1); });

