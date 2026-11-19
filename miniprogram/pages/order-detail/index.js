const api = require('../../utils/api');
const fulfillment = require('../../utils/fulfillment');

const PAY_STATUS_MAP = {
  unpaid: '待付款',
  claiming: '待店家确认收款',
  paid: '已收款',
  refund_pending: '退款处理中'
};

const STATUS_MAP = {
  pending: '待支付',
  paid: '待接单',
  accepted: '已接单',
  preparing: '制作中',
  ready: '待取餐',
  delivering: '配送中',
  completed: '已完成',
  cancelled: '已取消'
};

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p2 = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}

Page({
  data: { order: null, subtotal: '0.00', showCancel: false },
  onLoad(q) {
    this.orderId = q.id;
    this.load();
  },
  load() {
    api.getOrder(this.orderId).then((o) => {
      o.statusLabel = STATUS_MAP[o.status] || o.status;
      o.createdAtText = fmtTime(o.createdAt);
      o.fulfillmentText = fulfillment.labelOf(o.fulfillmentType);
      o.payStatusText = PAY_STATUS_MAP[o.payStatus] || '';
      // 只有「一分钱都还没付」才给「去付款」；
      // claiming（顾客点了我已付款）是等店家确认，再显示「去付款」会把人推回付款页。
      o.needPay = o.payStatus === 'unpaid';
      o.deliveryFeeText = Number(o.deliveryFee || 0).toFixed(2);
      o.totalAmountText = Number(o.totalAmount || 0).toFixed(2);
      o.discountText = Number(o.discountAmount || 0).toFixed(2);
      (o.items || []).forEach((i) => { i.priceText = Number(i.price || 0).toFixed(2); });
      const subtotal = (o.items || []).reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
      this.setData({ order: o, subtotal: subtotal.toFixed(2) });
    }).catch(() => {});
  },
  onPay() {
    wx.showLoading({ title: '支付中' });
    api.payOrder(this.orderId).then((pay) => {
      wx.hideLoading();
      if (pay && pay.payParams) {
        wx.requestPayment(Object.assign({}, pay.payParams, {
          success: () => { wx.showToast({ title: '支付成功' }); this.load(); },
          fail: () => { wx.showToast({ title: '支付未完成', icon: 'none' }); }
        }));
      } else {
        wx.showToast({ title: '支付成功' });
        this.load();
      }
    }).catch(() => { wx.hideLoading(); });
  },
  goPay() {
    wx.navigateTo({ url: '/pages/pay/index?id=' + this.orderId });
  },
  onCancelTap() { this.setData({ showCancel: true }); },
  onCancelClose() { this.setData({ showCancel: false }); },
  onCancelConfirm() {
    api.cancelOrder(this.orderId).then(() => {
      this.setData({ showCancel: false });
      wx.showToast({ title: '已取消' });
      this.load();
    }).catch(() => { this.setData({ showCancel: false }); });
  }
});
