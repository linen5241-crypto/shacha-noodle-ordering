App({
  /**
   * 扫码点餐：桌号从入口参数带入
   *   小程序码（scene）：  scene = "tableA12" 或 "table=A12"（URL 编码）
   *   普通链接/开发调试：  ?table=A12
   * 解析到后写入 storage，结算页直接预填，顾客不用手输。
   */
  onLaunch(options) {
    this.applyTableFromOptions(options);
  },
  onShow(options) {
    // 已在运行的小程序再次扫码进入，同样要更新桌号
    this.applyTableFromOptions(options);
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
