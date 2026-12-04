import 'dotenv/config'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import express from 'express'
import mysql from 'mysql2/promise'
import { exercises as builtInExercises } from '../../client/src/data/exerciseData.js'
import {
  fillAdminDashboardTrend,
  resolveAdminDashboardRange,
} from './admin-dashboard-analytics.js'
import { normalizeAnnouncement } from './announcement-utils.js'
import { normalizeImage } from './image-utils.js'
import {
  normalizeReportAdminUpdate,
  normalizeReportSubmission,
  reportCategories,
  reportStatuses,
} from './report-utils.js'
import { validateAccountEmail } from './email-utils.js'
import { assertSafeTestDatabase } from './db-safety.js'

const scryptAsync = promisify(scrypt)
const app = express()
const port = Number(process.env.PORT || 3001) 
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000
const cookieName = 'reptrack_session'
const maxExerciseImageBytes = 512 * 1024
const maxExerciseImageDataLength = Math.ceil(maxExerciseImageBytes / 3) * 4 + 64

const requiredEnv = ['DB_HOST', 'DB_USER', 'DB_NAME']
for (const key of requiredEnv) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`)
}

assertSafeTestDatabase()

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  decimalNumbers: true,
})
let scheduledAnnouncementTimer

const query = async (sql, params = [], executor = pool) => {
  const [rows] = await executor.execute(sql, params)
  return rows
}
const execute = async (sql, params = [], executor = pool) => {
  const [result] = await executor.execute(sql, params)
  return result
}
async function seedBuiltInExercises() {
  await withTransaction(async (connection) => {
    const rows = await query('SELECT COUNT(*) AS count FROM exercises', [], connection)
    if (Number(rows[0].count) > 0) return
    const now = Date.now()
    for (const exercise of builtInExercises) {
      await execute(
        'INSERT INTO exercises (name,description,instructions,muscle_group,secondary_muscles,equipment,difficulty,category,image,status,created_at,updated_at,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL) ON DUPLICATE KEY UPDATE id=id',
        [exercise.name,exercise.description,JSON.stringify(exercise.instructions),exercise.muscleGroup,JSON.stringify(exercise.secondaryMuscles),exercise.equipment,exercise.difficulty,exercise.category,exercise.image || '', 'active',now,now],
        connection,
      )
    }
  })
}
async function withTransaction(callback) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await callback(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

app.disable('x-powered-by')
app.use(express.json({ limit: '2mb' }))

const normalizeEmail = (email) => email.trim().toLowerCase()
const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' }
function sendError(response, status, message) { response.status(status).json({ error: message }) }
function publicAccountStatus(status) { return status === 'deactivated' ? 'suspended' : status }
function validateCredentials({ fullName, email, password }) {
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 100) return 'Enter your full name (up to 100 characters).'
  const emailError = validateAccountEmail(email)
  if (emailError) return emailError
  if (typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password, 'utf8') > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Use a password with at least 10 characters, including a letter and a number.'
  return null
}
async function createPasswordHash(password) {
  const salt = randomBytes(16)
  const derivedKey = await scryptAsync(password, salt, 64)
  return `${salt.toString('hex')}:${derivedKey.toString('hex')}`
}
async function matchesPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false
  const [saltHex, keyHex] = storedHash.split(':')
  const expectedKey = Buffer.from(keyHex, 'hex')
  const actualKey = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expectedKey.length)
  return expectedKey.length === actualKey.length && timingSafeEqual(expectedKey, actualKey)
}
function setSessionCookie(response, token) { response.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionDurationMs }) }
async function createSession(userId, executor = pool) {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  await execute('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [hashToken(token), userId, now + sessionDurationMs], executor)
  await execute('DELETE FROM sessions WHERE expires_at <= ?', [now], executor)
  return token
}
async function getUserFromRequest(request) {
  const token = request.cookies?.[cookieName]
  if (!token) return null
  const now = Date.now()
  const rows = await query(`
    SELECT users.id, users.full_name AS fullName, users.email, users.username,
      users.fitness_goal AS fitnessGoal, users.experience_level AS experienceLevel,
      users.workout_days AS workoutDays, users.bio, users.sex, users.birthday,
      users.height_cm AS heightCm, users.weight_kg AS weightKg,
      users.role, users.account_status AS accountStatus
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `, [hashToken(token), now])
  if (!rows.length) {
    await execute('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)])
    return null
  }
  return rows[0]
}
async function requireAuthenticated(request, response, next) {
  try {
    const user = await getUserFromRequest(request)
    if (!user) return sendError(response, 401, 'Please log in to access workout records.')
    if (user.accountStatus !== 'active') {
      const token = request.cookies?.[cookieName]
      if (token) await execute('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)])
      return sendError(response, 403, 'This account has been suspended.')
    }
    request.user = user
    next()
  } catch (error) { next(error) }
}
function requireAdmin(request, response, next) {
  requireAuthenticated(request, response, (error) => {
    if (error) return next(error)
    if (request.user.role !== 'admin') return sendError(response, 403, 'Administrator access is required.')
    next()
  })
}
async function recordAdminActivity(action, actorUserId, targetUserId, details = {}, executor = pool) {
  await execute(`INSERT INTO admin_activity (action, actor_user_id, target_user_id, details, created_at) VALUES (?, ?, ?, ?, ?)`,
    [action, actorUserId, targetUserId, JSON.stringify(details), Date.now()], executor)
}
const numberedReportsFromClause=`FROM (
  SELECT report_rows.*,ROW_NUMBER() OVER (ORDER BY report_rows.id ASC) AS reportNumber
  FROM user_reports AS report_rows
) AS user_reports`
async function publishDueAnnouncements(now = Date.now()) {
  const dueAnnouncements = await query(
    `SELECT id, title, publish_at AS publishAt
     FROM announcements
     WHERE status='scheduled' AND publish_at IS NOT NULL AND publish_at<=?
     ORDER BY publish_at, id
     LIMIT 100`,
    [now],
  )

  for (const due of dueAnnouncements) {
    await withTransaction(async (connection) => {
      const current = await query(
        `SELECT id, title, publish_at AS publishAt
         FROM announcements
         WHERE id=? AND status='scheduled' AND publish_at IS NOT NULL AND publish_at<=?
         FOR UPDATE`,
        [due.id, now],
        connection,
      )
      if (!current.length) return

      const publishedAt = Number(current[0].publishAt)
      const result = await execute(
        `UPDATE announcements
         SET status='published', published_at=?, updated_at=?
         WHERE id=? AND status='scheduled'`,
        [publishedAt, now, due.id],
        connection,
      )
      if (result.affectedRows) {
        await recordAdminActivity(
          'announcement_auto_published',
          null,
          null,
          { recordType: 'announcement', announcementId: due.id, title: due.title },
          connection,
        )
      }
    })
  }
}
async function getAdminActivity(limit, offset = 0) {
  const rows = await query(`SELECT activity.id, activity.action, activity.details, activity.created_at AS createdAt,
    actor.id AS actorUserId, actor.full_name AS actorName, actor.email AS actorEmail,
    target.id AS targetUserId, target.full_name AS targetName, target.email AS targetEmail
    FROM admin_activity AS activity LEFT JOIN users AS actor ON actor.id = activity.actor_user_id
    LEFT JOIN users AS target ON target.id = activity.target_user_id
    ORDER BY activity.created_at DESC, activity.id DESC LIMIT ? OFFSET ?`, [limit, offset])
  const activities=rows.map(({details,...activity})=>{
    let parsedDetails={}
    try{parsedDetails=typeof details==='string'?JSON.parse(details):(details??{})}catch{}
    return {...activity,details:parsedDetails}
  })
  const reportIds=[...new Set(activities
    .filter(activity=>activity.details?.recordType==='report')
    .map(activity=>Number(activity.details?.reportId))
    .filter(id=>Number.isSafeInteger(id)&&id>0))]
  if(!reportIds.length)return activities
  const placeholders=reportIds.map(()=>'?').join(',')
  const reportNumbers=await query(
    `SELECT user_reports.id,user_reports.reportNumber
     ${numberedReportsFromClause}
     WHERE user_reports.id IN (${placeholders})`,
    reportIds,
  )
  const numbersById=new Map(reportNumbers.map(report=>[Number(report.id),Number(report.reportNumber)]))
  return activities.map(activity=>{
    if(activity.details?.recordType!=='report')return activity
    const reportNumber=numbersById.get(Number(activity.details?.reportId))
    return reportNumber
      ?{...activity,details:{...activity.details,reportNumber}}
      :activity
  })
}

function parseAdminPagination(params, defaultLimit = 50) {
  const limit = params.limit === undefined ? defaultLimit : Number(params.limit)
  const offset = params.offset === undefined ? 0 : Number(params.offset)
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    return null
  }
  return { limit: Math.min(limit, 100), offset }
}

function dashboardTimestampFilter(column, range) {
  const conditions = []
  const values = []
  if (range.startAt !== null) {
    conditions.push(`${column} >= ?`)
    values.push(range.startAt)
  }
  conditions.push(`${column} <= ?`)
  values.push(range.endAt)
  return { sql: conditions.join(' AND '), values }
}

function dashboardBucketExpression(column, granularity) {
  const date = `DATE(DATE_ADD('1970-01-01 00:00:00', INTERVAL (${column} DIV 1000) SECOND))`
  if (granularity === 'month') return `DATE_FORMAT(${date}, '%Y-%m-01')`
  if (granularity === 'week') {
    return `DATE_FORMAT(DATE_SUB(${date}, INTERVAL WEEKDAY(${date}) DAY), '%Y-%m-%d')`
  }
  return `DATE_FORMAT(${date}, '%Y-%m-%d')`
}

function normalizeAdminExercise(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide valid exercise details.' }
  }
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const muscleGroup = typeof input.muscleGroup === 'string' ? input.muscleGroup.trim() : ''
  const equipment = typeof input.equipment === 'string' ? input.equipment.trim() : ''
  const difficulty = typeof input.difficulty === 'string' ? input.difficulty.trim() : ''
  const category = typeof input.category === 'string' ? input.category.trim() : 'Strength'
  const description = typeof input.description === 'string' ? input.description.trim() : ''
  const allowedDifficulty = ['Beginner', 'Intermediate', 'Advanced']
  if (!name || name.length > 100) return { error: 'Exercise name is required and must be 100 characters or fewer.' }
  if (!muscleGroup || muscleGroup.length > 100) return { error: 'Target muscle group is required and must be 100 characters or fewer.' }
  if (!equipment || equipment.length > 100) return { error: 'Equipment is required and must be 100 characters or fewer.' }
  if (!allowedDifficulty.includes(difficulty)) return { error: 'Choose a valid difficulty level.' }
  if (!category || category.length > 50) return { error: 'Exercise category is required and must be 50 characters or fewer.' }
  if (description.length > 2000) return { error: 'Exercise description must be 2,000 characters or fewer.' }
  if (!Array.isArray(input.instructions) || input.instructions.length > 30) {
    return { error: 'Provide up to 30 exercise instructions.' }
  }
  const instructions = input.instructions.map((instruction) =>
    typeof instruction === 'string' ? instruction.trim() : '',
  ).filter(Boolean)
  if (instructions.length !== input.instructions.length || instructions.some((instruction) => instruction.length > 500)) {
    return { error: 'Each exercise instruction must contain 500 characters or fewer.' }
  }
  const secondaryMuscles = Array.isArray(input.secondaryMuscles)
    ? input.secondaryMuscles.map((muscle) => typeof muscle === 'string' ? muscle.trim() : '').filter(Boolean)
    : []
  if (!Array.isArray(input.secondaryMuscles) || secondaryMuscles.length !== input.secondaryMuscles.length
    || secondaryMuscles.length > 20 || secondaryMuscles.some((muscle) => muscle.length > 100)) {
    return { error: 'Provide up to 20 valid secondary muscle groups.' }
  }
  const normalizedImage = normalizeImage(input.image, 'Exercise image')
  if (normalizedImage.error) return normalizedImage
  const image = normalizedImage.image
  return {
    exercise: {
      name,
      muscleGroup,
      equipment,
      difficulty,
      category,
      description,
      instructions,
      secondaryMuscles,
      image,
    },
  }
}

function formatGlobalExercise(row) {
  const parseArray = (value) => {
    if (Array.isArray(value)) return value
    if (typeof value !== 'string') return []
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return {
    ...row,
    instructions: parseArray(row.instructions),
    secondaryMuscles: parseArray(row.secondaryMuscles),
    primaryMuscle: row.muscleGroup,
    isGlobal: true,
    isCustom: false,
  }
}

async function findArchivedExerciseNames(names, executor = pool) {
  const uniqueNames = [...new Set(names)]
  if (!uniqueNames.length) return []
  const placeholders = uniqueNames.map(() => '?').join(',')
  const rows = await query(
    `SELECT name,status FROM exercises WHERE name IN (${placeholders}) FOR UPDATE`,
    uniqueNames,
    executor,
  )
  return rows.filter((row) => row.status === 'archived').map((row) => row.name)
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


app.use((request, _response, next) => {
  const cookieHeader = request.headers.cookie || ''
  request.cookies = Object.fromEntries(cookieHeader.split(';').map((part) => {
    const separator = part.indexOf('=')
    if (separator < 0) return ['', '']
    return [part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim())]
  }).filter(([name]) => name))
  next()
})


async function insertWorkoutDetails(workoutId, exercises, executor) {
  for (const [exerciseIndex, exercise] of exercises.entries()) {
    const result = await execute(`INSERT INTO workout_exercises (workout_id, name, position, superset_group, note) VALUES (?, ?, ?, ?, ?)`,
      [workoutId, exercise.name, exerciseIndex, exercise.supersetGroup, exercise.note], executor)
    for (const [setIndex, set] of exercise.sets.entries()) {
      await execute(`INSERT INTO workout_sets (exercise_id, position, weight, reps, completed, set_type, weight_unit, rep_mode, reps_min, reps_max)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [result.insertId, setIndex, set.weight, set.reps, set.completed ? 1 : 0, set.setType, set.weightUnit, set.repMode, set.repsMin, set.repsMax], executor)
    }
  }
}
async function resolveGymLocation(userId, name, executor) {
  if (!name) return null
  const rows = await query('SELECT id FROM gym_locations WHERE user_id = ? AND name = ? LIMIT 1', [userId, name], executor)
  if (rows.length) return rows[0].id
  try {
    const result = await execute('INSERT INTO gym_locations (user_id, name, created_at) VALUES (?, ?, ?)', [userId, name, Date.now()], executor)
    return result.insertId
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error
    const again = await query('SELECT id FROM gym_locations WHERE user_id = ? AND name = ? LIMIT 1', [userId, name], executor)
    return again[0]?.id ?? null
  }
}
async function insertWorkout(userId, workout, executor) {
  const now = Date.now()
  const gymLocationId = await resolveGymLocation(userId, workout.gymLocation, executor)
  const result = await execute(`INSERT INTO workouts
    (user_id, name, performed_at, created_at, description, start_at, finished_at, duration_seconds, gym_location, gym_location_id, client_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, workout.name, workout.performedAt, now, workout.description, workout.startAt, workout.finishedAt,
      workout.durationSeconds, workout.gymLocation, gymLocationId, workout.clientKey], executor)
  await insertWorkoutDetails(result.insertId, workout.exercises, executor)
  if (workout.description) await execute('INSERT INTO workout_notes (workout_id, user_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [result.insertId, userId, workout.description, now, now], executor)
  return result.insertId
}
async function replaceWorkout(workoutId, userId, workout, executor) {
  const gymLocationId = await resolveGymLocation(userId, workout.gymLocation, executor)
  await execute(`UPDATE workouts SET name=?, performed_at=?, description=?, start_at=?, finished_at=?, duration_seconds=?, gym_location=?, gym_location_id=? WHERE id=? AND user_id=?`,
    [workout.name, workout.performedAt, workout.description, workout.startAt, workout.finishedAt, workout.durationSeconds, workout.gymLocation, gymLocationId, workoutId, userId], executor)
  await execute('DELETE FROM workout_exercises WHERE workout_id = ?', [workoutId], executor)
  await insertWorkoutDetails(workoutId, workout.exercises, executor)
  await execute('DELETE FROM workout_notes WHERE workout_id = ? AND user_id = ?', [workoutId, userId], executor)
  if (workout.description) { const now = Date.now(); await execute('INSERT INTO workout_notes (workout_id,user_id,note,created_at,updated_at) VALUES (?,?,?,?,?)', [workoutId,userId,workout.description,now,now], executor) }
}
async function getWorkout(userId, workoutId, executor = pool) {
  const rows = await query(`SELECT id,name,performed_at AS performedAt,description,start_at AS startAt,finished_at AS finishedAt,
    duration_seconds AS durationSeconds,gym_location AS gymLocation FROM workouts WHERE id=? AND user_id=?`, [workoutId,userId], executor)
  if (!rows.length) return null
  const workout = rows[0]
  workout.date = new Date(Number(workout.performedAt)).toISOString()
  const exercises = await query('SELECT id,name,superset_group AS supersetGroup,note FROM workout_exercises WHERE workout_id=? ORDER BY position,id', [workoutId], executor)
  workout.exercises = []
  for (const exercise of exercises) {
    const sets = await query(`SELECT id,weight,reps,completed,set_type AS setType,weight_unit AS weightUnit,rep_mode AS repMode,reps_min AS repsMin,reps_max AS repsMax
      FROM workout_sets WHERE exercise_id=? ORDER BY position,id`, [exercise.id], executor)
    workout.exercises.push({ ...exercise, sets: sets.map((set) => ({ ...set, completed: Boolean(set.completed) })) })
  }
  return workout
}
async function getWorkouts(userId) {
  const rows = await query('SELECT id FROM workouts WHERE user_id=? ORDER BY performed_at DESC,id DESC', [userId])
  const workouts = []
  for (const row of rows) workouts.push(await getWorkout(userId, row.id))
  return workouts
}
async function getRoutine(userId, routineId, executor = pool) {
  const rows = await query('SELECT id,name,focus,days_per_week AS daysPerWeek,description FROM routines WHERE id=? AND user_id=?', [routineId,userId], executor)
  if (!rows.length) return null
  const routine = rows[0]
  const exercises = await query('SELECT id,name,config,rest_seconds AS restSeconds,note,superset_group AS supersetGroup FROM routine_exercises WHERE routine_id=? ORDER BY position,id', [routineId], executor)
  routine.exercises = []
  for (const exercise of exercises) {
    let config = {}; try { config = typeof exercise.config === 'string' ? JSON.parse(exercise.config || '{}') : (exercise.config ?? {}) } catch {}
    const sets = await query('SELECT set_type AS setType,weight,weight_unit AS weightUnit,rep_mode AS repMode,reps,reps_min AS repsMin,reps_max AS repsMax,rest_seconds AS restSeconds FROM routine_sets WHERE routine_exercise_id=? ORDER BY position,id', [exercise.id], executor)
    routine.exercises.push({ name: exercise.name, ...config, restSeconds: exercise.restSeconds, note: exercise.note, supersetGroup: exercise.supersetGroup, sets })
  }
  return routine
}
async function getRoutines(userId) {
  const ids = await query('SELECT id FROM routines WHERE user_id=? ORDER BY created_at DESC,id DESC', [userId])
  const routines = []
  for (const { id } of ids) routines.push(await getRoutine(userId, id))
  return routines
}
async function insertRoutine(userId, routine, executor) {
  const result = await execute('INSERT INTO routines (user_id,name,focus,days_per_week,created_at,description) VALUES (?,?,?,?,?,?)',
    [userId,routine.name,routine.focus,routine.daysPerWeek,Date.now(),routine.description], executor)
  for (const [position, exercise] of routine.exercises.entries()) {
    const { name, ...config } = exercise
    const inserted = await execute('INSERT INTO routine_exercises (routine_id,name,position,config,rest_seconds,note,superset_group) VALUES (?,?,?,?,?,?,?)',
      [result.insertId,name,position,JSON.stringify(config),exercise.restSeconds,exercise.note,exercise.supersetGroup], executor)
    for (const [setPosition, set] of exercise.sets.entries()) {
      const num = (v) => v === '' || v === undefined || v === null ? null : Number(v)
      await execute('INSERT INTO routine_sets (routine_exercise_id,position,set_type,weight,weight_unit,rep_mode,reps,reps_min,reps_max,rest_seconds) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [inserted.insertId,setPosition,set.setType,num(set.weight),set.weightUnit,set.repMode,num(set.reps),num(set.repsMin),num(set.repsMax),exercise.restSeconds], executor)
    }
  }
  return result.insertId
}


app.get('/api/auth/me', async (req,res,next) => { try { const user=await getUserFromRequest(req); res.json({user:user?.accountStatus==='active'?user:null}) } catch(e){next(e)} })

app.put('/api/auth/profile', requireAuthenticated, async (req,res,next) => {
  try {
    const {fullName,email,username,fitnessGoal,experienceLevel,workoutDays,bio,sex,birthday,heightCm,weightKg,customFitnessGoal}=req.body||{}
    if(typeof fullName!=='string'||!fullName.trim()||fullName.trim().length>100)return sendError(res,400,'Enter your full name (up to 100 characters).')
    const emailError=validateAccountEmail(email);if(emailError)return sendError(res,400,emailError)
    if(typeof username!=='undefined'&&(typeof username!=='string'||username.trim().length>40))return sendError(res,400,'Username must be 40 characters or fewer.')
    const days=Number(workoutDays); if(typeof workoutDays!=='undefined'&&(!Number.isInteger(days)||days<1||days>7))return sendError(res,400,'Preferred workout days must be from 1 to 7.')
    if(typeof sex!=='undefined'&&typeof sex==='string'&&sex.length>30)return sendError(res,400,'Sex must be 30 characters or fewer.')
    if(typeof birthday!=='undefined'&&birthday!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(birthday)||Number.isNaN(Date.parse(birthday))))return sendError(res,400,'Enter a valid birthday.')
    const height=heightCm===''||heightCm==null?null:Number(heightCm), weight=weightKg===''||weightKg==null?null:Number(weightKg)
    if(height!==null&&(!Number.isFinite(height)||height<30||height>300))return sendError(res,400,'Height must be between 30 and 300 cm.')
    if(weight!==null&&(!Number.isFinite(weight)||weight<20||weight>500))return sendError(res,400,'Weight must be between 20 and 500 kg.')
    const goal=fitnessGoal==='Other'?(typeof customFitnessGoal==='string'&&customFitnessGoal.trim()?customFitnessGoal.trim().slice(0,100):'Other'):(typeof fitnessGoal==='string'?fitnessGoal.trim():'Build Strength')
    const user={id:req.user.id,fullName:fullName.trim(),email:normalizeEmail(email),username:typeof username==='string'?username.trim():null,fitnessGoal:goal,experienceLevel:typeof experienceLevel==='string'?experienceLevel.trim():'Beginner',workoutDays:Number.isInteger(days)?days:3,bio:typeof bio==='string'?bio.trim().slice(0,500):'',sex:typeof sex==='string'?sex.trim():'',birthday:typeof birthday==='string'?birthday:'',heightCm:height,weightKg:weight,role:req.user.role,accountStatus:req.user.accountStatus}
    await execute(`UPDATE users SET full_name=?,email=?,username=?,fitness_goal=?,experience_level=?,workout_days=?,bio=?,sex=?,birthday=?,height_cm=?,weight_kg=? WHERE id=?`,
      [user.fullName,user.email,user.username,user.fitnessGoal,user.experienceLevel,user.workoutDays,user.bio,user.sex,user.birthday,user.heightCm,user.weightKg,user.id])
    res.json({user})
  } catch(e){if(e.code==='ER_DUP_ENTRY')return sendError(res,409,'An account with this email already exists.');next(e)}
})

app.post('/api/auth/register', async (req,res,next)=>{try{
  const {fullName,email,password}=req.body||{}; const validation=validateCredentials({fullName,email,password}); if(validation)return sendError(res,400,validation)
  const normalized=normalizeEmail(email); const existing=await query('SELECT id FROM users WHERE email=?',[normalized]); if(existing.length)return sendError(res,409,'An account with this email already exists. Log in instead.')
  const passwordHash=await createPasswordHash(password)
  const userId=await withTransaction(async conn=>{const r=await execute('INSERT INTO users (full_name,email,password_hash,created_at) VALUES (?,?,?,?)',[fullName.trim(),normalized,passwordHash,Date.now()],conn);await recordAdminActivity('user_registered',r.insertId,r.insertId,{email:normalized},conn);return r.insertId})
  const token=await createSession(userId);setSessionCookie(res,token);res.status(201).json({user:{id:userId,fullName:fullName.trim(),email:normalized,role:'user',accountStatus:'active'}})
}catch(e){if(e.code==='ER_DUP_ENTRY')return sendError(res,409,'An account with this email already exists. Log in instead.');next(e)}})

async function loginHandler(req,res,next,adminOnly=false){try{
  const {email,password}=req.body||{};if(typeof email!=='string'||email.length>254||!isValidEmail(email.trim())||typeof password!=='string'||!password)return sendError(res,400,'Enter a valid email address and password.')
  const rows=await query(`SELECT id,full_name AS fullName,email,password_hash AS passwordHash,username,fitness_goal AS fitnessGoal,experience_level AS experienceLevel,workout_days AS workoutDays,bio,sex,birthday,height_cm AS heightCm,weight_kg AS weightKg,role,account_status AS accountStatus FROM users WHERE email=?`,[normalizeEmail(email)])
  const user=rows[0];if(!user||!(await matchesPassword(password,user.passwordHash))||(adminOnly&&user.role!=='admin'))return sendError(res,401,adminOnly?'Administrator email or password is incorrect.':'Email or password is incorrect.')
  if(user.accountStatus!=='active')return sendError(res,403,'This account has been suspended.')
  setSessionCookie(res,await createSession(user.id));if(adminOnly)await recordAdminActivity('admin_login',user.id,user.id)
  const {passwordHash,...publicUser}=user;res.json({user:adminOnly?{id:user.id,fullName:user.fullName,email:user.email,role:user.role,accountStatus:user.accountStatus}:publicUser})
}catch(e){next(e)}}
app.post('/api/auth/login',(req,res,next)=>loginHandler(req,res,next,false))
app.post('/api/admin/auth/login',(req,res,next)=>loginHandler(req,res,next,true))

app.get('/api/admin/announcements',requireAdmin,async(req,res,next)=>{try{
  await publishDueAnnouncements()
  const status=req.query.status??'all'
  const page=parseAdminPagination(req.query,50)
  if(typeof status!=='string'||!['all','draft','scheduled','published'].includes(status))return sendError(res,400,'Invalid announcement status filter.')
  if(!page)return sendError(res,400,'Invalid pagination values.')
  const where=status==='all'?'':'WHERE announcements.status=?'
  const values=status==='all'?[]:[status]
  const [totalRows,announcements]=await Promise.all([
    query(`SELECT COUNT(*) AS count FROM announcements ${where}`,values),
    query(`SELECT announcements.id,announcements.title,announcements.message,announcements.image,
      announcements.announcement_type AS type,announcements.status,
      announcements.publish_at AS publishAt,announcements.published_at AS publishedAt,
      announcements.created_at AS createdAt,announcements.updated_at AS updatedAt,
      announcements.created_by AS createdBy,announcements.updated_by AS updatedBy,
      creator.full_name AS creatorName,updater.full_name AS updaterName
      FROM announcements
      LEFT JOIN users AS creator ON creator.id=announcements.created_by
      LEFT JOIN users AS updater ON updater.id=announcements.updated_by
      ${where}
      ORDER BY announcements.updated_at DESC,announcements.id DESC
      LIMIT ? OFFSET ?`,
    [...values,page.limit,page.offset]),
  ])
  res.json({announcements,total:Number(totalRows[0].count),...page})
}catch(e){next(e)}})
app.post('/api/admin/announcements',requireAdmin,async(req,res,next)=>{try{
  const now=Date.now()
  const normalized=normalizeAnnouncement(req.body,now)
  if(normalized.error)return sendError(res,normalized.status||400,normalized.error)
  const announcement=normalized.announcement
  const publishedAt=announcement.status==='published'?now:null
  const id=await withTransaction(async conn=>{
    const result=await execute(
      `INSERT INTO announcements
        (title,message,image,announcement_type,status,publish_at,published_at,created_by,updated_by,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [announcement.title,announcement.message,announcement.image,announcement.type,announcement.status,
        announcement.publishAt,publishedAt,req.user.id,req.user.id,now,now],
      conn,
    )
    await recordAdminActivity('announcement_created',req.user.id,null,{
      recordType:'announcement',announcementId:result.insertId,title:announcement.title,status:announcement.status,
    },conn)
    if(announcement.status!=='draft'){
      const action=announcement.status==='scheduled'?'announcement_scheduled':'announcement_published'
      await recordAdminActivity(action,req.user.id,null,{
        recordType:'announcement',announcementId:result.insertId,title:announcement.title,publishAt:announcement.publishAt,
      },conn)
    }
    return result.insertId
  })
  res.status(201).json({announcement:{
    id,...announcement,publishedAt,createdAt:now,updatedAt:now,createdBy:req.user.id,updatedBy:req.user.id,
    creatorName:req.user.fullName,updaterName:req.user.fullName,
  }})
}catch(e){next(e)}})
app.put('/api/admin/announcements/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid announcement id.')
  const now=Date.now()
  const normalized=normalizeAnnouncement(req.body,now)
  if(normalized.error)return sendError(res,normalized.status||400,normalized.error)
  const announcement=normalized.announcement
  const updated=await withTransaction(async conn=>{
    const rows=await query(
      `SELECT id,title,status,published_at AS publishedAt,created_at AS createdAt,
        created_by AS createdBy
       FROM announcements
       WHERE id=? FOR UPDATE`,
      [id],
      conn,
    )
    const current=rows[0]
    if(!current)throw Object.assign(new Error('Announcement not found.'),{status:404})
    const publishedAt=announcement.status==='published'
      ? current.status==='published'&&current.publishedAt!==null?Number(current.publishedAt):now
      : null
    await execute(
      `UPDATE announcements
       SET title=?,message=?,image=?,announcement_type=?,status=?,publish_at=?,published_at=?,updated_by=?,updated_at=?
       WHERE id=?`,
      [announcement.title,announcement.message,announcement.image,announcement.type,announcement.status,
        announcement.publishAt,publishedAt,req.user.id,now,id],
      conn,
    )
    await recordAdminActivity('announcement_updated',req.user.id,null,{
      recordType:'announcement',announcementId:id,title:announcement.title,previousTitle:current.title,
      status:announcement.status,
    },conn)
    if(current.status!==announcement.status){
      const action={
        draft:'announcement_drafted',
        scheduled:'announcement_scheduled',
        published:'announcement_published',
      }[announcement.status]
      await recordAdminActivity(action,req.user.id,null,{
        recordType:'announcement',announcementId:id,title:announcement.title,
        from:current.status,to:announcement.status,publishAt:announcement.publishAt,
      },conn)
    }
    return {
      id,...announcement,publishedAt,createdAt:Number(current.createdAt),updatedAt:now,
      createdBy:current.createdBy,updatedBy:req.user.id,updaterName:req.user.fullName,
    }
  })
  res.json({announcement:updated})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.delete('/api/admin/announcements/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid announcement id.')
  await withTransaction(async conn=>{
    const rows=await query('SELECT id,title,status FROM announcements WHERE id=? FOR UPDATE',[id],conn)
    const announcement=rows[0]
    if(!announcement)throw Object.assign(new Error('Announcement not found.'),{status:404})
    await execute('DELETE FROM announcements WHERE id=?',[id],conn)
    await recordAdminActivity('announcement_deleted',req.user.id,null,{
      recordType:'announcement',announcementId:id,title:announcement.title,status:announcement.status,
    },conn)
  })
  res.status(204).end()
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})

