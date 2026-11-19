const config = require('./config');

function getToken() {
  return wx.getStorageSync('token') || '';
}

function request(method, path, data, needAuth = true) {
  return new Promise((resolve, reject) => {
    const header = { 'Content-Type': 'application/json' };
    if (needAuth) {
      const t = getToken();
      if (t) header['Authorization'] = 'Bearer ' + t;
    }
    wx.request({
      url: config.BASE_URL + path,
      method,
      data,
      header,
      success(res) {
        const body = res.data || {};
        if (body.code === 0) {
          resolve(body.data);
        } else {
          wx.showToast({ title: body.message || '请求失败', icon: 'none' });
          reject(body);
        }
      },
      fail(err) {
        // 把真实错误暴露出来，否则「网络错误」无法定位
        // 常见：request:fail url not in domain list（域名未配置）、超时、DNS 失败
        const raw = (err && (err.errMsg || err.message)) || '网络错误';
        console.error('[api] 请求失败', method, path, raw, err);
        wx.showToast({ title: String(raw).slice(0, 60), icon: 'none', duration: 4000 });
        reject(err);
      }
    });
  });
}

const api = {
  // auth
  wxLogin: (code) => request('POST', '/auth/wx-login', { code }, false),
  bindPhone: (code) => request('POST', '/auth/bind-phone', { code }),
  // 记住顾客手填的手机号（下次点餐自动带出）
  savePhone: (phone) => request('POST', '/auth/phone', { phone }),
  getMe: () => request('GET', '/auth/me'),
  // store
  getStore: () => request('GET', '/store', null, false),
  // categories & dishes
  getCategories: () => request('GET', '/categories', null, false),
  getDishes: (categoryId) => request('GET', '/dishes', categoryId ? { categoryId } : {}, false),
  // addresses
  getAddresses: () => request('GET', '/addresses'),
  addAddress: (data) => request('POST', '/addresses', data),
  updateAddress: (id, data) => request('PUT', '/addresses/' + id, data),
  deleteAddress: (id) => request('DELETE', '/addresses/' + id),
  // orders
  createOrder: (data) => request('POST', '/orders', data),
  getOrders: (status) => request('GET', '/orders', status ? { status } : {}),
  getOrder: (id) => request('GET', '/orders/' + id),
  cancelOrder: (id) => request('POST', '/orders/' + id + '/cancel'),
  payOrder: (id) => request('POST', '/orders/' + id + '/pay'),
  claimPaid: (id) => request('POST', '/orders/' + id + '/claim-paid'),
  getMemberSummary: () => request('GET', '/member/summary'),
  getPoints: () => request('GET', '/member/points')
};

module.exports = api;
