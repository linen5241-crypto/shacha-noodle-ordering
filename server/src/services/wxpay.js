const crypto = require('crypto');
const fs = require('fs');
const { X509Certificate } = require('crypto');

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

// ---------------------------------------------------------------------------
// 回调验签（Wechatpay-Signature）
//
// 微信支付 v3 回调用微信平台证书私钥对 "timestamp\nnonce\nbody\n" 做 RSA-SHA256 签名。
// 必须用原始报文验签，且必须校验时间戳防止重放。
// 平台证书从商户平台下载，或调 GET /v3/certificates 获取。
// ---------------------------------------------------------------------------

const MAX_SKEW_SECONDS = 300;

let cachedPlatformKey = null;
function platformPublicKey() {
  if (cachedPlatformKey) return cachedPlatformKey;
  const certPath = env('WXPAY_PLATFORM_CERT_PATH');
  if (!certPath) return null;
  const pem = fs.readFileSync(certPath, 'utf8');
  cachedPlatformKey = pem.includes('BEGIN CERTIFICATE')
    ? new X509Certificate(pem).publicKey
    : pem;
  return cachedPlatformKey;
}

/**
 * 校验回调签名。
 * @param {object} headers 请求头（小写键）
 * @param {string} rawBody 原始报文字符串
 * @returns {{ok: boolean, reason?: string, serial?: string}}
 */
function verifyNotifySignature(headers, rawBody) {
  const timestamp = headers['wechatpay-timestamp'];
  const nonce = headers['wechatpay-nonce'];
  const signature = headers['wechatpay-signature'];
  const serial = headers['wechatpay-serial'];

  if (!timestamp || !nonce || !signature) {
    return { ok: false, reason: '缺少 Wechatpay-* 签名头' };
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > MAX_SKEW_SECONDS) {
    return { ok: false, reason: '时间戳超出允许范围（可能为重放）' };
  }

  let key;
  try {
    key = platformPublicKey();
  } catch (e) {
    return { ok: false, reason: '平台证书读取失败: ' + e.message };
  }
  if (!key) {
    return { ok: false, reason: '未配置 WXPAY_PLATFORM_CERT_PATH，无法验签' };
  }

  const message = timestamp + '\n' + nonce + '\n' + (rawBody || '') + '\n';
  try {
    const ok = crypto.createVerify('RSA-SHA256').update(message).verify(key, signature, 'base64');
    return ok ? { ok: true, serial: serial } : { ok: false, reason: '签名不匹配' };
  } catch (e) {
    return { ok: false, reason: '验签异常: ' + e.message };
  }
}

module.exports = {
  isConfigured,
  createJsapiPrepay,
  code2session,
  decryptResource,
  verifyNotifySignature
};
