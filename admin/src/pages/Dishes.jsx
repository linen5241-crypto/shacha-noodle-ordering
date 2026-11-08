import { useEffect, useState } from 'react';
import api from '../api.js';

function normalize(res) {
  const d = res.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d && d.data)) return d.data;
  if (Array.isArray(d && d.dishes)) return d.dishes;
  if (Array.isArray(d && d.items)) return d.items;
  return [];
}
function normCats(res) {
  const d = res.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d && d.data)) return d.data;
  if (Array.isArray(d && d.categories)) return d.categories;
  if (Array.isArray(d && d.items)) return d.items;
  return [];
}

export default function Dishes() {
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', description: '', price: '', categoryId: '', image: '', status: 'available' });

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [dr, cr] = await Promise.all([
        api.get('/api/v1/admin/dishes'),
        api.get('/api/v1/admin/categories')
      ]);
      setItems(normalize(dr));
      setCats(normCats(cr));
    } catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const reset = () => { setEditingId(null); setForm({ name: '', description: '', price: '', categoryId: '', image: '', status: 'available' }); };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price) || 0,
      categoryId: form.categoryId || undefined,
      image: form.image.trim() || undefined,
      status: form.status
    };
    try {
      if (editingId) await api.put('/api/v1/admin/dishes/' + editingId, payload);
      else await api.post('/api/v1/admin/dishes', payload);
      reset(); load();
    } catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

  const edit = (d) => {
    setEditingId(d.id || d._id);
    setForm({
      name: d.name || d.title || '',
      description: d.description || '',
      price: d.price != null ? String(d.price) : '',
      categoryId: d.categoryId || d.category || (d.category && (d.category.id || d.category._id)) || '',
      image: d.image || d.imageUrl || '',
      status: d.status || 'available'
    });
  };

  const del = async (id) => {
    if (!confirm('Delete this dish?')) return;
    try { await api.delete('/api/v1/admin/dishes/' + id); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

  const toggle = async (d) => {
    const id = d.id || d._id;
    const cur = d.status;
    const available = cur === 'available' || cur === 'active' || cur === true || cur === 1;
    const next = available ? 'unavailable' : 'available';
    setError('');
    try {
      await api.patch('/api/v1/admin/dishes/' + id + '/status', { status: next });
    } catch (e) {
      try { await api.put('/api/v1/admin/dishes/' + id, { status: next }); }
      catch (e2) { setError((e2.response && e2.response.data && e2.response.data.message) || e2.message); return; }
    }
    load();
  };

  return (
    <div>
      <h2>Dishes</h2>
      {error && <div className="error">{error}</div>}
      <form className="form-card" onSubmit={submit}>
        <h3>{editingId ? 'Edit dish' : 'New dish'}</h3>
        <div className="form-grid">
          <label>Name<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></label>
          <label>Price<input type="number" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label>
          <label>Category
            <select value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">-- none --</option>
              {cats.map(c => <option key={c.id || c._id} value={c.id || c._id}>{c.name || c.title}</option>)}
            </select>
          </label>
          <label>Status
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
              <option value="available">available</option>
              <option value="unavailable">unavailable</option>
            </select>
          </label>
          <label className="full">Image URL<input value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} /></label>
          <label className="full">Description<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        </div>
        <div className="form-actions">
          <button type="submit">{editingId ? 'Save' : 'Create'}</button>
          {editingId && <button type="button" onClick={reset}>Cancel</button>}
        </div>
      </form>

      {loading ? <div className="loading">Loading...</div> : (
        <table className="table">
          <thead><tr><th>Name</th><th>Price</th><th>Category</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {items.map(d => {
              const id = d.id || d._id;
              return (
                <tr key={id}>
                  <td>{d.name || d.title}</td>
                  <td>{d.price}</td>
                  <td>{(d.category && (d.category.name || d.category.title)) || d.categoryName || d.categoryId || '-'}</td>
                  <td>
                    <button onClick={() => toggle(d)}>{d.status}</button>
                  </td>
                  <td>
                    <button onClick={() => edit(d)}>Edit</button>
                    <button className="danger" onClick={() => del(id)}>Delete</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
