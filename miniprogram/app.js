App({
  onLaunch() {
    const token = wx.getStorageSync('token');
    if (!token) {
      // lazy login on profile page
    }
  },
  globalData: {
    userInfo: null,
    store: null
  }
});
