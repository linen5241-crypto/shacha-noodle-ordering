const db = require('../config/db');

const ALLOWED_STATUSES = ['accepted', 'preparing', 'ready', 'delivering', 'completed', 'cancelled', 'paid', 'pending'];

async function listOrders(req, res) {
  const { status, page = 1, pageSize = 20 } = req.query;
  const p = Math.max(1, Number(page));
  const ps = Math.max(1, Math.min(100, Number(pageSize)));
  const offset = (p - 1) * ps;
  let where = 'WHERE 1=1';
  const params = [];
  if (status) { where += ' AND status = ?'; params.push(status); }

  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM orders ${where}`, params);
  const [rows] = await db.query(
    `SELECT o.*, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS items_count
     FROM orders o ${where} ORDER BY o.id DESC LIMIT ? OFFSET ?`,
    [...params, ps, offset]
  );
  const list = rows.map((row) => ({
    orderId: row.id,
    orderNo: row.order_no,
    fulfillmentType: row.fulfillment_type,
    tableNo: row.table_no,
    payStatus: row.pay_status,
    shortCode: row.short_code,
    userId: row.user_id,
    totalAmount: Number(row.total_amount),
    status: row.status,
    createdAt: row.created_at,
    itemsCount: row.items_count
  }));
  return res.json({ code: 0, data: { list, total }, message: 'ok' });
}

async function getOrder(req, res) {
  const [orders] = await db.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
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
      tableNo: order.table_no,
      shortCode: order.short_code,
      addressId: order.address_id,
      addressText: order.address_text,
      discountAmount: Number(order.discount_amount || 0),
      pointsEarned: Number(order.points_earned || 0),
      pickupTime: order.pickup_time,
      phone: order.phone,
      remark: order.remark,
      totalAmount: Number(order.total_amount),
      deliveryFee: Number(order.delivery_fee),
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

async function updateOrderStatus(req, res) {
  const { status } = req.body || {};
  if (!ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({ code: 400, message: 'invalid status' });
  }
  const [rows] = await db.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ code: 404, message: 'Order not found' });
  const payStatus = status === 'paid' ? 'paid' : rows[0].pay_status;
  await db.query('UPDATE orders SET status = ?, pay_status = ?, updated_at = NOW() WHERE id = ?', [status, payStatus, req.params.id]);
  return res.json({ code: 0, data: { orderId: Number(req.params.id), status }, message: 'ok' });
}

async function stats(req, res) {
  const [[today]] = await db.query("SELECT COUNT(*) AS c, COALESCE(SUM(total_amount),0) AS r FROM orders WHERE DATE(created_at)=CURDATE() AND status <> 'cancelled'");
  const [[pending]] = await db.query("SELECT COUNT(*) AS c FROM orders WHERE status = 'pending'");
  // 商家端要分开看「钱还没到」和「钱到了但没接」：一个按钮只能处理其中一种，
  // 合成一个数会让店员分不清到底在等谁。
  const [[pendingAccept]] = await db.query("SELECT COUNT(*) AS c FROM orders WHERE status = 'paid'");
  const [[preparing]] = await db.query("SELECT COUNT(*) AS c FROM orders WHERE status IN ('accepted','preparing')");
  const merchantNotify = require('../services/merchantNotify');
  return res.json({
    code: 0,
    data: {
      todayOrders: today.c,
      todayRevenue: Number(today.r),
      pendingCount: pending.c,
      pendingPayment: pending.c,
      pendingAccept: pendingAccept.c,
      preparingCount: preparing.c,
      // 商家端顶部据此提示「新单推送没配」
      notifyConfigured: merchantNotify.isConfigured()
    },
    message: 'ok'
  });
}

module.exports = { listOrders, getOrder, updateOrderStatus, stats };
