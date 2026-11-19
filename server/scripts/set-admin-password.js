#!/usr/bin/env node
/**
 * 改商家后台（admins 表）的登录密码。
 *
 * 用法：
 *   ADMIN_PASSWORD='新密码' node scripts/set-admin-password.js admin
 *   node scripts/set-admin-password.js admin '新密码'
 *
 * 为什么不放在小程序/后台里：这套系统的后台账号是 bootstrap 账号，
 * 没有「修改密码」接口，避免被越权改掉。运维改密走这个脚本。
 *
 * 注意：不要用 `node scripts/initDb.js` 之后的老口令 —— seed.sql 已经改成
 * ON DUPLICATE 不回写 password_hash，重跑 initDb 不会重置密码。
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../src/config/db');

(async () => {
  const username = process.argv[2];
  const password = process.argv[3] || process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    console.error("用法: ADMIN_PASSWORD='新密码' node scripts/set-admin-password.js <用户名>");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('密码至少 8 位');
    process.exit(1);
  }

  const hash = bcrypt.hashSync(password, 10);
  const [result] = await db.query(
    'UPDATE admins SET password_hash = ? WHERE username = ?',
    [hash, username]
  );

  if (!result.affectedRows) {
    console.error('没有这个账号：' + username);
    process.exit(1);
  }

  // 顺手清掉该账号所有未使用的登录验证码（改密后旧的验证码不该还能用）
  await db.query('DELETE FROM login_codes WHERE phone = (SELECT phone FROM admins WHERE username = ?)', [username])
    .catch(() => {});

  console.log('已更新 ' + username + ' 的密码（bcrypt cost 10，长度 ' + password.length + '）');
  process.exit(0);
})().catch((err) => {
  console.error('失败: ' + (err && err.message ? err.message : err));
  process.exit(1);
});
