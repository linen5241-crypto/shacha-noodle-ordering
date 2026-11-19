const api = require('../../utils/api');
const auth = require('../../utils/auth');
const cart = require('../../utils/cart');
const fulfillment = require('../../utils/fulfillment');

// 桌号下拉选项（A1–A9）。扫桌面码带入其它桌号时会自动补进这个列表。
const TABLE_OPTIONS = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'];

Page({
  data: {
    modes: fulfillment.modes(),
    fulfillmentType: fulfillment.DEFAULT,
    tableNo: '',
    tableOptions: TABLE_OPTIONS,
    tableIndex: -1,
    tableFromScan: false,
    addresses: [],
    addressLabels: [],
    addressIndex: 0,
    addressId: null,
    selectedAddress: null,
    phone: '',
    phoneRemembered: false,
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
    discountEstimate: '0.00',
    // 下单后立即弹出的收款码弹层
    payPopup: false,
    payOrderId: null,
    payAmount: '0.00',
    payShortCode: '',
    payQr: '',
    payTip: '',
    payTableText: '',
    payClaiming: false
  },
  onLoad() {
    // 沿用点单页选定的取餐方式；默认堂食。桌号由扫桌面二维码自动带入
    this.setData({ fulfillmentType: fulfillment.current() });
    this.syncTable(wx.getStorageSync('tableNo') || '');
    auth.ensureLogin().then(() => {
      this.loadAddresses();
      this.loadStore();
      this.loadMember();
      // 手机号：优先用账号里存的，其次用上一次点餐填过的
      const u = auth.getUser();
      const remembered = u && u.phone ? u.phone : (wx.getStorageSync('lastPhone') || '');
      if (remembered && !this.data.phone) {
        this.setData({ phone: remembered, phoneRemembered: true });
      }
    });
    const u0 = auth.getUser();
    if (u0 && u0.phone) this.setData({ phone: u0.phone, phoneRemembered: true });
    else {
      const last = wx.getStorageSync('lastPhone') || '';
      if (last) this.setData({ phone: last, phoneRemembered: true });
    }
  },
  onShow() {
    if (this._inited) {
      this.loadAddresses();
      const t = wx.getStorageSync('tableNo') || '';
      if (t && t !== this.data.tableNo) this.syncTable(t);
    }
    this._inited = true;
  },

  /** 把桌号写进下拉选项并选中（扫码带入 A12 这类也会自动加进列表） */
  syncTable(value) {
    const v = String(value || '').trim();
    if (!v) {
      this.setData({ tableNo: '', tableIndex: -1, tableFromScan: false });
      return;
    }
    const options = (this.data.tableOptions || []).slice();
    let idx = options.indexOf(v);
    if (idx < 0) {
      options.push(v);
      options.sort((a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN', { numeric: true }));
      idx = options.indexOf(v);
    }
    const scanned = String(wx.getStorageSync('tableNo') || '') === v;
    this.setData({ tableNo: v, tableOptions: options, tableIndex: idx, tableFromScan: scanned });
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
  onTableChange(e) {
    const idx = Number(e.detail.value);
    const options = this.data.tableOptions || [];
    const v = options[idx] || '';
    this.setData({ tableNo: v, tableIndex: idx, tableFromScan: false });
  },
  onAddrChange(e) {
    const idx = Number(e.detail.value);
    const a = this.data.addresses[idx] || null;
    this.setData({ addressIndex: idx, addressId: a ? a.id : null, selectedAddress: a });
  },
  goAddr() { wx.navigateTo({ url: '/pages/address-list/index' }); },
  onPhoneInput(e) { this.setData({ phone: e.detail.value, phoneRemembered: false }); },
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
    const { fulfillmentType, addressId, remark } = this.data;
    const phone = String(this.data.phone || '').trim();
    const tableNo = String(this.data.tableNo || '').trim();
    // 堂食不要手机号：店家就在桌边，让顾客再填一遍是纯负担。
    // 打包自提和外卖必须留，店员要靠它联系顾客。
    const needPhone = fulfillmentType !== 'dinein';

    // 堂食：必须有桌号（扫码带入或手填）
    if (fulfillmentType === 'dinein' && !tableNo) {
      wx.showToast({ title: '请填写桌号', icon: 'none' }); return;
    }
    if (fulfillmentType === 'delivery' && !addressId) {
      wx.showToast({ title: '请选择收货地址', icon: 'none' }); return;
    }
    if (needPhone && !phone) { wx.showToast({ title: '请输入手机号', icon: 'none' }); return; }
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '手机号格式不正确（11 位，1 开头）', icon: 'none' }); return;
    }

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
      phone: phone || null,
      remark: remark
    };
    wx.showLoading({ title: '提交中' });
    api.createOrder(payload).then((res) => {
      cart.clear();
      wx.hideLoading();
      // 记住这个手机号：下次点餐自动带出，不用再填（堂食没填就跳过）
      try {
        if (phone) {
          wx.setStorageSync('lastPhone', phone);
          const u = auth.getUser() || {};
          auth.setUser(Object.assign({}, u, { phone }));
        }
      } catch (e) { /* 存储失败不影响下单 */ }
      if (phone) api.savePhone(phone).catch(() => { /* 账号档案存不上也无所谓，本地已经记住 */ });
      // 下单成功立刻弹收款码：顾客长按识别 → 微信付款，不用再跳一个页面
      const store = this.data.store || {};
      this.setData({
        payPopup: true,
        payOrderId: res.orderId,
        payAmount: Number(res.totalAmount || this.data.payable || 0).toFixed(2),
        payShortCode: res.shortCode || '',
        payQr: store.paymentQr || '',
        payTip: store.paymentTip || '',
        payTableText: fulfillmentType === 'dinein' ? ('桌号 ' + tableNo) : (fulfillmentType === 'pickup' ? '打包自提' : '外卖配送'),
        payClaiming: false
      });
    }).catch(() => {
      wx.hideLoading();
    });
  },

  /** 顾客点「我已经付款了」 */
  claimed() {
    if (this.data.payClaiming) return;
    this.setData({ payClaiming: true });
    api.claimPaid(this.data.payOrderId)
      .then(() => {
        this.setData({ payClaiming: false, payPopup: false });
        wx.showToast({ title: '已通知店家', icon: 'success' });
        setTimeout(() => {
          wx.redirectTo({ url: '/pages/order-detail/index?id=' + this.data.payOrderId });
        }, 600);
      })
      .catch((e) => {
        this.setData({ payClaiming: false });
        wx.showToast({ title: (e && e.message) || '提交失败', icon: 'none' });
      });
  },

  closePopup() {
    if (!this.data.payPopup) return;
    this.setData({ payPopup: false });
    wx.redirectTo({ url: '/pages/order-detail/index?id=' + this.data.payOrderId });
  },

  previewQr() {
    if (!this.data.payQr) return;
    wx.previewImage({ urls: [this.data.payQr] });
  },

  /**
   * 保存收款码到相册（兜底方案）。
   * 微信对「个人收款码」图片不提供「识别图中二维码」，所以必须留一条
   * 「保存 → 微信扫一扫 → 相册选图」的路，否则顾客付不了款。
   */
  saveQr() {
    const url = this.data.payQr;
    if (!url) return;
    const save = (filePath) => {
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          wx.showModal({
            title: '已保存到相册',
            content: '打开微信「扫一扫」→ 点右上角「相册」→ 选中这张收款码即可付款。付完回来点「我已经付款了」。',
            showCancel: false
          });
        },
        fail: (err) => {
          const msg = String((err && err.errMsg) || '');
          if (msg.indexOf('auth deny') >= 0 || msg.indexOf('auth denied') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '保存收款码需要相册权限，去设置里打开即可。',
              confirmText: '去设置',
              success: (r) => { if (r.confirm) wx.openSetting(); }
            });
          } else {
            wx.showToast({ title: '保存失败，可长按图片选择「保存图片」', icon: 'none' });
          }
        }
      });
    };
    wx.showLoading({ title: '保存中' });
    wx.getImageInfo({
      src: url,
      success: (info) => { wx.hideLoading(); save(info.path); },
      fail: () => {
        wx.hideLoading();
        // 拿不到本地文件时，提示用长按菜单里的「保存图片」
        wx.showToast({ title: '请在图片上长按，选「保存图片」', icon: 'none' });
      }
    });
  }
});
