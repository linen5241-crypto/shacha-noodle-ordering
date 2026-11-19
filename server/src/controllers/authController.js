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
 * POST /auth/bind-phone  body:{code}
 *
 * 原本这里把手机号写死成 13800138000（占位实现），谁调用都会变成这个号，
 * 等于把「绑定手机号」做成假的。现在明确返回未接入，等主体认证后换用
 * 微信「手机号快速验证组件」（wx.getPhoneNumber → 服务端换手机号）再实现。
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

module.exports = { wxLogin, bindPhone, me, adminLogin };
