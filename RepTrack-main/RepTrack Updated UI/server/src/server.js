import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import Database from 'better-sqlite3'
import express from 'express'

const scryptAsync = promisify(scrypt)
const app = express()
const port = Number(process.env.PORT || 3001)
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000
const cookieName = 'reptrack_session'
const maxExerciseImageBytes = 512 * 1024
const maxExerciseImageDataLength = Math.ceil(maxExerciseImageBytes / 3) * 4 + 64
const serverDirectory = path.dirname(fileURLToPath(import.meta.url))
const databasePath = process.env.REPTRACK_DB_PATH || path.join(serverDirectory, '../data/reptrack.sqlite')
mkdirSync(path.dirname(databasePath), { recursive: true })
const database = new Database(databasePath)

database.pragma('journal_mode = WAL')
database.pragma('foreign_keys = ON')
database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    performed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workout_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workout_sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exercise_id INTEGER NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    weight REAL NOT NULL,
    reps INTEGER NOT NULL,
    completed INTEGER NOT NULL CHECK (completed IN (0, 1))
  );

  CREATE TABLE IF NOT EXISTS workout_imports (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    imported_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    equipment TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    description TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    focus TEXT NOT NULL,
    days_per_week INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS routine_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exercise_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_key TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS routine_sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    routine_exercise_id INTEGER NOT NULL REFERENCES routine_exercises(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    set_type TEXT NOT NULL,
    weight REAL,
    weight_unit TEXT NOT NULL DEFAULT 'kg',
    rep_mode TEXT NOT NULL DEFAULT 'reps',
    reps INTEGER,
    reps_min INTEGER,
    reps_max INTEGER,
    rest_seconds INTEGER NOT NULL DEFAULT 90
  );

  CREATE TABLE IF NOT EXISTS gym_locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS workout_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    details TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
`)

const userColumns = database.prepare('PRAGMA table_info(users)').all().map((column) => column.name)
if (!userColumns.includes('username')) {
  database.exec('ALTER TABLE users ADD COLUMN username TEXT')
}
if (!userColumns.includes('role')) {
  database.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
}
if (!userColumns.includes('account_status')) {
  database.exec("ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active'")
}
if (!userColumns.includes('fitness_goal')) {
  database.exec("ALTER TABLE users ADD COLUMN fitness_goal TEXT NOT NULL DEFAULT 'Build Strength'")
}
if (!userColumns.includes('experience_level')) {
  database.exec("ALTER TABLE users ADD COLUMN experience_level TEXT NOT NULL DEFAULT 'Beginner'")
}
if (!userColumns.includes('workout_days')) {
  database.exec('ALTER TABLE users ADD COLUMN workout_days INTEGER NOT NULL DEFAULT 3')
}
if (!userColumns.includes('bio')) {
  database.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''")
}
const ensureColumn = (table, column, definition) => {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name)
  if (!columns.includes(column)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
ensureColumn('users', 'sex', "TEXT NOT NULL DEFAULT ''")
ensureColumn('users', 'birthday', "TEXT NOT NULL DEFAULT ''")
ensureColumn('users', 'height_cm', 'REAL')
ensureColumn('users', 'weight_kg', 'REAL')
ensureColumn('custom_exercises', 'image', "TEXT NOT NULL DEFAULT ''")

ensureColumn('routines', 'description', "TEXT NOT NULL DEFAULT ''")
ensureColumn('routine_exercises', 'config', "TEXT NOT NULL DEFAULT '{}'")
ensureColumn('routine_exercises', 'rest_seconds', 'INTEGER NOT NULL DEFAULT 90')
ensureColumn('routine_exercises', 'note', "TEXT NOT NULL DEFAULT ''")
ensureColumn('routine_exercises', 'superset_group', 'INTEGER')
ensureColumn('workouts', 'description', "TEXT NOT NULL DEFAULT ''")
ensureColumn('workouts', 'start_at', 'INTEGER')
ensureColumn('workouts', 'finished_at', 'INTEGER')
ensureColumn('workouts', 'duration_seconds', 'INTEGER NOT NULL DEFAULT 0')
ensureColumn('workouts', 'gym_location', "TEXT NOT NULL DEFAULT ''")
ensureColumn('workout_exercises', 'superset_group', 'INTEGER')
ensureColumn('workout_exercises', 'note', "TEXT NOT NULL DEFAULT ''")
ensureColumn('workout_sets', 'set_type', "TEXT NOT NULL DEFAULT 'Normal Set'")
ensureColumn('workout_sets', 'weight_unit', "TEXT NOT NULL DEFAULT 'kg'")
ensureColumn('workout_sets', 'rep_mode', "TEXT NOT NULL DEFAULT 'reps'")
ensureColumn('workout_sets', 'reps_min', 'INTEGER')
ensureColumn('workout_sets', 'reps_max', 'INTEGER')
ensureColumn('workouts', 'client_key', 'TEXT')
ensureColumn('workouts', 'gym_location_id', 'INTEGER')

database.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_workouts_user_client_key
  ON workouts(user_id, client_key) WHERE client_key IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_workouts_user_performed
  ON workouts(user_id, performed_at);
  CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout
  ON workout_exercises(workout_id);
  CREATE INDEX IF NOT EXISTS idx_workout_sets_exercise
  ON workout_sets(exercise_id);
  CREATE INDEX IF NOT EXISTS idx_routines_user
  ON routines(user_id);
  CREATE INDEX IF NOT EXISTS idx_routine_exercises_routine
  ON routine_exercises(routine_id);
  CREATE INDEX IF NOT EXISTS idx_exercise_notes_user_exercise
  ON exercise_notes(user_id, exercise_key);
  CREATE INDEX IF NOT EXISTS idx_workout_notes_workout
  ON workout_notes(workout_id);
  CREATE INDEX IF NOT EXISTS idx_admin_activity_created
  ON admin_activity(created_at);
`)

app.disable('x-powered-by')
app.use(express.json({ limit: '1mb' }))

const normalizeEmail = (email) => email.trim().toLowerCase()
const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
}

function sendError(response, status, message) {
  response.status(status).json({ error: message })
}

function validateCredentials({ fullName, email, password }) {
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 100) {
    return 'Enter your full name (up to 100 characters).'
  }
  if (typeof email !== 'string' || email.length > 254 || !isValidEmail(email.trim())) {
    return 'Enter a valid email address.'
  }
  if (
    typeof password !== 'string' ||
    password.length < 10 ||
    Buffer.byteLength(password, 'utf8') > 128 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    return 'Use a password with at least 10 characters, including a letter and a number.'
  }
  return null
}

async function createPasswordHash(password) {
  const salt = randomBytes(16)
  const derivedKey = await scryptAsync(password, salt, 64)
  return `${salt.toString('hex')}:${derivedKey.toString('hex')}`
}

async function matchesPassword(password, storedHash) {
  const [saltHex, keyHex] = storedHash.split(':')
  const expectedKey = Buffer.from(keyHex, 'hex')
  const actualKey = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expectedKey.length)
  return timingSafeEqual(expectedKey, actualKey)
}

function setSessionCookie(response, token) {
  response.cookie(cookieName, token, {
    ...cookieOptions,
    maxAge: sessionDurationMs,
  })
}

