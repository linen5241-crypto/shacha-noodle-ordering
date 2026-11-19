const api = require('../../utils/api');

Page({
  data: { id: null, name: "", phone: "", address: "", detail: "", isDefault: false },
  onLoad(q) {
    if (q.id) {
      this.setData({ id: q.id });
      api.getAddresses().then(list => {
        const arr = list || [];
        const a = arr.find(x => x.id == q.id);
        if (a) {
          this.setData({ name: a.name, phone: a.phone, address: a.address, detail: a.detail || "", isDefault: !!a.isDefault });
        }
      }).catch(() => {});
    }
  },
  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },
  onDefaultChange(e) { this.setData({ isDefault: e.detail.value }); },
  onSave() {
    const { id, name, phone, address, detail, isDefault } = this.data;
    if (!name || !phone || !address) { wx.showToast({ title: "请填写完整", icon: "none" }); return; }
    if (!/^1[3-9]\d{9}$/.test(String(phone).trim())) { wx.showToast({ title: "手机号格式不正确", icon: "none" }); return; }
    const payload = { name, phone, address, detail, isDefault };
    const p = id ? api.updateAddress(id, payload) : api.addAddress(payload);
    p.then(() => { wx.showToast({ title: "保存成功" }); wx.navigateBack(); }).catch(() => { wx.navigateBack(); });
  }
});
