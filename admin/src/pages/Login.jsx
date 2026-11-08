import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api.js';
import { setToken } from '../auth.js';

export default function Login() {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await api.post('/api/v1/admin/login', { username, password });
      const token = res.data && (res.data.token || (res.data.data && res.data.data.token) || res.data.accessToken || (res.data.data && res.data.data.accessToken));
      if (!token) throw new Error('No token in response');
      setToken(token);
      navigate('/dashboard');
    } catch (err) {
      setError((err.response && err.response.data && err.response.data.message) || err.message || 'Login failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <h2>商家登录</h2>
        <label>账号<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" /></label>
        <label>密码<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {error && <div className="error">{error}</div>}
        <button disabled={loading}>{loading ? '登录中…' : '登录'}</button>
        <p className="hint">默认账号：admin / admin123</p>
      </form>
    </div>
  );
}
