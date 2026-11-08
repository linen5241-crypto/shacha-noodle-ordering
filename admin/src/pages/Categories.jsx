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
  const [dishes, setDishes] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [cr, dr] = await Promise.all([
        api.get('/api/v1/admin/categories'),
        api.get('/api/v1/admin/dishes')
      ]);
      setItems(normalize(cr));
      setDishes(normalize(dr));
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    try { await api.post('/api/v1/admin/categories', { name: name.trim() }); setName(''); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

  const del = async (id) => {
    const count = dishes.filter((d) => String(d.categoryId) === String(id)).length;
    const msg = count > 0
      ? '这个分类下还有 ' + count + ' 个菜品，删除分类后这些菜品会变成「未分类」。确定删除？'
      : '确定删除这个分类？';
    if (!window.confirm(msg)) return;
    try { await api.delete('/api/v1/admin/categories/' + id); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

  const countOf = (id) => dishes.filter((d) => String(d.categoryId) === String(id)).length;

  return (
    <div>
      <div className="page-head">
        <h2>分类管理</h2>
        <button onClick={load}>刷新</button>
      </div>
      {error && <div className="error">{error}</div>}

      <form className="inline-form" onSubmit={add}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="新分类名称，如「招牌推荐」" />
        <button type="submit">添加分类</button>
      </form>

      {loading ? <div className="loading">加载中…</div> : (
        <table className="table">
          <thead><tr><th>ID</th><th>名称</th><th>菜品数</th><th>操作</th></tr></thead>
          <tbody>
            {items.map(c => {
              const id = c.id || c._id;
              return (
                <tr key={id}>
                  <td data-label="ID">{id}</td>
                  <td data-label="名称"><strong>{c.name || c.title}</strong></td>
                  <td data-label="菜品数">{countOf(id)}</td>
                  <td data-label="操作" className="cell-actions">
                    <button className="danger" onClick={() => del(id)}>删除</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!loading && !items.length && <div className="empty">还没有分类</div>}
    </div>
  );
}
