const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const wxpay = require('../services/wxpay');
const wxAuth = require('../services/wxAuth');

function sign(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
}

async function wxLogin(req, res) {
  const { code } = req.body || {};
  if (!code) return res.status(400).json({ code: 400, message: 'code is required' });

  // 配了 AppSecret 就必须真换到 openid；换不到直接失败，不做兜底
  const openid = await wxAuth.resolveOpenid(code);
  if (!openid) {
    return res.status(401).json({ code: 401, message: '微信登录失败（code 无效或已过期）' });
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

/**
 * POST /auth/phone  body:{phone}
 *
 * 顾客手填的手机号存到 users.phone，下次点餐自动带出来，不用每次重填。
 * 这不等于「微信手机号验证」——只是记住用户自己填过的号码，
 * 做营销/风控时不要当成已验证身份。
 */
async function savePhone(req, res) {
  const phone = String((req.body || {}).phone || '').trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    return res.status(400).json({ code: 400, message: '手机号格式不正确' });
  }
  await db.query('UPDATE users SET phone = ? WHERE id = ?', [phone, req.user.id]);
  const [rows] = await db.query('SELECT id, nickname, avatar, phone FROM users WHERE id = ?', [req.user.id]);
  return res.json({ code: 0, data: rows[0] || { phone }, message: 'ok' });
}

/**
 * POST /auth/bind-phone  body:{code}
 *
 * 「绑定手机号」原本把手机号写死成 13800138000（占位实现），谁调用都会变成这个号。
 * 现在明确返回未接入；等主体认证后用微信「手机号快速验证组件」再实现。
 * 用户手填的号码走 /auth/phone。
 */
async function bindPhone(req, res) {
  return res.status(501).json({
    code: 501,
    message: '手机号绑定未接入：需要小程序主体认证后接微信「手机号快速验证组件」；当前请在结算页手填手机号'
  });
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

module.exports = { wxLogin, bindPhone, savePhone, me, adminLogin };
