import { useEffect, useRef, useState } from 'react';
import api from '../api.js';

const STATUS_LABELS = {
  pending: '待支付',
  paid: '待接单',
  accepted: '已接单',
  preparing: '制作中',
  ready: '待取餐/待配送',
  delivering: '配送中',
  completed: '已完成',
  cancelled: '已取消'
};

const TYPE_LABELS = {
  dinein: '堂食',
  pickup: '外带自取',
  delivery: '外卖配送'
};

function typeLabel(t) {
  return TYPE_LABELS[t] || t || '-';
}

const STATUSES = ['all', 'paid', 'accepted', 'preparing', 'ready', 'delivering', 'completed', 'cancelled'];
const NEXT_STATUSES = ['paid', 'accepted', 'preparing', 'ready', 'delivering', 'completed', 'cancelled'];

function normalize(res) {
  const d = res.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d && d.data)) return d.data;
  if (Array.isArray(d && d.data && d.data.list)) return d.data.list;
  if (Array.isArray(d && d.list)) return d.list;
  return [];
}

function fmt(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

export default function Orders() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const timerRef = useRef(null);

  const load = async (silent) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = filter === 'all' ? { pageSize: 100 } : { status: filter, pageSize: 100 };
      const res = await api.get('/api/v1/admin/orders', { params });
      setItems(normalize(res));
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    timerRef.current = setInterval(() => load(true), 15000);
    return () => clearInterval(timerRef.current);
  }, [filter]);

  const openDetail = async (id) => {
    setDetailLoading(true);
    try {
      const res = await api.get('/api/v1/admin/orders/' + id);
      setDetail(res.data && (res.data.data || res.data));
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateStatus = async (id, status) => {
    setError('');
    try {
      await api.put('/api/v1/admin/orders/' + id + '/status', { status });
      if (detail && (detail.id || detail.orderId) === id) {
        setDetail({ ...detail, status });
      }
      load(true);
    } catch (e) {
      setError((e.response && e.response.data && e.response.data.message) || e.message);
    }
  };

  return (
    <div>
      <div className="page-head">
        <h2>订单管理</h2>
        <button onClick={() => load()}>刷新</button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="filter-bar">
        {STATUSES.map((s) => (
          <button key={s} className={filter === s ? 'active' : ''} onClick={() => setFilter(s)}>
            {s === 'all' ? '全部' : (STATUS_LABELS[s] || s)}
          </button>
        ))}
      </div>
      {loading ? <div className="loading">加载中...</div> : (
        <table className="table">
          <thead>
            <tr><th>订单号</th><th>类型</th><th>桌号</th><th>状态</th><th>金额</th><th>商品数</th><th>下单时间</th><th>操作</th></tr>
          </thead>
          <tbody>
            {items.map((o) => {
              const id = o.orderId || o.id;
              const isNew = o.createdAt && (Date.now() - new Date(o.createdAt).getTime() < 120000);
              return (
                <tr key={id} className={isNew ? 'row-new' : ''}>
                  <td data-label="订单号">{o.orderNo || id}</td>
                  <td data-label="类型"><span className={'badge badge-type-' + o.fulfillmentType}>{typeLabel(o.fulfillmentType)}</span></td>
                  <td data-label="桌号" className="table-no">{o.tableNo || '-'}</td>
                  <td data-label="状态"><span className={'badge badge-' + o.status}>{STATUS_LABELS[o.status] || o.status}</span></td>
                  <td data-label="金额" className="money">¥{Number(o.totalAmount || 0).toFixed(2)}</td>
                  <td data-label="商品数">{o.itemsCount != null ? o.itemsCount : '-'}</td>
                  <td data-label="下单时间">{fmt(o.createdAt)}</td>
                  <td data-label="操作" className="cell-actions">
                    <button onClick={() => openDetail(id)}>详情</button>
                    <select value={o.status} onChange={(e) => updateStatus(id, e.target.value)}>
                      {NEXT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!loading && !items.length && <div className="empty">暂无订单</div>}

      {detail && (
        <div className="drawer-backdrop" onClick={() => setDetail(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <h3>订单详情</h3>
            {detailLoading ? <div className="loading">加载中...</div> : (
              <div>
                <p><b>订单号：</b>{detail.orderNo}</p>
                <p><b>状态：</b>{STATUS_LABELS[detail.status] || detail.status}</p>
                <p><b>类型：</b>{typeLabel(detail.fulfillmentType)}</p>
                {detail.tableNo && <p><b>桌号：</b><span className="table-no">{detail.tableNo}</span></p>}
                {detail.addressText && <p><b>地址：</b>{detail.addressText}</p>}
                <p><b>电话：</b>{detail.phone || '-'}</p>
                {detail.remark && <p><b>备注：</b>{detail.remark}</p>}
                <p><b>商品金额：</b>¥{(Number(detail.totalAmount || 0) - Number(detail.deliveryFee || 0) + Number(detail.discountAmount || 0)).toFixed(2)}</p>
                {Number(detail.discountAmount || 0) > 0 && <p><b>会员优惠：</b>-¥{Number(detail.discountAmount).toFixed(2)}</p>}
                <p><b>配送费：</b>¥{Number(detail.deliveryFee || 0).toFixed(2)}</p>
                <p><b>合计：</b><span className="money">¥{Number(detail.totalAmount || 0).toFixed(2)}</span></p>
                {Array.isArray(detail.items) && (
                  <table className="table">
                    <thead><tr><th>商品</th><th>规格</th><th>数量</th><th>单价</th></tr></thead>
                    <tbody>
                      {detail.items.map((it, i) => (
                        <tr key={i}>
                          <td data-label="商品">{it.dishName || it.name || '-'}</td>
                          <td data-label="规格">{it.spec || '-'}</td>
                          <td data-label="数量">{it.qty || it.quantity || 1}</td>
                          <td data-label="单价">¥{Number(it.price || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="form-actions">
                  <select value={detail.status} onChange={(e) => updateStatus(detail.id || detail.orderId, e.target.value)}>
                    {NEXT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                  </select>
                  <button onClick={() => setDetail(null)}>关闭</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
