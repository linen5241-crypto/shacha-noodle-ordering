const api = require('../../utils/api');
const auth = require('../../utils/auth');
const cart = require('../../utils/cart');
const fulfillment = require('../../utils/fulfillment');

Page({
  data: {
    modes: fulfillment.modes(),
    fulfillmentType: fulfillment.DEFAULT,
    tableNo: '',
    addresses: [],
    addressLabels: [],
    addressIndex: 0,
    addressId: null,
    selectedAddress: null,
    phone: '',
    remark: '',
    store: null,
    goodsTotal: '0.00',
    deliveryFee: 0,
    deliveryFeeText: '0.00',
    minOrder: 0,
    payable: '0.00',
    memberDiscount: 1,
    memberLevelName: '',
    memberDiscountText: '',
    discountEstimate: '0.00'
  },
  onLoad() {
    // 沿用点单页选定的取餐方式；默认堂食。桌号由扫桌面二维码自动带入
    this.setData({
      fulfillmentType: fulfillment.current(),
      tableNo: wx.getStorageSync('tableNo') || ''
    });
    auth.ensureLogin().then(() => {
      this.loadAddresses();
      this.loadStore();
      this.loadMember();
    });
    const u = auth.getUser();
    if (u && u.phone) this.setData({ phone: u.phone });
  },
  onShow() {
    if (this._inited) {
      this.loadAddresses();
      const t = wx.getStorageSync('tableNo') || '';
      if (t !== this.data.tableNo) this.setData({ tableNo: t });
    }
    this._inited = true;
  },
  loadAddresses() {
    api.getAddresses().then((list) => {
      const arr = list || [];
      const labels = arr.map((a) => a.name + ' ' + a.address);
      let idx = arr.findIndex((a) => a.isDefault);
      if (idx < 0) idx = 0;
      const selected = arr[idx] || null;
      this.setData({
        addresses: arr,
        addressLabels: labels,
        addressIndex: idx,
        addressId: selected ? selected.id : null,
        selectedAddress: selected
      });
      this.recompute();
    }).catch(() => {});
  },
  loadStore() {
    api.getStore().then((s) => {
      this.setData({
        store: s,
        deliveryFee: Number(s.deliveryFee || 0),
        deliveryFeeText: Number(s.deliveryFee || 0).toFixed(2),
        minOrder: Number(s.minOrderAmount || 0)
      });
      this.recompute();
    }).catch(() => {});
  },
  loadMember() {
    api.getMemberSummary().then((m) => {
      if (!m) return;
      this.setData({ memberDiscount: Number(m.discount || 1), memberLevelName: m.levelName || '' });
      this.recompute();
    }).catch(() => {});
  },
  onTypeChange(e) {
    const type = e.currentTarget.dataset.type;
    if (!fulfillment.isValid(type)) return;
    this.setData({ fulfillmentType: type });
    fulfillment.setCurrent(type);
    this.recompute();
  },
  onTableInput(e) {
    this.setData({ tableNo: e.detail.value });
  },
  onAddrChange(e) {
    const idx = Number(e.detail.value);
    const a = this.data.addresses[idx] || null;
    this.setData({ addressIndex: idx, addressId: a ? a.id : null, selectedAddress: a });
  },
  goAddr() { wx.navigateTo({ url: '/pages/address-list/index' }); },
  onPhoneInput(e) { this.setData({ phone: e.detail.value }); },
  onRemarkInput(e) { this.setData({ remark: e.detail.value }); },
  recompute() {
    const goods = cart.total();
    const disc = Number(this.data.memberDiscount || 1);
    const discount = goods * (1 - disc);
    const fee = this.data.fulfillmentType === 'delivery' ? Number(this.data.deliveryFee || 0) : 0;
    const payable = Math.max(0, goods - discount + fee);
    this.setData({
      goodsTotal: goods.toFixed(2),
      discountEstimate: discount.toFixed(2),
      payable: payable.toFixed(2),
      memberDiscountText: disc < 1 ? (disc * 10).toFixed(1) + '折' : ''
    });
  },
  onSubmit() {
    const { fulfillmentType, addressId, phone, remark } = this.data;
    const tableNo = String(this.data.tableNo || '').trim();

    // 堂食：必须有桌号（扫码带入或手填）
    if (fulfillmentType === 'dinein' && !tableNo) {
      wx.showToast({ title: '请填写桌号', icon: 'none' }); return;
    }
    if (fulfillmentType === 'delivery' && !addressId) {
      wx.showToast({ title: '请选择收货地址', icon: 'none' }); return;
    }
    if (!phone) { wx.showToast({ title: '请输入手机号', icon: 'none' }); return; }

    const goods = cart.total();
    if (fulfillmentType === 'delivery' && this.data.minOrder > 0 && goods < this.data.minOrder) {
      wx.showToast({ title: '未达起送金额 ¥' + this.data.minOrder, icon: 'none' }); return;
    }

    const items = cart.items().map((i) => ({ dishId: i.dishId, spec: i.spec, qty: i.qty, price: i.price, remark: '' }));
    const payload = {
      items: items,
      fulfillmentType: fulfillmentType,
      addressId: fulfillmentType === 'delivery' ? addressId : null,
      tableNo: fulfillmentType === 'dinein' ? tableNo : null,
      phone: phone,
      remark: remark
    };
    wx.showLoading({ title: '提交中' });
    api.createOrder(payload).then((res) => {
      cart.clear();
      return this.payAndGo(res.orderId);
    }).catch(() => {
      wx.hideLoading();
    });
  },
  payAndGo(orderId) {
    return api.payOrder(orderId).then((pay) => {
      wx.hideLoading();
      if (pay && pay.payParams) {
        wx.requestPayment(Object.assign({}, pay.payParams, {
          success: () => wx.redirectTo({ url: '/pages/order-detail/index?id=' + orderId }),
          fail: () => wx.redirectTo({ url: '/pages/order-detail/index?id=' + orderId })
        }));
      } else {
        wx.showToast({ title: '支付成功', icon: 'success' });
        setTimeout(() => wx.redirectTo({ url: '/pages/order-detail/index?id=' + orderId }), 700);
      }
    }).catch(() => {
      wx.hideLoading();
      wx.redirectTo({ url: '/pages/order-detail/index?id=' + orderId });
    });
  }
});