app.get('/api/admin/dashboard',requireAdmin,async(req,res,next)=>{try{
  const range=resolveAdminDashboardRange(req.query.range??'30d')
  if(!range)return sendError(res,400,'Choose a valid dashboard date range.')
  const workoutFilter=dashboardTimestampFilter('workouts.performed_at',range)
  const userFilter=dashboardTimestampFilter('users.created_at',range)
  const registrationBucket=dashboardBucketExpression('created_at',range.granularity)
  const workoutBucket=dashboardBucketExpression('performed_at',range.granularity)
  const [overviewRows,registrationRows,workoutRows,exerciseRows,recent,activity]=await Promise.all([
    query(`SELECT
      (SELECT COUNT(*) FROM users) AS totalUsers,
      (SELECT COUNT(*) FROM users WHERE account_status='active') AS activeAccounts,
      (SELECT COUNT(*) FROM users WHERE account_status IN ('suspended','deactivated')) AS suspendedUsers,
      (SELECT COUNT(*) FROM workouts JOIN users ON users.id=workouts.user_id WHERE users.account_status='active' AND ${workoutFilter.sql}) AS activeUsers,
      (SELECT COUNT(*) FROM users WHERE ${userFilter.sql}) AS newRegistrations,
      (SELECT COUNT(*) FROM workouts WHERE ${workoutFilter.sql}) AS totalWorkoutSessions,
      (SELECT COUNT(*) FROM workouts WHERE ${workoutFilter.sql} AND finished_at IS NOT NULL) AS completedWorkoutSessions,
      (SELECT COUNT(*) FROM routines) AS totalRoutines,
      (SELECT COUNT(*) FROM exercises WHERE status='active') AS activeExercises,
      (SELECT COUNT(*) FROM exercises WHERE status='archived') AS archivedExercises,
      (SELECT MIN(created_at) FROM users) AS firstUserCreatedAt,
      (SELECT MIN(performed_at) FROM workouts) AS firstWorkoutAt`,
    [...workoutFilter.values,...userFilter.values,...workoutFilter.values,...workoutFilter.values]),
    query(`SELECT ${registrationBucket} AS bucket, COUNT(*) AS count FROM users
      WHERE ${userFilter.sql} GROUP BY bucket ORDER BY bucket`,userFilter.values),
    query(`SELECT ${workoutBucket} AS bucket, COUNT(*) AS count FROM workouts
      WHERE ${workoutFilter.sql} GROUP BY bucket ORDER BY bucket`,workoutFilter.values),
    query(`SELECT workout_exercises.name AS name, COUNT(*) AS count
      FROM workouts JOIN workout_exercises ON workout_exercises.workout_id=workouts.id
      WHERE ${workoutFilter.sql} AND TRIM(workout_exercises.name)<>''
      GROUP BY workout_exercises.name ORDER BY count DESC, name ASC LIMIT 8`,workoutFilter.values),
    query('SELECT id,full_name AS fullName,email,role,account_status AS accountStatus,created_at AS createdAt FROM users ORDER BY created_at DESC,id DESC LIMIT 8'),
    getAdminActivity(8),
  ])
  const overview=overviewRows[0]
  const firstActivityAt=[overview.firstUserCreatedAt,overview.firstWorkoutAt]
    .map(value=>value===null||value===undefined?NaN:Number(value)).filter(Number.isFinite)
    .reduce((earliest,value)=>Math.min(earliest,value),Infinity)
  const firstActivity=Number.isFinite(firstActivityAt)?firstActivityAt:null
  res.json({
    range:{value:range.value,label:range.label,granularity:range.granularity},
    stats:{
      totalUsers:Number(overview.totalUsers),activeAccounts:Number(overview.activeAccounts),
      suspendedUsers:Number(overview.suspendedUsers),activeUsers:Number(overview.activeUsers),
      newRegistrations:Number(overview.newRegistrations),totalWorkoutSessions:Number(overview.totalWorkoutSessions),
      completedWorkoutSessions:Number(overview.completedWorkoutSessions),totalRoutines:Number(overview.totalRoutines),
      activeExercises:Number(overview.activeExercises),archivedExercises:Number(overview.archivedExercises),
    },
    trends:{
      registrations:fillAdminDashboardTrend(registrationRows,range,firstActivity),
      workouts:fillAdminDashboardTrend(workoutRows,range,firstActivity),
    },
    topExercises:exerciseRows.map(({name,count})=>({name,count:Number(count)})),
    recentUserRegistrations:recent.map(user=>({...user,accountStatus:publicAccountStatus(user.accountStatus)})),
    recentActivity:activity,
  })
}catch(e){next(e)}})
app.get('/api/admin/users',requireAdmin,async(req,res,next)=>{try{
  const search=typeof req.query.q==='string'?req.query.q.trim():'';const role=req.query.role??'all',status=req.query.status??'all',page=parseAdminPagination(req.query)
  if(search.length>100)return sendError(res,400,'Search must be 100 characters or fewer.');if(!['all','user','admin'].includes(role))return sendError(res,400,'Invalid role filter.');if(!['all','active','suspended','deactivated'].includes(status))return sendError(res,400,'Invalid account status filter.');if(!page)return sendError(res,400,'Invalid pagination values.')
  const where=[],values=[];if(search){where.push('(LOWER(full_name) LIKE ? OR LOWER(username) LIKE ? OR LOWER(email) LIKE ?)');values.push(`%${search.toLowerCase()}%`,`%${search.toLowerCase()}%`,`%${search.toLowerCase()}%`)}if(role!=='all'){where.push('role=?');values.push(role)}if(status==='suspended'){where.push("account_status IN ('suspended','deactivated')")}else if(status!=='all'){where.push('account_status=?');values.push(status)}
  const clause=where.length?'WHERE '+where.join(' AND '):'';const totalRows=await query(`SELECT COUNT(*) count FROM users ${clause}`,values)
  const users=await query(`SELECT id,full_name AS fullName,email,username,role,account_status AS accountStatus,created_at AS createdAt,(SELECT COUNT(*) FROM workouts WHERE workouts.user_id=users.id) workoutCount,(SELECT COUNT(*) FROM routines WHERE routines.user_id=users.id) routineCount FROM users ${clause} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`,[...values,page.limit,page.offset])
  res.json({users:users.map(user=>({...user,accountStatus:publicAccountStatus(user.accountStatus)})),total:Number(totalRows[0].count),...page})
}catch(e){next(e)}})
app.get('/api/admin/exercises',requireAdmin,async(req,res,next)=>{try{
  const search=typeof req.query.q==='string'?req.query.q.trim():''
  const muscleGroup=typeof req.query.muscleGroup==='string'?req.query.muscleGroup.trim():''
  const equipment=typeof req.query.equipment==='string'?req.query.equipment.trim():''
  const difficulty=req.query.difficulty??'all'
  const status=req.query.status??'all'
  const page=parseAdminPagination(req.query,50)
  if(search.length>100||muscleGroup.length>100||equipment.length>100)return sendError(res,400,'Exercise filters must be 100 characters or fewer.')
  if(!['all','Beginner','Intermediate','Advanced'].includes(difficulty))return sendError(res,400,'Invalid difficulty filter.')
  if(!['all','active','archived'].includes(status))return sendError(res,400,'Invalid exercise status filter.')
  if(!page)return sendError(res,400,'Invalid pagination values.')
  const where=[],values=[]
  if(search){where.push('LOWER(name) LIKE ?');values.push(`%${search.toLowerCase()}%`)}
  if(muscleGroup){where.push('LOWER(muscle_group)=?');values.push(muscleGroup.toLowerCase())}
  if(equipment){where.push('LOWER(equipment)=?');values.push(equipment.toLowerCase())}
  if(difficulty!=='all'){where.push('difficulty=?');values.push(difficulty)}
  if(status!=='all'){where.push('status=?');values.push(status)}
  const clause=where.length?'WHERE '+where.join(' AND '):''
  const totalRows=await query(`SELECT COUNT(*) count FROM exercises ${clause}`,values)
  const rows=await query(`SELECT id,name,description,instructions,muscle_group AS muscleGroup,secondary_muscles AS secondaryMuscles,equipment,difficulty,category,image,status,created_at AS createdAt,updated_at AS updatedAt,created_by AS createdBy,updated_by AS updatedBy FROM exercises ${clause} ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?`,[...values,page.limit,page.offset])
  res.json({exercises:rows.map(formatGlobalExercise),total:Number(totalRows[0].count),...page})
}catch(e){next(e)}})
app.get('/api/admin/exercises/filters',requireAdmin,async(req,res,next)=>{try{
  const [muscleGroups,equipment]=await Promise.all([
    query("SELECT DISTINCT muscle_group AS value FROM exercises WHERE TRIM(muscle_group)<>'' ORDER BY muscle_group"),
    query("SELECT DISTINCT equipment AS value FROM exercises WHERE TRIM(equipment)<>'' ORDER BY equipment"),
  ])
  res.json({muscleGroups:muscleGroups.map(({value})=>value),equipment:equipment.map(({value})=>value)})
}catch(e){next(e)}})
app.get('/api/admin/exercises/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid exercise id.')
  const rows=await query('SELECT id,name,description,instructions,muscle_group AS muscleGroup,secondary_muscles AS secondaryMuscles,equipment,difficulty,category,image,status,created_at AS createdAt,updated_at AS updatedAt,created_by AS createdBy,updated_by AS updatedBy FROM exercises WHERE id=?',[id])
  if(!rows.length)return sendError(res,404,'Exercise not found.')
  res.json({exercise:formatGlobalExercise(rows[0])})
}catch(e){next(e)}})
app.post('/api/admin/exercises',requireAdmin,async(req,res,next)=>{try{
  const normalized=normalizeAdminExercise(req.body)
  if(normalized.error)return sendError(res,normalized.status||400,normalized.error)
  const exercise=normalized.exercise,now=Date.now()
  const created=await withTransaction(async conn=>{
    const result=await execute('INSERT INTO exercises (name,description,instructions,muscle_group,secondary_muscles,equipment,difficulty,category,image,status,created_at,updated_at,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [exercise.name,exercise.description,JSON.stringify(exercise.instructions),exercise.muscleGroup,JSON.stringify(exercise.secondaryMuscles),exercise.equipment,exercise.difficulty,exercise.category,exercise.image,'active',now,now,req.user.id,req.user.id],conn)
    await recordAdminActivity('exercise_created',req.user.id,null,{recordType:'exercise',exerciseId:result.insertId,name:exercise.name},conn)
    return result.insertId
  })
  res.status(201).json({exercise:{id:created,...exercise,status:'active',createdAt:now,updatedAt:now,createdBy:req.user.id,updatedBy:req.user.id,isGlobal:true,isCustom:false,primaryMuscle:exercise.muscleGroup}})
}catch(e){if(e.code==='ER_DUP_ENTRY')return sendError(res,409,'An exercise with this name already exists in the global library.');next(e)}})
app.put('/api/admin/exercises/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid exercise id.')
  const normalized=normalizeAdminExercise(req.body)
  if(normalized.error)return sendError(res,normalized.status||400,normalized.error)
  const exercise=normalized.exercise,now=Date.now()
  await withTransaction(async conn=>{
    const current=await query('SELECT id,name FROM exercises WHERE id=? FOR UPDATE',[id],conn)
    if(!current.length)throw Object.assign(new Error('Exercise not found.'),{status:404})
    await execute('UPDATE exercises SET name=?,description=?,instructions=?,muscle_group=?,secondary_muscles=?,equipment=?,difficulty=?,category=?,image=?,updated_at=?,updated_by=? WHERE id=?',
      [exercise.name,exercise.description,JSON.stringify(exercise.instructions),exercise.muscleGroup,JSON.stringify(exercise.secondaryMuscles),exercise.equipment,exercise.difficulty,exercise.category,exercise.image,now,req.user.id,id],conn)
    await recordAdminActivity('exercise_updated',req.user.id,null,{recordType:'exercise',exerciseId:id,name:exercise.name,previousName:current[0].name},conn)
  })
  res.json({exercise:{id,...exercise,updatedAt:now,updatedBy:req.user.id,isGlobal:true,isCustom:false,primaryMuscle:exercise.muscleGroup}})
}catch(e){if(e.status)return sendError(res,e.status,e.message);if(e.code==='ER_DUP_ENTRY')return sendError(res,409,'An exercise with this name already exists in the global library.');next(e)}})
app.patch('/api/admin/exercises/:id/status',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id),status=req.body?.status
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid exercise id.')
  if(!['active','archived'].includes(status))return sendError(res,400,'Choose active or archived status.')
  const now=Date.now()
  const exercise=await withTransaction(async conn=>{
    const rows=await query('SELECT id,name,status FROM exercises WHERE id=? FOR UPDATE',[id],conn)
    const current=rows[0]
    if(!current)throw Object.assign(new Error('Exercise not found.'),{status:404})
    if(current.status!==status){
      await execute('UPDATE exercises SET status=?,updated_at=?,updated_by=? WHERE id=?',[status,now,req.user.id,id],conn)
      const action=status==='archived'?'exercise_archived':'exercise_restored'
      await recordAdminActivity(action,req.user.id,null,{recordType:'exercise',exerciseId:id,name:current.name,from:current.status,to:status},conn)
    }
    return {...current,status,updatedAt:now,updatedBy:req.user.id}
  })
  res.json({exercise})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.get('/api/admin/users/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid user id.')
  const rows=await query('SELECT id,full_name AS fullName,email,username,role,account_status AS accountStatus,created_at AS createdAt,fitness_goal AS fitnessGoal,experience_level AS experienceLevel,workout_days AS workoutDays,bio,sex,birthday,height_cm AS heightCm,weight_kg AS weightKg FROM users WHERE id=?',[id]);if(!rows.length)return sendError(res,404,'User not found.')
  rows[0].accountStatus=publicAccountStatus(rows[0].accountStatus)
  const [workouts,routines]=await Promise.all([query('SELECT id,name,performed_at AS performedAt,duration_seconds AS durationSeconds FROM workouts WHERE user_id=? ORDER BY performed_at DESC,id DESC LIMIT 20',[id]),query('SELECT id,name,focus,days_per_week AS daysPerWeek,created_at AS createdAt FROM routines WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 20',[id])]);res.json({user:rows[0],workouts,routines})
}catch(e){next(e)}})
app.patch('/api/admin/users/:id/status',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id),requestedStatus=req.body?.accountStatus,status=requestedStatus==='deactivated'?'suspended':requestedStatus
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid user id.')
  if(!['active','suspended'].includes(status))return sendError(res,400,'Choose active or suspended account status.')
  if(id===req.user.id)return sendError(res,409,'You cannot change your own account status.')
  const user=await withTransaction(async conn=>{
    const activeAdmins=await query("SELECT id FROM users WHERE role='admin' AND account_status='active' ORDER BY id FOR UPDATE",[],conn)
    const rows=await query('SELECT id,email,role,account_status AS accountStatus FROM users WHERE id=? FOR UPDATE',[id],conn)
    const target=rows[0]
    if(!target)throw Object.assign(new Error('User not found.'),{status:404})
    if(target.role==='admin'&&target.accountStatus==='active'&&status==='suspended'&&activeAdmins.length<=1){
      throw Object.assign(new Error('The last active administrator cannot be suspended.'),{status:409})
    }
    if(target.accountStatus!==status){
      await execute('UPDATE users SET account_status=? WHERE id=?',[status,id],conn)
      if(status==='suspended')await execute('DELETE FROM sessions WHERE user_id=?',[id],conn)
      const action=status==='suspended'?'user_suspended':'user_reactivated'
      await recordAdminActivity(action,req.user.id,id,{email:target.email,from:publicAccountStatus(target.accountStatus),to:status},conn)
    }
    return {id,role:target.role,accountStatus:status}
  })
  res.json({user})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.patch('/api/admin/users/:id/role',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id),role=req.body?.role;if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid user id.');if(!['user','admin'].includes(role))return sendError(res,400,'Choose user or admin role.');if(id===req.user.id)return sendError(res,409,'You cannot change your own role.')
  const target=(await query('SELECT id,email,role,account_status AS accountStatus FROM users WHERE id=?',[id]))[0];if(!target)return sendError(res,404,'User not found.');if(role==='admin'&&target.accountStatus!=='active')return sendError(res,409,'Activate the account before granting administrator access.')
  if(target.role==='admin'&&target.accountStatus==='active'&&role==='user'){const c=await query("SELECT COUNT(*) count FROM users WHERE role='admin' AND account_status='active'");if(Number(c[0].count)<=1)return sendError(res,409,'The last active administrator cannot be demoted.')}
  await withTransaction(async conn=>{if(target.role!==role){await execute('UPDATE users SET role=? WHERE id=?',[role,id],conn);await recordAdminActivity('user_role_changed',req.user.id,id,{email:target.email,from:target.role,to:role},conn)}});res.json({user:{id,role,accountStatus:target.accountStatus}})
}catch(e){next(e)}})
app.get('/api/admin/activity',requireAdmin,async(req,res,next)=>{try{const page=parseAdminPagination(req.query,100);if(!page)return sendError(res,400,'Invalid pagination values.');const rows=await query('SELECT COUNT(*) count FROM admin_activity');res.json({activities:await getAdminActivity(page.limit,page.offset),total:Number(rows[0].count),...page})}catch(e){next(e)}})

