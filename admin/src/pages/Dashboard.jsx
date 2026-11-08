import { useEffect, useState } from 'react';
import api from '../api.js';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/api/v1/admin/stats');
        setStats((res.data && (res.data.data || res.data)) || null);
      } catch (e) {
        setError((e.response && e.response.data && e.response.data.message) || e.message);
      } finally { setLoading(false); }
    })();
  }, []);
  if (loading) return <div className="loading">Loading...</div>;
  if (error) return <div className="error">{error}</div>;
  const entries = stats && typeof stats === 'object' ? Object.entries(stats) : [];
  return (
    <div>
      <h2>Dashboard</h2>
      <div className="cards">
        {entries.map(([k, v]) => (
          <div className="card" key={k}>
            <div className="card-title">{k}</div>
            <div className="card-value">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
