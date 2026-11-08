const automator = require('miniprogram-automator');
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  console.log('connected');
  const p = await mp.currentPage();
  console.log('current:', p.path);
  console.log('data keys:', Object.keys(await p.data()));
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
