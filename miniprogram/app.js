const auth = require('./utils/auth');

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
    this.silentLogin();
  },
  onShow(options) {
    // 已在运行的小程序再次扫码进入，同样要更新桌号
    this.applyTableFromOptions(options);
    this.enterMerchantIfNeeded(options);
  },

  /**
   * 顾客身份是静默的：wx.login 拿 code → 服务端换 openid → 自动建号/复用账号。
   * 没有任何授权弹窗，用户也不用输手机号。
   * 以前只在「结算页」才触发，导致刚打开小程序就看订单/积分会没身份，这里提前到启动时。
   */
  silentLogin() {
    if (this.hasMerchantToken()) return; // 商家模式下不建顾客号
    auth.ensureLogin().catch(() => { /* 静默失败；结算页还会再试一次 */ });
  },

  /**
   * 商家模式：只要这台手机登录过商家，整个小程序就走商家端（接单/菜品/设置），
   * 不再给顾客点单界面；退出登录（设置页）才回到顾客模式。
   *
   * 优先级（很重要，别把顾客的扫码当成店主开店）：
   *   1. 带桌号参数（table / scene=tableA12）→ 一定是顾客扫码，绝不跳商家端
   *   2. 带 merchant=1（或 scene=merchant）→ 直达接单台
   *   3. 本机有商家 token → 直达接单台
   */
  enterMerchantIfNeeded(options) {
    try {
      if (this._merchantJumped || !options) return;
      const q = options.query || {};
      // 1. 能解析出桌号 → 顾客扫码
      if (this.parseTableNo(options)) return;
      // 2. 显式 merchant=1 / scene=merchant
      let forced = String(q.merchant || '') === '1';
      if (q.scene) {
        let scene = String(q.scene);
        try { scene = decodeURIComponent(scene); } catch (e) { /* 保持原样 */ }
        if (/merchant/i.test(scene)) forced = true;
      }
      // 3. 登录过商家
      if (forced || this.hasMerchantToken()) this.jumpMerchant();
    } catch (e) { /* 跳转失败就当没这回事，不影响顾客端 */ }
  },
  hasMerchantToken() {
    try {
      return !!wx.getStorageSync('merchantToken');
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
