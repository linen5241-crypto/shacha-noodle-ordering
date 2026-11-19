const crypto = require('crypto');

/**
 * 短信通道（目前只实现阿里云短信，RPC 签名，不需要装 SDK）。
 *
 * 配置齐全（SMS_PROVIDER=aliyun + 下面四项）才会真的发短信：
 *   SMS_ACCESS_KEY_ID=...        阿里云 AccessKey（建议用只授权 dysms 的 RAM 子账号）
 *   SMS_ACCESS_KEY_SECRET=...
 *   SMS_SIGN_NAME=沙茶面         短信签名（需在阿里云审核通过）
 *   SMS_TEMPLATE_CODE=SMS_123456 模板 CODE（模板内容需含 ${code}）
 * 可选：
 *   SMS_TEMPLATE_PARAM_NAME=code 模板里验证码变量名，默认 code
 *   SMS_REGION=cn-hangzhou
 *
 * 没配置时 merchantController 走「开发模式」：验证码直接回给页面（仅内网自测可用）。
 */
function env(k, d) { return process.env[k] || d || ''; }

function isConfigured() {
  return env('SMS_PROVIDER') === 'aliyun'
    && env('SMS_ACCESS_KEY_ID')
    && env('SMS_ACCESS_KEY_SECRET')
    && env('SMS_SIGN_NAME')
    && env('SMS_TEMPLATE_CODE');
}

function describe() {
  if (!isConfigured()) {
    return env('SMS_PROVIDER') ? 'SMS_PROVIDER 已设但配置不全，仍走开发模式' : '未配置（开发模式：验证码直接返回）';
  }
  return 'aliyun 短信（签名 ' + env('SMS_SIGN_NAME') + ' / 模板 ' + env('SMS_TEMPLATE_CODE') + '）';
}

/** 阿里云 RPC 签名要求的特殊编码 */
function percentEncode(str) {
  return encodeURIComponent(String(str))
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

/** HMAC-SHA1 签名（阿里云 RPC 风格，SignatureVersion 1.0） */
function signRpc(params, accessKeySecret) {
  const canonical = Object.keys(params)
    .sort()
    .map((k) => percentEncode(k) + '=' + percentEncode(params[k]))
    .join('&');
  const stringToSign = 'GET&%2F&' + percentEncode(canonical);
  const signature = crypto.createHmac('sha1', accessKeySecret + '&')
    .update(stringToSign, 'utf8')
    .digest('base64');
  return { signature, canonical };
}

function timestamp() {
  // 必须是 UTC ISO8601：2026-11-19T02:30:00Z
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * 发验证码短信。成功返回 { ok: true }，失败返回 { ok: false, error }。
 * 调用方**不要**在失败时把验证码回给前端。
 */
async function sendCode(phone, code) {
  if (!isConfigured()) return { ok: false, error: '短信通道未配置' };

  const paramName = env('SMS_TEMPLATE_PARAM_NAME', 'code');
  const params = {
    Format: 'JSON',
    Version: '2017-05-25',
    AccessKeyId: env('SMS_ACCESS_KEY_ID'),
    SignatureMethod: 'HMAC-SHA1',
    SignatureVersion: '1.0',
    SignatureNonce: crypto.randomUUID(),
    Timestamp: timestamp(),
    RegionId: env('SMS_REGION', 'cn-hangzhou'),
    Action: 'SendSms',
    PhoneNumbers: String(phone),
    SignName: env('SMS_SIGN_NAME'),
    TemplateCode: env('SMS_TEMPLATE_CODE'),
    TemplateParam: JSON.stringify({ [paramName]: String(code) })
  };

  const { signature, canonical } = signRpc(params, env('SMS_ACCESS_KEY_SECRET'));
  const url = 'https://dysmsapi.aliyuncs.com/?' + canonical + '&Signature=' + percentEncode(signature);

  try {
    const res = await fetch(url, { method: 'GET' });
    const data = await res.json().catch(() => ({}));
    // 阿里云成功是 {"Code":"OK"}，业务失败也是 HTTP 200，必须看 Code
    if (data && data.Code === 'OK') return { ok: true, bizId: data.BizId || '' };
    const msg = (data && (data.Message || data.Code)) || ('HTTP ' + res.status);
    console.error('[sms] 发送失败:', msg, data && data.Code);
    return { ok: false, error: String(msg).slice(0, 160) };
  } catch (e) {
    console.error('[sms] 请求异常:', e.message);
    return { ok: false, error: e.message };
  }
}

module.exports = { isConfigured, describe, sendCode, signRpc, percentEncode, timestamp };
