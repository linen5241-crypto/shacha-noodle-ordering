const merchant = require('../../utils/merchant');
const api = require('../../utils/api');
const fulfillment = require('../../utils/fulfillment');

const STATUS_LABELS = {
  pending: '待支付',
  paid: '待接单',
  accepted: '已接单',
  preparing: '制作中',
  ready: '待取餐',
  delivering: '配送中',
  completed: '已完成',
  cancelled: '已取消'
};

const TABS = [
  { key: 'pending', label: '待收款' },
  { key: 'paid', label: '待接单' },
  { key: 'preparing', label: '制作中' },
  { key: 'ready', label: '待取餐' },
  { key: '', label: '全部' }
];

// 每个状态下可推进的动作
const ACTIONS = {
  pending: [
    { to: '__confirm_pay', label: '确认收款', primary: true },
    { to: 'cancelled', label: '取消', danger: true }
  ],
  paid: [{ to: 'accepted', label: '接单', primary: true }, { to: 'cancelled', label: '取消', danger: true }],
  accepted: [{ to: 'preparing', label: '开始制作', primary: true }],
  preparing: [{ to: 'ready', label: '出餐', primary: true }],
  ready: [{ to: 'completed', label: '完成订单', primary: true }],
  delivering: [{ to: 'completed', label: '完成订单', primary: true }]
};

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'paid',
    orders: [],
    loading: true,
    error: '',
    stats: null,
    accepting: true,
    toggling: false,
    detail: null,
    detailLoading: false,
    updating: false
  },
  onLoad() {
    if (!merchant.isLoggedIn()) {
      wx.redirectTo({ url: '/pages/merchant-login/index' });
      return;
    }
    this.load();
    this.loadStats();
    this.loadAccepting();
    this._timer = setInterval(() => { this.load(true); this.loadStats(); }, 15000);
  },
  loadAccepting() {
    return api.getStore()
      .then((s) => {
        if (!s) return;
        this.setData({ accepting: s.acceptingOrders !== false });
      })
      .catch(() => {});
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
  loadStats() {

    return merchant.stats()
      .then((s) => {
        if (!s) return;
        this.setData({
          stats: {
            todayOrders: s.todayOrders,
            pendingCount: s.pendingCount,
            todayRevenue: Number(s.todayRevenue || 0).toFixed(2)
          }
        });
      })
      .catch(() => {});
  },
  onUnload() { if (this._timer) clearInterval(this._timer); },
  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },
  onTabTap(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key, loading: true });
    this.load();
  },
  load(silent) {
    if (!silent) this.setData({ loading: true });
    const status = this.data.activeTab;
    return merchant.listOrders(status)
      .then((r) => {
        const list = (r && (r.list || r)) || [];
        const orders = (Array.isArray(list) ? list : []).map((o) => Object.assign({}, o, {
          statusLabel: STATUS_LABELS[o.status] || o.status,
          fulfillmentText: fulfillment.labelOf(o.fulfillmentType),
          typeShort: o.fulfillmentType === 'dinein' ? '堂食' : (o.fulfillmentType === 'delivery' ? '外卖' : '自取'),
          timeText: fmtTime(o.createdAt),
          amountText: Number(o.totalAmount || 0).toFixed(2),
          payStatus: o.payStatus || '',
          claiming: o.payStatus === 'claiming',
          actions: ACTIONS[o.status] || []
        }));
        this.setData({ orders, loading: false, error: '' });
      })
      .catch((e) => {
        if (e && e.status === 401) {
          merchant.clear();
          wx.redirectTo({ url: '/pages/merchant-login/index' });
          return;
        }
        this.setData({ loading: false, error: (e && e.message) || '加载失败' });
      });
  },
  confirmPay(id) {
    if (this.data.updating) return;
    this.setData({ updating: true });
    merchant.confirmPayment(id)
      .then(() => {
        this.setData({ updating: false });
        wx.showToast({ title: '已确认收款', icon: 'success' });
        this.load(true);
        this.loadStats();
      })
      .catch((e) => {
        this.setData({ updating: false });
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  },
  setStatus(id, status) {
    if (this.data.updating) return;
    this.setData({ updating: true });
    merchant.setStatus(id, status)
      .then(() => {
        this.setData({ updating: false });
        wx.showToast({ title: '已更新', icon: 'success' });
        this.load(true);
        this.loadStats();
      })
      .catch((e) => {
        this.setData({ updating: false });
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
      });
  },
  onAction(e) {
    const { id, to } = e.currentTarget.dataset;
    if (to === '__confirm_pay') {
      wx.showModal({
        title: '确认收款',
        content: '确认已经收到这笔钱了吗？确认后订单进入待接单。',
        success: (r) => { if (r.confirm) this.confirmPay(id); }
      });
      return;
    }
    if (to === 'cancelled') {
      wx.showModal({
        title: '取消订单',
        content: '确定取消这笔订单？',
        success: (r) => { if (r.confirm) this.setStatus(id, to); }
      });
      return;
    }
    this.setStatus(id, to);
  },
  openDetail(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ detailLoading: true, detail: { id } });
    merchant.orderDetail(id)
      .then((d) => {
        const o = d || {};
        o.statusLabel = STATUS_LABELS[o.status] || o.status;
        o.fulfillmentText = fulfillment.labelOf(o.fulfillmentType);
        o.timeText = fmtTime(o.createdAt);
        o.amountText = Number(o.totalAmount || 0).toFixed(2);
        (o.items || []).forEach((i) => { i.priceText = Number(i.price || 0).toFixed(2); });
        this.setData({ detail: o, detailLoading: false });
      })
      .catch(() => this.setData({ detailLoading: false }));
  },
  closeDetail() { this.setData({ detail: null }); },
  goLogin() { wx.redirectTo({ url: '/pages/merchant-login/index' }); }
});
