// 商家端（小程序内）：独立 token，不与顾客身份混用
const config = require('./config');

const TOKEN_KEY = 'merchantToken';
const INFO_KEY = 'merchantInfo';

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || '';
}
function setAuth(token, merchant) {
  wx.setStorageSync(TOKEN_KEY, token);
  if (merchant) wx.setStorageSync(INFO_KEY, merchant);
}
function getInfo() {
  return wx.getStorageSync(INFO_KEY) || null;
}
function clear() {
  wx.removeStorageSync(TOKEN_KEY);
  wx.removeStorageSync(INFO_KEY);
}
function isLoggedIn() {
  return !!getToken();
}

function request(method, path, data) {
  return new Promise((resolve, reject) => {
    const header = { 'Content-Type': 'application/json' };
    const t = getToken();
    if (t) header['Authorization'] = 'Bearer ' + t;
    wx.request({
      url: config.BASE_URL + path,
      method,
      data,
      header,
      success(res) {
        const body = res.data || {};
        if (body.code === 0) return resolve(body.data);
        const err = { status: res.statusCode, code: body.code, message: body.message || '请求失败' };
        reject(err);
      },
      fail(err) {
        reject({ status: 0, code: -1, message: '网络错误', raw: err });
      }
    });
  });
}

/** 用 wx.login 的 code 做免登录；失败时 reject（未绑定） */
function wxCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(r) { r && r.code ? resolve(r.code) : reject({ message: 'wx.login 未返回 code' }); },
      fail: reject
    });
  });
}

const merchant = {
  getToken,
  setAuth,
  getInfo,
  clear,
  isLoggedIn,
  sendCode: (phone) => request('POST', '/merchant/send-code', { phone }),
  login: (phone, code, code2) => request('POST', '/merchant/login', { phone, code, wxCode: code2 }),
  /** 密码登录：不需要短信，密码就是网页后台的密码 */
  loginWithPassword: (phone, password) => request('POST', '/merchant/login-password', { phone, password }),
  /** 商家自己设/改密码 */
  changePassword: (oldPassword, newPassword) => request('POST', '/merchant/change-password', { oldPassword, newPassword }),
  autoLogin: (code) => request('POST', '/merchant/auto-login', { wxCode: code }),
  me: () => request('GET', '/merchant/me'),
  unbind: () => request('POST', '/merchant/unbind'),
  /** 判断当前账号是否商家（用于「我的」页是否显示放大的入口） */
  status: (code) => request('POST', '/merchant/status', { wxCode: code }),
  // 门店状态
  setAccepting: (accepting) => request('PUT', '/admin/store/accepting', { accepting: !!accepting }),
  wxCode,
  // 商家订单（复用管理端接口，需要 role=admin 的 token）
  listOrders: (status) => request('GET', '/admin/orders', status ? { status, pageSize: 100 } : { pageSize: 100 }),
  orderDetail: (id) => request('GET', '/admin/orders/' + id),
  setStatus: (id, status) => request('PUT', '/admin/orders/' + id + '/status', { status }),
  confirmPayment: (id) => request('PUT', '/admin/orders/' + id + '/confirm-payment'),
  stats: () => request('GET', '/admin/stats'),

  // ---- 菜品管理（商家在小程序里自己上架） ----
  listDishes: () => request('GET', '/admin/dishes'),
  listCategories: () => request('GET', '/admin/categories'),
  createDish: (data) => request('POST', '/admin/dishes', data),
  updateDish: (id, data) => request('PUT', '/admin/dishes/' + id, data),
  setDishStatus: (id, status) => request('PATCH', '/admin/dishes/' + id + '/status', { status }),
  saveStoreSettings: (data) => request('PUT', '/admin/store/settings', data),
  setBanners: (banners) => request('PUT', '/admin/store/banners', { banners }),
  moveDish: (id, direction) => request('POST', '/admin/dishes/' + id + '/move', { direction }),
  deleteDish: (id) => request('DELETE', '/admin/dishes/' + id),
  createCategory: (name) => request('POST', '/admin/categories', { name }),
  moveCategory: (id, direction) => request('POST', '/admin/categories/' + id + '/move', { direction }),
  moveCategoryToEnd: (id) => request('POST', '/admin/categories/' + id + '/move-end'),

  // ---- 门店设置 ----
  setPayment: (paymentQr, paymentTip) => request('PUT', '/admin/store/payment', { paymentQr, paymentTip }),
  // ---- 新单推送 ----
  getNotify: () => request('GET', '/admin/store/notify'),
  setNotify: (webhook, pushplus) => request('PUT', '/admin/store/notify', { webhook, pushplus }),
  testNotify: () => request('POST', '/admin/notify-test'),

  /**
   * 上传图片（菜品照片）。
   * 用 wx.uploadFile 走 multipart，注意要在微信公众平台把
   * https://api.lin11.top 同时加到 **uploadFile 合法域名**。
   */
  uploadImage(filePath) {
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: config.BASE_URL + '/admin/upload',
        filePath,
        name: 'file',
        header: { Authorization: 'Bearer ' + getToken() },
        success(res) {
          let body = {};
          try { body = JSON.parse(res.data || '{}'); } catch (e) { /* 非 JSON */ }
          if (body.code === 0) return resolve(body.data);
          reject({ status: res.statusCode, message: body.message || '上传失败' });
        },
        fail(err) {
          const raw = (err && (err.errMsg || err.message)) || '上传失败';
          reject({ status: 0, message: raw.slice(0, 60) });
        }
      });
    });
  },

  /** 退出商家登录：回到顾客模式 */
  logout() {
    clear();
    try { wx.removeStorageSync('merchantPreferred'); } catch (e) { /* ignore */ }
    wx.reLaunch({ url: '/pages/home/index' });
  }
};

module.exports = merchant;
