const db = require('../config/db');

async function getStore(req, res) {
  const [rows] = await db.query('SELECT * FROM store LIMIT 1');
  if (!rows.length) return res.status(404).json({ code: 404, message: 'Store not found' });
  const s = rows[0];
  return res.json({
    code: 0,
    data: {
      id: s.id,
      name: s.name,
      phone: s.phone,
      address: s.address,
      openTime: s.open_time,
      closeTime: s.close_time,
      deliveryFee: Number(s.delivery_fee),
      minOrderAmount: Number(s.min_order_amount),
      deliveryEnabled: Boolean(s.delivery_enabled),
      pickupEnabled: Boolean(s.pickup_enabled),
      acceptingOrders: s.accepting_orders === undefined ? true : Boolean(s.accepting_orders)
    },
    message: 'ok'
  });
}

/** 商家：暂停 / 恢复接单 */
async function setAccepting(req, res) {
  const { accepting } = req.body || {};
  if (accepting === undefined) {
    return res.status(400).json({ code: 400, message: 'accepting is required' });
  }
  const value = accepting ? 1 : 0;
  // 单门店，直接更新全部行
  await db.query('UPDATE store SET accepting_orders = ?', [value]);
  return res.json({ code: 0, data: { acceptingOrders: Boolean(value) }, message: 'ok' });
}

module.exports = { getStore, setAccepting };
