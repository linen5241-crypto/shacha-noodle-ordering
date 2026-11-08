import { useEffect, useState } from 'react';
import api from '../api.js';

const METRICS = [
  { key: 'todayOrders', label: '今日订单', suffix: '单' },
  { key: 'todayRevenue', label: '今日营业额', prefix: '¥', money: true },
  { key: 'pendingCount', label: '待接单', suffix: '单' },
  { key: 'todayCompleted', label: '今日已完成', suffix: '单' }
];

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const res = await api.get('/api/v1/admin/stats');
      setStats((res.data && (res.data.data || res.data)) || null);
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const fmtValue = (m, v) => {
    if (v == null) return '—';
    if (m.money) return m.prefix + Number(v).toFixed(2);
    return String(v) + (m.suffix || '');
  };

  return (
    <div>
      <div className="page-head">
        <h2>今日概览</h2>
        <button onClick={load}>刷新</button>
      </div>
      {error && <div className="error">{error}</div>}
      {loading ? <div className="loading">加载中…</div> : (
        <div className="cards">
          {METRICS.filter((m) => !stats || stats[m.key] !== undefined).map((m) => (
            <div className="card" key={m.key}>
              <div className="card-title">{m.label}</div>
              <div className="card-value">{fmtValue(m, stats ? stats[m.key] : null)}</div>
            </div>
          ))}
        </div>
      )}
      {!loading && !error && !stats && <div className="empty">暂无数据</div>}
    </div>
  );
}
