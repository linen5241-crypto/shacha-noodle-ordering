const api = require('../../utils/api');
const merchant = require('../../utils/merchant');

Page({
  data: {
    orderId: null,
    order: null,
    store: null,
    amount: '0.00',
    loading: true,
    claiming: false,
    hasQr: false,
    tip: ''
  },
  onLoad(q) {
    this.setData({ orderId: q.id });
    this.load();
  },
  load() {
    this.setData({ loading: true });
    Promise.all([
      api.getOrder(this.data.orderId).catch(() => null),
      api.getStore().catch(() => null)
    ]).then(([order, store]) => {
      if (!order) {
        this.setData({ loading: false });
        return;
      }
      // 已经付过款就直接进订单详情
      if (order.payStatus === 'paid') {
        wx.redirectTo({ url: '/pages/order-detail/index?id=' + this.data.orderId });
        return;
      }
      this.setData({
        order,
        store,
        loading: false,
        amount: Number(order.totalAmount || 0).toFixed(2),
        hasQr: Boolean(store && store.paymentQr),
        tip: (store && store.paymentTip) || '付款时请备注订单尾号，方便对账'
      });
    });
  },
  /** 顾客点「我已经付款」：只是告诉店家，收款仍由店家确认 */
  onClaimed() {
    if (this.data.claiming) return;
    this.setData({ claiming: true });
    api.claimPaid(this.data.orderId)
      .then(() => {
        wx.showToast({ title: '已通知店家', icon: 'success' });
        setTimeout(() => {
          wx.redirectTo({ url: '/pages/order-detail/index?id=' + this.data.orderId });
        }, 700);
      })
      .catch((e) => {
        this.setData({ claiming: false });
        wx.showToast({ title: (e && e.message) || '提交失败', icon: 'none' });
      });
  },
  goOrder() {
    wx.redirectTo({ url: '/pages/order-detail/index?id=' + this.data.orderId });
  },
  onPreview() {
    if (!this.data.hasQr) return;
    wx.previewImage({ urls: [this.data.store.paymentQr] });
  }
});
