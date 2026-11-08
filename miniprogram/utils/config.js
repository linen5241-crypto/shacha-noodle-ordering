// 后端地址配置
//
// 模拟器：留空 LAN_IP，直接用 localhost。
// 真机预览：LAN_IP 填电脑局域网 IP（ipconfig 查 IPv4，如 '192.168.31.157'），
//           手机与电脑连同一 Wi-Fi，并在开发者工具
//           「详情 → 本地设置」勾选「不校验合法域名」。
const LAN_IP = '';

module.exports = {
  BASE_URL: LAN_IP ? 'http://' + LAN_IP + ':3000/api/v1' : 'http://localhost:3000/api/v1',
  MOCK: false,

  // 取餐方式开关。
  // 堂食（dinein）默认选中且始终开启；外卖（delivery）始终开启。
  // 外带自取（pickup）：后台已支持，小程序端默认不展示；
  // 想开放时把下面改成 true 即可，其余代码无需改动。
  ENABLE_PICKUP: false
};