app.get('/api/admin/notifications',requireAdmin,async(req,res,next)=>{try{
  const [countRows,notifications]=await Promise.all([
    query("SELECT COUNT(*) AS count FROM user_reports WHERE status='pending'"),
    query(`SELECT user_reports.id,user_reports.reportNumber,user_reports.subject,
      user_reports.category,user_reports.created_at AS createdAt,
      users.full_name AS userName
      ${numberedReportsFromClause} JOIN users ON users.id=user_reports.user_id
      WHERE user_reports.status='pending'
      ORDER BY user_reports.created_at DESC,user_reports.id DESC LIMIT 10`),
  ])
  res.json({pendingReportCount:Number(countRows[0].count),notifications})
}catch(e){next(e)}})

app.get('/api/admin/reports',requireAdmin,async(req,res,next)=>{try{
  const search=typeof req.query.q==='string'?req.query.q.trim():''
  const category=req.query.category??'all'
  const status=req.query.status??'all'
  const sort=req.query.sort??'newest'
  const page=parseAdminPagination(req.query,25)
  const parseTimestamp=value=>{
    if(value===undefined||value==='')return null
    if(typeof value!=='string'&&typeof value!=='number')return undefined
    const timestamp=Number(value)
    return Number.isSafeInteger(timestamp)&&timestamp>=0&&Number.isFinite(new Date(timestamp).getTime())
      ?timestamp
      :undefined
  }
  const startAt=parseTimestamp(req.query.startAt)
  const endAt=parseTimestamp(req.query.endAt)
  if((req.query.q!==undefined&&typeof req.query.q!=='string')||search.length>100)return sendError(res,400,'Search must be 100 characters or fewer.')
  if(typeof category!=='string'||(category!=='all'&&!reportCategories.includes(category)))return sendError(res,400,'Choose a valid report category filter.')
  if(typeof status!=='string'||(status!=='all'&&!reportStatuses.includes(status)))return sendError(res,400,'Choose a valid report status filter.')
  if(typeof sort!=='string'||!['newest','oldest'].includes(sort))return sendError(res,400,'Choose newest or oldest report sorting.')
  if(!page||startAt===undefined||endAt===undefined)return sendError(res,400,'Provide valid report filters and pagination values.')
  if(startAt!==null&&endAt!==null&&startAt>endAt)return sendError(res,400,'The start date must not be after the end date.')
  const where=[],values=[]
  if(search){
    const like=`%${search.toLowerCase()}%`
    where.push(`(CAST(user_reports.reportNumber AS CHAR)=? OR LOWER(user_reports.subject) LIKE ?
      OR LOWER(users.full_name) LIKE ? OR LOWER(users.email) LIKE ?)`)
    values.push(search,like,like,like)
  }
  if(category!=='all'){where.push('user_reports.category=?');values.push(category)}
  if(status!=='all'){where.push('user_reports.status=?');values.push(status)}
  if(startAt!==null){where.push('user_reports.created_at>=?');values.push(startAt)}
  if(endAt!==null){where.push('user_reports.created_at<=?');values.push(endAt)}
  const clause=where.length?'WHERE '+where.join(' AND '):''
  const fromClause=`${numberedReportsFromClause} JOIN users ON users.id=user_reports.user_id`
  const [totalRows,statsRows,reports]=await Promise.all([
    query(`SELECT COUNT(*) AS count ${fromClause} ${clause}`,values),
    query(`SELECT COUNT(*) AS total,
      SUM(status='pending') AS pending,
      SUM(status='in_progress') AS inProgress,
      SUM(status='resolved') AS resolved,
      SUM(status='closed') AS closed
      FROM user_reports`),
    query(`SELECT user_reports.id,user_reports.reportNumber,user_reports.user_id AS userId,users.full_name AS userName,
      users.email AS userEmail,user_reports.category,user_reports.subject,user_reports.status,
      user_reports.created_at AS createdAt,user_reports.updated_at AS updatedAt
      ${fromClause} ${clause}
      ORDER BY user_reports.created_at ${sort==='oldest'?'ASC':'DESC'},user_reports.id ${sort==='oldest'?'ASC':'DESC'}
      LIMIT ? OFFSET ?`,
    [...values,page.limit,page.offset]),
  ])
  const stats=statsRows[0]
  res.json({
    reports,
    total:Number(totalRows[0].count),
    stats:{
      total:Number(stats.total),
      pending:Number(stats.pending),
      inProgress:Number(stats.inProgress),
      resolved:Number(stats.resolved),
      closed:Number(stats.closed),
    },
    ...page,
  })
}catch(e){next(e)}})
app.get('/api/admin/reports/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid report id.')
  const report=await withTransaction(async conn=>{
    const rows=await query(`SELECT user_reports.id,user_reports.reportNumber,user_reports.user_id AS userId,
      users.full_name AS userName,users.email AS userEmail,user_reports.category,
      user_reports.subject,user_reports.description,user_reports.status,
      user_reports.admin_notes AS adminNotes,user_reports.resolution_details AS resolutionDetails,
      user_reports.resolved_by AS resolvedBy,user_reports.resolved_at AS resolvedAt,
      user_reports.created_at AS createdAt,user_reports.updated_at AS updatedAt
      ${numberedReportsFromClause} JOIN users ON users.id=user_reports.user_id
      WHERE user_reports.id=?`,
    [id],conn)
    if(!rows.length)throw Object.assign(new Error('Report not found.'),{status:404})
    await recordAdminActivity('report_reviewed',req.user.id,rows[0].userId,{
      recordType:'report',reportId:id,reportNumber:rows[0].reportNumber,subject:rows[0].subject,
    },conn)
    return rows[0]
  })
  res.json({report})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.patch('/api/admin/reports/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid report id.')
  const normalized=normalizeReportAdminUpdate(req.body)
  if(normalized.error)return sendError(res,400,normalized.error)
  const update=normalized.update
  const now=Date.now()
  const report=await withTransaction(async conn=>{
    const rows=await query(`SELECT id,user_id AS userId,
      (SELECT COUNT(*) FROM user_reports AS prior_reports WHERE prior_reports.id<=user_reports.id) AS reportNumber,
      subject,status,
      admin_notes AS adminNotes,resolution_details AS resolutionDetails,
      resolved_by AS resolvedBy,resolved_at AS resolvedAt
      FROM user_reports WHERE id=? FOR UPDATE`,[id],conn)
    const current=rows[0]
    if(!current)throw Object.assign(new Error('Report not found.'),{status:404})
    const nextStatus=update.status??current.status
    if(update.resolutionDetails!==undefined&&nextStatus!=='resolved'){
      throw Object.assign(new Error('Resolution information can only be saved when the report is resolved.'),{status:400})
    }
    let resolutionDetails=update.resolutionDetails??current.resolutionDetails
    let resolvedAt=current.resolvedAt===null?null:Number(current.resolvedAt)
    let resolvedBy=current.resolvedBy===null?null:Number(current.resolvedBy)
    const reopening=['resolved','closed'].includes(current.status)
      &&['pending','in_progress'].includes(nextStatus)
    if(reopening){
      resolutionDetails=null
      resolvedAt=null
      resolvedBy=null
    }else if(nextStatus==='resolved'){
      if(!resolutionDetails)throw Object.assign(new Error('Add a user-facing resolution response before resolving this report.'),{status:400})
      if(current.status!=='resolved'){
        resolvedAt=now
        resolvedBy=req.user.id
      }
    }
    let adminNotes=current.adminNotes
    if(update.adminNote){
      const noteEntry=`[${new Date(now).toISOString()}] ${req.user.fullName}: ${update.adminNote}`
      adminNotes=adminNotes?`${adminNotes}\n\n${noteEntry}`:noteEntry
      if(Buffer.byteLength(adminNotes,'utf8')>60000){
        throw Object.assign(new Error('Internal notes reached their storage limit. Review the existing notes before adding more.'),{status:400})
      }
    }
    await execute(`UPDATE user_reports SET status=?,admin_notes=?,resolution_details=?,
      resolved_by=?,resolved_at=?,updated_at=? WHERE id=?`,
    [nextStatus,adminNotes,resolutionDetails,resolvedBy,resolvedAt,now,id],conn)
    if(nextStatus!==current.status){
      const action=nextStatus==='resolved'
        ?'report_resolved'
        :nextStatus==='closed'
          ?'report_closed'
          :reopening
            ?'report_reopened'
            :'report_status_updated'
      const activityDetails={
        recordType:'report',reportId:id,reportNumber:current.reportNumber,
        subject:current.subject,from:current.status,to:nextStatus,
      }
      if(nextStatus==='resolved')activityDetails.resolutionDetails=resolutionDetails
      if(reopening){
        activityDetails.previousResolutionDetails=current.resolutionDetails
        activityDetails.previousResolvedAt=current.resolvedAt
        activityDetails.previousResolvedBy=current.resolvedBy
      }
      await recordAdminActivity(action,req.user.id,current.userId,activityDetails,conn)
    }
    if(update.adminNote){
      await recordAdminActivity('report_note_added',req.user.id,current.userId,{
        recordType:'report',reportId:id,reportNumber:current.reportNumber,subject:current.subject,
      },conn)
    }
    const updated=await query(`SELECT user_reports.id,user_reports.reportNumber,user_reports.user_id AS userId,
      users.full_name AS userName,users.email AS userEmail,user_reports.category,
      user_reports.subject,user_reports.description,user_reports.status,
      user_reports.admin_notes AS adminNotes,user_reports.resolution_details AS resolutionDetails,
      user_reports.resolved_by AS resolvedBy,user_reports.resolved_at AS resolvedAt,
      user_reports.created_at AS createdAt,user_reports.updated_at AS updatedAt
      ${numberedReportsFromClause} JOIN users ON users.id=user_reports.user_id
      WHERE user_reports.id=?`,[id],conn)
    return updated[0]
  })
  res.json({report})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.delete('/api/admin/reports/:id',requireAdmin,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid report id.')
  const report=await withTransaction(async conn=>{
    const rows=await query(`SELECT id,user_id AS userId,subject,status,
      (SELECT COUNT(*) FROM user_reports AS prior_reports WHERE prior_reports.id<=user_reports.id) AS reportNumber
      FROM user_reports WHERE id=? FOR UPDATE`,[id],conn)
    const current=rows[0]
    if(!current)throw Object.assign(new Error('Report not found.'),{status:404})
    await execute('DELETE FROM user_reports WHERE id=?',[id],conn)
    await recordAdminActivity('report_deleted',req.user.id,current.userId,{
      recordType:'report',reportId:id,reportNumber:Number(current.reportNumber),
      subject:current.subject,status:current.status,
    },conn)
    return {id,reportNumber:Number(current.reportNumber),subject:current.subject}
  })
  res.json({report})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})

