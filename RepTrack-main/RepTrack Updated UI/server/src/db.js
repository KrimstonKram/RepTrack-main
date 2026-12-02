import 'dotenv/config'
import mysql from 'mysql2/promise'

const required = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_NAME']
const missing = required.filter((key) => !process.env[key])
if (missing.length) {
  throw new Error(`Missing required MySQL environment variables: ${missing.join(', ')}`)
}

if (process.env.NODE_ENV === 'test') {
  const testDatabaseName = process.env.REPTRACK_TEST_DB_NAME
  if (
    !testDatabaseName
    || process.env.DB_NAME !== testDatabaseName
    || !/(?:^|_)test(?:_|$)/i.test(testDatabaseName)
  ) {
    throw new Error('Tests require DB_NAME to match a dedicated REPTRACK_TEST_DB_NAME containing "test".')
  }
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 10,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: 'utf8mb4',
  decimalNumbers: true,
})

export async function query(sql, values = []) {
  const [rows] = await pool.execute(sql, values)
  return rows
}

export async function withTransaction(work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    try { await connection.rollback() } catch (rollbackError) {
      error.rollbackError = rollbackError
    }
    throw error
  } finally {
    connection.release()
  }
}

export async function checkDatabaseConnection() {
  const rows = await query('SELECT DATABASE() AS databaseName, VERSION() AS version')
  if (rows[0]?.databaseName !== process.env.DB_NAME) {
    throw new Error(`Connected to unexpected database: ${rows[0]?.databaseName ?? 'none'}`)
  }
  return rows[0]
}

export async function closeDatabase() {
  await pool.end()
}

export default pool