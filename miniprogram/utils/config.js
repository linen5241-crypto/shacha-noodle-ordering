// 后端地址配置
//
// 已打通公网：https://api.lin11.top（Cloudflare Tunnel → 本机 localhost:3000）
// 开发 / 真机 / 体验版 / 正式版 全部走同一个公网地址，
// 这样手机用 4G/5G、或不在同一 Wi-Fi 也能正常使用。

const PROD_URL = 'https://api.lin11.top/api/v1';

// 调试用：想临时直连本机后端时，把下面改成 'http://192.168.x.x:3000/api/v1'
const API_OVERRIDE = '';

// 是否所有环境都用公网域名（推荐 true）
const USE_PUBLIC_FOR_ALL = true;

// 本机/局域网后端（仅当 USE_PUBLIC_FOR_ALL = false 时生效）
const LAN_IP = '192.168.31.157';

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
  if (USE_PUBLIC_FOR_ALL) return PROD_URL;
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
