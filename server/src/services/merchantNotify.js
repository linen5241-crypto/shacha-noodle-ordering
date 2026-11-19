const db = require('../config/db');

/**
 * 新单推送（企业微信/钉钉/飞书群机器人 + PushPlus）。
 *
 * 配置来源有两层，数据库优先：
 *   1. store.notify_webhook / store.pushplus_token —— 商家在小程序「设置」里填，
 *      换服务器、重装数据库以外都不会丢（.env 不跟着 git 走，以前就是这么丢的）
 *   2. .env 的 MERCHANT_WEBHOOK_URL / PUSHPLUS_TOKEN —— 老部署方式，留着兼容
 *
 * 启动时 init() 把库里的值读进内存；商家改完设置走 setUrls() 立刻生效，
 * 不需要重启进程。
 */
const envUrl = process.env.MERCHANT_WEBHOOK_URL || '';
const envToken = process.env.PUSHPLUS_TOKEN || '';

let dbUrl = '';
let dbToken = '';
let lastError = '';

function getLastError() { return lastError; }

function currentUrl() { return dbUrl || envUrl; }
function currentToken() { return dbToken || envToken; }
function isConfigured() { return Boolean(currentUrl() || currentToken()); }
function describe() {
  const ch = [];
  if (currentUrl()) ch.push('webhook(' + (dbUrl ? '数据库' : '.env') + ')');
  if (currentToken()) ch.push('pushplus(' + (dbToken ? '数据库' : '.env') + ')');
  return ch.length ? ch.join(' + ') : '未配置';
}

/** 启动时从数据库加载一次（表/列不存在时静默跳过） */
async function init() {
  try {
    const [rows] = await db.query('SELECT notify_webhook, pushplus_token FROM store LIMIT 1');
    if (rows.length) {
      dbUrl = rows[0].notify_webhook || '';
      dbToken = rows[0].pushplus_token || '';
    }
  } catch (e) {
    // 还没跑 migrate（缺列）时不影响启动
  }
  return describe();
}

/** 商家改完设置后调用，立即生效 */
function setUrls(webhook, pushplus) {
  if (webhook !== undefined) dbUrl = String(webhook || '').trim();
  if (pushplus !== undefined) dbToken = String(pushplus || '').trim();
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
  const url = currentUrl();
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
    const raw = await res.text().catch(() => '');
    let data = {};
    try { data = JSON.parse(raw); } catch (e) { /* 非 JSON */ }

    if (!res.ok) {
      lastError = 'HTTP ' + res.status + (raw ? '：' + raw.slice(0, 120) : '');
      console.error('merchant webhook ' + lastError);
      return false;
    }
    // 企业微信/钉钉：成功是 {"errcode":0}；飞书是 {"code":0}。
    // 注意它们**出错时 HTTP 仍是 200**，只看状态码会把「无效 key」当成功。
    if (typeof data.errcode === 'number' && data.errcode !== 0) {
      lastError = 'errcode ' + data.errcode + ' ' + (data.errmsg || '');
      console.error('merchant webhook ' + lastError);
      return false;
    }
    if (typeof data.code === 'number' && data.code !== 0) {
      lastError = 'code ' + data.code + ' ' + (data.msg || '');
      console.error('merchant webhook ' + lastError);
      return false;
    }
    lastError = '';
    return true;
  } catch (e) {
    lastError = e.message;
    console.error('merchant webhook failed:', e.message);
    return false;
  }
}

/** PushPlus：推到微信，不需要建群、不需要企业微信 */
async function sendPushplus(text) {
  const token = currentToken();
  if (!token) return false;
  try {
    const res = await fetch('https://www.pushplus.plus/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: token,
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
  if (!isConfigured()) return false;
  const text = buildText(order);
  const results = await Promise.all([sendWebhook(text), sendPushplus(text)]);
  return results.some(Boolean);
}

/** 发任意文本（商家登录验证码就走这条，不需要短信服务） */
async function sendText(text) {
  if (!isConfigured()) return false;
  const results = await Promise.all([sendWebhook(text), sendPushplus(text)]);
  return results.some(Boolean);
}

module.exports = { isConfigured, describe, init, setUrls, notifyNewOrder, sendText, buildText, getLastError };