function createSession(userId) {
  const token = randomBytes(32).toString('base64url')
  database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, Date.now() + sessionDurationMs)
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now())
  return token
}

function getUserFromRequest(request) {
  const token = request.cookies?.[cookieName]
  if (!token) return null

  const now = Date.now()
  const session = database.prepare(`
    SELECT users.id, users.full_name AS fullName, users.email,
      users.username, users.fitness_goal AS fitnessGoal,
      users.experience_level AS experienceLevel,
      users.workout_days AS workoutDays, users.bio,
      users.sex, users.birthday, users.height_cm AS heightCm, users.weight_kg AS weightKg,
      users.role, users.account_status AS accountStatus
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), now)

  if (!session) {
    database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
    return null
  }
  return session
}

function requireAuthenticated(request, response, next) {
  const user = getUserFromRequest(request)
  if (!user) return sendError(response, 401, 'Please log in to access workout records.')
  if (user.accountStatus !== 'active') {
    const token = request.cookies?.[cookieName]
    if (token) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
    return sendError(response, 403, 'This account is deactivated.')
  }
  request.user = user
  next()
}

function requireAdmin(request, response, next) {
  return requireAuthenticated(request, response, () => {
    if (request.user.role !== 'admin') {
      return sendError(response, 403, 'Administrator access is required.')
    }
    next()
  })
}

function recordAdminActivity(action, actorUserId, targetUserId, details = {}) {
  database.prepare(`
    INSERT INTO admin_activity (action, actor_user_id, target_user_id, details, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(action, actorUserId, targetUserId, JSON.stringify(details), Date.now())
}

function localDateKey(date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function dateKeyAtOffset(timestamp, offsetMinutes) {
  const date = new Date(timestamp - offsetMinutes * 60 * 1000)
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null
}

function validateWorkoutDate(input, performedAt, startAt = performedAt) {
  if (input.performedDate === undefined) {
    const workoutDate = new Date(performedAt)
    const workoutStartDate = new Date(startAt)
    if (!Number.isFinite(workoutDate.getTime()) || !Number.isFinite(workoutStartDate.getTime())) {
      return 'Provide a valid workout date.'
    }
    const today = localDateKey(new Date())
    return localDateKey(workoutDate) > today || localDateKey(workoutStartDate) > today
      ? 'Workout date cannot be in the future.'
      : null
  }

  if (!isValidDateKey(input.performedDate)) return 'Provide a valid workout date.'

  const { timezoneOffsetMinutes, workoutTimezoneOffsetMinutes } = input
  if (
    !Number.isInteger(timezoneOffsetMinutes)
    || Math.abs(timezoneOffsetMinutes) > 14 * 60
    || !Number.isInteger(workoutTimezoneOffsetMinutes)
    || Math.abs(workoutTimezoneOffsetMinutes) > 14 * 60
  ) {
    return 'Provide valid local timezone information for the workout date.'
  }

  const todayAtOffset = dateKeyAtOffset(Date.now(), timezoneOffsetMinutes)
  if (input.performedDate > todayAtOffset) return 'Workout date cannot be in the future.'

  if (dateKeyAtOffset(performedAt, workoutTimezoneOffsetMinutes) !== input.performedDate) {
    return 'Workout date does not match the workout start time.'
  }
  const startDate = dateKeyAtOffset(startAt, workoutTimezoneOffsetMinutes)
  if (!startDate) return 'Provide a valid workout date.'
  if (startDate > todayAtOffset) return 'Workout date cannot be in the future.'
  return null
}

function normalizeWorkout(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide a valid workout record.' }
  }
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name || name.length > 100) return { error: 'Workout name is required and must be 100 characters or fewer.' }
  if (!Array.isArray(input.exercises) || input.exercises.length < 1 || input.exercises.length > 50) {
    return { error: 'A workout must contain between 1 and 50 exercises.' }
  }

  const exercises = []
  for (const exercise of input.exercises) {
    const exerciseName = typeof exercise?.name === 'string' ? exercise.name.trim() : ''
    if (!exerciseName || exerciseName.length > 100) {
      return { error: 'Each exercise needs a name of 100 characters or fewer.' }
    }
    if (!Array.isArray(exercise.sets) || exercise.sets.length < 1 || exercise.sets.length > 100) {
      return { error: 'Each exercise must contain between 1 and 100 sets.' }
    }

    const sets = []
    for (const set of exercise.sets) {
      const weight = Number(set?.weight)
      const repMode = set?.repMode === 'range' ? 'range' : 'reps'
      const reps = repMode === 'range'
        ? (Number(set?.repsMax) || Number(set?.repsMin) || 0)
        : Number(set?.reps)
      const repsMin = set?.repsMin === undefined || set?.repsMin === '' ? null : Number(set.repsMin)
      const repsMax = set?.repsMax === undefined || set?.repsMax === '' ? null : Number(set.repsMax)
      const completed = set?.completed ?? false
      if (!Number.isFinite(weight) || weight < 0 || weight > 10000) {
        return { error: 'Set weights must be numbers from 0 to 10,000 kg.' }
      }
      if (!Number.isInteger(reps) || reps < 0 || reps > 10000) {
        return { error: 'Set repetitions must be whole numbers from 0 to 10,000.' }
      }
      if (typeof completed !== 'boolean') return { error: 'Set completion must be true or false.' }
      const setType = ['Warm-up Set', 'Normal Set', 'Failure Set', 'Drop Set'].includes(set?.setType) ? set.setType : 'Normal Set'
      const weightUnit = ['kg', 'lbs'].includes(set?.weightUnit) ? set.weightUnit : 'kg'
      if (repMode === 'range' && (!Number.isInteger(repsMin) || !Number.isInteger(repsMax) || repsMin < 0 || repsMax < repsMin)) {
        return { error: 'Rep ranges require valid minimum and maximum repetition values.' }
      }
      sets.push({ weight, reps: repMode === 'range' ? (repsMax || repsMin || 0) : reps, repsMin, repsMax, completed, setType, weightUnit, repMode })
    }
    exercises.push({
      name: exerciseName,
      sets,
      supersetGroup: Number.isInteger(exercise?.supersetGroup) ? exercise.supersetGroup : null,
      note: typeof exercise?.note === 'string' ? exercise.note.trim().slice(0, 500) : '',
    })
  }

  let performedAt = Date.now()
  if (input.performedAt !== undefined || input.date !== undefined) {
    const suppliedDate = input.performedAt ?? input.date
    performedAt = typeof suppliedDate === 'number' ? suppliedDate : Date.parse(suppliedDate)
    if (!Number.isFinite(performedAt) || performedAt < 0) {
      const oldTimestamp = Number(input.id)
      performedAt = Number.isSafeInteger(oldTimestamp) && oldTimestamp > 1000000000000
        ? oldTimestamp
        : Date.parse(input.date)
    }
    if (!Number.isFinite(performedAt) || performedAt < 0) {
      return { error: 'Provide a valid workout date.' }
    }
  }
  const startAt = input.startAt ? Number(input.startAt) : performedAt
  const workoutDateError = validateWorkoutDate(input, performedAt, startAt)
  if (workoutDateError) return { error: workoutDateError }

  const finishedAt = input.finishedAt ? Number(input.finishedAt) : performedAt
  const durationSeconds = Number.isFinite(Number(input.durationSeconds))
    ? Math.max(0, Math.round(Number(input.durationSeconds)))
    : 0
  if (Number.isFinite(startAt) && Number.isFinite(finishedAt) && finishedAt < startAt) {
    return { error: 'Finish time cannot be before start time.' }
  }
  if (durationSeconds > 7 * 24 * 60 * 60) {
    return { error: 'Workout duration cannot exceed 7 days.' }
  }
  const clientKey = typeof input.clientKey === 'string' && input.clientKey.trim()
    ? input.clientKey.trim().slice(0, 100)
    : null
  return {
    workout: {
      name,
      clientKey,
      description: typeof input.description === 'string' ? input.description.trim().slice(0, 1000) : '',
      startAt: Number.isFinite(startAt) ? startAt : performedAt,
      finishedAt: Number.isFinite(finishedAt) ? finishedAt : performedAt,
      durationSeconds,
      gymLocation: typeof input.gymLocation === 'string' ? input.gymLocation.trim().slice(0, 200) : '',
      performedAt,
      exercises,
    },
  }
}

function insertWorkout(userId, workout) {
  const now = Date.now()
  let gymLocationId = null
  if (workout.gymLocation) {
    const existingGym = database.prepare(
      'SELECT id FROM gym_locations WHERE user_id = ? AND name = ?',
    ).get(userId, workout.gymLocation)
    if (existingGym) {
      gymLocationId = existingGym.id
    } else {
      gymLocationId = database.prepare(
        'INSERT INTO gym_locations (user_id, name, created_at) VALUES (?, ?, ?)',
      ).run(userId, workout.gymLocation, now).lastInsertRowid
    }
  }
  const result = database.prepare(`
    INSERT INTO workouts
      (user_id, name, performed_at, created_at, description, start_at, finished_at, duration_seconds, gym_location, gym_location_id, client_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    workout.name,
    workout.performedAt,
    now,
    workout.description,
    workout.startAt,
    workout.finishedAt,
    workout.durationSeconds,
    workout.gymLocation,
    gymLocationId,
    workout.clientKey,
  )
  const workoutId = result.lastInsertRowid
  insertWorkoutDetails(workoutId, workout.exercises)
  if (workout.description) {
    database.prepare(`
      INSERT INTO workout_notes (workout_id, user_id, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(workoutId, userId, workout.description, now, now)
  }
  return workoutId
}

function replaceWorkout(workoutId, userId, workout) {
  let gymLocationId = null
  if (workout.gymLocation) {
    const existingGym = database.prepare(
      'SELECT id FROM gym_locations WHERE user_id = ? AND name = ?',
    ).get(userId, workout.gymLocation)
    gymLocationId = existingGym
      ? existingGym.id
      : database.prepare(
          'INSERT INTO gym_locations (user_id, name, created_at) VALUES (?, ?, ?)',
        ).run(userId, workout.gymLocation, Date.now()).lastInsertRowid
  }
  database.prepare(`
    UPDATE workouts SET
      name = ?, performed_at = ?, description = ?, start_at = ?, finished_at = ?,
      duration_seconds = ?, gym_location = ?, gym_location_id = ?
    WHERE id = ? AND user_id = ?
  `).run(
    workout.name,
    workout.performedAt,
    workout.description,
    workout.startAt,
    workout.finishedAt,
    workout.durationSeconds,
    workout.gymLocation,
    gymLocationId,
    workoutId,
    userId,
  )
  database.prepare('DELETE FROM workout_exercises WHERE workout_id = ?').run(workoutId)
  insertWorkoutDetails(workoutId, workout.exercises)
  database.prepare('DELETE FROM workout_notes WHERE workout_id = ? AND user_id = ?').run(workoutId, userId)
  if (workout.description) {
    const now = Date.now()
    database.prepare(`
      INSERT INTO workout_notes (workout_id, user_id, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(workoutId, userId, workout.description, now, now)
  }
}

function insertWorkoutDetails(workoutId, exercises) {
  const insertExercise = database.prepare(`
    INSERT INTO workout_exercises (workout_id, name, position, superset_group, note) VALUES (?, ?, ?, ?, ?)
  `)
  const insertSet = database.prepare(`
    INSERT INTO workout_sets
      (exercise_id, position, weight, reps, completed, set_type, weight_unit, rep_mode, reps_min, reps_max)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  exercises.forEach((exercise, exerciseIndex) => {
    const exerciseId = insertExercise.run(
      workoutId,
      exercise.name,
      exerciseIndex,
      exercise.supersetGroup,
      exercise.note,
    ).lastInsertRowid
    exercise.sets.forEach((set, setIndex) => {
      insertSet.run(
        exerciseId,
        setIndex,
        set.weight,
        set.reps,
        set.completed ? 1 : 0,
        set.setType,
        set.weightUnit,
        set.repMode,
        set.repsMin,
        set.repsMax,
      )
    })
  })
}

function getWorkout(userId, workoutId) {
  const workout = database.prepare(`
    SELECT id, name, performed_at AS performedAt, description, start_at AS startAt,
      finished_at AS finishedAt, duration_seconds AS durationSeconds, gym_location AS gymLocation
    FROM workouts WHERE id = ? AND user_id = ?
  `).get(workoutId, userId)
  if (!workout) return null

  workout.date = new Date(workout.performedAt).toISOString()
  workout.exercises = database.prepare(`
    SELECT id, name, superset_group AS supersetGroup, note
    FROM workout_exercises WHERE workout_id = ? ORDER BY position, id
  `).all(workoutId).map((exercise) => ({
    ...exercise,
    sets: database.prepare(`
      SELECT id, weight, reps, completed, set_type AS setType, weight_unit AS weightUnit,
        rep_mode AS repMode, reps_min AS repsMin, reps_max AS repsMax
      FROM workout_sets WHERE exercise_id = ? ORDER BY position, id
    `).all(exercise.id).map((set) => ({ ...set, completed: Boolean(set.completed) })),
  }))
  return workout
}

function getWorkouts(userId) {
  const workoutIds = database.prepare(`
    SELECT id FROM workouts WHERE user_id = ? ORDER BY performed_at DESC, id DESC
  `).all(userId)
  return workoutIds.map(({ id }) => getWorkout(userId, id))
}

function parseAdminPagination(query, defaultLimit = 50) {
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit)
  const offset = query.offset === undefined ? 0 : Number(query.offset)
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    return null
  }
  return { limit: Math.min(limit, 100), offset }
}

function getAdminActivity(limit, offset = 0) {
  return database.prepare(`
    SELECT activity.id, activity.action, activity.details, activity.created_at AS createdAt,
      actor.id AS actorUserId, actor.full_name AS actorName, actor.email AS actorEmail,
      target.id AS targetUserId, target.full_name AS targetName, target.email AS targetEmail
    FROM admin_activity AS activity
    LEFT JOIN users AS actor ON actor.id = activity.actor_user_id
    LEFT JOIN users AS target ON target.id = activity.target_user_id
    ORDER BY activity.created_at DESC, activity.id DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset).map(({ details, ...activity }) => {
    let parsedDetails = {}
    try { parsedDetails = JSON.parse(details) } catch {}
    return { ...activity, details: parsedDetails }
  })
}

app.use((request, _response, next) => {
  const cookieHeader = request.headers.cookie || ''
  request.cookies = Object.fromEntries(
    cookieHeader.split(';').map((part) => {
      const separator = part.indexOf('=')
      if (separator < 0) return ['', '']
      return [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())]
    }).filter(([name]) => name),
  )
  next()
})

app.get('/api/auth/me', (request, response) => {
  const user = getUserFromRequest(request)
  response.json({ user: user?.accountStatus === 'active' ? user : null })
})

app.put('/api/auth/profile', requireAuthenticated, (request, response, next) => {
  const { fullName, email, username, fitnessGoal, experienceLevel, workoutDays, bio, sex, birthday, heightCm, weightKg, customFitnessGoal } = request.body || {}
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 100) {
    return sendError(response, 400, 'Enter your full name (up to 100 characters).')
  }
  if (typeof email !== 'string' || email.length > 254 || !isValidEmail(email.trim())) {
    return sendError(response, 400, 'Enter a valid email address.')
  }
  if (typeof username !== 'undefined' && (typeof username !== 'string' || username.trim().length > 40)) {
    return sendError(response, 400, 'Username must be 40 characters or fewer.')
  }
  const normalizedWorkoutDays = Number(workoutDays)
  if (typeof workoutDays !== 'undefined' && (!Number.isInteger(normalizedWorkoutDays) || normalizedWorkoutDays < 1 || normalizedWorkoutDays > 7)) {
    return sendError(response, 400, 'Preferred workout days must be from 1 to 7.')
  }
  if (typeof sex !== 'undefined' && typeof sex === 'string' && sex.length > 30) return sendError(response, 400, 'Sex must be 30 characters or fewer.')
  if (typeof birthday !== 'undefined' && birthday !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(Date.parse(birthday)))) {
    return sendError(response, 400, 'Enter a valid birthday.')
  }
  const normalizedHeight = heightCm === '' || heightCm === null || heightCm === undefined ? null : Number(heightCm)
  const normalizedWeight = weightKg === '' || weightKg === null || weightKg === undefined ? null : Number(weightKg)
  if (normalizedHeight !== null && (!Number.isFinite(normalizedHeight) || normalizedHeight < 30 || normalizedHeight > 300)) {
    return sendError(response, 400, 'Height must be between 30 and 300 cm.')
  }
  if (normalizedWeight !== null && (!Number.isFinite(normalizedWeight) || normalizedWeight < 20 || normalizedWeight > 500)) {
    return sendError(response, 400, 'Weight must be between 20 and 500 kg.')
  }
  const selectedFitnessGoal = fitnessGoal === 'Other'
    ? (typeof customFitnessGoal === 'string' && customFitnessGoal.trim() ? customFitnessGoal.trim().slice(0, 100) : 'Other')
    : (typeof fitnessGoal === 'string' ? fitnessGoal.trim() : 'Build Strength')

  try {
    database.prepare(`
      UPDATE users SET
        full_name = ?, email = ?, username = ?,
        fitness_goal = ?, experience_level = ?, workout_days = ?, bio = ?,
        sex = ?, birthday = ?, height_cm = ?, weight_kg = ?
      WHERE id = ?
    `).run(
      fullName.trim(),
      normalizeEmail(email),
      typeof username === 'string' ? username.trim() : null,
      selectedFitnessGoal,
      typeof experienceLevel === 'string' ? experienceLevel.trim() : 'Beginner',
      Number.isInteger(normalizedWorkoutDays) ? normalizedWorkoutDays : 3,
      typeof bio === 'string' ? bio.trim().slice(0, 500) : '',
      typeof sex === 'string' ? sex.trim() : '',
      typeof birthday === 'string' ? birthday : '',
      normalizedHeight,
      normalizedWeight,
      request.user.id,
    )
    response.json({
      user: {
        id: request.user.id,
        fullName: fullName.trim(),
        email: normalizeEmail(email),
        username: typeof username === 'string' ? username.trim() : null,
        fitnessGoal: selectedFitnessGoal,
        experienceLevel: typeof experienceLevel === 'string' ? experienceLevel.trim() : 'Beginner',
        workoutDays: Number.isInteger(normalizedWorkoutDays) ? normalizedWorkoutDays : 3,
        bio: typeof bio === 'string' ? bio.trim().slice(0, 500) : '',
        sex: typeof sex === 'string' ? sex.trim() : '',
        birthday: typeof birthday === 'string' ? birthday : '',
        heightCm: normalizedHeight,
        weightKg: normalizedWeight,
        role: request.user.role,
        accountStatus: request.user.accountStatus,
      },
    })
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return sendError(response, 409, 'An account with this email already exists.')
    }
    next(error)
  }
})

app.post('/api/auth/register', async (request, response, next) => {
  try {
    const { fullName, email, password } = request.body || {}
    const validationError = validateCredentials({ fullName, email, password })
    if (validationError) return sendError(response, 400, validationError)

    const normalizedEmail = normalizeEmail(email)
    if (database.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail)) {
      return sendError(response, 409, 'An account with this email already exists. Log in instead.')
    }

    const passwordHash = await createPasswordHash(password)
    const userId = database.transaction(() => {
      const result = database.prepare(`
        INSERT INTO users (full_name, email, password_hash, created_at)
        VALUES (?, ?, ?, ?)
      `).run(fullName.trim(), normalizedEmail, passwordHash, Date.now())
      recordAdminActivity('user_registered', result.lastInsertRowid, result.lastInsertRowid, {
        email: normalizedEmail,
      })
      return result.lastInsertRowid
    })()
    const token = createSession(userId)
    setSessionCookie(response, token)

    response.status(201).json({
      user: { id: userId, fullName: fullName.trim(), email: normalizedEmail, role: 'user', accountStatus: 'active' },
    })
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return sendError(response, 409, 'An account with this email already exists. Log in instead.')
    }
    next(error)
  }
})

app.post('/api/auth/login', async (request, response, next) => {
  try {
    const { email, password } = request.body || {}
    if (typeof email !== 'string' || !isValidEmail(email.trim()) || typeof password !== 'string' || !password) {
      return sendError(response, 400, 'Enter a valid email address and password.')
    }

    const user = database.prepare(`
      SELECT id, full_name AS fullName, email, password_hash AS passwordHash,
        username, fitness_goal AS fitnessGoal, experience_level AS experienceLevel,
        workout_days AS workoutDays, bio,
        sex, birthday, height_cm AS heightCm, weight_kg AS weightKg,
        role, account_status AS accountStatus
      FROM users WHERE email = ?
    `).get(normalizeEmail(email))
    if (!user || !(await matchesPassword(password, user.passwordHash))) {
      return sendError(response, 401, 'Email or password is incorrect.')
    }
    if (user.accountStatus !== 'active') return sendError(response, 403, 'This account is deactivated.')

    const token = createSession(user.id)
    setSessionCookie(response, token)
    response.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        username: user.username,
        fitnessGoal: user.fitnessGoal,
        experienceLevel: user.experienceLevel,
        workoutDays: user.workoutDays,
        bio: user.bio,
        sex: user.sex,
        birthday: user.birthday,
        heightCm: user.heightCm,
        weightKg: user.weightKg,
        role: user.role,
        accountStatus: user.accountStatus,
      },
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/auth/login', async (request, response, next) => {
  try {
    const { email, password } = request.body || {}
    if (typeof email !== 'string' || email.length > 254 || !isValidEmail(email.trim()) || typeof password !== 'string' || !password) {
      return sendError(response, 400, 'Enter a valid email address and password.')
    }

    const user = database.prepare(`
      SELECT id, full_name AS fullName, email, password_hash AS passwordHash,
        role, account_status AS accountStatus
      FROM users WHERE email = ?
    `).get(normalizeEmail(email))
    if (!user || !(await matchesPassword(password, user.passwordHash)) || user.role !== 'admin') {
      return sendError(response, 401, 'Administrator email or password is incorrect.')
    }
    if (user.accountStatus !== 'active') return sendError(response, 403, 'This account is deactivated.')

    setSessionCookie(response, createSession(user.id))
    recordAdminActivity('admin_login', user.id, user.id)
    response.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
      },
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/dashboard', requireAdmin, (_request, response) => {
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000
  const stats = {
    totalUsers: database.prepare('SELECT COUNT(*) AS count FROM users').get().count,
    activeUsers30d: database.prepare(`
      SELECT COUNT(DISTINCT workouts.user_id) AS count
      FROM workouts
      JOIN users ON users.id = workouts.user_id
      WHERE users.account_status = 'active' AND workouts.performed_at >= ?
    `).get(thirtyDaysAgo).count,
    totalWorkoutSessions: database.prepare('SELECT COUNT(*) AS count FROM workouts').get().count,
    totalRoutines: database.prepare('SELECT COUNT(*) AS count FROM routines').get().count,
  }
  const recentUserRegistrations = database.prepare(`
    SELECT id, full_name AS fullName, email, role,
      account_status AS accountStatus, created_at AS createdAt
    FROM users ORDER BY created_at DESC, id DESC LIMIT 8
  `).all()
  response.json({ stats, recentUserRegistrations, recentActivity: getAdminActivity(8) })
})

app.get('/api/admin/users', requireAdmin, (request, response) => {
  const query = typeof request.query.q === 'string' ? request.query.q.trim() : ''
  const role = request.query.role === undefined ? 'all' : request.query.role
  const accountStatus = request.query.status === undefined ? 'all' : request.query.status
  const pagination = parseAdminPagination(request.query)
  if (query.length > 100) return sendError(response, 400, 'Search must be 100 characters or fewer.')
  if (!['all', 'user', 'admin'].includes(role)) return sendError(response, 400, 'Invalid role filter.')
  if (!['all', 'active', 'deactivated'].includes(accountStatus)) return sendError(response, 400, 'Invalid account status filter.')
  if (!pagination) return sendError(response, 400, 'Invalid pagination values.')

  const conditions = []
  const values = []
  if (query) {
    conditions.push('(instr(lower(full_name), lower(?)) > 0 OR instr(lower(email), lower(?)) > 0)')
    values.push(query, query)
  }
  if (role !== 'all') {
    conditions.push('role = ?')
    values.push(role)
  }
  if (accountStatus !== 'all') {
    conditions.push('account_status = ?')
    values.push(accountStatus)
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const total = database.prepare(`SELECT COUNT(*) AS count FROM users ${whereClause}`).get(...values).count
  const users = database.prepare(`
    SELECT id, full_name AS fullName, email, username, role,
      account_status AS accountStatus, created_at AS createdAt,
      (SELECT COUNT(*) FROM workouts WHERE workouts.user_id = users.id) AS workoutCount,
      (SELECT COUNT(*) FROM routines WHERE routines.user_id = users.id) AS routineCount
    FROM users ${whereClause}
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...values, pagination.limit, pagination.offset)
  response.json({ users, total, ...pagination })
})

app.get('/api/admin/users/:id', requireAdmin, (request, response) => {
  const userId = Number(request.params.id)
  if (!Number.isSafeInteger(userId) || userId < 1) return sendError(response, 400, 'Invalid user id.')
  const user = database.prepare(`
    SELECT id, full_name AS fullName, email, username, role,
      account_status AS accountStatus, created_at AS createdAt,
      fitness_goal AS fitnessGoal, experience_level AS experienceLevel,
      workout_days AS workoutDays, bio, sex, birthday,
      height_cm AS heightCm, weight_kg AS weightKg
    FROM users WHERE id = ?
  `).get(userId)
  if (!user) return sendError(response, 404, 'User not found.')

  const workouts = database.prepare(`
    SELECT id, name, performed_at AS performedAt, duration_seconds AS durationSeconds
    FROM workouts WHERE user_id = ? ORDER BY performed_at DESC, id DESC LIMIT 20
  `).all(userId)
  const routines = database.prepare(`
    SELECT id, name, focus, days_per_week AS daysPerWeek, created_at AS createdAt
    FROM routines WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20
  `).all(userId)
  response.json({ user, workouts, routines })
})

app.patch('/api/admin/users/:id/status', requireAdmin, (request, response, next) => {
  const userId = Number(request.params.id)
  const accountStatus = request.body?.accountStatus
  if (!Number.isSafeInteger(userId) || userId < 1) return sendError(response, 400, 'Invalid user id.')
  if (!['active', 'deactivated'].includes(accountStatus)) return sendError(response, 400, 'Choose active or deactivated account status.')
  if (userId === request.user.id) return sendError(response, 409, 'You cannot change your own account status.')

  const target = database.prepare('SELECT id, email, role, account_status AS accountStatus FROM users WHERE id = ?').get(userId)
  if (!target) return sendError(response, 404, 'User not found.')
  if (target.role === 'admin' && target.accountStatus === 'active' && accountStatus === 'deactivated') {
    const activeAdminCount = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND account_status = 'active'").get().count
    if (activeAdminCount <= 1) return sendError(response, 409, 'The last active administrator cannot be deactivated.')
  }

  try {
    database.transaction(() => {
      if (target.accountStatus !== accountStatus) {
        database.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(accountStatus, userId)
        if (accountStatus === 'deactivated') database.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
        recordAdminActivity('account_status_changed', request.user.id, userId, {
          email: target.email,
          from: target.accountStatus,
          to: accountStatus,
        })
      }
    })()
    response.json({ user: { id: userId, role: target.role, accountStatus } })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/admin/users/:id/role', requireAdmin, (request, response, next) => {
  const userId = Number(request.params.id)
  const role = request.body?.role
  if (!Number.isSafeInteger(userId) || userId < 1) return sendError(response, 400, 'Invalid user id.')
  if (!['user', 'admin'].includes(role)) return sendError(response, 400, 'Choose user or admin role.')
  if (userId === request.user.id) return sendError(response, 409, 'You cannot change your own role.')

  const target = database.prepare('SELECT id, email, role, account_status AS accountStatus FROM users WHERE id = ?').get(userId)
  if (!target) return sendError(response, 404, 'User not found.')
  if (role === 'admin' && target.accountStatus !== 'active') {
    return sendError(response, 409, 'Activate the account before granting administrator access.')
  }
  if (target.role === 'admin' && target.accountStatus === 'active' && role === 'user') {
    const activeAdminCount = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND account_status = 'active'").get().count
    if (activeAdminCount <= 1) return sendError(response, 409, 'The last active administrator cannot be demoted.')
  }

  try {
    database.transaction(() => {
      if (target.role !== role) {
        database.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId)
        recordAdminActivity('user_role_changed', request.user.id, userId, {
          email: target.email,
          from: target.role,
          to: role,
        })
      }
    })()
    response.json({ user: { id: userId, role, accountStatus: target.accountStatus } })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/activity', requireAdmin, (request, response) => {
  const pagination = parseAdminPagination(request.query, 100)
  if (!pagination) return sendError(response, 400, 'Invalid pagination values.')
  const total = database.prepare('SELECT COUNT(*) AS count FROM admin_activity').get().count
  response.json({ activities: getAdminActivity(pagination.limit, pagination.offset), total, ...pagination })
})

app.post('/api/auth/logout', (request, response) => {
  const token = request.cookies?.[cookieName]
  if (token) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
  response.clearCookie(cookieName, cookieOptions)
  response.status(204).end()
})

app.get('/api/workouts', requireAuthenticated, (request, response) => {
  response.json({ workouts: getWorkouts(request.user.id) })
})

app.post('/api/workouts', requireAuthenticated, (request, response, next) => {
  const normalized = normalizeWorkout(request.body)
  if (normalized.error) return sendError(response, 400, normalized.error)

  try {
    if (normalized.workout.clientKey) {
      const existingId = database.prepare(`
        SELECT id FROM workouts WHERE user_id = ? AND client_key = ?
      `).get(request.user.id, normalized.workout.clientKey)?.id
      if (existingId) {
        return response.status(200).json({ workout: getWorkout(request.user.id, existingId) })
      }
    }
    const workoutId = database.transaction(() => insertWorkout(request.user.id, normalized.workout))()
    response.status(201).json({ workout: getWorkout(request.user.id, workoutId) })
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' && normalized.workout.clientKey) {
      const existingId = database.prepare(
        'SELECT id FROM workouts WHERE user_id = ? AND client_key = ?',
      ).get(request.user.id, normalized.workout.clientKey)?.id
      if (existingId) return response.status(200).json({ workout: getWorkout(request.user.id, existingId) })
    }
    next(error)
  }
})

app.post('/api/workouts/import', requireAuthenticated, (request, response, next) => {
  const workouts = request.body?.workouts
  if (!Array.isArray(workouts) || workouts.length > 100) {
    return sendError(response, 400, 'Provide up to 100 saved workout records to import.')
  }

  const normalizedWorkouts = []
  for (const workout of workouts) {
    const normalized = normalizeWorkout(workout)
    if (normalized.error) return sendError(response, 400, `Could not import workout: ${normalized.error}`)
    normalizedWorkouts.push(normalized.workout)
  }

  try {
    const imported = database.transaction(() => {
      if (database.prepare('SELECT user_id FROM workout_imports WHERE user_id = ?').get(request.user.id)) {
        return false
      }
      normalizedWorkouts.forEach((workout) => insertWorkout(request.user.id, workout))
      database.prepare('INSERT INTO workout_imports (user_id, imported_at) VALUES (?, ?)')
        .run(request.user.id, Date.now())
      return true
    })()
    response.json({ imported })
  } catch (error) {
    next(error)
  }
})

app.get('/api/workouts/:id', requireAuthenticated, (request, response) => {
  const workoutId = Number(request.params.id)
  if (!Number.isSafeInteger(workoutId) || workoutId < 1) return sendError(response, 400, 'Invalid workout id.')
  const workout = getWorkout(request.user.id, workoutId)
  if (!workout) return sendError(response, 404, 'Workout record not found.')
  response.json({ workout })
})

app.put('/api/workouts/:id', requireAuthenticated, (request, response, next) => {
  const workoutId = Number(request.params.id)
  if (!Number.isSafeInteger(workoutId) || workoutId < 1) return sendError(response, 400, 'Invalid workout id.')
  if (!database.prepare('SELECT id FROM workouts WHERE id = ? AND user_id = ?').get(workoutId, request.user.id)) {
    return sendError(response, 404, 'Workout record not found.')
  }

  const normalized = normalizeWorkout(request.body)
  if (normalized.error) return sendError(response, 400, normalized.error)

  try {
    database.transaction(() => replaceWorkout(workoutId, request.user.id, normalized.workout))()
    response.json({ workout: getWorkout(request.user.id, workoutId) })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/workouts', requireAuthenticated, (request, response) => {
  database.prepare('DELETE FROM workouts WHERE user_id = ?').run(request.user.id)
  response.status(204).end()
})

app.delete('/api/workouts/:id', requireAuthenticated, (request, response) => {
  const workoutId = Number(request.params.id)
  if (!Number.isSafeInteger(workoutId) || workoutId < 1) return sendError(response, 400, 'Invalid workout id.')
  const result = database.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?')
    .run(workoutId, request.user.id)
  if (!result.changes) return sendError(response, 404, 'Workout record not found.')
  response.status(204).end()
})

app.get('/api/exercises/custom', requireAuthenticated, (request, response) => {
  const records = database.prepare(`
    SELECT id, name, muscle_group AS muscleGroup, equipment, difficulty, description, image
    FROM custom_exercises WHERE user_id = ? ORDER BY id DESC
  `).all(request.user.id).map((exercise) => ({
    ...exercise,
    primaryMuscle: exercise.muscleGroup,
    secondaryMuscles: [],
    instructions: ['Focus on controlled form.', 'Choose a comfortable working weight.', 'Stop if you feel sharp pain.'],
    category: 'Custom',
    isCustom: true,
  }))
  response.json({ exercises: records })
})

app.post('/api/exercises/custom', requireAuthenticated, (request, response, next) => {
  const body = request.body || {}
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const muscleGroup = typeof body.muscleGroup === 'string' ? body.muscleGroup.trim() : ''
  const equipment = typeof body.equipment === 'string' ? body.equipment.trim() : ''
  const difficulty = typeof body.difficulty === 'string' ? body.difficulty.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (body.image !== undefined && typeof body.image !== 'string') {
    return sendError(response, 400, 'Exercise image must be a supported image file.')
  }
  const imageData = body.image || ''
  if (imageData.length > maxExerciseImageDataLength) {
    return sendError(response, 413, 'Exercise images must be 512 KB or smaller.')
  }
  let image = ''
  if (imageData) {
    const imageMatch = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/)
    if (!imageMatch) return sendError(response, 400, 'Choose a JPEG, PNG, or WebP image.')
    const [, mimeType, encodedImage] = imageMatch
    const imageBuffer = Buffer.from(encodedImage, 'base64')
    if (imageBuffer.length > maxExerciseImageBytes || imageBuffer.toString('base64') !== encodedImage) {
      return sendError(response, 400, 'The selected image data is invalid.')
    }
    const isJpeg = mimeType === 'image/jpeg'
      && imageBuffer.length >= 3
      && imageBuffer[0] === 0xff
      && imageBuffer[1] === 0xd8
      && imageBuffer[2] === 0xff
    const isPng = mimeType === 'image/png'
      && imageBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const isWebp = mimeType === 'image/webp'
      && imageBuffer.length >= 12
      && imageBuffer.toString('ascii', 0, 4) === 'RIFF'
      && imageBuffer.toString('ascii', 8, 12) === 'WEBP'
    if (!isJpeg && !isPng && !isWebp) {
      return sendError(response, 400, 'The selected file does not match a supported image format.')
    }
    image = imageData
  }
  if (!name || name.length > 100) return sendError(response, 400, 'Exercise name is required and must be 100 characters or fewer.')
  if (!muscleGroup || !equipment || !difficulty || description.length > 500) {
    return sendError(response, 400, 'Complete the exercise details and keep the description under 500 characters.')
  }
  const duplicate = database.prepare(`
    SELECT id FROM custom_exercises WHERE user_id = ? AND lower(name) = lower(?)
  `).get(request.user.id, name)
  if (duplicate) return sendError(response, 409, 'An exercise with this name already exists.')

  try {
    const result = database.prepare(`
      INSERT INTO custom_exercises
        (user_id, name, muscle_group, equipment, difficulty, description, image, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(request.user.id, name, muscleGroup, equipment, difficulty, description, image, Date.now())
    response.status(201).json({
      exercise: {
        id: result.lastInsertRowid,
        name,
        muscleGroup,
        primaryMuscle: muscleGroup,
        secondaryMuscles: [],
        instructions: ['Focus on controlled form.', 'Choose a comfortable working weight.', 'Stop if you feel sharp pain.'],
        category: 'Custom',
        equipment,
        difficulty,
        description,
        image,
        isCustom: true,
      },
    })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/exercises/custom/:id', requireAuthenticated, (request, response) => {
  const exerciseId = Number(request.params.id)
  if (!Number.isSafeInteger(exerciseId) || exerciseId < 1) return sendError(response, 400, 'Invalid exercise id.')
  const result = database.prepare('DELETE FROM custom_exercises WHERE id = ? AND user_id = ?')
    .run(exerciseId, request.user.id)
  if (!result.changes) return sendError(response, 404, 'Custom exercise not found.')
  response.status(204).end()
})

app.get('/api/exercise-notes', requireAuthenticated, (request, response) => {
  const exerciseKey = typeof request.query.exerciseKey === 'string' ? request.query.exerciseKey.trim() : ''
  if (!exerciseKey || exerciseKey.length > 150) return sendError(response, 400, 'A valid exercise is required.')
  const notes = database.prepare(`
    SELECT id, exercise_key AS exerciseKey, note, created_at AS createdAt, updated_at AS updatedAt
    FROM exercise_notes
    WHERE user_id = ? AND exercise_key = ?
    ORDER BY updated_at DESC, id DESC
  `).all(request.user.id, exerciseKey)
  response.json({ notes })
})

app.post('/api/exercise-notes', requireAuthenticated, (request, response, next) => {
  const exerciseKey = typeof request.body?.exerciseKey === 'string' ? request.body.exerciseKey.trim() : ''
  const note = typeof request.body?.note === 'string' ? request.body.note.trim() : ''
  if (!exerciseKey || exerciseKey.length > 150) return sendError(response, 400, 'A valid exercise is required.')
  if (!note || note.length > 2000) return sendError(response, 400, 'Note content is required and must be 2,000 characters or fewer.')
  try {
    const now = Date.now()
    const result = database.prepare(`
      INSERT INTO exercise_notes (user_id, exercise_key, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(request.user.id, exerciseKey, note, now, now)
    response.status(201).json({
      note: { id: result.lastInsertRowid, exerciseKey, note, createdAt: now, updatedAt: now },
    })
  } catch (error) {
    next(error)
  }
})

app.put('/api/exercise-notes/:id', requireAuthenticated, (request, response, next) => {
  const noteId = Number(request.params.id)
  const note = typeof request.body?.note === 'string' ? request.body.note.trim() : ''
  if (!Number.isSafeInteger(noteId) || noteId < 1) return sendError(response, 400, 'Invalid note id.')
  if (!note || note.length > 2000) return sendError(response, 400, 'Note content is required and must be 2,000 characters or fewer.')
  try {
    const now = Date.now()
    const result = database.prepare(`
      UPDATE exercise_notes SET note = ?, updated_at = ? WHERE id = ? AND user_id = ?
    `).run(note, now, noteId, request.user.id)
    if (!result.changes) return sendError(response, 404, 'Exercise note not found.')
    response.json({ note: { id: noteId, note, updatedAt: now } })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/exercise-notes/:id', requireAuthenticated, (request, response) => {
  const noteId = Number(request.params.id)
  if (!Number.isSafeInteger(noteId) || noteId < 1) return sendError(response, 400, 'Invalid note id.')
  const result = database.prepare('DELETE FROM exercise_notes WHERE id = ? AND user_id = ?')
    .run(noteId, request.user.id)
  if (!result.changes) return sendError(response, 404, 'Exercise note not found.')
  response.status(204).end()
})

function getRoutine(userId, routineId) {
  const routine = database.prepare(`
    SELECT id, name, focus, days_per_week AS daysPerWeek, description
    FROM routines WHERE id = ? AND user_id = ?
  `).get(routineId, userId)
  if (!routine) return null
  routine.exercises = database.prepare(`
    SELECT id, name, config, rest_seconds AS restSeconds, note, superset_group AS supersetGroup
    FROM routine_exercises WHERE routine_id = ? ORDER BY position, id
  `).all(routineId).map((exercise) => {
    let config = {}
    try { config = JSON.parse(exercise.config || '{}') } catch {}
    const sets = database.prepare(`
      SELECT set_type AS setType, weight, weight_unit AS weightUnit,
        rep_mode AS repMode, reps, reps_min AS repsMin, reps_max AS repsMax,
        rest_seconds AS restSeconds
      FROM routine_sets WHERE routine_exercise_id = ? ORDER BY position, id
    `).all(exercise.id)
    return {
      name: exercise.name,
      ...config,
      restSeconds: exercise.restSeconds,
      note: exercise.note,
      supersetGroup: exercise.supersetGroup,
      sets,
    }
  })
  return routine
}

function getRoutines(userId) {
  const ids = database.prepare(`
    SELECT id FROM routines WHERE user_id = ? ORDER BY created_at DESC, id DESC
  `).all(userId)
  return ids.map(({ id }) => getRoutine(userId, id))
}

function normalizeRoutine(input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  const focus = typeof input?.focus === 'string' ? input.focus.trim() : ''
  const description = typeof input?.description === 'string' ? input.description.trim().slice(0, 1000) : ''
  const daysPerWeek = Number(input?.daysPerWeek)
  const exercises = Array.isArray(input?.exercises) ? input.exercises : []
  if (!name || name.length > 100) return { error: 'Routine name is required and must be 100 characters or fewer.' }
  if (focus.length > 100) return { error: 'Routine focus must be 100 characters or fewer.' }
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) {
    return { error: 'Training days must be from 1 to 7.' }
  }
  if (!exercises.length || exercises.length > 100) return { error: 'Add between 1 and 100 exercises.' }
  const normalizedExercises = exercises.map((exercise) => {
    const name = typeof exercise === 'string' ? exercise.trim() : (typeof exercise?.name === 'string' ? exercise.name.trim() : '')
    if (!name || name.length > 100) return null
    if (typeof exercise === 'string') return { name, restSeconds: 90, weightUnit: 'kg', repMode: 'reps', sets: [{ setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '', completed: false }], note: '' }
    const sets = Array.isArray(exercise.sets) ? exercise.sets.slice(0, 100).map((set) => ({
      setType: ['Warm-up Set', 'Normal Set', 'Failure Set', 'Drop Set'].includes(set?.setType) ? set.setType : 'Normal Set',
      weight: set?.weight ?? '',
      weightUnit: ['kg', 'lbs'].includes(set?.weightUnit) ? set.weightUnit : (exercise.weightUnit === 'lbs' ? 'lbs' : 'kg'),
      repMode: set?.repMode === 'range' ? 'range' : 'reps',
      reps: set?.reps ?? '',
      repsMin: set?.repsMin ?? '',
      repsMax: set?.repsMax ?? '',
    })) : []
    return {
      name,
      restSeconds: Number.isFinite(Number(exercise.restSeconds)) ? Math.max(0, Number(exercise.restSeconds)) : 90,
      weightUnit: ['kg', 'lbs'].includes(exercise.weightUnit) ? exercise.weightUnit : 'kg',
      repMode: exercise.repMode === 'range' ? 'range' : 'reps',
      sets,
      note: typeof exercise.note === 'string' ? exercise.note.trim().slice(0, 500) : '',
      supersetGroup: Number.isInteger(exercise.supersetGroup) ? exercise.supersetGroup : null,
    }
  })
  if (normalizedExercises.some((exercise) => !exercise)) {
    return { error: 'Each exercise name must contain 100 characters or fewer.' }
  }
  return { routine: { name, description, focus: focus || 'General Fitness', daysPerWeek, exercises: normalizedExercises } }
}

function insertRoutine(userId, routine) {
  const result = database.prepare(`
    INSERT INTO routines (user_id, name, focus, days_per_week, created_at, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, routine.name, routine.focus, routine.daysPerWeek, Date.now(), routine.description)
  const insertExercise = database.prepare(`
    INSERT INTO routine_exercises
      (routine_id, name, position, config, rest_seconds, note, superset_group)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const insertSet = database.prepare(`
    INSERT INTO routine_sets
      (routine_exercise_id, position, set_type, weight, weight_unit, rep_mode, reps, reps_min, reps_max, rest_seconds)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  routine.exercises.forEach((exercise, position) => {
    const { name, ...config } = exercise
    const exerciseId = insertExercise.run(
      result.lastInsertRowid,
      name,
      position,
      JSON.stringify(config),
      exercise.restSeconds,
      exercise.note,
      exercise.supersetGroup,
    ).lastInsertRowid
    exercise.sets.forEach((set, setPosition) => {
      const weight = set.weight === '' || set.weight === undefined ? null : Number(set.weight)
      const reps = set.reps === '' || set.reps === undefined ? null : Number(set.reps)
      const repsMin = set.repsMin === '' || set.repsMin === undefined ? null : Number(set.repsMin)
      const repsMax = set.repsMax === '' || set.repsMax === undefined ? null : Number(set.repsMax)
      insertSet.run(
        exerciseId,
        setPosition,
        set.setType,
        weight,
        set.weightUnit,
        set.repMode,
        reps,
        repsMin,
        repsMax,
        exercise.restSeconds,
      )
    })
  })
  return result.lastInsertRowid
}

app.get('/api/routines', requireAuthenticated, (request, response) => {
  response.json({ routines: getRoutines(request.user.id) })
})

app.post('/api/routines', requireAuthenticated, (request, response, next) => {
  const normalized = normalizeRoutine(request.body)
  if (normalized.error) return sendError(response, 400, normalized.error)
  try {
    const routineId = database.transaction(() => insertRoutine(request.user.id, normalized.routine))()
    response.status(201).json({ routine: getRoutine(request.user.id, routineId) })
  } catch (error) {
    next(error)
  }
})

app.put('/api/routines/:id', requireAuthenticated, (request, response, next) => {
  const routineId = Number(request.params.id)
  if (!Number.isSafeInteger(routineId) || routineId < 1) return sendError(response, 400, 'Invalid routine id.')
  if (!database.prepare('SELECT id FROM routines WHERE id = ? AND user_id = ?').get(routineId, request.user.id)) {
    return sendError(response, 404, 'Routine not found.')
  }
  const normalized = normalizeRoutine(request.body)
  if (normalized.error) return sendError(response, 400, normalized.error)
  try {
    database.transaction(() => {
      database.prepare('UPDATE routines SET name = ?, focus = ?, days_per_week = ?, description = ? WHERE id = ?')
        .run(normalized.routine.name, normalized.routine.focus, normalized.routine.daysPerWeek, normalized.routine.description, routineId)
      database.prepare('DELETE FROM routine_exercises WHERE routine_id = ?').run(routineId)
      const insertExercise = database.prepare(`
        INSERT INTO routine_exercises
          (routine_id, name, position, config, rest_seconds, note, superset_group)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      const insertSet = database.prepare(`
        INSERT INTO routine_sets
          (routine_exercise_id, position, set_type, weight, weight_unit, rep_mode, reps, reps_min, reps_max, rest_seconds)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      normalized.routine.exercises.forEach((exercise, position) => {
        const { name, ...config } = exercise
        const exerciseId = insertExercise.run(
          routineId,
          name,
          position,
          JSON.stringify(config),
          exercise.restSeconds,
          exercise.note,
          exercise.supersetGroup,
        ).lastInsertRowid
        exercise.sets.forEach((set, setPosition) => {
          insertSet.run(
            exerciseId,
            setPosition,
            set.setType,
            set.weight === '' || set.weight === undefined ? null : Number(set.weight),
            set.weightUnit,
            set.repMode,
            set.reps === '' || set.reps === undefined ? null : Number(set.reps),
            set.repsMin === '' || set.repsMin === undefined ? null : Number(set.repsMin),
            set.repsMax === '' || set.repsMax === undefined ? null : Number(set.repsMax),
            exercise.restSeconds,
          )
        })
      })
    })()
    response.json({ routine: getRoutine(request.user.id, routineId) })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/routines/:id', requireAuthenticated, (request, response) => {
  const routineId = Number(request.params.id)
  if (!Number.isSafeInteger(routineId) || routineId < 1) return sendError(response, 400, 'Invalid routine id.')
  const result = database.prepare('DELETE FROM routines WHERE id = ? AND user_id = ?').run(routineId, request.user.id)
  if (!result.changes) return sendError(response, 404, 'Routine not found.')
  response.status(204).end()
})

app.use((error, _request, response, _next) => {
  console.error(error)
  sendError(response, 500, 'Something went wrong. Please try again.')
})

app.listen(port, () => {
  console.log(`RepTrack auth API listening on http://localhost:${port}`)
})