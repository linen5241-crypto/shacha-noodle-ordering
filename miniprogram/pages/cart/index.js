const cart = require('../../utils/cart');

Page({
  data: { items: [], total: '0.00' },
  onShow() { this.refresh(); },
  refresh() {
    const items = cart.items().map(i => Object.assign({}, i, { priceText: Number(i.price || 0).toFixed(2) }));
    this.setData({ items, total: cart.total().toFixed(2) });
  },
  onInc(e) {
    const key = e.currentTarget.dataset.key;
    const item = cart.items().find(i=>i.key===key);
    if (item) cart.updateQty(key, item.qty+1);
    this.refresh();
  },
  onDec(e) {
    const key = e.currentTarget.dataset.key;
    const item = cart.items().find(i=>i.key===key);
    if (item) cart.updateQty(key, item.qty-1);
    this.refresh();
  },
  onRemove(e) {
    const key = e.currentTarget.dataset.key;
    cart.remove(key);
    this.refresh();
  },
  onClear() {
    cart.clear();
    this.refresh();
    wx.showToast({ title: '已清空', icon: 'none' });
  },
  onGoHome() { wx.switchTab({ url: '/pages/home/index' }); },
  onCheckout() {
    if (!cart.items().length) { wx.showToast({title:'购物车为空',icon:'none'}); return; }
    wx.navigateTo({ url: '/pages/checkout/index' });
  }
});
