const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const wxAuth = require('../services/wxAuth');
const sms = require('../services/sms');
const merchantNotify = require('../services/merchantNotify');

const CODE_TTL_SECONDS = 300;
const MAX_ATTEMPTS_PER_HOUR = 8;

function sign(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '30d' });
}

function genCode() {
  return String(crypto.randomInt(100000, 1000000));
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

  // 验证码通道优先级：短信（要钱）> 企业微信/钉钉/飞书群机器人（免费）> 开发模式
  // 店主没开短信服务时，验证码直接发到店里群里，谁值班谁看得到。
  if (sms.isConfigured()) {
    const r = await sms.sendCode(phone, code);
    if (!r.ok) {
      return res.status(502).json({ code: 502, message: '短信发送失败：' + (r.error || '未知原因') });
    }
    return res.json({
      code: 0,
      data: { sent: true, channel: 'sms', ttl: CODE_TTL_SECONDS, sms: true },
      message: '验证码已发送到手机'
    });
  }

  if (merchantNotify.isConfigured()) {
    const text = [
      '【商家登录验证码】',
      '手机号：' + phone,
      '验证码：' + code,
      '5 分钟内有效，用一次就作废。',
      '如非本人操作请忽略本条（说明有人在尝试登录商家端）。'
    ].join('\n');
    const sent = await merchantNotify.sendText(text).catch(() => false);
    if (!sent) {
      return res.status(502).json({ code: 502, message: '验证码推送失败（企业微信 webhook 不通），稍后再试' });
    }
    return res.json({
      code: 0,
      data: { sent: true, channel: 'webhook', ttl: CODE_TTL_SECONDS, sms: false },
      message: '验证码已发到企业微信群'
    });
  }

  console.log('[merchant] dev verification code for ' + phone + ': ' + code);
  return res.json({
    code: 0,
    data: { sent: true, channel: 'dev', devCode: code, ttl: CODE_TTL_SECONDS, sms: false },
    message: '开发模式：未配置短信/企业微信，验证码已返回'
  });
}

/**
 * POST /merchant/change-password  body:{oldPassword, newPassword}（需要商家 token）
 *
 * 「商家自行设置密码」：新账号没有密码时可以直接设；已有密码必须先验旧密码。
 */
async function changePassword(req, res) {
  const body = req.body || {};
  const oldPassword = String(body.oldPassword || '');
  const newPassword = String(body.newPassword || '');

  if (newPassword.length < 8) {
    return res.status(400).json({ code: 400, message: '新密码至少 8 位' });
  }
  if (newPassword.length > 64) {
    return res.status(400).json({ code: 400, message: '新密码太长（最多 64 位）' });
  }

  const [rows] = await db.query('SELECT * FROM admins WHERE id = ?', [req.user.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: '账号不存在' });
  const admin = rows[0];

  const hasPassword = Boolean(admin.password_hash && admin.password_hash.length > 10);
  if (hasPassword && !bcrypt.compareSync(oldPassword, admin.password_hash)) {
    return res.status(401).json({ code: 401, message: '原密码不正确' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  await db.query('UPDATE admins SET password_hash = ? WHERE id = ?', [hash, admin.id]);
  return res.json({ code: 0, data: { changed: true }, message: '密码已更新，下次用新密码登录' });
}

/**
 * POST /merchant/login-password  body:{phone, password}
 *
 * 商家用「手机号 + 密码」登录，不需要短信。
 * 密码就是网页后台那个 admins.password_hash，两边共用同一套密码，
 * 改了后台密码这里跟着变（scripts/set-admin-password.js）。
 */
async function loginWithPassword(req, res) {
  const body = req.body || {};
  const phone = String(body.phone || '').trim();
  const password = String(body.password || '');

  if (!/^1\d{10}$/.test(phone)) {
    return res.status(400).json({ code: 400, message: '手机号格式不正确' });
  }
  if (!password) {
    return res.status(400).json({ code: 400, message: '请输入密码' });
  }

  const admin = await findAdminByPhone(phone);
  if (!admin) {
    return res.status(404).json({ code: 404, message: '该手机号未开通商家账号' });
  }
  if (!admin.password_hash || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ code: 401, message: '手机号或密码不正确' });
  }

  const token = sign({ id: admin.id, role: 'admin' });
  return res.json({ code: 0, data: { token, merchant: merchantOf(admin) }, message: 'ok' });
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
  // wxCode 用于把当前微信绑定到商家账号；不传则只登录不绑定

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

  let openid = null;
  if (wxCode) {
    openid = await wxAuth.resolveOpenid(wxCode);
    if (!openid) {
      return res.status(400).json({ code: 400, message: '微信登录失败（code 无效或已过期）' });
    }
    await db.query('UPDATE admins SET openid = ? WHERE id = ?', [openid, admin.id]);
  }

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

  const openid = await wxAuth.resolveOpenid(wxCode);
  if (!openid) return res.status(401).json({ code: 401, message: '微信登录失败（code 无效或已过期）' });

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
  if (wxCode) openid = await wxAuth.resolveOpenid(wxCode);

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

module.exports = { sendCode, login, loginWithPassword, changePassword, autoLogin, me, unbind, status, CODE_TTL_SECONDS };
