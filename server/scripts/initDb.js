require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function main() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'food_order';

  const conn = await mysql.createConnection({ host, port, user, password, multipleStatements: true });
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${database}\``);

  const schema = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
  const seed = fs.readFileSync(path.join(__dirname, '..', 'sql', 'seed.sql'), 'utf8');

  // 安全提示：seed 对 id 1-8 的菜品是 ON DUPLICATE KEY UPDATE，
  // 手工重复执行会把改过的菜名/价格/图片覆盖回种子值（库存、销量不受影响）。
  const [[cnt]] = await conn.query("SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = ? AND table_name = 'dishes'", [database]);
  if (cnt && Number(cnt.c) > 0) {
    const [[rows]] = await conn.query('SELECT COUNT(*) AS c FROM dishes');
    if (rows && Number(rows.c) > 0) {
      console.warn('⚠  库里已有 ' + rows.c + ' 个菜品：重复执行 db:init 会用种子覆盖 id 1-8 的名称/价格/图片/状态');
      console.warn('   只想升级表结构请用：npm run db:migrate');
    }
  }

  await conn.query(schema);
  await conn.query(seed);

  await conn.end();
  console.log('Database initialized successfully');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
