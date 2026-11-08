const merchant = require('../../utils/merchant');

Page({
  data: {
    phone: '',
    code: '',
    devCode: '',
    countdown: 0,
    sending: false,
    logging: false,
    error: '',
    checking: true
  },
  onLoad() {
    // 已登录直接进接单页
    if (merchant.isLoggedIn()) {
      wx.redirectTo({ url: '/pages/merchant-orders/index' });
      return;
    }
    this.tryAutoLogin();
  },
  onUnload() {
    if (this._timer) clearInterval(this._timer);
  },
  /** 微信已绑定过商家账号则免登录 */
  tryAutoLogin() {
    merchant.wxCode()
      .then((code) => merchant.autoLogin(code))
      .then((data) => {
        merchant.setAuth(data.token, data.merchant);
        wx.redirectTo({ url: '/pages/merchant-orders/index' });
      })
      .catch(() => {
        this.setData({ checking: false });
      });
  },
  onPhone(e) { this.setData({ phone: e.detail.value }); },
  onCode(e) { this.setData({ code: e.detail.value }); },
  sendCode() {
    if (this.data.countdown > 0 || this.data.sending) return;
    const phone = String(this.data.phone || '').trim();
    if (!/^1\d{10}$/.test(phone)) {
      this.setData({ error: '请输入正确手机号' });
      return;
    }
    this.setData({ sending: true, error: '' });
    merchant.sendCode(phone)
      .then((r) => {
        this.setData({ sending: false, devCode: r && r.devCode ? r.devCode : '' });
        this.startCountdown(60);
        wx.showToast({ title: r && r.devCode ? '开发模式：验证码已显示' : '验证码已发送', icon: 'none' });
      })
      .catch((e) => {
        this.setData({ sending: false, error: (e && e.message) || '发送失败' });
      });
  },
  startCountdown(sec) {
    this.setData({ countdown: sec });
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => {
      const n = this.data.countdown - 1;
      if (n <= 0) { clearInterval(this._timer); this._timer = null; this.setData({ countdown: 0 }); }
      else this.setData({ countdown: n });
    }, 1000);
  },
  submit() {
    const phone = String(this.data.phone || '').trim();
    const code = String(this.data.code || '').trim();
    if (!/^1\d{10}$/.test(phone)) return this.setData({ error: '请输入正确手机号' });
    if (!code) return this.setData({ error: '请输入验证码' });
    this.setData({ logging: true, error: '' });
    merchant.wxCode()
      .then((wxCode) => merchant.login(phone, code, wxCode))
      .then((data) => {
        merchant.setAuth(data.token, data.merchant);
        this.setData({ logging: false });
        wx.redirectTo({ url: '/pages/merchant-orders/index' });
      })
      .catch((e) => {
        this.setData({ logging: false, error: (e && e.message) || '登录失败' });
      });
  }
});