app.get('/api/reports',requireAuthenticated,async(req,res,next)=>{try{
  const page=parseAdminPagination(req.query,25)
  if(!page)return sendError(res,400,'Invalid pagination values.')
  const [totalRows,reports]=await Promise.all([
    query('SELECT COUNT(*) AS count FROM user_reports WHERE user_id=?',[req.user.id]),
    query(`SELECT user_reports.id,user_reports.reportNumber,user_reports.category,
      user_reports.subject,user_reports.description,user_reports.status,
      user_reports.resolution_details AS resolutionDetails,
      resolved_at AS resolvedAt,created_at AS createdAt,updated_at AS updatedAt
      ${numberedReportsFromClause} WHERE user_reports.user_id=?
      ORDER BY user_reports.created_at DESC,user_reports.id DESC LIMIT ? OFFSET ?`,
    [req.user.id,page.limit,page.offset]),
  ])
  res.json({reports,total:Number(totalRows[0].count),...page})
}catch(e){next(e)}})
app.post('/api/reports',requireAuthenticated,async(req,res,next)=>{try{
  const normalized=normalizeReportSubmission(req.body)
  if(normalized.error)return sendError(res,400,normalized.error)
  const now=Date.now()
  const report=normalized.report
  const created=await withTransaction(async conn=>{
    const result=await execute(`INSERT INTO user_reports
      (user_id,category,subject,description,status,created_at,updated_at)
      VALUES (?,?,?,?, 'pending',?,?)`,
    [req.user.id,report.category,report.subject,report.description,now,now],conn)
    const sequenceRows=await query(
      'SELECT COUNT(*) AS reportNumber FROM user_reports WHERE id<=?',
      [result.insertId],
      conn,
    )
    const reportNumber=Number(sequenceRows[0].reportNumber)
    await recordAdminActivity('report_submitted',null,req.user.id,{
      recordType:'report',reportId:result.insertId,reportNumber,subject:report.subject,
    },conn)
    return {id:result.insertId,reportNumber}
  })
  res.status(201).json({report:{
    ...created,...report,status:'pending',resolutionDetails:null,
    resolvedAt:null,createdAt:now,updatedAt:now,
  }})
}catch(e){next(e)}})

