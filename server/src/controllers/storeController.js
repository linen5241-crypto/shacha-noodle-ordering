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
      pickupEnabled: Boolean(s.pickup_enabled)
    },
    message: 'ok'
  });
}

module.exports = { getStore };
