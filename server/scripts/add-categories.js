/**
 * 给现有数据库补分类（幂等，按名称判断，不覆盖已有分类）。
 *
 * 为什么单独一个脚本：seed.sql 只在「全新库」时执行（deploy.sh 会判断），
 * 现网库升级不会跑 seed，所以新分类要靠这个脚本补。
 *
 * 用法：
 *   node scripts/add-categories.js                 # 用内置的默认列表
 *   node scripts/add-categories.js 丸子类 素菜    # 只补指定名字
 *
 * 已存在的分类不会被改名、不会被改顺序，只补缺的。
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

// 默认要补的分类（按显示顺序）。「丸子」和「丸子类」重复，只保留「丸子类」。
const DEFAULT_CATEGORIES = ['丸子类', '素菜', '肉类', '海鲜', '加面', '调料', '汤面分装'];

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'food_order'
  });

  const requested = process.argv.slice(2).filter(Boolean);
  const wanted = requested.length ? requested : DEFAULT_CATEGORIES;

  const [existing] = await conn.query('SELECT id, name, sort FROM categories');
  const byName = new Map(existing.map((r) => [String(r.name), r]));
  let maxSort = existing.reduce((m, r) => Math.max(m, Number(r.sort) || 0), 0);

  const added = [];
  const skipped = [];
  for (const name of wanted) {
    if (byName.has(name)) { skipped.push(name); continue; }
    maxSort += 1;
    const [r] = await conn.query('INSERT INTO categories (name, sort) VALUES (?, ?)', [name, maxSort]);
    added.push(name + '(id=' + r.insertId + ')');
  }

  console.log('已有分类：' + existing.map((r) => r.name).join('、'));
  console.log('新增：' + (added.length ? added.join('、') : '（无）'));
  console.log('已存在跳过：' + (skipped.length ? skipped.join('、') : '（无）'));

  const [now] = await conn.query('SELECT id, name, sort FROM categories ORDER BY sort, id');
  console.log('\n当前全部分类：');
  now.forEach((r) => console.log('  ' + r.sort + '. ' + r.name + '  (id=' + r.id + ')'));

  await conn.end();
}

main().catch((err) => { console.error(err); process.exit(1); });
