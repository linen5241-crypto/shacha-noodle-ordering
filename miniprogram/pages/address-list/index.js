const api = require('../../utils/api');

Page({
  data: { list: [] },
  onShow() { this.load(); },
  load() {
    api.getAddresses().then(l => { this.setData({ list: l || [] }); }).catch(()=>{});
    if (!this.data.list.length) {
      this.setData({ list: [{id:1,name:'张三',phone:'13800000000',address:'某某街1号',detail:'301',isDefault:true}] });
    }
  },
  onAdd() { wx.navigateTo({ url: '/pages/address-edit/index' }); },
  onEdit(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/address-edit/index?id=' + id });
  },
  onDelete(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({ title:'删除', content:'确认删除？', success: r=>{
      if (r.confirm) {
        api.deleteAddress(id).then(()=>this.load()).catch(()=>{});
      }
    }});
  },
  onSetDefault(e) {
    const id = e.currentTarget.dataset.id;
    const addr = this.data.list.find(a=>a.id===id);
    if (addr) {
      addr.isDefault = true;
      api.updateAddress(id, addr).then(()=>this.load()).catch(()=>{});
    }
  }
});
