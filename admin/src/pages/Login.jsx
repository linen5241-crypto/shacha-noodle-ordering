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
        <h2>Admin Login</h2>
        <label>Username<input value={username} onChange={e => setUsername(e.target.value)} /></label>
        <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <div className="error">{error}</div>}
        <button disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
        <p className="hint">Default: admin / admin123</p>
      </form>
    </div>
  );
}
