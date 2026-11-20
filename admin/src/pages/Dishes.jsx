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

// 服务端与小程序统一使用 'on' / 'off'（orderService 校验 status !== 'on' 即不可下单）
const STATUS_ON = 'on';
const STATUS_OFF = 'off';
const statusText = (s) => (s === STATUS_ON ? '上架中' : '已下架');

const EMPTY_FORM = { name: '', description: '', price: '', categoryId: '', image: '', status: STATUS_ON };

export default function Dishes() {
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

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

  const reset = () => { setEditingId(null); setForm(EMPTY_FORM); };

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
      categoryId: d.categoryId || '',
      image: d.image || d.imageUrl || '',
      // 兼容历史数据里可能出现的 available
      status: d.status === STATUS_OFF || d.status === 'unavailable' ? STATUS_OFF : STATUS_ON
    });
  };

  const del = async (id) => {
    if (!window.confirm('确定删除这个菜品？删除后不可恢复。')) return;
    try { await api.delete('/api/v1/admin/dishes/' + id); load(); }
    catch (e) { setError((e.response && e.response.data && e.response.data.message) || e.message); }
  };

  const toggle = async (d) => {
    const id = d.id || d._id;
    const isOn = d.status === STATUS_ON;
    const next = isOn ? STATUS_OFF : STATUS_ON;
    setError('');
    try {
      await api.patch('/api/v1/admin/dishes/' + id + '/status', { status: next });
      load();
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    }
  };

  // 菜品上下移动：顺序只在同一分类内生效，顾客端看到的就是这个顺序
  const move = async (d, direction) => {
    const id = d.id || d._id;
    setError('');
    try {
      const res = await api.post('/api/v1/admin/dishes/' + id + '/move', { direction });
      // axios: res.data 是 { code, data, message }
      const body = res && res.data && res.data.data;
      if (body && body.moved === false) setError(body.reason || '已经到边界了');
      load();
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    }
  };

  const catName = (d) => {
    const id = d.categoryId;
    const hit = cats.find((c) => String(c.id || c._id) === String(id));
    if (hit) return hit.name || hit.title;
    if (d.category && (d.category.name || d.category.title)) return d.category.name || d.category.title;
    return d.categoryName || (id ? '分类 ' + id : '-');
  };

  return (
    <div>
      <div className="page-head">
        <h2>菜品管理</h2>
        <button onClick={load}>刷新</button>
      </div>
      {error && <div className="error">{error}</div>}

      <form className="form-card" onSubmit={submit}>
        <h3>{editingId ? '编辑菜品' : '新增菜品'}</h3>
        <div className="form-grid">
          <label>名称<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></label>
          <label>价格（元）<input type="number" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label>
          <label>分类
            <select value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">-- 不指定 --</option>
              {cats.map(c => <option key={c.id || c._id} value={c.id || c._id}>{c.name || c.title}</option>)}
            </select>
          </label>
          <label>状态
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
              <option value={STATUS_ON}>上架中</option>
              <option value={STATUS_OFF}>已下架</option>
            </select>
          </label>
          <label className="full">图片路径<input value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} placeholder="/images/dishes/xxx.jpg" /></label>
          <label className="full">描述<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        </div>
        <div className="form-actions">
          <button type="submit">{editingId ? '保存' : '创建'}</button>
          {editingId && <button type="button" onClick={reset}>取消</button>}
        </div>
      </form>

      {loading ? <div className="loading">加载中…</div> : (
        <table className="table">
          <thead><tr><th>名称</th><th>价格</th><th>分类</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {items.map(d => {
              const id = d.id || d._id;
              const isOn = d.status === STATUS_ON;
              return (
                <tr key={id}>
                  <td data-label="名称"><strong>{d.name || d.title}</strong></td>
                  <td data-label="价格" className="money">¥{Number(d.price || 0).toFixed(2)}</td>
                  <td data-label="分类">{catName(d)}</td>
                  <td data-label="状态">
                    <span className={'badge ' + (isOn ? 'badge-ready' : 'badge-cancelled')}>{statusText(d.status)}</span>
                  </td>
                  <td data-label="操作" className="cell-actions">
                    <button onClick={() => move(d, 'up')} title="上移一位">↑</button>
                    <button onClick={() => move(d, 'down')} title="下移一位">↓</button>
                    <button onClick={() => toggle(d)}>{isOn ? '下架' : '上架'}</button>
                    <button onClick={() => edit(d)}>编辑</button>
                    <button className="danger" onClick={() => del(id)}>删除</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!loading && !items.length && <div className="empty">还没有菜品</div>}
    </div>
  );
}
