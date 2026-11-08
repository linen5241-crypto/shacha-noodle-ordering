const api = require('./api');

function getToken() {
  return wx.getStorageSync('token') || '';
}

function setToken(token) {
  wx.setStorageSync('token', token);
}

function clearToken() {
  wx.removeStorageSync('token');
  wx.removeStorageSync('user');
}

function getUser() {
  return wx.getStorageSync('user') || null;
}

function setUser(user) {
  wx.setStorageSync('user', user);
}

function login() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) {
          api.wxLogin(res.code).then(data => {
            setToken(data.token);
            setUser(data.user);
            resolve(data);
          }).catch(reject);
        } else {
          reject({ errMsg: (res && res.errMsg) || 'wx.login 未返回 code' });
        }
      },
      fail: (err) => reject({ errMsg: (err && err.errMsg) || 'wx.login 调用失败' })
    });
  });
}

function bindPhone() {
  return new Promise((resolve, reject) => {
    wx.login({
      success() {
        // get phone number via button open-type; here fallback mock
        wx.showToast({ title: '请使用按钮授权', icon: 'none' });
        resolve(null);
      },
      fail: reject
    });
  });
}

function ensureLogin() {
  if (getToken()) return Promise.resolve(getUser());
  return login();
}

module.exports = { getToken, setToken, clearToken, getUser, setUser, login, bindPhone, ensureLogin };