app.get('/api/announcements',requireAuthenticated,async(req,res,next)=>{try{
  await publishDueAnnouncements()
  const page=parseAdminPagination(req.query,25)
  if(!page)return sendError(res,400,'Invalid pagination values.')
  const now=Date.now()
  const [totalRows,unreadRows,announcements]=await Promise.all([
    query("SELECT COUNT(*) AS count FROM announcements WHERE status='published' AND published_at<=?",[now]),
    query(`SELECT COUNT(*) AS count FROM announcements
      LEFT JOIN announcement_reads ON announcement_reads.announcement_id=announcements.id
        AND announcement_reads.user_id=?
      WHERE announcements.status='published' AND announcements.published_at<=?
        AND announcement_reads.announcement_id IS NULL`,[req.user.id,now]),
    query(`SELECT announcements.id,announcements.title,announcements.message,announcements.image,
      announcements.announcement_type AS type,announcements.published_at AS publishedAt,
      announcement_reads.read_at AS readAt
      FROM announcements
      LEFT JOIN announcement_reads ON announcement_reads.announcement_id=announcements.id
        AND announcement_reads.user_id=?
      WHERE announcements.status='published' AND announcements.published_at<=?
      ORDER BY announcements.published_at DESC,announcements.id DESC
      LIMIT ? OFFSET ?`,
    [req.user.id,now,page.limit,page.offset]),
  ])
  res.json({
    announcements:announcements.map(item=>({...item,isRead:item.readAt!==null,readAt:item.readAt===null?null:Number(item.readAt)})),
    total:Number(totalRows[0].count),
    unreadCount:Number(unreadRows[0].count),
    ...page,
  })
}catch(e){next(e)}})
app.post('/api/announcements/read-all',requireAuthenticated,async(req,res,next)=>{try{
  const now=Date.now()
  await publishDueAnnouncements(now)
  const result=await withTransaction(async conn=>{
    const inserted=await execute(
      `INSERT IGNORE INTO announcement_reads (announcement_id,user_id,read_at)
       SELECT id,?,? FROM announcements
       WHERE status='published' AND published_at<=?`,
      [req.user.id,now,now],
      conn,
    )
    const unread=await query(`SELECT COUNT(*) AS count FROM announcements
      LEFT JOIN announcement_reads ON announcement_reads.announcement_id=announcements.id
        AND announcement_reads.user_id=?
      WHERE announcements.status='published' AND announcements.published_at<=?
        AND announcement_reads.announcement_id IS NULL`,[req.user.id,now],conn)
    return {markedCount:Number(inserted.affectedRows),unreadCount:Number(unread[0].count)}
  })
  res.json({...result,readAt:now})
}catch(e){next(e)}})
app.post('/api/announcements/:id/read',requireAuthenticated,async(req,res,next)=>{try{
  const id=Number(req.params.id)
  if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid announcement id.')
  const now=Date.now()
  await publishDueAnnouncements(now)
  const readAt=await withTransaction(async conn=>{
    const visible=await query(
      "SELECT id FROM announcements WHERE id=? AND status='published' AND published_at<=? FOR UPDATE",
      [id,now],
      conn,
    )
    if(!visible.length)throw Object.assign(new Error('Announcement not found.'),{status:404})
    await execute(
      'INSERT IGNORE INTO announcement_reads (announcement_id,user_id,read_at) VALUES (?,?,?)',
      [id,req.user.id,now],
      conn,
    )
    const rows=await query(
      'SELECT read_at AS readAt FROM announcement_reads WHERE announcement_id=? AND user_id=?',
      [id,req.user.id],
      conn,
    )
    return Number(rows[0].readAt)
  })
  res.json({announcementId:id,readAt})
}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})

