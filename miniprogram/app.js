App({
  /**
   * 扫码点餐：桌号从入口参数带入
   *   小程序码（scene）：  scene = "tableA12" 或 "table=A12"（URL 编码）
   *   普通链接/开发调试：  ?table=A12
   * 解析到后写入 storage，结算页直接预填，顾客不用手输。
   */
  onLaunch(options) {
    this.applyTableFromOptions(options);
    this.enterMerchantIfNeeded(options);
  },
  onShow(options) {
    // 已在运行的小程序再次扫码进入，同样要更新桌号
    this.applyTableFromOptions(options);
    this.enterMerchantIfNeeded(options);
  },

  /**
   * 商家接单机模式：免得每次都要「我的 → 商家入口 → 登录」。
   *
   * 优先级（很重要，别把顾客的扫码当成店主开店）：
   *   1. 带桌号参数（table / scene=tableA12）→ 一定是顾客扫码，绝不跳商家端
   *   2. 带 merchant=1（或 scene=merchant）→ 直达接单台
   *   3. 这台手机标记过「接单机」（merchantPreferred）且已登录 → 直达接单台
   */
  enterMerchantIfNeeded(options) {
    try {
      if (this._merchantJumped || !options) return;
      const q = options.query || {};
      // 1. 能解析出桌号 → 一定是顾客扫码，绝不跳商家端
      if (this.parseTableNo(options)) return;
      // 2. 显式 merchant=1 / scene=merchant
      let forced = String(q.merchant || '') === '1';
      if (q.scene) {
        let scene = String(q.scene);
        try { scene = decodeURIComponent(scene); } catch (e) { /* 保持原样 */ }
        if (/merchant/i.test(scene)) forced = true;
      }
      // 3. 这台手机标记过「接单机」且商家已登录
      if (forced || this.preferMerchant()) this.jumpMerchant();
    } catch (e) { /* 跳转失败就当没这回事，不影响顾客端 */ }
  },
  preferMerchant() {
    try {
      return wx.getStorageSync('merchantPreferred') === '1' && !!wx.getStorageSync('merchantToken');
    } catch (e) {
      return false;
    }
  },
  jumpMerchant() {
    this._merchantJumped = true;
    // onLaunch 阶段页面栈还没就绪，放到下一个事件循环再跳
    setTimeout(() => wx.reLaunch({ url: '/pages/merchant-orders/index' }), 0);
  },

  applyTableFromOptions(options) {
    try {
      if (!options) return;
      const tableNo = this.parseTableNo(options);
      if (tableNo) {
        wx.setStorageSync('tableNo', tableNo);
        this.globalData.tableNo = tableNo;
      }
    } catch (e) { /* 忽略解析失败，手填兜底 */ }
  },
  parseTableNo(options) {
    const q = (options && options.query) || {};
    if (q.table) return String(q.table).trim().slice(0, 16);
    if (q.tableNo) return String(q.tableNo).trim().slice(0, 16);
    if (q.scene) {
      let scene = String(q.scene);
      try { scene = decodeURIComponent(scene); } catch (e) { /* 保持原样 */ }
      // 支持 "table=A12" / "tableA12" / "A12"
      const kv = scene.match(/table(?:No)?=([^&]+)/i);
      if (kv) return kv[1].trim().slice(0, 16);
      const bare = scene.match(/^table(?:No)?([A-Za-z0-9_-]+)$/i);
      if (bare) return bare[1].trim().slice(0, 16);
      if (/^[A-Za-z0-9_-]{1,16}$/.test(scene)) return scene.trim();
    }
    return '';
  },
  globalData: {
    userInfo: null,
    store: null,
    tableNo: ''
  }
});
