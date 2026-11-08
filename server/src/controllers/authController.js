const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const wxpay = require('../services/wxpay');

function sign(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
}

async function wxLogin(req, res) {
  const { code } = req.body || {};
  if (!code) return res.status(400).json({ code: 400, message: 'code is required' });

  let openid = code;
  try {
    const session = await wxpay.code2session(code);
    if (session && session.openid) openid = session.openid;
  } catch (e) {
    // fall back to code as openid in mock mode
  }

  const [rows] = await db.query('SELECT * FROM users WHERE openid = ?', [openid]);
  let user;
  if (rows.length) {
    user = rows[0];
  } else {
    const [result] = await db.query(
      'INSERT INTO users (openid, nickname, avatar, phone) VALUES (?, ?, ?, ?)',
      [openid, '微信用户', null, null]
    );
    user = { id: result.insertId, openid: openid, nickname: '微信用户', avatar: null, phone: null };
  }

  const token = sign({ id: user.id, role: 'user' });
  return res.json({
    code: 0,
    data: { token, user: { id: user.id, nickname: user.nickname, avatar: user.avatar, phone: user.phone } },
    message: 'ok'
  });
}

async function bindPhone(req, res) {
  const { code } = req.body || {};
  if (!code) return res.status(400).json({ code: 400, message: 'code is required' });
  const phone = '13800138000';
  await db.query('UPDATE users SET phone = ? WHERE id = ?', [phone, req.user.id]);
  return res.json({ code: 0, data: { phone }, message: 'ok' });
}

async function me(req, res) {
  const [rows] = await db.query('SELECT id, nickname, avatar, phone FROM users WHERE id = ?', [req.user.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'User not found' });
  return res.json({ code: 0, data: rows[0], message: 'ok' });
}

async function adminLogin(req, res) {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ code: 400, message: 'username and password are required' });
  }
  const [rows] = await db.query('SELECT * FROM admins WHERE username = ?', [username]);
  if (!rows.length) return res.status(401).json({ code: 401, message: 'Invalid credentials' });
  const admin = rows[0];
  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) return res.status(401).json({ code: 401, message: 'Invalid credentials' });

  const token = sign({ id: admin.id, role: 'admin' });
  return res.json({
    code: 0,
    data: { token, admin: { id: admin.id, username: admin.username } },
    message: 'ok'
  });
}

module.exports = { wxLogin, bindPhone, me, adminLogin };