app.post('/api/auth/logout',async(req,res,next)=>{try{const token=req.cookies?.[cookieName];if(token)await execute('DELETE FROM sessions WHERE token_hash=?',[hashToken(token)]);res.clearCookie(cookieName,cookieOptions);res.status(204).end()}catch(e){next(e)}})
app.get('/api/workouts',requireAuthenticated,async(req,res,next)=>{try{res.json({workouts:await getWorkouts(req.user.id)})}catch(e){next(e)}})
app.post('/api/workouts',requireAuthenticated,async(req,res,next)=>{try{
  const normalized=normalizeWorkout(req.body);if(normalized.error)return sendError(res,400,normalized.error);const w=normalized.workout
  if(w.clientKey){const old=await query('SELECT id FROM workouts WHERE user_id=? AND client_key=?',[req.user.id,w.clientKey]);if(old.length)return res.status(200).json({workout:await getWorkout(req.user.id,old[0].id)})}
  try{const id=await withTransaction(async conn=>{const archived=await findArchivedExerciseNames(w.exercises.map(exercise=>exercise.name),conn);if(archived.length)throw Object.assign(new Error(`Archived exercises cannot be added to new workouts: ${archived.join(', ')}.`),{status:409});return insertWorkout(req.user.id,w,conn)});res.status(201).json({workout:await getWorkout(req.user.id,id)})}catch(e){if(e.status)return sendError(res,e.status,e.message);if(e.code==='ER_DUP_ENTRY'&&w.clientKey){const old=await query('SELECT id FROM workouts WHERE user_id=? AND client_key=?',[req.user.id,w.clientKey]);if(old.length)return res.status(200).json({workout:await getWorkout(req.user.id,old[0].id)})}throw e}
}catch(e){next(e)}})
app.post('/api/workouts/import',requireAuthenticated,async(req,res,next)=>{try{const workouts=req.body?.workouts;if(!Array.isArray(workouts)||workouts.length>100)return sendError(res,400,'Provide up to 100 saved workout records to import.');const normalized=[];for(const w of workouts){const n=normalizeWorkout(w);if(n.error)return sendError(res,400,`Could not import workout: ${n.error}`);normalized.push(n.workout)}const imported=await withTransaction(async conn=>{const prior=await query('SELECT user_id FROM workout_imports WHERE user_id=?',[req.user.id],conn);if(prior.length)return false;const archived=await findArchivedExerciseNames(normalized.flatMap(workout=>workout.exercises.map(exercise=>exercise.name)),conn);if(archived.length)throw Object.assign(new Error(`Archived exercises cannot be added to new workouts: ${archived.join(', ')}.`),{status:409});for(const w of normalized)await insertWorkout(req.user.id,w,conn);await execute('INSERT INTO workout_imports (user_id,imported_at) VALUES (?,?)',[req.user.id,Date.now()],conn);return true});res.json({imported})}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.get('/api/workouts/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid workout id.');const workout=await getWorkout(req.user.id,id);if(!workout)return sendError(res,404,'Workout record not found.');res.json({workout})}catch(e){next(e)}})
app.put('/api/workouts/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid workout id.');const n=normalizeWorkout(req.body);if(n.error)return sendError(res,400,n.error);await withTransaction(async conn=>{const owned=await query('SELECT id FROM workouts WHERE id=? AND user_id=? FOR UPDATE',[id,req.user.id],conn);if(!owned.length)throw Object.assign(new Error('Workout record not found.'),{status:404});const old=await query('SELECT name FROM workout_exercises WHERE workout_id=?',[id],conn);const previousNames=new Set(old.map(exercise=>exercise.name.toLowerCase()));const addedNames=n.workout.exercises.map(exercise=>exercise.name).filter(name=>!previousNames.has(name.toLowerCase()));const archived=await findArchivedExerciseNames(addedNames,conn);if(archived.length)throw Object.assign(new Error(`Archived exercises cannot be added to workouts: ${archived.join(', ')}.`),{status:409});await replaceWorkout(id,req.user.id,n.workout,conn)});res.json({workout:await getWorkout(req.user.id,id)})}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.delete('/api/workouts',requireAuthenticated,async(req,res,next)=>{try{await execute('DELETE FROM workouts WHERE user_id=?',[req.user.id]);res.status(204).end()}catch(e){next(e)}})
app.delete('/api/workouts/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid workout id.');const r=await execute('DELETE FROM workouts WHERE id=? AND user_id=?',[id,req.user.id]);if(!r.affectedRows)return sendError(res,404,'Workout record not found.');res.status(204).end()}catch(e){next(e)}})

