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

  // 分类上移/下移：顾客端左侧分类栏就是按这个顺序显示的
  const move = async (id, direction) => {
    setError('');
    try {
      const res = await api.post('/api/v1/admin/categories/' + id + '/move', { direction });
      const body = res && res.data && res.data.data;
      if (body && body.moved === false) setError(body.reason || '已经到边界了');
      load();
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    }
  };

  const moveToEnd = async (id) => {
    setError('');
    try { await api.post('/api/v1/admin/categories/' + id + '/move-end'); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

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
          <thead><tr><th>顺序</th><th>名称</th><th>菜品数</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((c, i) => {
              const id = c.id || c._id;
              return (
                <tr key={id}>
                  <td data-label="顺序">{i + 1}</td>
                  <td data-label="名称"><strong>{c.name || c.title}</strong></td>
                  <td data-label="菜品数">{countOf(id)}</td>
                  <td data-label="操作" className="cell-actions">
                    <button onClick={() => move(id, 'up')} title="上移一位">↑</button>
                    <button onClick={() => move(id, 'down')} title="下移一位">↓</button>
                    <button onClick={() => moveToEnd(id)} title="移到最下方">移到底部</button>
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
