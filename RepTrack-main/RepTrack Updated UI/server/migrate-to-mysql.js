
import Database from 'better-sqlite3'
import pool from './src/db.js'

const sqlitePath = './data/reptrack.sqlite'

const tables = [
  'users',
  'sessions',
  'workouts',
  'workout_exercises',
  'workout_sets',
  'workout_imports',
  'custom_exercises',
  'routines',
  'routine_exercises',
  'exercise_notes',
  'routine_sets',
  'gym_locations',
  'workout_notes',
]

const migrationOrder = [
  'users',
  'sessions',
  'workouts',
  'workout_exercises',
  'workout_sets',
  'workout_imports',
  'custom_exercises',
  'routines',
  'routine_exercises',
  'exercise_notes',
  'routine_sets',
  'gym_locations',
  'workout_notes',
]

const quoteIdentifier = (name) => `\`${name}\``

async function migrateDatabase() {
  const sqlite = new Database(sqlitePath, {
    readonly: true,
    fileMustExist: true,
  })

  let connection
  let transactionStarted = false

  try {
    console.log('Connecting to MySQL...')

    connection = await pool.getConnection()

    console.log('MySQL connection established.')
    console.log('Checking destination tables...')

    // Verify that every destination table is empty.
    for (const table of tables) {
      const [rows] = await connection.query(
        `SELECT COUNT(*) AS total FROM ${quoteIdentifier(table)}`
      )

      if (Number(rows[0].total) !== 0) {
        throw new Error(
          `Migration stopped: MySQL table "${table}" is not empty.`
        )
      }
    }

    // Verify SQLite and MySQL column compatibility.
    console.log('Checking table structures...')

    for (const table of tables) {
      const sqliteColumns = sqlite
        .prepare(`PRAGMA table_info(${quoteIdentifier(table)})`)
        .all()
        .map((column) => column.name)

      const [mysqlColumns] = await connection.query(
        `SHOW COLUMNS FROM ${quoteIdentifier(table)}`
      )

      const mysqlNames = mysqlColumns.map((column) => column.Field)

      const missing = sqliteColumns.filter(
        (column) => !mysqlNames.includes(column)
      )

      const extra = mysqlNames.filter(
        (column) => !sqliteColumns.includes(column)
      )

      if (missing.length || extra.length) {
        throw new Error(
          `Column mismatch in "${table}". Missing: ${missing.join(', ') || 'None'}. Extra: ${extra.join(', ') || 'None'}.`
        )
      }
    }

    console.log('All table structures verified.')

    // Start one transaction for the entire migration.
    await connection.beginTransaction()
    transactionStarted = true

    const migratedCounts = {}

    for (const table of migrationOrder) {
      const rows = sqlite
        .prepare(`SELECT * FROM ${quoteIdentifier(table)}`)
        .all()

      const columns = sqlite
        .prepare(`PRAGMA table_info(${quoteIdentifier(table)})`)
        .all()
        .map((column) => column.name)

      console.log(`Migrating ${table}: ${rows.length} records...`)

      if (rows.length > 0) {
        const columnList = columns
          .map(quoteIdentifier)
          .join(', ')

        const placeholders = columns
          .map(() => '?')
          .join(', ')

        const insertSql = `
          INSERT INTO ${quoteIdentifier(table)}
          (${columnList})
          VALUES (${placeholders})
        `

        for (const row of rows) {
          const values = columns.map((column) => row[column])

          await connection.execute(insertSql, values)
        }
      }

      migratedCounts[table] = rows.length
    }

    // Verify record counts before committing.
    console.log('Validating migrated records...')

    for (const table of tables) {
      const [rows] = await connection.query(
        `SELECT COUNT(*) AS total FROM ${quoteIdentifier(table)}`
      )

      const mysqlCount = Number(rows[0].total)
      const expectedCount = migratedCounts[table]

      if (mysqlCount !== expectedCount) {
        throw new Error(
          `Record count mismatch in "${table}". Expected ${expectedCount}, found ${mysqlCount}.`
        )
      }

      console.log(`${table}: ${mysqlCount} records verified.`)
    }

    await connection.commit()
    transactionStarted = false

    console.log('\nMigration completed successfully!')
    console.log('All SQLite records were transferred to MySQL.')

  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback()
      console.error('Migration rolled back.')
    }

    console.error('\nMigration failed:', error.message)
    process.exitCode = 1

  } finally {
    sqlite.close()

    if (connection) {
      connection.release()
    }

    await pool.end()
  }
}

await migrateDatabase()