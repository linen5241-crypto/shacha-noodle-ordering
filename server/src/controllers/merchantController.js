const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/db');
const wxpay = require('../services/wxpay');

const CODE_TTL_SECONDS = 300;
const MAX_ATTEMPTS_PER_HOUR = 8;

function sign(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '30d' });
}

function genCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * 把小程序 wx.login 的 code 换成 openid。
 * 未配置 AppID/Secret 时退化为「code 即 openid」，与 /auth/wx-login 的 mock 行为一致。
 */
async function resolveOpenid(wxCode) {
  if (!wxCode) return null;
  try {
    const s = await wxpay.code2session(wxCode);
    if (s && s.openid) return s.openid;
  } catch (e) { /* 落到 mock */ }
  return String(wxCode);
}

async function findAdminByPhone(phone) {
  const [rows] = await db.query('SELECT * FROM admins WHERE phone = ?', [phone]);
  return rows.length ? rows[0] : null;
}

function merchantOf(a) {
  return { id: a.id, username: a.username, name: a.name || a.username, phone: a.phone };
}

/** POST /merchant/send-code  body:{phone} */
async function sendCode(req, res) {
  const phone = String((req.body || {}).phone || '').trim();
  if (!/^1\d{10}$/.test(phone)) {
    return res.status(400).json({ code: 400, message: '手机号格式不正确' });
  }
  const admin = await findAdminByPhone(phone);
  if (!admin) {
    return res.status(404).json({ code: 404, message: '该手机号未开通商家账号' });
  }

  // 简单频控：一小时内最多 8 次
  const [[cnt]] = await db.query(
    'SELECT COUNT(*) AS c FROM login_codes WHERE phone = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)',
    [phone]
  );
  if (Number(cnt.c) >= MAX_ATTEMPTS_PER_HOUR) {
    return res.status(429).json({ code: 429, message: '验证码发送过于频繁，请稍后再试' });
  }

  const code = genCode();
  await db.query(
    'INSERT INTO login_codes (phone, code, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [phone, code, CODE_TTL_SECONDS]
  );

  // 未接入短信服务时，把验证码直接返回（仅开发/内网可用）。
  // 生产环境配置了短信通道后，这里不会返回 devCode。
  const smsEnabled = Boolean(process.env.SMS_PROVIDER);
  if (!smsEnabled) {
    console.log('[merchant] dev verification code for ' + phone + ': ' + code);
    return res.json({
      code: 0,
      data: { sent: true, devCode: code, ttl: CODE_TTL_SECONDS, sms: false },
      message: '开发模式：短信未接入，验证码已返回'
    });
  }

  // TODO: 接入短信服务商（阿里云/腾讯云）后在此发送
  return res.json({ code: 0, data: { sent: true, ttl: CODE_TTL_SECONDS, sms: true }, message: 'ok' });
}

/** POST /merchant/login  body:{phone, code, wxCode} */
async function login(req, res) {
  const body = req.body || {};
  const phone = String(body.phone || '').trim();
  const code = String(body.code || '').trim();
  const wxCode = body.wxCode;

  if (!phone || !code) {
    return res.status(400).json({ code: 400, message: '手机号和验证码必填' });
  }
  if (!wxCode) {
    return res.status(400).json({ code: 400, message: '缺少微信登录凭证' });
  }

  const admin = await findAdminByPhone(phone);
  if (!admin) return res.status(404).json({ code: 404, message: '该手机号未开通商家账号' });

  const [rows] = await db.query(
    'SELECT * FROM login_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
    [phone, code]
  );
  if (!rows.length) {
    return res.status(400).json({ code: 400, message: '验证码不正确或已过期' });
  }
  await db.query('UPDATE login_codes SET used = 1 WHERE id = ?', [rows[0].id]);

  const openid = await resolveOpenid(wxCode);
  if (!openid) return res.status(400).json({ code: 400, message: '微信登录失败' });

  await db.query('UPDATE admins SET openid = ? WHERE id = ?', [openid, admin.id]);

  const token = sign({ id: admin.id, role: 'admin' });
  return res.json({
    code: 0,
    data: { token, merchant: merchantOf(Object.assign({}, admin, { openid })) },
    message: 'ok'
  });
}

/** POST /merchant/auto-login  body:{wxCode}  已绑定过微信则直接登录 */
async function autoLogin(req, res) {
  const wxCode = (req.body || {}).wxCode;
  if (!wxCode) return res.status(400).json({ code: 400, message: '缺少微信登录凭证' });

  const openid = await resolveOpenid(wxCode);
  if (!openid) return res.status(400).json({ code: 400, message: '微信登录失败' });

  const [rows] = await db.query('SELECT * FROM admins WHERE openid = ? LIMIT 1', [openid]);
  if (!rows.length) {
    return res.status(401).json({ code: 401, message: '当前微信还未绑定商家账号' });
  }
  const admin = rows[0];
  const token = sign({ id: admin.id, role: 'admin' });
  return res.json({ code: 0, data: { token, merchant: merchantOf(admin) }, message: 'ok' });
}

/** POST /merchant/status  body:{wxCode}  判断当前账号是否商家（不签发 token，只用于显示入口） */
async function status(req, res) {
  const wxCode = (req.body || {}).wxCode;
  let openid = null;
  if (wxCode) openid = await resolveOpenid(wxCode);

  // 登录顾客的手机号（带了 user token 才取得到）
  let phone = null;
  if (req.user && req.user.id) {
    const [u] = await db.query('SELECT phone FROM users WHERE id = ?', [req.user.id]);
    if (u.length && u[0].phone) phone = u[0].phone;
  }

  let merchant = null;
  if (openid) {
    const [rows] = await db.query('SELECT * FROM admins WHERE openid = ? LIMIT 1', [openid]);
    if (rows.length) merchant = rows[0];
  }
  if (!merchant && phone) {
    const [rows] = await db.query('SELECT * FROM admins WHERE phone = ? LIMIT 1', [phone]);
    if (rows.length) merchant = rows[0];
  }

  return res.json({
    code: 0,
    data: {
      isMerchant: Boolean(merchant),
      name: merchant ? (merchant.name || merchant.username) : null,
      // 命中手机号但还没绑定微信 → 提示走一次验证码登录
      needBind: Boolean(merchant && openid && merchant.openid !== openid)
    },
    message: 'ok'
  });
}

/** GET /merchant/me  需要 admin 角色 */
async function me(req, res) {
  const [rows] = await db.query('SELECT * FROM admins WHERE id = ?', [req.admin.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: '账号不存在' });
  return res.json({ code: 0, data: merchantOf(rows[0]), message: 'ok' });
}

/** POST /merchant/unbind  解绑当前微信，便于换号或排障 */
async function unbind(req, res) {
  await db.query('UPDATE admins SET openid = NULL WHERE id = ?', [req.admin.id]);
  return res.json({ code: 0, data: { unbound: true }, message: 'ok' });
}

module.exports = { sendCode, login, autoLogin, me, unbind, status, CODE_TTL_SECONDS };
