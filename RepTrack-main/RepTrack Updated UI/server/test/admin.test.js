import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const serverDirectory = fileURLToPath(new URL('..', import.meta.url))

async function getAvailablePort() {
  const listener = net.createServer()
  await new Promise((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', resolve)
  })
  const { port } = listener.address()
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()))
  return port
}

async function waitForServer(url, child, exitPromise, output) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Admin test server exited early: ${output()}`)
    try {
      await fetch(`${url}/api/auth/me`)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }
  child.kill()
  await exitPromise
  throw new Error(`Admin test server did not start: ${output()}`)
}

async function jsonRequest(baseUrl, route, { method = 'GET', body, cookie } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (cookie) headers.Cookie = cookie
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let data = {}
  try { data = text ? JSON.parse(text) : {} } catch {}
  return {
    response,
    data,
    cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie,
  }
}

test('admin authentication, authorization, management, and audit integration', {
  skip: 'This legacy fixture uses SQLite while the active server uses MySQL; migrate it to an isolated MySQL test database before re-enabling.',
}, async () => {
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'reptrack-admin-test-'))
  const databasePath = path.join(temporaryDirectory, 'admin-test.sqlite')
  const legacyDatabase = new Database(databasePath)
  legacyDatabase.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE custom_exercises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      muscle_group TEXT NOT NULL,
      equipment TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    INSERT INTO users (full_name, email, password_hash, created_at)
    VALUES ('Legacy Member', 'legacy@example.test', 'unused-test-hash', 1700000000000);
  `)
  legacyDatabase.close()
  const port = await getAvailablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  let serverOutput = ''
  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: serverDirectory,
    env: { ...process.env, PORT: String(port), REPTRACK_DB_PATH: databasePath, NODE_ENV: 'test' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  server.stderr.setEncoding('utf8')
  server.stderr.on('data', (chunk) => { serverOutput += chunk })
  const serverExit = once(server, 'exit')

  try {
    await waitForServer(baseUrl, server, serverExit, () => serverOutput)

    const unauthorizedDashboard = await jsonRequest(baseUrl, '/api/admin/dashboard')
    assert.equal(unauthorizedDashboard.response.status, 401)
    const unauthorizedActivity = await jsonRequest(baseUrl, '/api/admin/activity')
    assert.equal(unauthorizedActivity.response.status, 401)

    const regularRegistration = await jsonRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Regular Lifter',
        email: 'regular@example.test',
        password: 'RegularPassword123',
        role: 'admin',
        accountStatus: 'deactivated',
      },
    })
    assert.equal(regularRegistration.response.status, 201)
    assert.equal(regularRegistration.data.user.role, 'user')
    assert.equal(regularRegistration.data.user.accountStatus, 'active')
    const regularCookie = regularRegistration.cookie
    const regularUserId = regularRegistration.data.user.id
    const regularLogin = await jsonRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'regular@example.test', password: 'RegularPassword123' },
    })
    assert.equal(regularLogin.response.status, 200)
    assert.equal(regularLogin.data.user.role, 'user')

    const deniedDashboard = await jsonRequest(baseUrl, '/api/admin/dashboard', { cookie: regularCookie })
    assert.equal(deniedDashboard.response.status, 403)
    const deniedUsers = await jsonRequest(baseUrl, '/api/admin/users', { cookie: regularCookie })
    assert.equal(deniedUsers.response.status, 403)

    const adminRegistration = await jsonRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'System Admin',
        email: 'admin@example.test',
        password: 'AdminPassword123',
      },
    })
    assert.equal(adminRegistration.response.status, 201)
    const adminUserId = adminRegistration.data.user.id
    const deniedAdminLogin = await jsonRequest(baseUrl, '/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.test', password: 'AdminPassword123' },
    })
    assert.equal(deniedAdminLogin.response.status, 401)

    const provisioned = spawnSync(process.execPath, [
      'scripts/set-admin-role.js', 'admin@example.test', 'admin',
    ], {
      cwd: serverDirectory,
      env: { ...process.env, REPTRACK_DB_PATH: databasePath, NODE_ENV: 'test' },
      encoding: 'utf8',
    })
    assert.equal(provisioned.status, 0, provisioned.stderr || provisioned.stdout)

    const adminLogin = await jsonRequest(baseUrl, '/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.test', password: 'AdminPassword123' },
    })
    assert.equal(adminLogin.response.status, 200)
    assert.equal(adminLogin.data.user.role, 'admin')
    const adminCookie = adminLogin.cookie

    const exerciseImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const customExercise = await jsonRequest(baseUrl, '/api/exercises/custom', {
      method: 'POST',
      cookie: regularCookie,
      body: {
        name: 'Image Test Exercise',
        muscleGroup: 'Chest',
        equipment: 'Bodyweight',
        difficulty: 'Beginner',
        description: 'Exercise image persistence check.',
        image: exerciseImage,
      },
    })
    assert.equal(customExercise.response.status, 201)
    assert.equal(customExercise.data.exercise.image, exerciseImage)
    const exerciseList = await jsonRequest(baseUrl, '/api/exercises/custom', { cookie: regularCookie })
    assert.equal(exerciseList.data.exercises[0].image, exerciseImage)
    const otherUserExercises = await jsonRequest(baseUrl, '/api/exercises/custom', { cookie: adminCookie })
    assert.equal(otherUserExercises.data.exercises.length, 0)
    const invalidExerciseImage = await jsonRequest(baseUrl, '/api/exercises/custom', {
      method: 'POST',
      cookie: regularCookie,
      body: {
        name: 'Invalid Image Exercise',
        muscleGroup: 'Chest',
        equipment: 'Bodyweight',
        difficulty: 'Beginner',
        description: '',
        image: 'data:image/png;base64,SGVsbG8=',
      },
    })
    assert.equal(invalidExerciseImage.response.status, 400)

    const initialDashboard = await jsonRequest(baseUrl, '/api/admin/dashboard', { cookie: adminCookie })
    assert.equal(initialDashboard.response.status, 200)
    assert.equal(initialDashboard.data.stats.totalUsers, 3)
    assert.equal(initialDashboard.data.stats.totalWorkoutSessions, 0)
    assert.equal(initialDashboard.data.stats.totalRoutines, 0)
    const migratedLegacyUser = await jsonRequest(baseUrl, '/api/admin/users?q=legacy', { cookie: adminCookie })
    assert.equal(migratedLegacyUser.response.status, 200)
    assert.equal(migratedLegacyUser.data.users[0].id, 1)
    assert.equal(migratedLegacyUser.data.users[0].fullName, 'Legacy Member')
    assert.equal(migratedLegacyUser.data.users[0].role, 'user')
    assert.equal(migratedLegacyUser.data.users[0].accountStatus, 'active')

    const workout = await jsonRequest(baseUrl, '/api/workouts', {
      method: 'POST',
      cookie: regularCookie,
      body: {
        name: 'Test workout',
        exercises: [{ name: 'Squat', sets: [{ weight: 40, reps: 8, completed: true }] }],
      },
    })
    assert.equal(workout.response.status, 201)

    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const tomorrowStart = new Date(
      tomorrow.getFullYear(),
      tomorrow.getMonth(),
      tomorrow.getDate(),
      12,
    )
    const futureWorkout = {
      name: 'Future workout',
      performedAt: tomorrowStart.getTime(),
      performedDate: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      workoutTimezoneOffsetMinutes: tomorrowStart.getTimezoneOffset(),
      startAt: tomorrowStart.getTime(),
      finishedAt: tomorrowStart.getTime(),
      exercises: [{ name: 'Squat', sets: [{ weight: 40, reps: 8, completed: true }] }],
    }
    const rejectedFutureWorkout = await jsonRequest(baseUrl, '/api/workouts', {
      method: 'POST',
      cookie: regularCookie,
      body: futureWorkout,
    })
    assert.equal(rejectedFutureWorkout.response.status, 400)
    assert.match(rejectedFutureWorkout.data.error, /cannot be in the future/i)

    const rejectedFutureEdit = await jsonRequest(baseUrl, `/api/workouts/${workout.data.workout.id}`, {
      method: 'PUT',
      cookie: regularCookie,
      body: futureWorkout,
    })
    assert.equal(rejectedFutureEdit.response.status, 400)
    assert.match(rejectedFutureEdit.data.error, /cannot be in the future/i)

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yesterdayStart = new Date(
      yesterday.getFullYear(),
      yesterday.getMonth(),
      yesterday.getDate(),
      12,
    )
    const pastWorkoutEdit = await jsonRequest(baseUrl, `/api/workouts/${workout.data.workout.id}`, {
      method: 'PUT',
      cookie: regularCookie,
      body: {
        ...futureWorkout,
        name: 'Past workout edit',
        performedAt: yesterdayStart.getTime(),
        performedDate: `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`,
        workoutTimezoneOffsetMinutes: yesterdayStart.getTimezoneOffset(),
        startAt: yesterdayStart.getTime(),
        finishedAt: yesterdayStart.getTime(),
      },
    })
    assert.equal(pastWorkoutEdit.response.status, 200)

    const routine = await jsonRequest(baseUrl, '/api/routines', {
      method: 'POST',
      cookie: regularCookie,
      body: {
        name: 'Test routine',
        focus: 'Strength',
        daysPerWeek: 3,
        exercises: [{ name: 'Squat', sets: [{ setType: 'Normal Set', weight: '40', weightUnit: 'kg', repMode: 'reps', reps: '8' }] }],
      },
    })
    assert.equal(routine.response.status, 201)

    const dashboard = await jsonRequest(baseUrl, '/api/admin/dashboard', { cookie: adminCookie })
    assert.equal(dashboard.data.stats.totalWorkoutSessions, 1)
    assert.equal(dashboard.data.stats.totalRoutines, 1)
    assert.equal(dashboard.data.stats.activeUsers30d, 1)

    const search = await jsonRequest(baseUrl, '/api/admin/users?q=regular&status=active&role=user', { cookie: adminCookie })
    assert.equal(search.response.status, 200)
    assert.equal(search.data.total, 1)
    assert.equal(search.data.users[0].id, regularUserId)

    const details = await jsonRequest(baseUrl, `/api/admin/users/${regularUserId}`, { cookie: adminCookie })
    assert.equal(details.response.status, 200)
    assert.equal(details.data.workouts.length, 1)
    assert.equal(details.data.routines.length, 1)
    assert.equal(Object.hasOwn(details.data.user, 'passwordHash'), false)

    const selfRoleChange = await jsonRequest(baseUrl, `/api/admin/users/${adminUserId}/role`, {
      method: 'PATCH', cookie: adminCookie, body: { role: 'user' },
    })
    assert.equal(selfRoleChange.response.status, 409)
    const selfStatusChange = await jsonRequest(baseUrl, `/api/admin/users/${adminUserId}/status`, {
      method: 'PATCH', cookie: adminCookie, body: { accountStatus: 'deactivated' },
    })
    assert.equal(selfStatusChange.response.status, 409)

    const roleChange = await jsonRequest(baseUrl, `/api/admin/users/${regularUserId}/role`, {
      method: 'PATCH', cookie: adminCookie, body: { role: 'admin' },
    })
    assert.equal(roleChange.response.status, 200)
    assert.equal(roleChange.data.user.role, 'admin')

    const accountStatusChange = await jsonRequest(baseUrl, `/api/admin/users/${regularUserId}/status`, {
      method: 'PATCH', cookie: adminCookie, body: { accountStatus: 'deactivated' },
    })
    assert.equal(accountStatusChange.response.status, 200)
    assert.equal(accountStatusChange.data.user.accountStatus, 'deactivated')
    const revokedSession = await jsonRequest(baseUrl, '/api/workouts', { cookie: regularCookie })
    assert.equal(revokedSession.response.status, 401)
    const disabledLogin = await jsonRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'regular@example.test', password: 'RegularPassword123' },
    })
    assert.equal(disabledLogin.response.status, 403)
    const demoteDeactivated = await jsonRequest(baseUrl, `/api/admin/users/${regularUserId}/role`, {
      method: 'PATCH', cookie: adminCookie, body: { role: 'user' },
    })
    assert.equal(demoteDeactivated.response.status, 200)
    const promoteDeactivated = await jsonRequest(baseUrl, `/api/admin/users/${regularUserId}/role`, {
      method: 'PATCH', cookie: adminCookie, body: { role: 'admin' },
    })
    assert.equal(promoteDeactivated.response.status, 409)
    const demoteLastAdmin = spawnSync(process.execPath, [
      'scripts/set-admin-role.js', 'admin@example.test', 'user',
    ], {
      cwd: serverDirectory,
      env: { ...process.env, REPTRACK_DB_PATH: databasePath, NODE_ENV: 'test' },
      encoding: 'utf8',
    })
    assert.notEqual(demoteLastAdmin.status, 0)
    assert.match(demoteLastAdmin.stderr, /last active administrator/i)

    const activity = await jsonRequest(baseUrl, '/api/admin/activity', { cookie: adminCookie })
    assert.equal(activity.response.status, 200)
    assert.ok(activity.data.activities.some((item) => item.action === 'user_registered'))
    assert.ok(activity.data.activities.some((item) => item.action === 'admin_login'))
    assert.ok(activity.data.activities.some((item) => item.action === 'user_role_changed'))
    assert.ok(activity.data.activities.some((item) => item.action === 'account_status_changed'))
  } finally {
    if (server.exitCode === null) server.kill()
    await serverExit
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
})
