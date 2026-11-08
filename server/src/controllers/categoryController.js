const db = require('../config/db');

async function list(req, res) {
  const [rows] = await db.query('SELECT id, name, sort FROM categories ORDER BY sort ASC, id ASC');
  return res.json({ code: 0, data: rows, message: 'ok' });
}

async function create(req, res) {
  const { name, sort = 0 } = req.body || {};
  if (!name) return res.status(400).json({ code: 400, message: 'name is required' });
  const [r] = await db.query('INSERT INTO categories (name, sort) VALUES (?, ?)', [name, Number(sort)]);
  return res.status(201).json({ code: 0, data: { id: r.insertId, name, sort: Number(sort) }, message: 'ok' });
}

async function update(req, res) {
  const { id } = req.params;
  const { name, sort } = req.body || {};
  const fields = [];
  const values = [];
  if (name !== undefined) { fields.push('name = ?'); values.push(name); }
  if (sort !== undefined) { fields.push('sort = ?'); values.push(Number(sort)); }
  if (!fields.length) return res.status(400).json({ code: 400, message: 'Nothing to update' });
  values.push(id);
  await db.query(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`, values);
  return res.json({ code: 0, data: { id: Number(id) }, message: 'ok' });
}

async function remove(req, res) {
  await db.query('DELETE FROM categories WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, data: null, message: 'ok' });
}

module.exports = { list, create, update, remove };
