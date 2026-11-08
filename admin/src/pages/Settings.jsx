import { useEffect, useState } from 'react';
import api from '../api.js';

export default function Settings() {
  const [store, setStore] = useState(null);
  const [paymentQr, setPaymentQr] = useState('');
  const [paymentTip, setPaymentTip] = useState('');
  const [accepting, setAccepting] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const res = await api.get('/api/v1/store');
      const s = (res.data && (res.data.data || res.data)) || {};
      setStore(s);
      setPaymentQr(s.paymentQr || '');
      setPaymentTip(s.paymentTip || '');
      setAccepting(s.acceptingOrders !== false);
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const savePayment = async (e) => {
    e.preventDefault();
    setSaving(true); setError(''); setSaved('');
    try {
      await api.put('/api/v1/admin/store/payment', {
        paymentQr: paymentQr.trim(),
        paymentTip: paymentTip.trim()
      });
      setSaved('收款设置已保存');
      load();
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally { setSaving(false); }
  };

  const toggleAccepting = async (next) => {
    setError(''); setSaved('');
    try {
      await api.put('/api/v1/admin/store/accepting', { accepting: next });
      setAccepting(next);
      setSaved(next ? '已恢复接单' : '已暂停接单');
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    }
  };

  if (loading) return <div className="loading">加载中…</div>;

  return (
    <div>
      <div className="page-head">
        <h2>门店设置</h2>
        <button onClick={load}>刷新</button>
      </div>
      {error && <div className="error">{error}</div>}
      {saved && <div className="ok-tip">{saved}</div>}

      {store && (
        <div className="form-card">
          <h3>门店信息</h3>
          <p className="muted-line">名称：{store.name || '-'}</p>
          <p className="muted-line">电话：{store.phone || '-'}</p>
          <p className="muted-line">地址：{store.address || '-'}</p>
          <p className="muted-line">营业时间：{String(store.openTime || '').slice(0, 5)} – {String(store.closeTime || '').slice(0, 5)}</p>
          <p className="muted-line">配送费：¥{Number(store.deliveryFee || 0).toFixed(2)}　起送：¥{Number(store.minOrderAmount || 0).toFixed(2)}</p>
        </div>
      )}

      <div className="form-card">
        <h3>接单状态</h3>
        <p className="muted-line">关闭后顾客点单会看到「暂停接单」提示，且下单会被服务端拒绝。</p>
        <div className="form-actions">
          <button onClick={() => toggleAccepting(!accepting)}>
            {accepting ? '暂停接单' : '恢复接单'}
          </button>
          <span className="muted-line" style={{ alignSelf: 'center' }}>
            当前：{accepting ? '正在接单' : '已暂停接单'}
          </span>
        </div>
      </div>

      <form className="form-card" onSubmit={savePayment}>
        <h3>线下收款码</h3>
        <p className="muted-line">
          顾客提交订单后会看到这张收款码，<strong>长按识别</strong>即可付款。
          建议用微信「收款码」或「商家收款码」的截图。
        </p>
        <div className="form-grid">
          <label className="full">收款码图片地址
            <input
              value={paymentQr}
              onChange={(e) => setPaymentQr(e.target.value)}
              placeholder="https://... 或 /images/pay/qr.png"
            />
          </label>
          <label className="full">付款提示文案
            <input
              value={paymentTip}
              onChange={(e) => setPaymentTip(e.target.value)}
              placeholder="付款时请备注订单尾号，方便对账"
            />
          </label>
        </div>

        {paymentQr && (
          <div className="qr-preview">
            <img src={paymentQr} alt="收款码预览" />
            <span className="muted-line">预览（顾客看到的就是这张）</span>
          </div>
        )}

        <div className="form-actions">
          <button type="submit" disabled={saving}>{saving ? '保存中…' : '保存'}</button>
        </div>
      </form>
    </div>
  );
}
