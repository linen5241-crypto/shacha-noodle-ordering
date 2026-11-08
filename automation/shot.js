/**
 * 单页截图工具（快速迭代用）
 *
 * 用法:
 *   node shot.js /pages/home/index shots/iter-home.png
 *   node shot.js /pages/cart/index
 *
 * 前置同 verify.js：后端已启动，cli.bat auto 会话在 9420。
 * 注意：不要调用 mp.close()。
 */

const automator = require('miniprogram-automator');
const fs = require('fs');
const path = require('path');

const WS = 'ws://127.0.0.1:9420';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const route = process.argv[2] || '/pages/home/index';
  const out = process.argv[3] || `shots/iter-${route.replace(/[^\w]+/g, '-')}.png`;

  const mp = await automator.connect({ wsEndpoint: WS });
  await mp.reLaunch(route);
  await sleep(2500);

  const page = await mp.currentPage();
  console.log('page:', page.path);

  fs.mkdirSync(path.dirname(out), { recursive: true });
  await mp.screenshot({ path: out });
  console.log('saved:', out);

  const data = await page.data();
  const keys = Object.keys(data).slice(0, 40);
  console.log('data keys:', keys.join(', '));
  process.exit(0);
}

main().catch((e) => { console.error('ERR', e.message); process.exit(1); });
