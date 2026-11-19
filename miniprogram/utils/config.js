// 后端地址配置
//
// 线上：https://api.lin11.top（阿里云 ECS + Let's Encrypt，Nginx 反代到 127.0.0.1:3000）
// 开发 / 真机 / 体验版 / 正式版 全部走同一个公网地址，
// 这样手机用 4G/5G、或不在同一 Wi-Fi 也能正常使用。

const PROD_URL = 'https://api.lin11.top/api/v1';

// 调试用：想临时直连本机/局域网后端时，把下面改成 'http://192.168.x.x:3000/api/v1'
const API_OVERRIDE = '';

// 是否所有环境都用公网域名（推荐 true；改成 false 才会用下面的 LAN_IP）
const USE_PUBLIC_FOR_ALL = true;

// 本机/局域网后端（仅当 USE_PUBLIC_FOR_ALL = false 时生效）
const LAN_IP = '';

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

  // 取餐方式开关。三种：堂食（dinein）/ 打包自提（pickup）/ 外卖配送（delivery）
  // 界面顺序固定：堂食 → 打包自提 → 外卖配送
  // 想临时关掉打包自提，把下面改成 false 即可，其余代码无需改动。
  ENABLE_PICKUP: true
};
