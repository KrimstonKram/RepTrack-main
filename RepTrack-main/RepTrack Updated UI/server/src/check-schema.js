import 'dotenv/config'
import pool from './db.js'

const expected = {
  admin_activity: ['id','action','actor_user_id','target_user_id','details','created_at'],
  announcement_reads: ['announcement_id','user_id','read_at'],
  announcements: ['id','title','message','image','announcement_type','status','publish_at','published_at','created_by','updated_by','created_at','updated_at'],
  custom_exercises: ['id','user_id','name','muscle_group','equipment','difficulty','description','created_at','image'],
  exercises: ['id','name','description','instructions','muscle_group','secondary_muscles','equipment','difficulty','category','image','status','created_at','updated_at','created_by','updated_by'],
  exercise_notes: ['id','user_id','exercise_key','note','created_at','updated_at'],
  gym_locations: ['id','user_id','name','created_at'],
  routine_exercises: ['id','routine_id','name','position','config','rest_seconds','note','superset_group'],
  routine_sets: ['id','routine_exercise_id','position','set_type','weight','weight_unit','rep_mode','reps','reps_min','reps_max','rest_seconds'],
  routines: ['id','user_id','name','focus','days_per_week','created_at','description'],
  user_reports: ['id','user_id','category','subject','description','status','admin_notes','resolution_details','resolved_by','resolved_at','created_at','updated_at'],
  sessions: ['token_hash','user_id','expires_at'],
  users: ['id','full_name','email','password_hash','created_at','username','fitness_goal','experience_level','workout_days','bio','sex','birthday','height_cm','weight_kg','role','account_status'],
  workout_exercises: ['id','workout_id','name','position','superset_group','note'],
  workout_imports: ['user_id','imported_at'],
  workout_notes: ['id','workout_id','user_id','note','created_at','updated_at'],
  workout_sets: ['id','exercise_id','position','weight','reps','completed','set_type','weight_unit','rep_mode','reps_min','reps_max'],
  workouts: ['id','user_id','name','performed_at','created_at','description','start_at','finished_at','duration_seconds','gym_location','gym_location_id','client_key'],
}

try {
  const [dbRows] = await pool.query('SELECT DATABASE() AS name')
  const databaseName = dbRows[0]?.name
  if (databaseName !== process.env.DB_NAME) throw new Error(`Expected database ${process.env.DB_NAME}, connected to ${databaseName}`)

  const [rows] = await pool.execute(
    `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
     FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ?`,
    [databaseName],
  )
  const actual = new Map()
  for (const row of rows) {
    if (!actual.has(row.tableName)) actual.set(row.tableName, new Set())
    actual.get(row.tableName).add(row.columnName)
  }

  const problems = []
  for (const [table, columns] of Object.entries(expected)) {
    if (!actual.has(table)) {
      problems.push(`Missing table: ${table}`)
      continue
    }
    for (const column of columns) {
      if (!actual.get(table).has(column)) problems.push(`Missing column: ${table}.${column}`)
    }
  }

  if (problems.length) {
    console.error('SCHEMA CHECK FAILED')
    for (const problem of problems) console.error(`- ${problem}`)
    process.exitCode = 1
  } else {
    console.log(`SCHEMA CHECK PASSED: ${Object.keys(expected).length} tables and all ${Object.values(expected).reduce((n, cols) => n + cols.length, 0)} required columns are present in ${databaseName}.`)
    console.log('This verifies table/column presence only; it does not verify indexes, foreign keys, or route behavior.')
  }
} catch (error) {
  console.error('SCHEMA CHECK ERROR:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}