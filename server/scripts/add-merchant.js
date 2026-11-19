#!/usr/bin/env node
/**
 * 商家账号管理（店主统一开通，商家自己设密码）。
 *
 * 用法：
 *   node scripts/add-merchant.js --list
 *   node scripts/add-merchant.js 13800001111            # 只开通号码，不设密码
 *   node scripts/add-merchant.js 13800001111 初始密码   # 顺便给个初始密码
 *   node scripts/add-merchant.js 13800001111 初始密码 收银小妹
 *
 * 说明：
 * - 「不设密码」= 库里存一个谁都不知道的随机串，密码登录必然失败；
 *   商家用「验证码登录」（验证码发到企业微信群）进去后，到设置页自己设密码。
 * - 商家手机号同时也用作登录用户名（username），方便与网页后台对应。
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../src/config/db');

function usage() {
  console.log('用法：');
  console.log('  node scripts/add-merchant.js --list');
  console.log('  node scripts/add-merchant.js <手机号> [密码] [姓名]');
  console.log('');
  console.log('不填密码 = 只开通号码，商家用验证码登录后自己设密码。');
}

async function list() {
  const [rows] = await db.query('SELECT id, username, phone, name, (openid IS NOT NULL) AS bound FROM admins ORDER BY id');
  if (!rows.length) return console.log('（还没有商家账号）');
  console.log('id\t手机号\t姓名\t微信已绑定\t用户名');
  rows.forEach((r) => {
    console.log([r.id, r.phone || '-', r.name || '-', r.bound ? '是' : '否', r.username].join('\t'));
  });
}

(async () => {
  const args = process.argv.slice(2);

  if (!args.length || args[0] === '--help' || args[0] === '-h') {
    usage();
    process.exit(0);
  }
  if (args[0] === '--list') {
    await list();
    process.exit(0);
  }

  const phone = String(args[0] || '').trim();
  const password = args[1] ? String(args[1]) : '';
  const name = args[2] ? String(args[2]) : '店主';

  if (!/^1[3-9]\d{9}$/.test(phone)) {
    console.error('手机号格式不对：' + phone);
    process.exit(1);
  }
  if (password && password.length < 8) {
    console.error('密码至少 8 位');
    process.exit(1);
  }

  const [exists] = await db.query('SELECT id FROM admins WHERE phone = ? OR username = ?', [phone, phone]);
  if (exists.length) {
    console.error('这个手机号/用户名已经有账号了（id=' + exists[0].id + '）。要改密码用：');
    console.error('  ADMIN_PASSWORD=新密码 node scripts/set-admin-password.js ' + phone);
    process.exit(1);
  }

  // 不给密码时存空串（= 没有可用密码）：
  // 密码登录必然失败，商家先用验证码登录，再自己设密码。
  // 用随机串的话会变成「有密码但谁都不知道」，反而要求先填原密码，卡死。
  const hash = password ? bcrypt.hashSync(password, 10) : '';

  const [r] = await db.query(
    'INSERT INTO admins (username, password_hash, phone, name) VALUES (?, ?, ?, ?)',
    [phone, hash, phone, name]
  );

  console.log('已开通商家账号：id=' + r.insertId + '  手机号=' + phone + '  姓名=' + name);
  if (password) {
    console.log('初始密码：' + password + '（请让商家登录后到「设置 → 修改密码」改掉）');
  } else {
    console.log('未设密码：商家在小程序登录页用「验证码登录」（验证码会发到企业微信群），进去后自己设密码。');
  }
  process.exit(0);
})().catch((e) => {
  console.error('失败：' + (e && e.message ? e.message : e));
  process.exit(1);
});
