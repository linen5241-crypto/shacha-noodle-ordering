// 商家端底部导航：接单 / 菜品 / 设置
// 三个页面都用它，切换用 reLaunch（商家模式下不进顾客端 tabBar）
Component({
  properties: {
    active: { type: String, value: 'orders' }
  },
  data: {
    items: [
      { key: 'orders', label: '接单', url: '/pages/merchant-orders/index' },
      { key: 'dishes', label: '菜品', url: '/pages/merchant-dishes/index' },
      { key: 'settings', label: '设置', url: '/pages/merchant-settings/index' }
    ]
  },
  methods: {
    onTap(e) {
      const { key, url } = e.currentTarget.dataset;
      if (key === this.data.active) return;
      wx.reLaunch({ url });
    }
  }
});
