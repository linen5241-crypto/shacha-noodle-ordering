const api = require('../../utils/api');

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p2 = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}

Page({
  data: { points: 0, levelName: '', list: [] },
  onShow() {
    api.getMemberSummary().then((m) => {
      if (m) this.setData({ points: m.points || 0, levelName: m.levelName || '' });
    }).catch(() => {});
    api.getPoints().then((list) => {
      this.setData({ list: (list || []).map((i) => Object.assign({}, i, { createdAtText: fmtTime(i.createdAt) })) });
    }).catch(() => {});
  }
});
