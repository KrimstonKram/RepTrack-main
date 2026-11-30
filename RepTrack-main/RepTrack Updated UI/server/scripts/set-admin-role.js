import Database from 'better-sqlite3'
import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.join(scriptDirectory, '../.env') })

const [emailArgument, role] = process.argv.slice(2)
const email = typeof emailArgument === 'string' ? emailArgument.trim().toLowerCase() : ''
const databasePath = process.env.REPTRACK_DB_PATH || path.join(scriptDirectory, '../data/reptrack.sqlite')

if (process.argv.length !== 4 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['admin', 'user'].includes(role)) {
  console.error('Usage: npm run admin:role -- <email> <admin|user>')
  process.exitCode = 1
} else {
  const database = new Database(databasePath)
  database.pragma('foreign_keys = ON')

  try {
    const userColumns = database.prepare('PRAGMA table_info(users)').all().map(({ name }) => name)
    if (!userColumns.includes('role') || !userColumns.includes('account_status')) {
      throw new Error('Start the server once to apply the admin schema before changing roles.')
    }

    const target = database.prepare(`
      SELECT id, email, role, account_status AS accountStatus
      FROM users WHERE email = ?
    `).get(email)
    if (!target) throw new Error('No account exists with that email. Register the account normally first.')
    if (role === 'admin' && target.accountStatus !== 'active') {
      throw new Error('A deactivated account cannot be granted administrator access.')
    }
    if (target.role === role) {
      console.log(`${email} already has the ${role} role.`)
    } else {
      if (target.role === 'admin' && target.accountStatus === 'active' && role === 'user') {
        const activeAdmins = database.prepare(
          "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND account_status = 'active'",
        ).get().count
        if (activeAdmins <= 1) throw new Error('The last active administrator cannot be demoted.')
      }

      database.transaction(() => {
        database.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, target.id)
        database.prepare(`
          INSERT INTO admin_activity (action, actor_user_id, target_user_id, details, created_at)
          VALUES (?, NULL, ?, ?, ?)
        `).run('user_role_changed', target.id, JSON.stringify({ email, from: target.role, to: role, source: 'cli' }), Date.now())
      })()
      console.log(`Updated ${email} to role ${role}.`)
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    database.close()
  }
}
