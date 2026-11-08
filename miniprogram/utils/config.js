// 后端地址配置
//
// 开发（开发者工具 / 真机预览）：走本机或局域网
// 正式版（release）：走已备案的线上域名
//
// 小程序会根据当前版本自动选择，不需要手动改。

const LAN_IP = '192.168.31.157'; // 真机预览时填电脑局域网 IP，如 '192.168.31.157'

// 临时公网地址（Cloudflare 隧道等）。填了就优先生效，用于「不在同一局域网」时测试。
// 留空则按版本自动选择：正式版走 PROD_URL，其余走 LAN_IP / localhost。
const API_OVERRIDE = 'https://frontier-normally-spice-fort.trycloudflare.com/api/v1';

// 线上地址：域名备案通过后填这里，正式版自动启用
const PROD_URL = 'https://api.lin11.top/api/v1';

function detectEnvVersion() {
  try {
    const info = wx.getAccountInfoSync();
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop';
  } catch (e) {
    return 'develop';
  }
}

function resolveBaseUrl() {
  if (API_OVERRIDE) return API_OVERRIDE.replace(/\/+$/, '');
  const envVersion = detectEnvVersion();
  if (envVersion === 'release') return PROD_URL;
  if (LAN_IP) return 'http://' + LAN_IP + ':3000/api/v1';
  return 'http://localhost:3000/api/v1';
}

module.exports = {
  BASE_URL: resolveBaseUrl(),
  PROD_URL: PROD_URL,
  MOCK: false,

  // 取餐方式开关。
  // 堂食（dinein）默认选中且始终开启；外卖（delivery）始终开启。
  // 外带自取（pickup）：后台已支持，小程序端默认不展示；
  // 想开放时把下面改成 true 即可，其余代码无需改动。
  ENABLE_PICKUP: false
};
