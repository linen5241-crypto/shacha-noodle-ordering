const auth = require('../../utils/auth');
const api = require('../../utils/api');
const merchant = require('../../utils/merchant');

Page({
  goPrivacy() { wx.navigateTo({ url: '/pages/privacy/index' }); },
  data: { user: null, loggedIn: false, member: null, isMerchant: false, merchantName: '' },
  onShow() {
    const u = auth.getUser();
    const t = auth.getToken();
    this.setData({ user: u, loggedIn: !!t });
    if (t) {
      api.getMe().then((u2) => { auth.setUser(u2); this.setData({ user: u2 }); }).catch(() => {});
      this.loadMember();
    }
    this.checkMerchant();
  },
  /**
   * 判断当前账号是否商家：
   * - 已登录商家（本地有 merchantToken）→ 直接显示放大入口
   * - 否则用微信 openid / 顾客手机号向后端确认，只有命中商家名单才显示
   */
  checkMerchant() {
    if (merchant.isLoggedIn()) {
      const info = merchant.getInfo() || {};
      this.setData({ isMerchant: true, merchantName: info.name || info.username || '' });
      return;
    }
    merchant.wxCode()
      .then((code) => merchant.status(code))
      .then((r) => {
        this.setData({
          isMerchant: Boolean(r && r.isMerchant),
          merchantName: (r && r.name) || ''
        });
      })
      .catch(() => this.setData({ isMerchant: false }));
  },
  loadMember() {
    api.getMemberSummary().then((m) => {
      if (!m) return;
      m.discountText = m.discount < 1 ? (m.discount * 10).toFixed(1) : '';
      // 升级进度：当前积分 / 下一等级门槛（= 当前积分 + 还差积分）
      if (m.nextLevel && m.nextLevel.need > 0) {
        const target = m.points + m.nextLevel.need;
        m.progressPct = target > 0 ? Math.min(100, Math.round((m.points / target) * 100)) : 0;
      } else {
        m.progressPct = 100;
      }
      this.setData({ member: m });
    }).catch(() => {});
  },
  onLogin() {
    this.setData({ loginAt: Date.now(), loginError: '' });
    auth.login().then((data) => {
      this.setData({ user: data.user, loggedIn: true });
      wx.showToast({ title: '登录成功' });
      this.loadMember();
    }).catch((e) => {
      const msg = (e && (e.errMsg || e.message)) || '未知错误';
      this.setData({ loginError: msg });
      wx.showToast({ title: '登录失败：' + msg, icon: 'none' });
    });
  },
  onLogout() {
    auth.clearToken();
    this.setData({ user: null, loggedIn: false, member: null });
  },
  goAddr() { wx.navigateTo({ url: '/pages/address-list/index' }); },
  goPoints() { wx.navigateTo({ url: '/pages/points/index' }); },
  onGoOrders() { wx.switchTab({ url: '/pages/orders/index' }); },
  goMerchant() {
    const url = merchant.isLoggedIn() ? '/pages/merchant-orders/index' : '/pages/merchant-login/index';
    wx.navigateTo({ url });
  }
});
