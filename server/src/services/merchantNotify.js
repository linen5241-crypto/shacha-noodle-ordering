const url = process.env.MERCHANT_WEBHOOK_URL || '';
const pushplusToken = process.env.PUSHPLUS_TOKEN || '';

function isConfigured() {
  return Boolean(url || pushplusToken);
}

const TYPE_LABEL = { dinein: '堂食', pickup: '外带自取', delivery: '外卖配送' };

function buildText(order) {
  const lines = [];
  const t = order.createdAt ? new Date(order.createdAt) : new Date();
  const hhmm = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
  lines.push('【新订单】' + (order.shortCode ? '对账码 ' + order.shortCode : order.orderNo));
  lines.push('对账码：' + (order.shortCode || '-') + '（顾客付款备注里会出现这 3 位）');
  lines.push('下单时间：' + hhmm);
  lines.push('类型：' + (TYPE_LABEL[order.fulfillmentType] || order.fulfillmentType));
  if (order.tableNo) lines.push('桌号：' + order.tableNo);
  lines.push('金额：¥' + Number(order.totalAmount || 0).toFixed(2) + (order.deliveryFee ? '（含配送费 ¥' + Number(order.deliveryFee).toFixed(2) + '）' : ''));
  if (order.addressText) lines.push('地址：' + order.addressText);
  lines.push('电话：' + (order.phone || '-'));
  if (order.items) lines.push('商品：' + order.items);
  if (order.remark) lines.push('备注：' + order.remark);
  lines.push('订单号：' + order.orderNo);
  return lines.join('\n');
}

/** 企业微信群机器人 / 钉钉 / 飞书 */
async function sendWebhook(text) {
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

/** PushPlus：推到微信，不需要建群、不需要企业微信 */
async function sendPushplus(text) {
  if (!pushplusToken) return false;
  try {
    const res = await fetch('https://www.pushplus.plus/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: pushplusToken,
        title: text.split('\n')[0] || '新订单',
        content: text,
        template: 'txt'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (Number(data && data.code) !== 200) {
      console.error('pushplus failed:', data && data.msg);
      return false;
    }
    return true;
  } catch (e) {
    console.error('pushplus failed:', e.message);
    return false;
  }
}

/** 所有已配置的通道都发一遍，任一成功即算成功 */
async function notifyNewOrder(order) {
  const text = buildText(order);
  const results = await Promise.all([sendWebhook(text), sendPushplus(text)]);
  return results.some(Boolean);
}

module.exports = { isConfigured, notifyNewOrder, buildText };
