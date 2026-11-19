const db = require('../config/db');

async function list(req, res) {
  const [rows] = await db.query('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]);
  return res.json({ code: 0, data: rows.map(mapAddress), message: 'ok' });
}

// 与下单接口保持一致：11 位、1 开头
const PHONE_RE = /^1[3-9]\d{9}$/;

function mapAddress(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    detail: row.detail,
    isDefault: Boolean(row.is_default)
  };
}

async function create(req, res) {
  const { name, phone, address, detail, isDefault = false } = req.body || {};
  if (!name || !phone || !address) {
    return res.status(400).json({ code: 400, message: 'name, phone and address are required' });
  }
  if (!PHONE_RE.test(String(phone).trim())) {
    return res.status(400).json({ code: 400, message: '手机号格式不正确' });
  }
  if (isDefault) {
    await db.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
  }
  const [r] = await db.query(
    'INSERT INTO addresses (user_id, name, phone, address, detail, is_default) VALUES (?, ?, ?, ?, ?, ?)',
    [req.user.id, name, phone, address, detail || null, isDefault ? 1 : 0]
  );
  return res.status(201).json({ code: 0, data: { id: r.insertId }, message: 'ok' });
}

async function update(req, res) {
  const { id } = req.params;
  const body = req.body || {};
  const [rows] = await db.query('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'Address not found' });

  if (body.phone !== undefined && !PHONE_RE.test(String(body.phone).trim())) {
    return res.status(400).json({ code: 400, message: '手机号格式不正确' });
  }
  if (body.isDefault) {
    await db.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
  }
  const fields = [];
  const values = [];
  const map = { name: 'name', phone: 'phone', address: 'address', detail: 'detail' };
  for (const [key, column] of Object.entries(map)) {
    if (body[key] !== undefined) { fields.push(`${column} = ?`); values.push(body[key]); }
  }
  if (body.isDefault !== undefined) { fields.push('is_default = ?'); values.push(body.isDefault ? 1 : 0); }
  if (fields.length) {
    values.push(id, req.user.id);
    await db.query(`UPDATE addresses SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`, values);
  }
  return res.json({ code: 0, data: { id: Number(id) }, message: 'ok' });
}

async function remove(req, res) {
  await db.query('DELETE FROM addresses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  return res.json({ code: 0, data: null, message: 'ok' });
}

module.exports = { list, create, update, remove };
