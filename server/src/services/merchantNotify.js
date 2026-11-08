const url = process.env.MERCHANT_WEBHOOK_URL || '';

function isConfigured() { return Boolean(url); }

const TYPE_LABEL = { dinein: '堂食', pickup: '外带自取', delivery: '外卖配送' };

function buildText(order) {
  const lines = [];
  lines.push('【新订单】' + order.orderNo);
  lines.push('类型：' + (TYPE_LABEL[order.fulfillmentType] || order.fulfillmentType));
  if (order.tableNo) lines.push('桌号：' + order.tableNo);
  lines.push('金额：¥' + Number(order.totalAmount || 0).toFixed(2) + (order.deliveryFee ? '（含配送费 ¥' + Number(order.deliveryFee).toFixed(2) + '）' : ''));
  if (order.addressText) lines.push('地址：' + order.addressText);
  lines.push('电话：' + (order.phone || '-'));
  if (order.items) lines.push('商品：' + order.items);
  if (order.remark) lines.push('备注：' + order.remark);
  return lines.join('\n');
}

async function send(text) {
  if (!url) return false;
  let body;
  if (url.indexOf('qyapi.weixin.qq.com') >= 0 || url.indexOf('oapi.dingtalk.com') >= 0) {
    body = { msgtype: 'text', text: { content: text } };
  } else if (url.indexOf('open.feishu.cn') >= 0) {
    body = { msg_type: 'text', content: { text: text } };
  } else {
    body = { text: text };
  }
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) console.error('merchant webhook HTTP ' + res.status);
    return res.ok;
  } catch (e) {
    console.error('merchant webhook failed:', e.message);
    return false;
  }
}

async function notifyNewOrder(order) {
  return send(buildText(order));
}

module.exports = { isConfigured, notifyNewOrder, buildText };
