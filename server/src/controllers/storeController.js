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

/**
 * 商家：读/写新单推送配置（只有 admin 能访问，顾客端 GET /store 里不会返回这两个字段）。
 * 存数据库而不是 .env：换服务器、重装代码都不丢。
 */
async function getNotify(req, res) {
  const merchantNotify = require('../services/merchantNotify');
  const [rows] = await db.query('SELECT notify_webhook, pushplus_token FROM store LIMIT 1');
  const row = rows[0] || {};
  return res.json({
    code: 0,
    data: {
      webhook: row.notify_webhook || '',
      pushplus: row.pushplus_token || '',
      configured: merchantNotify.isConfigured(),
      source: merchantNotify.describe()
    },
    message: 'ok'
  });
}

async function setNotify(req, res) {
  const merchantNotify = require('../services/merchantNotify');
  const body = req.body || {};
  const webhook = body.webhook == null ? null : String(body.webhook).trim();
  const pushplus = body.pushplus == null ? null : String(body.pushplus).trim();

  if (webhook && !/^https:\/\//i.test(webhook)) {
    return res.status(400).json({ code: 400, message: 'webhook 必须是 https:// 开头的地址' });
  }

  await db.query(
    'UPDATE store SET notify_webhook = COALESCE(?, notify_webhook), pushplus_token = COALESCE(?, pushplus_token)',
    [webhook, pushplus]
  );
  // 立即生效，不用重启进程
  merchantNotify.setUrls(webhook === null ? undefined : webhook, pushplus === null ? undefined : pushplus);

  const [rows] = await db.query('SELECT notify_webhook, pushplus_token FROM store LIMIT 1');
  const row = rows[0] || {};
  return res.json({
    code: 0,
    data: {
      webhook: row.notify_webhook || '',
      pushplus: row.pushplus_token || '',
      configured: merchantNotify.isConfigured()
    },
    message: 'ok'
  });
}

/** 商家：发一条测试推送，确认 webhook 真的通 */
async function testNotify(req, res) {
  const merchantNotify = require('../services/merchantNotify');
  if (!merchantNotify.isConfigured()) {
    return res.status(400).json({ code: 400, message: '还没配置 webhook 或 PushPlus' });
  }
  const sample = {
    orderNo: 'TEST' + Date.now(),
    shortCode: '888',
    totalAmount: 18,
    deliveryFee: 0,
    fulfillmentType: 'dinein',
    tableNo: 'A12',
    phone: '13900001111',
    items: '经典沙茶面 x1 (细面/大份/中辣)',
    remark: '这是一条测试推送，收到说明配置正确'
  };
  const sent = await merchantNotify.notifyNewOrder(sample);
  return res.json({
    code: 0,
    data: { sent, source: merchantNotify.describe(), error: sent ? '' : (merchantNotify.getLastError() || '未收到成功响应') },
    message: sent ? '已发送，去看看群里收到没' : '发送失败：' + (merchantNotify.getLastError() || '检查地址是否有效')
  });
}

module.exports = { getStore, setAccepting, setPayment, getNotify, setNotify, testNotify };
