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
      this.setData({
        store: Object.assign({}, s, { openTime: hm(s.openTime), closeTime: hm(s.closeTime) })
      });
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
      const cats = list || [];
      this.setData({ categories: cats });
      if (cats.length) {
        this.setData({ activeCat: cats[0].id, activeCatName: cats[0].name });
        this.loadDishes(cats[0].id);
      } else {
        this.useMockCats();
      }
    }).catch(() => this.useMockCats());
  },
  useMockCats() {
    const mock = [{id:1,name:"热销推荐"},{id:2,name:"经典沙茶面"},{id:3,name:"加料小食"},{id:4,name:"饮品"}];
    this.setData({ categories: mock, activeCat: 1, activeCatName: mock[0].name });
    this.loadDishes(1);
  },
  loadDishes(catId) {
    this.setData({ loading: true, dishes: [] });
    api.getDishes(catId).then(list => {
      this.setData({ loading: false, allDishes: list && list.length ? list : [] });
      if (!(list && list.length)) this.useMockDishes(catId);
      else this.applyFilter();
    }).catch(() => {
      this.setData({ loading: false });
      this.useMockDishes(catId);
    });
  },
  useMockDishes(catId) {
    const mockMap = {
      1: [
        {id:101,name:"经典沙茶面",price:18.0,image:"/images/dish1.png",description:"浓郁沙茶汤底，配菜丰富",categoryId:catId,specs:[{name:"面条",options:[{name:"细面",priceDelta:0},{name:"粗面",priceDelta:0},{name:"米粉",priceDelta:0}]},{name:"份量",options:[{name:"标准",priceDelta:0},{name:"大份",priceDelta:6}]},{name:"辣度",options:[{name:"不辣",priceDelta:0},{name:"微辣",priceDelta:0},{name:"中辣",priceDelta:0}]}],stock:99},
        {id:102,name:"海鲜沙茶面",price:26.0,image:"/images/dish2.png",description:"鲜虾+花蛤+鱼丸",categoryId:catId,specs:[{name:"面条",options:[{name:"细面",priceDelta:0},{name:"粗面",priceDelta:0}]},{name:"辣度",options:[{name:"不辣",priceDelta:0},{name:"微辣",priceDelta:0},{name:"中辣",priceDelta:0}]}],stock:99}
      ],
      2: [
        {id:201,name:"牛肉沙茶面",price:22.0,image:"/images/dish3.png",description:"现切牛肉片",categoryId:catId,specs:[{name:"面条",options:[{name:"细面",priceDelta:0},{name:"米粉",priceDelta:0}]},{name:"辣度",options:[{name:"不辣",priceDelta:0},{name:"微辣",priceDelta:0}]}],stock:99}
      ],
      3: [
        {id:301,name:"加蛋",price:3.0,image:"/images/dish4.png",description:"煎蛋/卤蛋",categoryId:catId,specs:[],stock:99},
        {id:302,name:"加肉",price:6.0,image:"/images/dish4.png",description:"牛肉片/猪肉片",categoryId:catId,specs:[{name:"类型",options:[{name:"牛肉",priceDelta:0},{name:"猪肉",priceDelta:-1}]}],stock:99},
        {id:303,name:"加海鲜",price:8.0,image:"/images/dish4.png",description:"虾/花蛤",categoryId:catId,specs:[],stock:99}
      ],
      4: [
        {id:401,name:"古茗奶茶",price:12.0,image:"/images/dish5.png",description:"古茗同款奶茶",categoryId:catId,specs:[{name:"规格",options:[{name:"中杯",priceDelta:0},{name:"大杯",priceDelta:3}]},{name:"糖度",options:[{name:"正常糖",priceDelta:0},{name:"少糖",priceDelta:0},{name:"无糖",priceDelta:0}]},{name:"冰度",options:[{name:"正常冰",priceDelta:0},{name:"少冰",priceDelta:0},{name:"去冰",priceDelta:0}]}],stock:99},
        {id:402,name:"柠檬水",price:8.0,image:"/images/dish5.png",description:"鲜榨柠檬",categoryId:catId,specs:[],stock:99}
      ]
    };
    this.setData({ allDishes: mockMap[catId] || mockMap[1] });
    this.applyFilter();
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
