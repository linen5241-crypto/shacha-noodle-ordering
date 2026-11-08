const crypto = require('crypto');
const fs = require('fs');

const API_HOST = 'https://api.mch.weixin.qq.com';

function env(name) { return process.env[name] || ''; }

function isConfigured() {
  return Boolean(
    env('WX_APPID') &&
    env('WXPAY_MCHID') &&
    env('WXPAY_SERIAL_NO') &&
    env('WXPAY_APIV3_KEY') &&
    (env('WXPAY_PRIVATE_KEY') || env('WXPAY_PRIVATE_KEY_PATH'))
  );
}

let cachedKey = null;
function privateKey() {
  if (cachedKey) return cachedKey;
  const inline = env('WXPAY_PRIVATE_KEY');
  if (inline) cachedKey = inline.replace(/\\n/g, '\n');
  else cachedKey = fs.readFileSync(env('WXPAY_PRIVATE_KEY_PATH'), 'utf8');
  return cachedKey;
}

function nonce() { return crypto.randomBytes(16).toString('hex'); }
function sign(message) { return crypto.createSign('RSA-SHA256').update(message).sign(privateKey(), 'base64'); }

async function wxRequest(method, path, body) {
  const bodyStr = body ? JSON.stringify(body) : '';
  const ts = Math.floor(Date.now() / 1000).toString();
  const n = nonce();
  const message = method + '\n' + path + '\n' + ts + '\n' + n + '\n' + bodyStr + '\n';
  const signature = sign(message);
  const auth = 'WECHATPAY2-SHA256-RSA2048 mchid="' + env('WXPAY_MCHID') +
    '",nonce_str="' + n +
    '",signature="' + signature +
    '",timestamp="' + ts +
    '",serial_no="' + env('WXPAY_SERIAL_NO') + '"';
  const res = await fetch(API_HOST + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: auth, Accept: 'application/json' },
    body: bodyStr || undefined
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const msg = (data && (data.message || data.code)) || ('HTTP ' + res.status);
    throw Object.assign(new Error('WeChat Pay error: ' + msg), { status: 502 });
  }
  return data;
}

async function createJsapiPrepay(options) {
  const appid = env('WX_APPID');
  const data = await wxRequest('POST', '/v3/pay/transactions/jsapi', {
    appid: appid,
    mchid: env('WXPAY_MCHID'),
    description: options.description || '沙茶面点单',
    out_trade_no: options.outTradeNo,
    notify_url: env('WXPAY_NOTIFY_URL'),
    amount: { total: options.amountCents, currency: 'CNY' },
    payer: { openid: options.openid }
  });
  const prepayId = data.prepay_id;
  if (!prepayId) throw new Error('No prepay_id returned');
  const timeStamp = Math.floor(Date.now() / 1000).toString();
  const nonceStr = nonce();
  const pkg = 'prepay_id=' + prepayId;
  const paySign = sign(appid + '\n' + timeStamp + '\n' + nonceStr + '\n' + pkg + '\n');
  return { timeStamp: timeStamp, nonceStr: nonceStr, package: pkg, signType: 'RSA', paySign: paySign };
}

async function code2session(code) {
  if (!env('WX_APPID') || !env('WX_APP_SECRET')) return null;
  const url = 'https://api.weixin.qq.com/sns/jscode2session?appid=' + env('WX_APPID') +
    '&secret=' + env('WX_APP_SECRET') +
    '&js_code=' + encodeURIComponent(code) +
    '&grant_type=authorization_code';
  const res = await fetch(url);
  const data = await res.json();
  if (data.errcode) throw new Error('code2session failed: ' + data.errmsg);
  return data;
}

function decryptResource(resource) {
  const key = Buffer.from(env('WXPAY_APIV3_KEY'), 'utf8');
  const data = Buffer.from(resource.ciphertext, 'base64');
  const authTag = data.slice(data.length - 16);
  const encrypted = data.slice(0, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(resource.nonce, 'utf8'));
  decipher.setAuthTag(authTag);
  decipher.setAAD(Buffer.from(resource.associated_data || '', 'utf8'));
  const out = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(out.toString('utf8'));
}

module.exports = { isConfigured, createJsapiPrepay, code2session, decryptResource };
