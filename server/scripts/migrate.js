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
