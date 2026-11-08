#!/usr/bin/env node
/**
 * 微信支付回调验签单测（不需要真实商户资质）
 *
 * 用自签 RSA 密钥对模拟「微信平台私钥」，验证 wxpay.verifyNotifySignature 的
 * 通过 / 篡改 / 重放 / 缺头 / 未配置证书 五种情况。
 *
 * 用法: node scripts/test-notify-signature.js
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0;
let failed = 0;

function check(name, actual, expected) {
  if (actual === expected) { passed++; console.log(`  PASS  ${name} — ${JSON.stringify(actual)}`); }
  else { failed++; console.log(`  FAIL  ${name} — 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`); }
}

function sign(privateKey, timestamp, nonce, body) {
  const message = timestamp + '\n' + nonce + '\n' + body + '\n';
  return crypto.createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');
}

function main() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  // 把公钥写到临时文件，供 WXPAY_PLATFORM_CERT_PATH 指向
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wxpay-sig-'));
  const certPath = path.join(tmpDir, 'platform_pub.pem');
  fs.writeFileSync(certPath, publicKey, 'utf8');

  console.log('=== 微信支付回调验签 ===');

  // --- 情形 1：未配置平台证书，应失败（fail closed）---
  delete process.env.WXPAY_PLATFORM_CERT_PATH;
  delete require.cache[require.resolve('../src/services/wxpay')];
  let wxpay = require('../src/services/wxpay');
  const body = JSON.stringify({ id: 'evt-1', resource: { ciphertext: 'abc' } });
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = 'nonce-123';
  const goodSig = sign(privateKey, ts, nonce, body);
  const headers = {
    'wechatpay-timestamp': ts,
    'wechatpay-nonce': nonce,
    'wechatpay-signature': goodSig,
    'wechatpay-serial': 'SERIAL123',
  };
  let v = wxpay.verifyNotifySignature(headers, body);
  check('未配置证书时拒绝', v.ok, false);

  // --- 情形 2：配置证书后，正确签名应通过 ---
  process.env.WXPAY_PLATFORM_CERT_PATH = certPath;
  delete require.cache[require.resolve('../src/services/wxpay')];
  wxpay = require('../src/services/wxpay');

  v = wxpay.verifyNotifySignature(headers, body);
  check('正确签名通过', v.ok, true);
  check('回传序列号', v.serial, 'SERIAL123');

  // --- 情形 3：报文被篡改 ---
  const tampered = JSON.stringify({ id: 'evt-1', resource: { ciphertext: 'TAMPERED' } });
  v = wxpay.verifyNotifySignature(headers, tampered);
  check('篡改报文被拒', v.ok, false);

  // --- 情形 4：重放（时间戳过旧）---
  const oldTs = String(Math.floor(Date.now() / 1000) - 3600);
  const oldSig = sign(privateKey, oldTs, nonce, body);
  v = wxpay.verifyNotifySignature({ ...headers, 'wechatpay-timestamp': oldTs, 'wechatpay-signature': oldSig }, body);
  check('过期时间戳被拒（防重放）', v.ok, false);

  // --- 情形 5：缺少签名头 ---
  v = wxpay.verifyNotifySignature({}, body);
  check('缺少签名头被拒', v.ok, false);

  // --- 情形 6：用另一把私钥签名（身份不符）---
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const foreignSig = sign(other.privateKey.export({ type: 'pkcs8', format: 'pem' }), ts, nonce, body);
  v = wxpay.verifyNotifySignature({ ...headers, 'wechatpay-signature': foreignSig }, body);
  check('他人私钥签名被拒', v.ok, false);

  // 清理
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n结果: ${passed} 通过, ${failed} 失败`);
  process.exit(failed ? 1 : 0);
}

main();
