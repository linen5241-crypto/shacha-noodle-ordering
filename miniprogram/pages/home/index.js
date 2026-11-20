const api = require('../../utils/api');
const cart = require('../../utils/cart');
const fulfillment = require('../../utils/fulfillment');

Page({
  data: {
    categories: [],
    activeCat: null,
    activeCatName: '',
    dishes: [],
    cartCount: 0,
    cartTotal: 0,
    showModal: false,
    currentDish: null,
    selectedSpecs: {},
    modalPrice: 0,
    loading: false,
    loadError: '',
    loadErrorDetail: '',
    keyword: "",
    allDishes: [],
    allDishesAll: null,
    store: null,
    modes: fulfillment.modes(),
    fulfillmentType: fulfillment.DEFAULT,
    tableNo: '',
    // 营销位示意图（非本店实拍，替换同名文件即可）
    banners: [
      '/images/banners/banner-1.jpg',
      '/images/banners/banner-2.jpg',
      '/images/banners/banner-3.jpg'
    ]
  },
  onLoad() {
    // 取餐方式在点单页选定后贯穿到结算页；默认堂食
    this.setData({
      fulfillmentType: fulfillment.current(),
      tableNo: wx.getStorageSync('tableNo') || ''
    });
    this.loadStore();
    this.loadCategories();
    this.refreshCart();
  },
  loadStore() {
    api.getStore().then((s) => {
      if (!s) return;
      // 后端返回 HH:MM:SS，展示用 HH:MM
      const hm = (t) => (typeof t === 'string' ? t.slice(0, 5) : t);
      const patch = {
        store: Object.assign({}, s, { openTime: hm(s.openTime), closeTime: hm(s.closeTime) })
      };
      // 商家在后台传过轮播图就用后台上传的，没传过则继续用内置默认图
      if (Array.isArray(s.banners) && s.banners.length) patch.banners = s.banners;
      this.setData(patch);
      // 门店暂停接单：本次打开只弹一次，页面上另有常驻提示条
      if (s.acceptingOrders === false && !this._pauseNotified) {
        this._pauseNotified = true;
        wx.showModal({
          title: '门店暂停接单',
          content: '店家暂时停止接单，可以先看看菜单，稍后再来。',
          showCancel: false,
          confirmText: '知道了'
        });
      }
    }).catch(() => {});
  },
  onTypeTap(e) {
    const type = e.currentTarget.dataset.type;
    if (!type || type === this.data.fulfillmentType) return;
    if (!fulfillment.isValid(type)) return;
    this.setData({ fulfillmentType: type });
    fulfillment.setCurrent(type);
  },
  onTableInput(e) {
    this.setData({ tableNo: e.detail.value });
  },
  onClearSearch() {
    this.setData({ keyword: '' });
    this.applyFilter();
  },
  onShow() {
    this.refreshCart();
    // 扫码进入可能带来新桌号
    const t = wx.getStorageSync('tableNo') || '';
    if (t !== this.data.tableNo) this.setData({ tableNo: t });
  },
  onPullDownRefresh() {
    this.loadCategories().then(() => wx.stopPullDownRefresh());
  },
  loadCategories() {
    return api.getCategories().then(list => {
      const all = list || [];
      // 顾客端只显示「有在售菜品」的分类：空分类点进去是白页。
      // dishCount 由服务端返回；老服务端没有这个字段时退回显示全部，避免误判全空。
      const hasCount = all.some((c) => typeof c.dishCount === 'number');
      const cats = hasCount ? all.filter((c) => Number(c.dishCount) > 0) : all;
      this.setData({ categories: cats, loadError: '', loadErrorDetail: '' });
      if (cats.length) {
        this.setData({ activeCat: cats[0].id, activeCatName: cats[0].name });
        this.loadDishes(cats[0].id);
      } else if (all.length) {
        // 分类都建好了，但还没有上架的菜
        this.setData({ loadError: '门店还没上架菜品，请稍后再来' });
      } else {
        this.setData({ loadError: '门店还没有配置分类' });
      }
    }).catch((err) => {
      this.setData({
        categories: [],
        loadError: '门店数据加载失败，请检查网络后重试',
        loadErrorDetail: (err && (err.errMsg || err.message)) || ''
      });
    });
  },
  loadDishes(catId) {
    this.setData({ loading: true, dishes: [] });
    api.getDishes(catId).then(list => {
      this.setData({ loading: false, allDishes: list || [], loadError: '', loadErrorDetail: '' });
      this.applyFilter();
    }).catch((err) => {
      this.setData({
        loading: false,
        allDishes: [],
        loadError: '菜品加载失败，请检查网络后重试',
        loadErrorDetail: (err && (err.errMsg || err.message)) || ''
      });
      this.applyFilter();
    });
  },
  onRetry() {
    this.setData({ loadError: '', loadErrorDetail: '' });
    this.loadCategories();
  },
  onCatTap(e) {
    const id = e.currentTarget.dataset.id;
    const cat = (this.data.categories || []).find((c) => c.id === id);
    this.setData({ activeCat: id, activeCatName: cat ? cat.name : '', dishes: [], loading: false });
    this.loadDishes(id);
  },
  onAddTap(e) {
    const dish = this.data.dishes[e.currentTarget.dataset.index];
    if (dish) this.onAddDish({ detail: { dish } });
  },
  onAddDish(e) {
    const dish = e.detail.dish;
    if (dish.specs && dish.specs.length) {
      const init = {};
      dish.specs.forEach(s => { init[s.name] = s.options[0].name; });
      this.setData({ showModal: true, currentDish: dish, selectedSpecs: init });
      this.calcModalPrice();
    } else {
      cart.add(dish, "", 1);
      this.refreshCart();
      wx.showToast({ title: "已加入购物车", icon: "success", duration: 800 });
    }
  },
  onSpecTap(e) {
    const { spec, opt } = e.currentTarget.dataset;
    const selected = Object.assign({}, this.data.selectedSpecs);
    selected[spec] = opt;
    this.setData({ selectedSpecs: selected });
    this.calcModalPrice();
  },
  calcModalPrice() {
    const dish = this.data.currentDish;
    if (!dish) return;
    let delta = 0;
    (dish.specs || []).forEach(s => {
      const opt = s.options.find(o => o.name === this.data.selectedSpecs[s.name]);
      if (opt) delta += (opt.priceDelta || 0);
    });
    this.setData({ modalPrice: (dish.price + delta).toFixed(2) });
  },
  onModalConfirm() {
    const dish = this.data.currentDish;
    const sel = this.data.selectedSpecs || {};
    const specStr = Object.keys(sel).map(k => k + ":" + sel[k]).join("; ");
    let delta = 0;
    (dish.specs || []).forEach(s => {
      const opt = s.options.find(o => o.name === sel[s.name]);
      if (opt) delta += (opt.priceDelta || 0);
    });
    const item = Object.assign({}, dish, { price: dish.price + delta });
    cart.add(item, specStr, 1);
    this.setData({ showModal: false, currentDish: null });
    this.refreshCart();
    wx.showToast({ title: "已加入购物车", icon: "success", duration: 800 });
  },
  onModalCancel() {
    this.setData({ showModal: false, currentDish: null });
  },
  onSearch(e) {
    const kw = e.detail.value;
    this.setData({ keyword: kw });
    if (kw && !this.data.allDishesAll) {
      api.getDishes().then((list) => {
        this.setData({ allDishesAll: list || [] });
        this.applyFilter();
      }).catch(() => this.applyFilter());
    } else {
      this.applyFilter();
    }
  },
  applyFilter() {
    const kw = (this.data.keyword || '').trim();
    if (!kw) {
      this.setData({ dishes: this.data.allDishes || [] });
      return;
    }
    const pool = this.data.allDishesAll || this.data.allDishes || [];
    const list = pool.filter((d) => (d.name + ' ' + (d.description || '')).indexOf(kw) >= 0);
    this.setData({ dishes: list });
  },
  refreshCart() {
    this.setData({ cartCount: cart.count(), cartTotal: cart.total().toFixed(2) });
  },
  onGoCart() { wx.navigateTo({ url: "/pages/cart/index" }); }
});
