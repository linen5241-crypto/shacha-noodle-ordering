const db = require('../config/db');

async function list(req, res) {
  // dishCount = 该分类「在售」菜品数。
  // 顾客端据此隐藏空分类（否则点进去是白页）；后台/商家端仍显示全部分类，
  // 方便先建分类再慢慢加菜。
  const [rows] = await db.query(
    `SELECT c.id, c.name, c.sort,
            COUNT(CASE WHEN d.status = 'on' THEN 1 END) AS dishCount
       FROM categories c
       LEFT JOIN dishes d ON d.category_id = c.id
      GROUP BY c.id, c.name, c.sort
      ORDER BY c.sort ASC, c.id ASC`
  );
  return res.json({
    code: 0,
    data: rows.map((r) => ({ id: r.id, name: r.name, sort: r.sort, dishCount: Number(r.dishCount) || 0 })),
    message: 'ok'
  });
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

/**
 * 分类上移/下移。
 * 和菜品排序同一套做法：取出全部分类按当前顺序，与邻居交换后整体重新编号 1..n，
 * 这样历史数据 sort 有重复/空洞也能顺手修正。顾客端分类栏的顺序就是这个 sort。
 */
async function move(req, res) {
  const id = Number(req.params.id);
  const direction = String((req.body || {}).direction || '');
  if (!['up', 'down'].includes(direction)) {
    return res.status(400).json({ code: 400, message: "direction must be 'up' or 'down'" });
  }

  const [rows] = await db.query('SELECT id FROM categories WHERE id = ?', [id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'category not found' });

  const [list] = await db.query('SELECT id FROM categories ORDER BY sort ASC, id ASC');
  const ids = list.map((r) => r.id);
  const idx = ids.indexOf(id);
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || target < 0 || target >= ids.length) {
    return res.json({ code: 0, data: { moved: false, reason: '已到边界' }, message: 'ok' });
  }
  [ids[idx], ids[target]] = [ids[target], ids[idx]];

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < ids.length; i++) {
      await conn.query('UPDATE categories SET sort = ? WHERE id = ?', [i + 1, ids[i]]);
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

/** 一次性把某个分类挪到最末（商家常用「饮品放最后」） */
async function moveToEnd(req, res) {
  const id = Number(req.params.id);
  const [rows] = await db.query('SELECT id FROM categories WHERE id = ?', [id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'category not found' });
  const [list] = await db.query('SELECT id FROM categories ORDER BY sort ASC, id ASC');
  const ids = list.map((r) => r.id).filter((x) => x !== id);
  ids.push(id);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < ids.length; i++) {
      await conn.query('UPDATE categories SET sort = ? WHERE id = ?', [i + 1, ids[i]]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  return res.json({ code: 0, data: { order: ids }, message: 'ok' });
}

module.exports = { list, create, update, remove, move, moveToEnd };
