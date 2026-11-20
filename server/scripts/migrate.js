require('dotenv').config();
const mysql = require('mysql2/promise');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    'SELECT COUNT(*) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column]
  );
  return rows[0].c > 0;
}

async function addColumn(conn, table, column, ddl) {
  if (!(await columnExists(conn, table, column))) {
    await conn.query('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + ddl);
    console.log('added ' + table + '.' + column);
  }
}

/** 把列改成可空（已经可空则跳过）——堂食不再需要手机号 */
async function makeColumnNullable(conn, table, column, typeDdl) {
  const [rows] = await conn.query(
    'SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column]
  );
  if (!rows.length) return;
  if (String(rows[0].n).toUpperCase() === 'YES') return;
  await conn.query('ALTER TABLE ' + table + ' MODIFY COLUMN ' + column + ' ' + typeDdl + ' NULL');
  console.log('made ' + table + '.' + column + ' nullable');
}

/** 确保 ENUM 列包含全部取值（用于新增「堂食」） */
async function ensureEnum(conn, table, column, values) {
  const [rows] = await conn.query(
    'SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column]
  );
  if (!rows.length) return;
  const current = String(rows[0].t || '');
  const missing = values.filter((v) => current.indexOf("'" + v + "'") < 0);
  if (!missing.length) return;
  const list = current.match(/'([^']*)'/g) || [];
  const all = [];
  for (const quoted of list) {
    const v = quoted.slice(1, -1);
    if (all.indexOf(v) < 0) all.push(v);
  }
  for (const v of values) if (all.indexOf(v) < 0) all.push(v);
  const enumSql = all.map((v) => "'" + v.replace(/'/g, "''") + "'").join(',');
  await conn.query('ALTER TABLE ' + table + ' MODIFY COLUMN ' + column + " ENUM(" + enumSql + ') NOT NULL');
  console.log('extended enum ' + table + '.' + column + ' -> ' + all.join('/'));
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'food_order',
    multipleStatements: true
  });

  await addColumn(conn, 'users', 'points', 'INT NOT NULL DEFAULT 0');
  await addColumn(conn, 'users', 'level', 'TINYINT NOT NULL DEFAULT 1');
  await addColumn(conn, 'users', 'total_spent', 'DECIMAL(10,2) NOT NULL DEFAULT 0');

  await addColumn(conn, 'orders', 'discount_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0');
  await addColumn(conn, 'orders', 'points_earned', 'INT NOT NULL DEFAULT 0');
  await addColumn(conn, 'orders', 'address_text', 'VARCHAR(255)');

  // 堂食：新增履约类型 + 桌号
  await ensureEnum(conn, 'orders', 'fulfillment_type', ['dinein', 'delivery', 'pickup']);
  await addColumn(conn, 'orders', 'table_no', 'VARCHAR(16) AFTER address_id');
  // 对账码：当日序号，方便顾客付款备注、商家对账
  await addColumn(conn, 'orders', 'short_code', 'VARCHAR(8) AFTER table_no');
  // 堂食不再要求手机号（打包自提/外卖仍必填，由服务端校验）
  await makeColumnNullable(conn, 'orders', 'phone', 'VARCHAR(32)');

  // 商家小程序端：手机号 + 微信绑定登录
  await addColumn(conn, 'admins', 'phone', 'VARCHAR(32) UNIQUE');
  await addColumn(conn, 'admins', 'openid', 'VARCHAR(64)');
  await addColumn(conn, 'admins', 'name', 'VARCHAR(64)');

  // 暂停接单
  await addColumn(conn, 'store', 'accepting_orders', 'TINYINT(1) NOT NULL DEFAULT 1');

  // 线下收款：收款码图片 + 提示文案
  await addColumn(conn, 'store', 'payment_qr', 'VARCHAR(255)');
  await addColumn(conn, 'store', 'payment_tip', 'VARCHAR(255)');

  // 菜品排序：商家可上下移动；老数据按 id 回填，保证原有顺序不变
  await addColumn(conn, 'dishes', 'sort_order', 'INT NOT NULL DEFAULT 0');
  await conn.query('UPDATE dishes SET sort_order = id WHERE sort_order = 0');

  // 首页轮播图（JSON 数组字符串），为空时小程序用内置默认图
  await addColumn(conn, 'store', 'banners', 'TEXT');

  // 新单推送配置存库：.env 不跟 git 走，换机器就会丢（迁移时就是这么丢的）
  await addColumn(conn, 'store', 'notify_webhook', 'VARCHAR(512)');
  await addColumn(conn, 'store', 'pushplus_token', 'VARCHAR(128)');

  await conn.query(
    'CREATE TABLE IF NOT EXISTS login_codes (' +
    ' id INT AUTO_INCREMENT PRIMARY KEY,' +
    ' phone VARCHAR(32) NOT NULL,' +
    ' code VARCHAR(8) NOT NULL,' +
    ' expires_at DATETIME NOT NULL,' +
    ' used TINYINT(1) NOT NULL DEFAULT 0,' +
    ' created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,' +
    ' INDEX idx_phone (phone)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
  );

  await conn.query(
    'CREATE TABLE IF NOT EXISTS points_log (' +
    ' id INT AUTO_INCREMENT PRIMARY KEY,' +
    ' user_id INT NOT NULL,' +
    ' order_id INT,' +
    ' points INT NOT NULL,' +
    ' type VARCHAR(16) NOT NULL DEFAULT ' + "'earn'" + ',' +
    ' remark VARCHAR(255),' +
    ' created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,' +
    ' INDEX idx_user (user_id)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
  );

  await conn.end();
  console.log('migration done');
}

main().catch((e) => { console.error(e); process.exit(1); });