app.get('/api/exercises/global',requireAuthenticated,async(req,res,next)=>{try{const rows=await query("SELECT id,name,description,instructions,muscle_group AS muscleGroup,secondary_muscles AS secondaryMuscles,equipment,difficulty,category,image,status,created_at AS createdAt,updated_at AS updatedAt FROM exercises WHERE status='active' ORDER BY name,id");res.json({exercises:rows.map(formatGlobalExercise)})}catch(e){next(e)}})
app.get('/api/exercises/custom',requireAuthenticated,async(req,res,next)=>{try{const records=await query('SELECT id,name,muscle_group AS muscleGroup,equipment,difficulty,description,image FROM custom_exercises WHERE user_id=? ORDER BY id DESC',[req.user.id]);res.json({exercises:records.map(e=>({...e,primaryMuscle:e.muscleGroup,secondaryMuscles:[],instructions:['Focus on controlled form.','Choose a comfortable working weight.','Stop if you feel sharp pain.'],category:'Custom',isCustom:true}))})}catch(e){next(e)}})
app.post('/api/exercises/custom',requireAuthenticated,async(req,res,next)=>{try{
  const body=req.body||{},name=typeof body.name==='string'?body.name.trim():'',muscleGroup=typeof body.muscleGroup==='string'?body.muscleGroup.trim():'',equipment=typeof body.equipment==='string'?body.equipment.trim():'',difficulty=typeof body.difficulty==='string'?body.difficulty.trim():'',description=typeof body.description==='string'?body.description.trim():''
  if(body.image!==undefined&&typeof body.image!=='string')return sendError(res,400,'Exercise image must be a supported image file.');const imageData=body.image||'';if(imageData.length>maxExerciseImageDataLength)return sendError(res,413,'Exercise images must be 512 KB or smaller.');let image=''
  if(imageData){const m=imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);if(!m)return sendError(res,400,'Choose a JPEG, PNG, or WebP image.');const [,mime,b64]=m,buf=Buffer.from(b64,'base64');if(buf.length>maxExerciseImageBytes||buf.toString('base64')!==b64)return sendError(res,400,'The selected image data is invalid.');const jpg=mime==='image/jpeg'&&buf.length>=3&&buf[0]===255&&buf[1]===216&&buf[2]===255,png=mime==='image/png'&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),webp=mime==='image/webp'&&buf.length>=12&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP';if(!jpg&&!png&&!webp)return sendError(res,400,'The selected file does not match a supported image format.');image=imageData}
  if(!name||name.length>100)return sendError(res,400,'Exercise name is required and must be 100 characters or fewer.');if(!muscleGroup||!equipment||!difficulty||description.length>500)return sendError(res,400,'Complete the exercise details and keep the description under 500 characters.')
  const duplicate=await query('SELECT id FROM custom_exercises WHERE user_id=? AND LOWER(name)=LOWER(?)',[req.user.id,name]);if(duplicate.length)return sendError(res,409,'An exercise with this name already exists.')
  const r=await execute('INSERT INTO custom_exercises (user_id,name,muscle_group,equipment,difficulty,description,image,created_at) VALUES (?,?,?,?,?,?,?,?)',[req.user.id,name,muscleGroup,equipment,difficulty,description,image,Date.now()]);res.status(201).json({exercise:{id:r.insertId,name,muscleGroup,primaryMuscle:muscleGroup,secondaryMuscles:[],instructions:['Focus on controlled form.','Choose a comfortable working weight.','Stop if you feel sharp pain.'],category:'Custom',equipment,difficulty,description,image,isCustom:true}})
}catch(e){next(e)}})
app.delete('/api/exercises/custom/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid exercise id.');const r=await execute('DELETE FROM custom_exercises WHERE id=? AND user_id=?',[id,req.user.id]);if(!r.affectedRows)return sendError(res,404,'Custom exercise not found.');res.status(204).end()}catch(e){next(e)}})
app.get('/api/exercise-notes',requireAuthenticated,async(req,res,next)=>{try{const key=typeof req.query.exerciseKey==='string'?req.query.exerciseKey.trim():'';if(!key||key.length>150)return sendError(res,400,'A valid exercise is required.');res.json({notes:await query('SELECT id,exercise_key AS exerciseKey,note,created_at AS createdAt,updated_at AS updatedAt FROM exercise_notes WHERE user_id=? AND exercise_key=? ORDER BY updated_at DESC,id DESC',[req.user.id,key])})}catch(e){next(e)}})
app.post('/api/exercise-notes',requireAuthenticated,async(req,res,next)=>{try{const key=typeof req.body?.exerciseKey==='string'?req.body.exerciseKey.trim():'',note=typeof req.body?.note==='string'?req.body.note.trim():'';if(!key||key.length>150)return sendError(res,400,'A valid exercise is required.');if(!note||note.length>2000)return sendError(res,400,'Note content is required and must be 2,000 characters or fewer.');const now=Date.now(),r=await execute('INSERT INTO exercise_notes (user_id,exercise_key,note,created_at,updated_at) VALUES (?,?,?,?,?)',[req.user.id,key,note,now,now]);res.status(201).json({note:{id:r.insertId,exerciseKey:key,note,createdAt:now,updatedAt:now}})}catch(e){next(e)}})
app.put('/api/exercise-notes/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id),note=typeof req.body?.note==='string'?req.body.note.trim():'';if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid note id.');if(!note||note.length>2000)return sendError(res,400,'Note content is required and must be 2,000 characters or fewer.');const now=Date.now(),r=await execute('UPDATE exercise_notes SET note=?,updated_at=? WHERE id=? AND user_id=?',[note,now,id,req.user.id]);if(!r.affectedRows)return sendError(res,404,'Exercise note not found.');res.json({note:{id,note,updatedAt:now}})}catch(e){next(e)}})
app.delete('/api/exercise-notes/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid note id.');const r=await execute('DELETE FROM exercise_notes WHERE id=? AND user_id=?',[id,req.user.id]);if(!r.affectedRows)return sendError(res,404,'Exercise note not found.');res.status(204).end()}catch(e){next(e)}})

