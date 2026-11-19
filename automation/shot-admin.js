/**
 * 用 CDP 驱动 Edge 截图，验证商家后台在手机宽度下的布局。
 * 无第三方依赖：Node 22+ 自带 WebSocket。
 *
 * 用法: node shot-admin.js <token> <urlPath> <outFile> [width] [height]
 */
const fs = require('fs');
const http = require('http');

const TOKEN = process.argv[2] || '';
const URL_PATH = process.argv[3] || '/orders';
const OUT = process.argv[4] || 'admin-mobile.png';
const W = Number(process.argv[5] || 390);
const H = Number(process.argv[6] || 844);
const PORT = 9333;
// 后台地址：默认连 Vite 开发服务器；用后端托管的生产构建时设
//   ADMIN_BASE=http://localhost:3000
const BASE = (process.env.ADMIN_BASE || 'http://localhost:5173').replace(/\/+$/, '');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function main() {
  // 等 CDP 就绪
  let targets = null;
  for (let i = 0; i < 60; i++) {
    try { targets = await getJson('/json'); if (targets && targets.length) break; } catch (e) { /* retry */ }
    await sleep(500);
  }
  if (!targets || !targets.length) throw new Error('CDP not ready');
  const page = targets.find((t) => t.type === 'page') || targets[0];

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
  });

  await new Promise((r, j) => {
    ws.addEventListener('open', r);
    ws.addEventListener('error', j);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W, height: H, deviceScaleFactor: 2, mobile: true
  });

  // 先到同源页面，写入 token
  await send('Page.navigate', { url: BASE + '/login' });
  await sleep(1800);
  if (TOKEN) {
    await send('Runtime.evaluate', {
      expression: `localStorage.setItem('admin_token', ${JSON.stringify(TOKEN)}); 'ok'`
    });
  }

  await send('Page.navigate', { url: BASE + URL_PATH });
  await sleep(3200);

  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('saved:', OUT, fs.statSync(OUT).size, 'bytes');
  ws.close();
  process.exit(0);
}

main().catch((e) => { console.error('ERR', e.message); process.exit(1); });
