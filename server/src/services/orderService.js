const db = require('../config/db');
const member = require('./memberService');
const merchantNotify = require('./merchantNotify');

function parseSpecs(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return []; }
  }
  return [];
}

function specPriceDelta(specs, spec) {
  if (!spec || typeof spec !== 'string') return 0;
  const tokens = spec.split(/[;,]/).map((t) => t.trim()).filter(Boolean);
  let total = 0;
  for (const group of specs) {
    if (!group || !Array.isArray(group.options)) continue;
    for (const option of group.options) {
      const label = group.name ? group.name + ':' + option.name : option.name;
      if (tokens.indexOf(label) >= 0 || spec === option.name || spec === label) {
        total += Number(option.priceDelta || 0);
      }
    }
  }
  return total;
}

function round2(n) { return Math.round(n * 100) / 100; }

async function createOrder(userId, payload) {
  const { items, fulfillmentType, addressId, pickupTime, remark, phone } = payload || {};
  if (!Array.isArray(items) || !items.length) {
    throw Object.assign(new Error('items are required'), { status: 400 });
  }
  // dinein=堂食（默认） / pickup=打包自提 / delivery=外卖配送
  if (!['dinein', 'delivery', 'pickup'].includes(fulfillmentType)) {
    throw Object.assign(new Error('invalid fulfillmentType'), { status: 400 });
  }
  // 手机号：堂食不需要（店家就在桌边，填了也是负担）；
  // 打包自提和外卖必须留，店员要靠它联系顾客。
  const phoneRequired = fulfillmentType !== 'dinein';
  const phoneVal = phone == null ? '' : String(phone).trim();
  if (phoneRequired && !phoneVal) {
    throw Object.assign(new Error('phone is required'), { status: 400 });
  }
  // 传了就必须合法（客户端改了也可能被绕过，服务端必须自己拦）
  if (phoneVal && !/^1[3-9]\d{9}$/.test(phoneVal)) {
    throw Object.assign(new Error('手机号格式不正确'), { status: 400 });
  }

  // 堂食必须知道桌号（扫桌面二维码自动带入，也允许手填）
  let tableNo = null;
  if (fulfillmentType === 'dinein') {
    tableNo = String(payload.tableNo == null ? '' : payload.tableNo).trim();
    if (!tableNo) throw Object.assign(new Error('tableNo is required for dine-in'), { status: 400 });
    if (tableNo.length > 16) throw Object.assign(new Error('invalid tableNo'), { status: 400 });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [storeRows] = await conn.query('SELECT * FROM store LIMIT 1');
    if (!storeRows.length) throw Object.assign(new Error('Store not found'), { status: 404 });
    const store = storeRows[0];

    // 门店暂停接单：服务端必须拦，不能只靠前端提示
    if (store.accepting_orders !== undefined && store.accepting_orders !== null && !Number(store.accepting_orders)) {
      throw Object.assign(new Error('门店已暂停接单，请稍后再试'), { status: 400 });
    }

    const deliveryFee = fulfillmentType === 'delivery' ? Number(store.delivery_fee) : 0;

    let addressText = null;
    if (fulfillmentType === 'delivery') {
      if (!addressId) throw Object.assign(new Error('address is required for delivery'), { status: 400 });
      const [addrRows] = await conn.query('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [addressId, userId]);
      if (!addrRows.length) throw Object.assign(new Error('Address not found'), { status: 404 });
      const a = addrRows[0];
      addressText = a.name + ' ' + a.phone + ' ' + a.address + (a.detail ? ' ' + a.detail : '');
    }

    let total = 0;
    const normalized = [];
    for (const item of items) {
      const qty = Number(item.qty || 0);
      if (!item.dishId || qty <= 0) {
        throw Object.assign(new Error('invalid item'), { status: 400 });
      }
      const [dishRows] = await conn.query('SELECT * FROM dishes WHERE id = ? FOR UPDATE', [item.dishId]);
      if (!dishRows.length) throw Object.assign(new Error('Dish not found'), { status: 404 });
      const dish = dishRows[0];
      if (dish.status !== 'on') throw Object.assign(new Error('Dish unavailable'), { status: 400 });
      if (dish.stock < qty) throw Object.assign(new Error('Insufficient stock'), { status: 400 });

      const specs = parseSpecs(dish.specs);
      const price = Number(dish.price) + specPriceDelta(specs, item.spec);
      total += price * qty;
      normalized.push({ dish, spec: item.spec || null, qty, remark: item.remark || null, price });
    }

    // 起送金额校验：按商品金额（不含配送费、不含会员折扣）判断，与小程序 checkout 保持一致。
    // 前端拦截可以被绕过，服务端必须再校验一次。
    if (fulfillmentType === 'delivery') {
      const minOrderAmount = Number(store.min_order_amount || 0);
      if (minOrderAmount > 0 && total < minOrderAmount) {
        throw Object.assign(
          new Error('未达起送金额 ¥' + minOrderAmount.toFixed(2)),
          { status: 400 }
        );
      }
    }

    const memberInfo = await member.getUserLevel(conn, userId);
    const discountAmount = round2(total * (1 - memberInfo.discount));
    const payable = round2(total - discountAmount + deliveryFee);
    const orderNo = 'ORD' + Date.now() + Math.floor(Math.random() * 1000);
    // 对账码：当日序号（001、002…），顾客付款备注用，商家一眼对上
    const [[todayCount]] = await conn.query('SELECT COUNT(*) AS c FROM orders WHERE created_at >= CURDATE()');
    const shortCode = String(Number(todayCount.c) + 1).padStart(3, '0');
    const [orderResult] = await conn.query(
      "INSERT INTO orders (order_no, user_id, fulfillment_type, address_id, table_no, short_code, address_text, pickup_time, phone, remark, total_amount, delivery_fee, discount_amount, points_earned, status, pay_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', 'unpaid')",
      [orderNo, userId, fulfillmentType, addressId || null, tableNo, shortCode, addressText, pickupTime || null, phoneVal || null, remark || null, payable, deliveryFee, discountAmount]
    );
    const orderId = orderResult.insertId;

    for (const item of normalized) {
      await conn.query(
        'INSERT INTO order_items (order_id, dish_id, dish_name, spec, price, qty, remark) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [orderId, item.dish.id, item.dish.name, item.spec, item.price, item.qty, item.remark]
      );
      await conn.query(
        'UPDATE dishes SET stock = stock - ?, sales = sales + ? WHERE id = ?',
        [item.qty, item.qty, item.dish.id]
      );
    }

    await conn.commit();

    merchantNotify.notifyNewOrder({
      orderNo: orderNo,
      shortCode: shortCode,
      totalAmount: payable,
      deliveryFee: deliveryFee,
      fulfillmentType: fulfillmentType,
      tableNo: tableNo,
      phone: phoneVal || null,
      addressText: addressText,
      remark: remark,
      items: normalized.map((i) => i.dish.name + ' x' + i.qty + (i.spec ? ' (' + i.spec + ')' : '')).join('; ')
    }).catch(() => {});

    return {
      orderId: orderId,
      orderNo: orderNo,
      // 前端下单后立刻要显示「付款备注填 XXX」，所以对账码一起返回
      shortCode: shortCode,
      fulfillmentType: fulfillmentType,
      tableNo: tableNo,
      totalAmount: payable,
      deliveryFee: deliveryFee,
      discountAmount: discountAmount,
      memberLevel: memberInfo.level,
      status: 'pending'
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { createOrder };
