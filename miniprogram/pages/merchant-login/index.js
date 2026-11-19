const merchant = require('../../utils/merchant');
const config = require('../../utils/config');

Page({
  data: {
    mode: 'password',        // password | code
    phone: '',
    password: '',
    code: '',
    devCode: '',
    countdown: 0,
    sending: false,
    logging: false,
    error: '',
    checking: true,
    smsMode: false,          // 兼容旧字段
    channel: '',             // sms | webhook | dev —— 验证码走哪条通道
    adminUrl: String(config.PROD_URL || '').replace(/\/api\/v1\/?$/, '')
  },

  onLoad() {
    // 已登录直接进接单页
    if (merchant.isLoggedIn()) {
      wx.reLaunch({ url: '/pages/merchant-orders/index' });
      return;
    }
    this.tryAutoLogin();
  },
  onUnload() {
    if (this._timer) clearInterval(this._timer);
  },

  /** 微信已绑定过商家账号则免登录（不用密码也不用验证码） */
  tryAutoLogin() {
    merchant.wxCode()
      .then((code) => merchant.autoLogin(code))
      .then((data) => {
        merchant.setAuth(data.token, data.merchant);
        wx.reLaunch({ url: '/pages/merchant-orders/index' });
      })
      .catch(() => {
        this.setData({ checking: false });
      });
  },

  switchMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode === this.data.mode) return;
    this.setData({ mode, error: '' });
  },

  onPhone(e) { this.setData({ phone: e.detail.value }); },
  onPassword(e) { this.setData({ password: e.detail.value }); },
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
        const channel = (r && r.channel) || (r && r.devCode ? 'dev' : 'sms');
        const hasCode = Boolean(r && r.devCode);
        this.setData({
          sending: false,
          devCode: hasCode ? r.devCode : '',
          channel
        });
        this.startCountdown(60);
        const tips = {
          webhook: '验证码已发到企业微信群',
          sms: '验证码已发到手机',
          dev: '开发模式：验证码已显示'
        };
        wx.showToast({ title: tips[channel] || '验证码已发送', icon: 'none' });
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
    if (!/^1\d{10}$/.test(phone)) return this.setData({ error: '请输入正确手机号' });

    if (this.data.mode === 'password') {
      const password = String(this.data.password || '');
      if (!password) return this.setData({ error: '请输入密码' });
      this.setData({ logging: true, error: '' });
      merchant.loginWithPassword(phone, password)
        .then((data) => {
          merchant.setAuth(data.token, data.merchant);
          this.setData({ logging: false });
          wx.reLaunch({ url: '/pages/merchant-orders/index' });
        })
        .catch((e) => {
          this.setData({ logging: false, error: (e && e.message) || '登录失败' });
        });
      return;
    }

    const code = String(this.data.code || '').trim();
    if (!code) return this.setData({ error: '请输入验证码' });
    this.setData({ logging: true, error: '' });
    merchant.wxCode()
      .then((wxCode) => merchant.login(phone, code, wxCode))
      .then((data) => {
        merchant.setAuth(data.token, data.merchant);
        this.setData({ logging: false });
        wx.reLaunch({ url: '/pages/merchant-orders/index' });
      })
      .catch((e) => {
        this.setData({ logging: false, error: (e && e.message) || '登录失败' });
      });
  }
});
