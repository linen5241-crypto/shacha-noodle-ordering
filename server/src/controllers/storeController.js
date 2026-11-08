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
      acceptingOrders: s.accepting_orders === undefined ? true : Boolean(s.accepting_orders),
      paymentQr: s.payment_qr || '',
      paymentTip: s.payment_tip || ''
    },
    message: 'ok'
  });
}

/** 商家：设置线下收款码与提示 */
async function setPayment(req, res) {
  const body = req.body || {};
  const qr = body.paymentQr == null ? null : String(body.paymentQr).trim();
  const tip = body.paymentTip == null ? null : String(body.paymentTip).trim();
  await db.query(
    'UPDATE store SET payment_qr = COALESCE(?, payment_qr), payment_tip = COALESCE(?, payment_tip)',
    [qr, tip]
  );
  const [rows] = await db.query('SELECT payment_qr, payment_tip FROM store LIMIT 1');
  return res.json({
    code: 0,
    data: { paymentQr: (rows[0] && rows[0].payment_qr) || '', paymentTip: (rows[0] && rows[0].payment_tip) || '' },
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

module.exports = { getStore, setAccepting, setPayment };
