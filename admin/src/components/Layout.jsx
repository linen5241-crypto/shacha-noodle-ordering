import { useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { clearToken } from '../auth.js';
import api from '../api.js';

const LAST_SEEN_KEY = 'lastSeenPaidOrderId';

function normalize(res) {
  const d = res.data;
  if (d && d.data && Array.isArray(d.data.list)) return d.data.list;
  if (Array.isArray(d && d.data)) return d.data;
  if (Array.isArray(d)) return d;
  return [];
}

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.12;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    setTimeout(() => { try { o.stop(); ctx.close(); } catch (e) {} }, 280);
  } catch (e) {}
}

export default function Layout() {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const lastSeenRef = useRef(Number(localStorage.getItem(LAST_SEEN_KEY) || 0));
  const initedRef = useRef(false);

  const poll = async () => {
    try {
      const res = await api.get('/api/v1/admin/orders', { params: { status: 'paid', pageSize: 50 } });
      const list = normalize(res);
      const maxId = list.reduce((m, o) => Math.max(m, Number(o.orderId || o.id || 0)), 0);
      if (!initedRef.current) {
        if (!lastSeenRef.current) lastSeenRef.current = maxId;
        initedRef.current = true;
        localStorage.setItem(LAST_SEEN_KEY, String(lastSeenRef.current));
        return;
      }
      const fresh = list.filter((o) => Number(o.orderId || o.id) > lastSeenRef.current);
      if (fresh.length) {
        lastSeenRef.current = maxId;
        localStorage.setItem(LAST_SEEN_KEY, String(maxId));
        setUnread((n) => n + fresh.length);
        beep();
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const o = fresh[0];
          new Notification('新订单 ¥' + Number(o.totalAmount || 0).toFixed(2), { body: '订单号 ' + (o.orderNo || '') });
        }
      }
    } catch (e) {}
  };

  useEffect(() => {
    poll();
    const t = setInterval(poll, 20000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.title = unread > 0 ? '(' + unread + ') 新订单 - 沙茶面商家' : '沙茶面 · 商家后台';
  }, [unread]);

  const askPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p === 'granted') beep();
  };

  const logout = () => { clearToken(); navigate('/login'); };
  const linkClass = ({ isActive }) => 'nav-link' + (isActive ? ' active' : '');
  const clearUnread = () => { setUnread(0); setNavOpen(false); };
  const closeNav = () => setNavOpen(false);

  return (
    <div className={'layout' + (navOpen ? ' nav-open' : '')}>
      {navOpen && <div className="drawer-backdrop-nav" onClick={closeNav} />}
      <aside className="sidebar">
        <div className="brand">沙茶面 · 商家后台</div>
        <nav>
          <NavLink to="/dashboard" className={linkClass} onClick={closeNav}>概览</NavLink>
          <NavLink to="/categories" className={linkClass} onClick={closeNav}>分类</NavLink>
          <NavLink to="/dishes" className={linkClass} onClick={closeNav}>菜品</NavLink>
          <NavLink to="/settings" className={linkClass} onClick={closeNav}>设置</NavLink>
          <NavLink to="/orders" className={linkClass} onClick={clearUnread}>
            订单 {unread > 0 && <span className="nav-badge">{unread}</span>}
          </NavLink>
        </nav>
        {perm !== 'granted' && perm !== 'unsupported' && (
          <button className="notify-btn" onClick={askPermission}>开启订单提醒</button>
        )}
        <button className="logout" onClick={logout}>退出登录</button>
      </aside>
      <main className="content">
        <header className="header">
          <button className="menu-toggle" onClick={() => setNavOpen((v) => !v)} aria-label="菜单">☰</button>
          <h1>商家管理后台</h1>
          {unread > 0 && <span className="nav-badge">{unread}</span>}
        </header>
        <div className="page"><Outlet /></div>
      </main>
    </div>
  );
}
