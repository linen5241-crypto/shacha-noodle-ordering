const merchant = require('../../utils/merchant');
const api = require('../../utils/api');
const fulfillment = require('../../utils/fulfillment');

const STATUS_LABELS = {
  // 商家端不叫「待支付」：钱在顾客那儿，等的是老板去确认收款
  pending: '待收款',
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

/**
 * 动作表：把「给系统看的状态机」压成「给老板看的按钮」。
 *
 * 原来一单堂食要点 6 次：确认收款(+弹窗) → 接单 → 开始制作 → 出餐 → 完成订单。
 * 现在：
 *   待收款  →「已收款 · 开工」 一次点击连发 确认收款 + 接单 + 开始制作
 *   制作中  →「出餐 · 完成」   一次点击直接到已完成（另留「仅出餐」给需要分两步的店）
 * 合计 2 次点击搞定一单。
 *
 * 状态仍然按正常顺序落库，后台/顾客端看到的状态和以前一致，不影响其它页面。
 */
const ACTIONS = {
  pending: [
    { to: '__payAndStart', label: '已收款 · 开工', primary: true },
    { to: 'cancelled', label: '取消', danger: true }
  ],
  paid: [
    { to: '__acceptAndStart', label: '接单 · 开工', primary: true },
    { to: 'cancelled', label: '取消', danger: true }
  ],
  accepted: [{ to: 'preparing', label: '开始制作', primary: true }],
  preparing: [
    { to: '__serveDone', label: '出餐 · 完成', primary: true },
    { to: 'ready', label: '仅出餐' }
  ],
  ready: [{ to: 'completed', label: '完成订单', primary: true }],
  delivering: [{ to: 'completed', label: '完成订单', primary: true }]
};

const DING = '/assets/ding.wav';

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
    activeTab: 'pending',
    orders: [],
    loading: true,
    error: '',
    stats: null,
    accepting: true,
    toggling: false,
    detail: null,
    detailLoading: false,
    updating: false,
    alertText: '',
    pendingPay: 0,
    pendingAccept: 0
  },

  onLoad() {
    if (!merchant.isLoggedIn()) {
      wx.redirectTo({ url: '/pages/merchant-login/index' });
      return;
    }
    // 记住「这台手机是店里的接单机」，下次打开直接进这里
    wx.setStorageSync('merchantPreferred', '1');
    this._lastTotal = null;
    this.load();
    this.loadStats();
    this.loadAccepting();
    this._timer = setInterval(() => { this.load(true); this.loadStats(); }, 10000);
  },

  onUnload() { if (this._timer) clearInterval(this._timer); },

  /** 从菜品/设置切回来时立刻刷新一次 */
  onShow() {
    if (!merchant.isLoggedIn()) return;
    this.load(true);
    this.loadStats();
  },

  loadAccepting() {
    return api.getStore()
      .then((s) => { if (s) this.setData({ accepting: s.acceptingOrders !== false }); })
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
        const pendingPay = Number(s.pendingPayment || 0);
        const pendingAccept = Number(s.pendingAccept || 0);
        const total = pendingPay + pendingAccept;
        this.setData({
          stats: {
            todayOrders: s.todayOrders,
            pendingCount: total,
            todayRevenue: Number(s.todayRevenue || 0).toFixed(2)
          },
          pendingPay,
          pendingAccept
        });
        // 新单提醒：只比「待处理总数」有没有增加，避免刷新就把人吵一遍
        if (this._lastTotal !== null && total > this._lastTotal) {
          this.notifyNewOrder(total - this._lastTotal, pendingPay, pendingAccept);
        }
        this._lastTotal = total;
      })
      .catch(() => {});
  },

  /** 振动 + 响铃 + 顶部红条 */
  notifyNewOrder(delta, pendingPay, pendingAccept) {
    this.setData({ alertText: '来单了！待收款 ' + pendingPay + ' 单 · 待接单 ' + pendingAccept + ' 单' });
    try { wx.vibrateLong(); } catch (e) { /* 部分机型不支持 */ }
    try {
      if (this._ding) { this._ding.destroy(); this._ding = null; }
      const ctx = wx.createInnerAudioContext();
      ctx.src = DING;
      ctx.play();
      this._ding = ctx;
    } catch (e) { /* 音频失败不影响提醒 */ }
    // 有单就直接切到「待收款」，省得店员自己找
    if (this.data.activeTab !== 'pending') {
      this.setData({ activeTab: 'pending' });
      this.load(true);
    }
  },

  onAlertTap() {
    this.setData({ alertText: '', activeTab: 'pending' });
    this.load();
  },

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

  /** 顺序执行多个状态推进，只让用户点一次 */
  runSteps(id, steps, toast) {
    if (this.data.updating) return;
    this.setData({ updating: true, alertText: '' });
    let chain = Promise.resolve();
    steps.forEach((fn) => { chain = chain.then(() => fn(id)); });
    chain
      .then(() => {
        this.setData({ updating: false });
        wx.showToast({ title: toast, icon: 'success' });
        this.load(true);
        this.loadStats();
      })
      .catch((e) => {
        this.setData({ updating: false });
        wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' });
        this.load(true);
      });
  },

  onAction(e) {
    const { id, to } = e.currentTarget.dataset;
    if (this.data.updating) return;

    // 合并动作：按钮一点，系统按正常顺序走完中间状态
    if (to === '__payAndStart') {
      this.runSteps(id, [
        (oid) => merchant.confirmPayment(oid),
        (oid) => merchant.setStatus(oid, 'accepted'),
        (oid) => merchant.setStatus(oid, 'preparing')
      ], '已收款，开始制作');
      return;
    }
    if (to === '__acceptAndStart') {
      this.runSteps(id, [
        (oid) => merchant.setStatus(oid, 'accepted'),
        (oid) => merchant.setStatus(oid, 'preparing')
      ], '已接单，开始制作');
      return;
    }
    if (to === '__serveDone') {
      this.runSteps(id, [(oid) => merchant.setStatus(oid, 'completed')], '已出餐，订单完成');
      return;
    }

    // 取消仍然要二次确认（不可逆）
    if (to === 'cancelled') {
      wx.showModal({
        title: '取消订单',
        content: '确定取消这笔订单？',
        success: (r) => { if (r.confirm) this.runSteps(id, [(oid) => merchant.setStatus(oid, 'cancelled')], '已取消'); }
      });
      return;
    }

    this.runSteps(id, [(oid) => merchant.setStatus(oid, to)], '已更新');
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
