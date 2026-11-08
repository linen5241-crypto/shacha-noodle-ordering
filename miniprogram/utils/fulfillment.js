// 取餐方式（履约类型）统一定义与开关
// 顺序即界面顺序：堂食优先，外卖在右；外带自取受 config.ENABLE_PICKUP 控制。
const config = require('./config');

const ALL = [
  { key: 'dinein', label: '堂食', icon: '/images/icons/store.png' },
  { key: 'pickup', label: '外带自取', icon: '/images/icons/cart.png' },
  { key: 'delivery', label: '外卖配送', icon: '/images/icons/box.png' }
];

function modes() {
  return ALL.filter((m) => m.key !== 'pickup' || config.ENABLE_PICKUP);
}

function labelOf(key) {
  const m = ALL.filter((x) => x.key === key)[0];
  return m ? m.label : key;
}

function isValid(key) {
  return modes().some((m) => m.key === key);
}

const DEFAULT = 'dinein';

function current() {
  let saved = '';
  try { saved = wx.getStorageSync('fulfillment'); } catch (e) { saved = ''; }
  return isValid(saved) ? saved : DEFAULT;
}

function setCurrent(key) {
  if (!isValid(key)) return;
  try { wx.setStorageSync('fulfillment', key); } catch (e) { /* 忽略 */ }
}

const STORAGE_KEY = 'fulfillment';

module.exports = { ALL, modes, labelOf, isValid, current, setCurrent, DEFAULT, STORAGE_KEY };
