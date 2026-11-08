const db = require('../config/db');

const LEVELS = [
  { level: 1, min: 0, discount: 1.0, name: '普通会员' },
  { level: 2, min: 500, discount: 0.98, name: '银卡会员' },
  { level: 3, min: 2000, discount: 0.95, name: '金卡会员' }
];

function levelOf(points) {
  let current = LEVELS[0];
  for (const l of LEVELS) if (points >= l.min) current = l;
  return current;
}

function nextLevel(points) {
  for (const l of LEVELS) if (points < l.min) return l;
  return null;
}

async function getUserLevel(conn, userId) {
  const [rows] = await (conn || db).query('SELECT points FROM users WHERE id = ?', [userId]);
  const points = rows.length ? Number(rows[0].points || 0) : 0;
  const cur = levelOf(points);
  return { points, level: cur.level, discount: cur.discount, levelName: cur.name };
}

async function awardForOrder(orderId) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!orders.length) throw Object.assign(new Error('Order not found'), { status: 404 });
    const order = orders[0];
    if (order.pay_status !== 'paid') throw Object.assign(new Error('Order not paid'), { status: 400 });

    const [existing] = await conn.query('SELECT COUNT(*) AS c FROM points_log WHERE order_id = ?', [orderId]);
    if (existing[0].c > 0) {
      const [u] = await conn.query('SELECT points FROM users WHERE id = ?', [order.user_id]);
      await conn.commit();
      return { pointsEarned: Number(order.points_earned || 0), points: u.length ? Number(u[0].points) : 0 };
    }

    const pointsEarned = Math.max(1, Math.floor(Number(order.total_amount)));
    const [users] = await conn.query('SELECT points, total_spent FROM users WHERE id = ? FOR UPDATE', [order.user_id]);
    const before = users.length ? Number(users[0].points || 0) : 0;
    const after = before + pointsEarned;
    const level = levelOf(after).level;
    const totalSpent = (users.length ? Number(users[0].total_spent || 0) : 0) + Number(order.total_amount);

    await conn.query('UPDATE users SET points = ?, level = ?, total_spent = ? WHERE id = ?', [after, level, totalSpent, order.user_id]);
    await conn.query("INSERT INTO points_log (user_id, order_id, points, type, remark) VALUES (?, ?, ?, 'earn', ?)", [order.user_id, orderId, pointsEarned, '订单 ' + order.order_no]);
    await conn.query('UPDATE orders SET points_earned = ? WHERE id = ?', [pointsEarned, orderId]);

    await conn.commit();
    return { pointsEarned, points: after, level };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * 取消已支付订单时回收本单积分与消费额。
 * 必须在调用方的事务里执行（使用同一个 conn），并由调用方 commit。
 */
async function revertForOrder(conn, order) {
  const earned = Number(order.points_earned || 0);
  if (!earned) return { reverted: 0, points: null };

  const [users] = await conn.query('SELECT points, total_spent FROM users WHERE id = ? FOR UPDATE', [order.user_id]);
  const before = users.length ? Number(users[0].points || 0) : 0;
  const after = Math.max(0, before - earned);
  const level = levelOf(after).level;
  const spentBefore = users.length ? Number(users[0].total_spent || 0) : 0;
  const spentAfter = Math.max(0, spentBefore - Number(order.total_amount || 0));

  await conn.query('UPDATE users SET points = ?, level = ?, total_spent = ? WHERE id = ?', [after, level, spentAfter, order.user_id]);
  await conn.query(
    "INSERT INTO points_log (user_id, order_id, points, type, remark) VALUES (?, ?, ?, 'refund', ?)",
    [order.user_id, order.id, -earned, '取消订单 ' + order.order_no]
  );
  // 标记已回收，防止重复取消/重复回调再次扣减
  await conn.query('UPDATE orders SET points_earned = 0 WHERE id = ?', [order.id]);

  return { reverted: earned, points: after, level };
}

async function summary(userId) {
  const [rows] = await db.query('SELECT points, level, total_spent FROM users WHERE id = ?', [userId]);
  if (!rows.length) return null;
  const points = Number(rows[0].points || 0);
  const cur = levelOf(points);
  const nx = nextLevel(points);
  return {
    points,
    level: cur.level,
    levelName: cur.name,
    discount: cur.discount,
    totalSpent: Number(rows[0].total_spent || 0),
    nextLevel: nx ? { level: nx.level, levelName: nx.name, need: nx.min - points, discount: nx.discount } : null
  };
}

async function pointsList(userId) {
  const [rows] = await db.query(
    'SELECT id, order_id, points, type, remark, created_at FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 50',
    [userId]
  );
  return rows.map((r) => ({ id: r.id, orderId: r.order_id, points: r.points, type: r.type, remark: r.remark, createdAt: r.created_at }));
}

module.exports = { LEVELS, levelOf, nextLevel, getUserLevel, awardForOrder, revertForOrder, summary, pointsList };
