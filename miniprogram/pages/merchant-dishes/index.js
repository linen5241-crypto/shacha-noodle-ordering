const merchant = require('../../utils/merchant');

const EMPTY_FORM = {
  id: null,
  name: '',
  price: '',
  categoryId: null,
  categoryIndex: 0,
  image: '',
  description: '',
  stock: 100,
  status: 'on',
  specs: []
};

function mapDish(d, catMap) {
  return {
    id: d.id,
    name: d.name,
    price: Number(d.price || 0),
    priceText: Number(d.price || 0).toFixed(2),
    image: d.image || '',
    cn: catMap[d.categoryId] || '未分类',
    stock: d.stock,
    status: d.status === 'on' ? 'on' : 'off',
    onSale: d.status === 'on',
    description: d.description || '',
    specs: d.specs || []
  };
}

Page({
  data: {
    dishes: [],
    categories: [],
    catNames: [],
    catMap: {},
    loading: true,
    error: '',
    form: null,
    saving: false,
    uploading: false,
    onlyOnSale: false
  },

  onLoad() {
    if (!merchant.isLoggedIn()) {
      wx.reLaunch({ url: '/pages/merchant-login/index' });
      return;
    }
    this.load();
  },
  onShow() {
    if (merchant.isLoggedIn()) this.load(true);
  },
  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },

  load(silent) {
    if (!silent) this.setData({ loading: true });
    return Promise.all([merchant.listDishes(), merchant.listCategories()])
      .then(([dishes, cats]) => {
        const categories = cats || [];
        const catMap = {};
        const catNames = categories.map((c) => {
          catMap[c.id] = c.name;
          return c.name;
        });
        const list = (dishes || []).map((d) => mapDish(d, catMap));
        this.setData({ dishes: list, categories, catMap, catNames, loading: false, error: '' });
      })
      .catch((e) => {
        if (e && e.status === 401) {
          merchant.clear();
          wx.reLaunch({ url: '/pages/merchant-login/index' });
          return;
        }
        this.setData({ loading: false, error: (e && e.message) || '加载失败' });
      });
  },

  /** 新增：默认带第一个分类，库存 100 */
  openNew() {
    const cats = this.data.categories || [];
    if (!cats.length) {
      wx.showModal({ title: '还没有分类', content: '请先在网页后台创建一个分类，再回来加菜。', showCancel: false });
      return;
    }
    this.setData({ form: Object.assign({}, EMPTY_FORM, { categoryId: cats[0].id, categoryIndex: 0 }) });
  },

  openEdit(e) {
    const id = Number(e.currentTarget.dataset.id);
    const d = (this.data.dishes || []).find((x) => x.id === id);
    if (!d) return;
    const cats = this.data.categories || [];
    let idx = cats.findIndex((c) => c.name === d.cn);
    if (idx < 0) idx = 0;
    this.setData({
      form: {
        id: d.id,
        name: d.name,
        price: String(d.price),
        categoryId: cats[idx] ? cats[idx].id : null,
        categoryIndex: idx,
        image: d.image,
        description: d.description || '',
        stock: d.stock == null ? 100 : d.stock,
        status: d.status,
        specs: d.specs || []
      }
    });
  },

  closeForm() { if (!this.data.saving) this.setData({ form: null }); },
  onName(e) { this.setData({ 'form.name': e.detail.value }); },
  onPrice(e) { this.setData({ 'form.price': e.detail.value }); },
  onDesc(e) { this.setData({ 'form.description': e.detail.value }); },
  onStock(e) { this.setData({ 'form.stock': e.detail.value }); },

  // ---------- 规格编辑 ----------
  // 数据结构：[{ name: '面条', options: [{ name: '细面', priceDelta: 0 }] }]
  _specs() {
    const f = this.data.form;
    return f && Array.isArray(f.specs) ? JSON.parse(JSON.stringify(f.specs)) : [];
  },
  _setSpecs(specs) { this.setData({ 'form.specs': specs }); },

  addSpec() {
    const specs = this._specs();
    if (specs.length >= 6) return wx.showToast({ title: '最多 6 组规格', icon: 'none' });
    specs.push({ name: '', options: [{ name: '', priceDelta: 0 }] });
    this._setSpecs(specs);
  },
  removeSpec(e) {
    const g = Number(e.currentTarget.dataset.g);
    const specs = this._specs();
    specs.splice(g, 1);
    this._setSpecs(specs);
  },
  onSpecName(e) {
    const g = Number(e.currentTarget.dataset.g);
    const specs = this._specs();
    if (!specs[g]) return;
    specs[g].name = e.detail.value;
    this._setSpecs(specs);
  },
  addOption(e) {
    const g = Number(e.currentTarget.dataset.g);
    const specs = this._specs();
    if (!specs[g]) return;
    if (specs[g].options.length >= 12) return wx.showToast({ title: '每组最多 12 个选项', icon: 'none' });
    specs[g].options.push({ name: '', priceDelta: 0 });
    this._setSpecs(specs);
  },
  removeOption(e) {
    const g = Number(e.currentTarget.dataset.g);
    const o = Number(e.currentTarget.dataset.o);
    const specs = this._specs();
    if (!specs[g] || !specs[g].options) return;
    specs[g].options.splice(o, 1);
    this._setSpecs(specs);
  },
  onOptName(e) {
    const g = Number(e.currentTarget.dataset.g);
    const o = Number(e.currentTarget.dataset.o);
    const specs = this._specs();
    if (!specs[g] || !specs[g].options[o]) return;
    specs[g].options[o].name = e.detail.value;
    this._setSpecs(specs);
  },
  onOptDelta(e) {
    const g = Number(e.currentTarget.dataset.g);
    const o = Number(e.currentTarget.dataset.o);
    const specs = this._specs();
    if (!specs[g] || !specs[g].options[o]) return;
    const raw = String(e.detail.value || '').trim();
    specs[g].options[o].priceDelta = raw === '' ? 0 : (Number(raw) || 0);
    this._setSpecs(specs);
  },

  /** 保存前清洗：丢掉空的选项和空的规格组，避免顾客端出现空白按钮 */
  _cleanSpecs() {
    const specs = this._specs() || [];
    return specs
      .map((g) => ({
        name: String(g.name || '').trim(),
        options: (g.options || [])
          .map((o) => ({ name: String(o.name || '').trim(), priceDelta: Number(o.priceDelta) || 0 }))
          .filter((o) => o.name)
      }))
      .filter((g) => g.name && g.options.length);
  },
  onCatChange(e) {
    const i = Number(e.detail.value);
    const c = (this.data.categories || [])[i];
    this.setData({ 'form.categoryIndex': i, 'form.categoryId': c ? c.id : null });
  },
  onStatusChange(e) { this.setData({ 'form.status': e.detail.value ? 'on' : 'off' }); },

  /** 选图 → 上传 → 回填完整 URL */
  pickImage() {
    if (this.data.uploading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        const file = (res.tempFiles || [])[0];
        if (!file) return;
        this.setData({ uploading: true });
        merchant.uploadImage(file.tempFilePath)
          .then((data) => {
            this.setData({ uploading: false, 'form.image': data.fullUrl || data.url });
            wx.showToast({ title: '图片已上传', icon: 'none' });
          })
          .catch((err) => {
            this.setData({ uploading: false });
            wx.showToast({ title: (err && err.message) || '上传失败', icon: 'none' });
          });
      }
    });
  },

  save() {
    const f = this.data.form;
    if (!f || this.data.saving) return;
    const name = String(f.name || '').trim();
    const price = Number(f.price);
    if (!name) return wx.showToast({ title: '请填写菜名', icon: 'none' });
    if (!(price > 0)) return wx.showToast({ title: '价格要大于 0', icon: 'none' });
    if (!f.categoryId) return wx.showToast({ title: '请选择分类', icon: 'none' });

    const payload = {
      name,
      price,
      image: f.image || '',
      description: String(f.description || '').trim(),
      categoryId: f.categoryId,
      stock: Number(f.stock) || 0,
      status: f.status === 'on' ? 'on' : 'off',
      specs: this._cleanSpecs()
    };
    this.setData({ saving: true });
    const req = f.id ? merchant.updateDish(f.id, payload) : merchant.createDish(payload);
    req
      .then(() => {
        this.setData({ saving: false, form: null });
        wx.showToast({ title: f.id ? '已保存' : '已添加', icon: 'success' });
        this.load(true);
      })
      .catch((e) => {
        this.setData({ saving: false });
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
      });
  },

  /**
   * 调整菜品顺序。
   * 两种入口：卡片上的「↑ 上移 / ↓ 下移」按钮，以及长按卡片弹出的菜单。
   * 顺序只在同一分类内生效（分类之间不互相影响），顾客端点单页看到的就是这个顺序。
   */
  move(e) {
    const id = Number(e.currentTarget.dataset.id);
    const dir = e.currentTarget.dataset.dir;
    if (!id || !dir) return;
    this.applyMove(id, dir);
  },

  onLongPress(e) {
    const id = Number(e.currentTarget.dataset.id);
    const name = e.currentTarget.dataset.name || '这道菜';
    if (!id) return;
    wx.vibrateShort({ type: 'light' });
    wx.showActionSheet({
      alertText: name,
      itemList: ['上移一位', '下移一位'],
      success: (r) => {
        this.applyMove(id, r.tapIndex === 0 ? 'up' : 'down');
      },
      fail: () => { /* 用户取消 */ }
    });
  },

  applyMove(id, dir) {
    if (this._moving) return;
    this._moving = true;
    merchant.moveDish(id, dir)
      .then((res) => {
        const moved = res && res.moved !== false;
        wx.showToast({ title: moved ? (dir === 'up' ? '已上移' : '已下移') : (res && res.reason) || '已到边界', icon: 'none' });
        return this.load(true);
      })
      .catch((err) => wx.showToast({ title: (err && err.message) || '移动失败', icon: 'none' }))
      .then(() => { this._moving = false; }, () => { this._moving = false; });
  },

  toggleStatus(e) {
    const id = Number(e.currentTarget.dataset.id);
    const d = (this.data.dishes || []).find((x) => x.id === id);
    if (!d) return;
    const next = d.status === 'on' ? 'off' : 'on';
    merchant.setDishStatus(id, next)
      .then(() => {
        wx.showToast({ title: next === 'on' ? '已上架' : '已下架', icon: 'none' });
        this.load(true);
      })
      .catch((err) => wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' }));
  },

  remove(e) {
    const id = Number(e.currentTarget.dataset.id);
    const d = (this.data.dishes || []).find((x) => x.id === id);
    if (!d) return;
    wx.showModal({
      title: '删除菜品',
      content: '确定删除「' + d.name + '」？已产生的订单不受影响。',
      success: (r) => {
        if (!r.confirm) return;
        merchant.deleteDish(id)
          .then(() => { wx.showToast({ title: '已删除', icon: 'none' }); this.load(true); })
          .catch((err) => wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' }));
      }
    });
  },

  previewImage(e) {
    const src = e.currentTarget.dataset.src;
    if (src) wx.previewImage({ urls: [src] });
  }
});
