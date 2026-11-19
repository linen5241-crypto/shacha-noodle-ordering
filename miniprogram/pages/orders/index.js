const api = require('../../utils/api');
const fulfillment = require('../../utils/fulfillment');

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

const STATUS_TABS = [
  { key: '', label: '全部' },
  { key: 'pending', label: '待支付' },
  { key: 'paid', label: '待接单' },
  { key: 'preparing', label: '制作中' },
  { key: 'ready', label: '待取餐' },
  { key: 'completed', label: '已完成' }
];

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p2 = (n) => (n < 10 ? '0' + n : '' + n);
  return p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}

Page({
  data: { tabs: STATUS_TABS, activeTab: '', orders: [], showCancel: false, pendingId: null, loadError: '', loadErrorDetail: '' },
  onLoad() { this.loadOrders(); },
  onShow() { this.loadOrders(); },
  onTabTap(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key });
    this.loadOrders();
  },
  loadOrders() {
    api.getOrders(this.data.activeTab).then((list) => {
      const arr = (list || []).map((o) => Object.assign({}, o, {
        // 顾客点过「我已付款」但店家还没确认：显示「待店家确认」，别让人以为钱没付
        statusLabel: (o.payStatus === 'claiming' && o.status === 'pending')
          ? '待店家确认'
          : (STATUS_MAP[o.status] || o.status),
        claiming: o.payStatus === 'claiming',
        createdAtText: fmtTime(o.createdAt),
        fulfillmentText: fulfillment.labelOf(o.fulfillmentType)
      }));
      this.setData({ orders: arr, loadError: '', loadErrorDetail: '' });
    }).catch((err) => {
      this.setData({
        orders: [],
        loadError: '订单加载失败，请检查网络后重试',
        loadErrorDetail: (err && (err.errMsg || err.message)) || ''
      });
    });
  },
  onOrderTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/order-detail/index?id=' + id });
  },
  onCancelTap(e) {
    this.setData({ showCancel: true, pendingId: e.currentTarget.dataset.id });
  },
  onCancelClose() { this.setData({ showCancel: false, pendingId: null }); },
  onCancelConfirm() {
    const id = this.data.pendingId;
    if (!id) return;
    api.cancelOrder(id).then(() => {
      this.setData({ showCancel: false, pendingId: null });
      wx.showToast({ title: '已取消' });
      this.loadOrders();
    }).catch(() => { this.setData({ showCancel: false, pendingId: null }); });
  }
});
