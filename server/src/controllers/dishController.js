const db = require('../config/db');

function parseSpecs(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return []; }
  }
  return [];
}

function mapDish(row) {
  return {
    id: row.id,
    name: row.name,
    price: Number(row.price),
    image: row.image,
    description: row.description,
    categoryId: row.category_id,
    specs: parseSpecs(row.specs),
    stock: row.stock,
    sales: row.sales,
    status: row.status
  };
}

async function list(req, res) {
  const { categoryId, keyword } = req.query;
  let sql = 'SELECT * FROM dishes WHERE 1=1';
  const params = [];
  if (categoryId) { sql += ' AND category_id = ?'; params.push(categoryId); }
  if (keyword) { sql += ' AND name LIKE ?'; params.push(`%${keyword}%`); }
  sql += ' ORDER BY id ASC';
  const [rows] = await db.query(sql, params);
  return res.json({ code: 0, data: rows.map(mapDish), message: 'ok' });
}

async function create(req, res) {
  const { name, price, image, description, categoryId, specs = [], stock = 0, status = 'on' } = req.body || {};
  if (!name || price == null || !categoryId) {
    return res.status(400).json({ code: 400, message: 'name, price and categoryId are required' });
  }
  const [r] = await db.query(
    'INSERT INTO dishes (name, price, image, description, category_id, specs, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [name, Number(price), image || null, description || null, categoryId, JSON.stringify(specs), Number(stock), status]
  );
  return res.status(201).json({ code: 0, data: { id: r.insertId }, message: 'ok' });
}

async function update(req, res) {
  const { id } = req.params;
  const body = req.body || {};
  const fields = [];
  const values = [];
  const map = {
    name: 'name',
    price: 'price',
    image: 'image',
    description: 'description',
    categoryId: 'category_id',
    stock: 'stock',
    status: 'status'
  };
  for (const [key, column] of Object.entries(map)) {
    if (body[key] !== undefined) {
      fields.push(`${column} = ?`);
      values.push(key === 'price' || key === 'stock' ? Number(body[key]) : body[key]);
    }
  }
  if (body.specs !== undefined) {
    fields.push('specs = ?');
    values.push(JSON.stringify(body.specs));
  }
  if (!fields.length) return res.status(400).json({ code: 400, message: 'Nothing to update' });
  values.push(id);
  await db.query(`UPDATE dishes SET ${fields.join(', ')} WHERE id = ?`, values);
  return res.json({ code: 0, data: { id: Number(id) }, message: 'ok' });
}

async function remove(req, res) {
  await db.query('DELETE FROM dishes WHERE id = ?', [req.params.id]);
  return res.json({ code: 0, data: null, message: 'ok' });
}

async function updateStatus(req, res) {
  const { status } = req.body || {};
  if (!status) return res.status(400).json({ code: 400, message: 'status is required' });
  await db.query('UPDATE dishes SET status = ? WHERE id = ?', [status, req.params.id]);
  return res.json({ code: 0, data: { id: Number(req.params.id), status }, message: 'ok' });
}

module.exports = { list, create, update, remove, updateStatus };
