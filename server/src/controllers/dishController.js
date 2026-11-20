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
    status: row.status,
    sortOrder: row.sort_order
  };
}

async function list(req, res) {
  const { categoryId, keyword } = req.query;
  let sql = 'SELECT * FROM dishes WHERE 1=1';
  const params = [];
  if (categoryId) { sql += ' AND category_id = ?'; params.push(categoryId); }
  if (keyword) { sql += ' AND name LIKE ?'; params.push(`%${keyword}%`); }
  // 商家可上下移动菜品，所以按 sort_order 展示。
  // sort_order 是「分类内序号」（每个分类都从 1 开始），因此先按分类再按序号，
  // 否则后台「全部菜品」列表会把不同分类的菜交错排在一起。
  sql += ' ORDER BY category_id ASC, sort_order ASC, id ASC';
  const [rows] = await db.query(sql, params);
  return res.json({ code: 0, data: rows.map(mapDish), message: 'ok' });
}

/**
 * 顾客端菜品列表：只返回「上架」的菜品。
 * 之前这里和后台共用 list()，导致商家把菜下架后，顾客端照样看得到、也能下单。
 */
async function listPublic(req, res) {
  const { categoryId, keyword } = req.query;
  let sql = "SELECT * FROM dishes WHERE status = 'on'";
  const params = [];
  if (categoryId) { sql += ' AND category_id = ?'; params.push(categoryId); }
  if (keyword) { sql += ' AND name LIKE ?'; params.push(`%${keyword}%`); }
  sql += ' ORDER BY category_id ASC, sort_order ASC, id ASC';
  const [rows] = await db.query(sql, params);
  return res.json({ code: 0, data: rows.map(mapDish), message: 'ok' });
}

async function create(req, res) {
  const { name, price, image, description, categoryId, specs = [], stock = 0, status = 'on' } = req.body || {};
  if (!name || price == null || !categoryId) {
    return res.status(400).json({ code: 400, message: 'name, price and categoryId are required' });
  }
  // 新菜默认排在该分类末尾
  const [maxRows] = await db.query(
    'SELECT IFNULL(MAX(sort_order), 0) AS m FROM dishes WHERE category_id = ?',
    [categoryId]
  );
  const nextSort = Number(maxRows[0].m) + 1;
  const [r] = await db.query(
    'INSERT INTO dishes (name, price, image, description, category_id, specs, stock, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [name, Number(price), image || null, description || null, categoryId, JSON.stringify(specs), Number(stock), status, nextSort]
  );
  return res.status(201).json({ code: 0, data: { id: r.insertId, sortOrder: nextSort }, message: 'ok' });
}

/**
 * 菜品上移/下移（同一分类内）。
 * 做法：取出该分类的全部菜品按当前顺序，和邻居交换位置后整体重新编号，
 * 这样即使历史数据 sort_order 有空洞/重复也能被顺带修正。
 */
async function move(req, res) {
  const id = Number(req.params.id);
  const direction = String((req.body || {}).direction || '');
  if (!['up', 'down'].includes(direction)) {
    return res.status(400).json({ code: 400, message: "direction must be 'up' or 'down'" });
  }

  const [rows] = await db.query('SELECT id, category_id FROM dishes WHERE id = ?', [id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'dish not found' });

  const [list] = await db.query(
    'SELECT id FROM dishes WHERE category_id <=> ? ORDER BY sort_order ASC, id ASC',
    [rows[0].category_id]
  );
  const ids = list.map((r) => r.id);
  const idx = ids.indexOf(id);
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || target < 0 || target >= ids.length) {
    // 已经在最前/最后，不算错误
    return res.json({ code: 0, data: { moved: false, reason: '已到边界' }, message: 'ok' });
  }
  [ids[idx], ids[target]] = [ids[target], ids[idx]];

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < ids.length; i++) {
      await conn.query('UPDATE dishes SET sort_order = ? WHERE id = ?', [i + 1, ids[i]]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  return res.json({ code: 0, data: { moved: true, order: ids }, message: 'ok' });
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

module.exports = { list, listPublic, create, update, remove, updateStatus, move };
