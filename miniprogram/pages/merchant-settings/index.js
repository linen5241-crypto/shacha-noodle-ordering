const merchant = require('../../utils/merchant');
const api = require('../../utils/api');

Page({
  data: {
    store: null,
    me: null,
    accepting: true,
    paymentQr: '',
    paymentTip: '',
    toggling: false,
    saving: false,
    loading: true,
    // 新单推送
    notify: { webhook: '', pushplus: '', configured: false, source: '' },
    notifySaving: false,
    notifyTesting: false
  },

  onLoad() {
    if (!merchant.isLoggedIn()) {
      wx.reLaunch({ url: '/pages/merchant-login/index' });
      return;
    }
    this.load();
    this.loadNotify();
  },
  onShow() {
    if (merchant.isLoggedIn()) { this.load(); this.loadNotify(); }
  },

  loadNotify() {
    return merchant.getNotify()
      .then((n) => {
        if (!n) return;
        this.setData({
          notify: {
            webhook: n.webhook || '',
            pushplus: n.pushplus || '',
            configured: Boolean(n.configured),
            source: n.source || ''
          }
        });
      })
      .catch(() => {});
  },
  onWebhook(e) { this.setData({ 'notify.webhook': e.detail.value }); },
  onPushplus(e) { this.setData({ 'notify.pushplus': e.detail.value }); },

  saveNotify() {
    if (this.data.notifySaving) return;
    this.setData({ notifySaving: true });
    merchant.setNotify(String(this.data.notify.webhook || '').trim(), String(this.data.notify.pushplus || '').trim())
      .then(() => {
        this.setData({ notifySaving: false });
        wx.showToast({ title: '已保存', icon: 'success' });
        this.loadNotify();
      })
      .catch((err) => {
        this.setData({ notifySaving: false });
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      });
  },

  testNotify() {
    if (this.data.notifyTesting) return;
    this.setData({ notifyTesting: true });
    merchant.testNotify()
      .then((r) => {
        this.setData({ notifyTesting: false });
        wx.showModal({
          title: r && r.sent ? '已发送' : '发送失败',
          content: r && r.sent ? '去看看群里/微信有没有收到这条测试消息。' : '地址可能不对，或者机器人被移出群了。',
          showCancel: false
        });
      })
      .catch((err) => {
        this.setData({ notifyTesting: false });
        wx.showToast({ title: (err && err.message) || '测试失败', icon: 'none' });
      });
  },

  load() {
    Promise.all([
      api.getStore().catch(() => null),
      merchant.me().catch(() => null)
    ]).then(([store, me]) => {
      const s = store || {};
      this.setData({
        store: s,
        me,
        accepting: s.acceptingOrders !== false,
        paymentQr: s.paymentQr || '',
        paymentTip: s.paymentTip || '',
        loading: false
      });
    });
  },

  onToggleAccepting(e) {
    const next = Boolean(e.detail.value);
    if (this.data.toggling) return;
    this.setData({ toggling: true });
    merchant.setAccepting(next)
      .then(() => {
        this.setData({ accepting: next, toggling: false });
        wx.showToast({ title: next ? '已恢复接单' : '已暂停接单', icon: 'none' });
      })
      .catch((err) => {
        this.setData({ accepting: !next, toggling: false });
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      });
  },

  onQr(e) { this.setData({ paymentQr: e.detail.value }); },
  onTip(e) { this.setData({ paymentTip: e.detail.value }); },

  savePayment() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    merchant.setPayment(String(this.data.paymentQr || '').trim(), String(this.data.paymentTip || '').trim())
      .then(() => {
        this.setData({ saving: false });
        wx.showToast({ title: '已保存', icon: 'success' });
        this.load();
      })
      .catch((err) => {
        this.setData({ saving: false });
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      });
  },

  previewQr() {
    if (!this.data.paymentQr) return;
    wx.previewImage({ urls: [this.data.paymentQr] });
  },

  logout() {
    wx.showModal({
      title: '退出商家模式',
      content: '退出后这台手机会回到顾客点单界面，需要重新用手机号+验证码登录才能接单。',
      success: (r) => { if (r.confirm) merchant.logout(); }
    });
  },

  copyMerchantPhone() {
    const phone = (this.data.me && this.data.me.phone) || '';
    if (!phone) return;
    wx.setClipboardData({ data: String(phone) });
  }
});