app.get('/api/routines',requireAuthenticated,async(req,res,next)=>{try{res.json({routines:await getRoutines(req.user.id)})}catch(e){next(e)}})
app.post('/api/routines',requireAuthenticated,async(req,res,next)=>{try{const n=normalizeRoutine(req.body);if(n.error)return sendError(res,400,n.error);const id=await withTransaction(async conn=>{const archived=await findArchivedExerciseNames(n.routine.exercises.map(exercise=>exercise.name),conn);if(archived.length)throw Object.assign(new Error(`Archived exercises cannot be added to new routines: ${archived.join(', ')}.`),{status:409});return insertRoutine(req.user.id,n.routine,conn)});res.status(201).json({routine:await getRoutine(req.user.id,id)})}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.put('/api/routines/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid routine id.');const n=normalizeRoutine(req.body);if(n.error)return sendError(res,400,n.error);await withTransaction(async conn=>{const owned=await query('SELECT id FROM routines WHERE id=? AND user_id=? FOR UPDATE',[id,req.user.id],conn);if(!owned.length)throw Object.assign(new Error('Routine not found.'),{status:404});const old=await query('SELECT name FROM routine_exercises WHERE routine_id=?',[id],conn);const previousNames=new Set(old.map(exercise=>exercise.name.toLowerCase()));const addedNames=n.routine.exercises.map(exercise=>exercise.name).filter(name=>!previousNames.has(name.toLowerCase()));const archived=await findArchivedExerciseNames(addedNames,conn);if(archived.length)throw Object.assign(new Error(`Archived exercises cannot be added to routines: ${archived.join(', ')}.`),{status:409});await execute('UPDATE routines SET name=?,focus=?,days_per_week=?,description=? WHERE id=?',[n.routine.name,n.routine.focus,n.routine.daysPerWeek,n.routine.description,id],conn);await execute('DELETE FROM routine_exercises WHERE routine_id=?',[id],conn);for(const [position,exercise] of n.routine.exercises.entries()){const {name,...config}=exercise;const inserted=await execute('INSERT INTO routine_exercises (routine_id,name,position,config,rest_seconds,note,superset_group) VALUES (?,?,?,?,?,?,?)',[id,name,position,JSON.stringify(config),exercise.restSeconds,exercise.note,exercise.supersetGroup],conn);for(const [sp,set] of exercise.sets.entries()){const num=v=>v===''||v===undefined||v===null?null:Number(v);await execute('INSERT INTO routine_sets (routine_exercise_id,position,set_type,weight,weight_unit,rep_mode,reps,reps_min,reps_max,rest_seconds) VALUES (?,?,?,?,?,?,?,?,?,?)',[inserted.insertId,sp,set.setType,num(set.weight),set.weightUnit,set.repMode,num(set.reps),num(set.repsMin),num(set.repsMax),exercise.restSeconds],conn)}}});res.json({routine:await getRoutine(req.user.id,id)})}catch(e){if(e.status)return sendError(res,e.status,e.message);next(e)}})
app.delete('/api/routines/:id',requireAuthenticated,async(req,res,next)=>{try{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return sendError(res,400,'Invalid routine id.');const r=await execute('DELETE FROM routines WHERE id=? AND user_id=?',[id,req.user.id]);if(!r.affectedRows)return sendError(res,404,'Routine not found.');res.status(204).end()}catch(e){next(e)}})

app.use((error,_req,res,_next)=>{console.error(error);sendError(res,500,'Something went wrong. Please try again.')})

async function startServer(){
  try{
    const rows=await query('SELECT DATABASE() AS databaseName, VERSION() AS mysqlVersion')
    if(rows[0]?.databaseName!==process.env.DB_NAME)throw new Error(`Connected to unexpected database: ${rows[0]?.databaseName}`)
    await seedBuiltInExercises()
    await publishDueAnnouncements()
    scheduledAnnouncementTimer=setInterval(()=>{
      publishDueAnnouncements().catch(error=>console.error('Unable to publish scheduled announcements:',error))
    },30000)
    scheduledAnnouncementTimer.unref()
    console.log(`Connected to MySQL database: ${rows[0].databaseName} (MySQL ${rows[0].mysqlVersion})`)
    const server=app.listen(port,()=>console.log(`RepTrack API listening on http://localhost:${port}`))
    const shutdown=async()=>{clearInterval(scheduledAnnouncementTimer);server.close(async()=>{await pool.end();process.exit(0)})}
    process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown)
  }catch(error){console.error('Unable to start RepTrack MySQL backend:',error.message);await pool.end();process.exit(1)}
}
startServer()