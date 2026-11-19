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
    fulfillmentType: row.fulfillment_type,
    tableNo: row.table_no,
    totalAmount: Number(row.total_amount),
    status: row.status,
    // 列表也要带收款状态：顾客点过「我已付款」后列表应显示「待店家确认」而不是「待支付」
    payStatus: row.pay_status,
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
      tableNo: order.table_no,
      shortCode: order.short_code,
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
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // 行锁防止并发重复取消导致库存被重复归还
    const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? AND user_id = ? FOR UPDATE', [req.params.id, req.user.id]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ code: 404, message: 'Order not found' });
    }
    const order = rows[0];
    if (order.status === 'completed' || order.status === 'cancelled') {
      await conn.rollback();
      return res.status(400).json({ code: 400, message: 'Order cannot be cancelled' });
    }

    // 归还库存（下单时已扣减）与销量
    const [items] = await conn.query('SELECT dish_id, qty FROM order_items WHERE order_id = ?', [order.id]);
    for (const item of items) {
      await conn.query(
        'UPDATE dishes SET stock = stock + ?, sales = GREATEST(0, sales - ?) WHERE id = ?',
        [item.qty, item.qty, item.dish_id]
      );
    }

    // 已支付订单取消：钱尚未原路退回，标记 refund_pending，并回收本单积分，避免刷单刷等级
    let payStatus = order.pay_status;
    let pointsReverted = 0;
    if (order.pay_status === 'paid') {
      const reversal = await member.revertForOrder(conn, order);
      pointsReverted = reversal.reverted;
      payStatus = 'refund_pending';
    }

    await conn.query(
      "UPDATE orders SET status = 'cancelled', pay_status = ?, updated_at = NOW() WHERE id = ?",
      [payStatus, order.id]
    );
    await conn.commit();

    return res.json({
      code: 0,
      data: {
        orderId: Number(order.id),
        status: 'cancelled',
        payStatus: payStatus,
        refundPending: payStatus === 'refund_pending',
        pointsReverted: pointsReverted
      },
      message: 'ok'
    });
  } catch (err) {
    await conn.rollback();
    return handleError(res, err);
  } finally {
    conn.release();
  }
}

async function pay(req, res) {  try {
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
    // 未配置微信支付时不存在真实回调：一律拒绝，避免模拟模式下的支付状态被伪造。
    if (!wxpay.isConfigured()) {
      return res.status(403).json({ code: 'FAIL', message: 'pay notify disabled: wechat pay not configured' });
    }

    // 先验签，再用报文；验签失败不得产生任何副作用。
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : '';
    const verdict = wxpay.verifyNotifySignature(req.headers, rawBody);
    if (!verdict.ok) {
      return res.status(401).json({ code: 'FAIL', message: 'signature verify failed: ' + verdict.reason });
    }

    const body = req.body || {};
    if (!body.resource || !body.resource.ciphertext) {
      return res.status(400).json({ code: 'FAIL', message: 'missing encrypted resource' });
    }
    const data = wxpay.decryptResource(body.resource);
    const outTradeNo = data && data.out_trade_no;
    if (!outTradeNo) return res.status(400).json({ code: 'FAIL', message: 'missing out_trade_no' });
    if (data.trade_state && data.trade_state !== 'SUCCESS') {
      return res.json({ code: 'SUCCESS', message: 'ignored non-success state: ' + data.trade_state });
    }

    const [orders] = await db.query('SELECT * FROM orders WHERE order_no = ?', [outTradeNo]);
    if (!orders.length) return res.status(404).json({ code: 'FAIL', message: 'order not found' });
    if (orders[0].pay_status !== 'paid') {
      await db.query("UPDATE orders SET status = 'paid', pay_status = 'paid', updated_at = NOW() WHERE id = ?", [orders[0].id]);
      await member.awardForOrder(orders[0].id);
    }
    return res.json({ code: 'SUCCESS', message: 'ok' });
  } catch (err) {
    return res.status(500).json({ code: 'FAIL', message: err.message });
  }
}

/**
 * 顾客点「我已经付款」：只是标记「声称已付」，等商家核对。
 * 这不改变收款状态，商家必须自己确认，否则顾客可以白吃。
 */
async function claimPaid(req, res) {
  try {
    const [rows] = await db.query('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!rows.length) return res.status(404).json({ code: 404, message: 'Order not found' });
    const order = rows[0];
    if (order.pay_status === 'paid') {
      return res.json({ code: 0, data: { payStatus: 'paid', alreadyPaid: true }, message: 'ok' });
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ code: 400, message: '订单已取消' });
    }
    await db.query("UPDATE orders SET pay_status = 'claiming', updated_at = NOW() WHERE id = ?", [order.id]);
    return res.json({ code: 0, data: { payStatus: 'claiming' }, message: 'ok' });
  } catch (err) {
    return handleError(res, err);
  }
}

/** 商家确认收款（线下扫码/现金）→ 订单进入待接单，并发放积分 */
async function confirmPayment(req, res) {
  try {
    const [rows] = await db.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ code: 404, message: 'Order not found' });
    const order = rows[0];
    if (order.pay_status === 'paid') {
      return res.json({ code: 0, data: { success: true, alreadyPaid: true }, message: 'ok' });
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ code: 400, message: '订单已取消，不能确认收款' });
    }
    await db.query(
      "UPDATE orders SET pay_status = 'paid', status = CASE WHEN status = 'pending' THEN 'paid' ELSE status END, updated_at = NOW() WHERE id = ?",
      [order.id]
    );
    const award = await member.awardForOrder(order.id);
    return res.json({
      code: 0,
      data: { success: true, payStatus: 'paid', pointsEarned: award.pointsEarned, points: award.points },
      message: 'ok'
    });
  } catch (err) {
    return handleError(res, err);
  }
}

module.exports = { create, list, detail, cancel, pay, notify, claimPaid, confirmPayment };
