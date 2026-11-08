const automator = require('miniprogram-automator');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
  try {
    const r = await mp.callWxMethod('login');
    console.log('wx.login result:', JSON.stringify(r));
  } catch (e) { console.log('wx.login ERR:', e.message); }
  try {
    const acc = await mp.callWxMethod('getAccountInfoSync');
    console.log('account:', JSON.stringify(acc));
  } catch (e) { console.log('account ERR:', e.message); }
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
