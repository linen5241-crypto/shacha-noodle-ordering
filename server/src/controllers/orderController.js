const db = require('../config/db');
const { createOrder } = require('../services/orderService');
const member = require('../services/memberService');
const wxpay = require('../services/wxpay');

function handleError(res, err) {
  const status = err.status || 500;
  return res.status(status).json({ code: status, message: err.message || 'Internal Server Error' });
}

async function create(req, res) {
  try {
    const result = await createOrder(req.user.id, req.body || {});
    return res.status(201).json({ code: 0, data: result, message: 'ok' });
  } catch (err) {
    return handleError(res, err);
  }
}

async function list(req, res) {
  const { status } = req.query;
  let sql = 'SELECT o.*, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS items_count FROM orders o WHERE o.user_id = ?';
  const params = [req.user.id];
  if (status) { sql += ' AND o.status = ?'; params.push(status); }
  sql += ' ORDER BY o.id DESC';
  const [rows] = await db.query(sql, params);
  const data = rows.map((row) => ({
    orderId: row.id,
    orderNo: row.order_no,
    totalAmount: Number(row.total_amount),
    status: row.status,
    createdAt: row.created_at,
    itemsCount: row.items_count
  }));
  return res.json({ code: 0, data, message: 'ok' });
}

async function detail(req, res) {
  const [orders] = await db.query('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!orders.length) return res.status(404).json({ code: 404, message: 'Order not found' });
  const [items] = await db.query('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
  const order = orders[0];
  return res.json({
    code: 0,
    data: {
      id: order.id,
      orderId: order.id,
      orderNo: order.order_no,
      userId: order.user_id,
      fulfillmentType: order.fulfillment_type,
      addressId: order.address_id,
      addressText: order.address_text,
      pickupTime: order.pickup_time,
      phone: order.phone,
      remark: order.remark,
      totalAmount: Number(order.total_amount),
      deliveryFee: Number(order.delivery_fee),
      discountAmount: Number(order.discount_amount || 0),
      pointsEarned: Number(order.points_earned || 0),
      status: order.status,
      payStatus: order.pay_status,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      items: items.map((i) => ({
        id: i.id,
        dishId: i.dish_id,
        dishName: i.dish_name,
        spec: i.spec,
        price: Number(i.price),
        qty: i.qty,
        remark: i.remark
      }))
    },
    message: 'ok'
  });
}

async function cancel(req, res) {
  const [rows] = await db.query('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'Order not found' });
  const order = rows[0];
  if (order.status === 'completed' || order.status === 'cancelled') {
    return res.status(400).json({ code: 400, message: 'Order cannot be cancelled' });
  }
  await db.query("UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = ?", [req.params.id]);
  return res.json({ code: 0, data: { orderId: Number(req.params.id), status: 'cancelled' }, message: 'ok' });
}

async function pay(req, res) {
  try {
    const [rows] = await db.query('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!rows.length) return res.status(404).json({ code: 404, message: 'Order not found' });
    const order = rows[0];
    if (order.pay_status === 'paid') {
      return res.json({ code: 0, data: { success: true, status: 'paid', alreadyPaid: true, pointsEarned: Number(order.points_earned || 0) }, message: 'ok' });
    }

    if (wxpay.isConfigured()) {
      const [users] = await db.query('SELECT openid FROM users WHERE id = ?', [order.user_id]);
      if (!users.length || !users[0].openid) {
        return res.status(400).json({ code: 400, message: 'User openid missing' });
      }
      const payParams = await wxpay.createJsapiPrepay({
        outTradeNo: order.order_no,
        description: '沙茶面点单',
        amountCents: Math.round(Number(order.total_amount) * 100),
        openid: users[0].openid
      });
      return res.json({ code: 0, data: { payParams: payParams, mock: false }, message: 'ok' });
    }

    await db.query("UPDATE orders SET status = 'paid', pay_status = 'paid', updated_at = NOW() WHERE id = ?", [order.id]);
    const award = await member.awardForOrder(order.id);
    return res.json({ code: 0, data: { success: true, status: 'paid', mock: true, pointsEarned: award.pointsEarned, points: award.points }, message: 'ok' });
  } catch (err) {
    return handleError(res, err);
  }
}

async function notify(req, res) {
  try {
    const body = req.body || {};
    let data = body.resource;
    if (body.resource && body.resource.ciphertext && wxpay.isConfigured()) {
      data = wxpay.decryptResource(body.resource);
    }
    const outTradeNo = data && data.out_trade_no;
    if (!outTradeNo) return res.status(400).json({ code: 'FAIL', message: 'missing out_trade_no' });
    const [orders] = await db.query('SELECT * FROM orders WHERE order_no = ?', [outTradeNo]);
    if (orders.length && orders[0].pay_status !== 'paid') {
      await db.query("UPDATE orders SET status = 'paid', pay_status = 'paid', updated_at = NOW() WHERE id = ?", [orders[0].id]);
      await member.awardForOrder(orders[0].id);
    }
    return res.json({ code: 'SUCCESS', message: 'ok' });
  } catch (err) {
    return res.status(500).json({ code: 'FAIL', message: err.message });
  }
}

module.exports = { create, list, detail, cancel, pay, notify };
