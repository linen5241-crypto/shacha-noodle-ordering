import { useEffect, useState } from 'react';
import api from '../api.js';

function normalize(res) {
  const d = res.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d && d.data)) return d.data;
  if (Array.isArray(d && d.categories)) return d.categories;
  if (Array.isArray(d && d.items)) return d.items;
  return [];
}

export default function Categories() {
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { const res = await api.get('/api/v1/admin/categories'); setItems(normalize(res)); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try { await api.post('/api/v1/admin/categories', { name: name.trim() }); setName(''); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };
  const del = async (id) => {
    if (!confirm('Delete this category?')) return;
    try { await api.delete('/api/v1/admin/categories/' + id); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };
  return (
    <div>
      <h2>Categories</h2>
      {error && <div className="error">{error}</div>}
      <form className="inline-form" onSubmit={add}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="New category name" />
        <button>Add</button>
      </form>
      {loading ? <div className="loading">Loading...</div> : (
        <table className="table">
          <thead><tr><th>ID</th><th>Name</th><th></th></tr></thead>
          <tbody>
            {items.map(c => {
              const id = c.id || c._id;
              return (
                <tr key={id}>
                  <td>{id}</td>
                  <td>{c.name || c.title}</td>
                  <td><button className="danger" onClick={() => del(id)}>Delete</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
