import { getLocalDateValue } from '../workoutDate'

const getHistoryKey = (userId) => `repTrackWorkoutHistory:${userId}`

function addLocalDateMetadata(workout) {
  const performedAtValue = workout.performedAt ?? workout.date
  const numericTimestamp = Number(performedAtValue)
  const performedAt = Number.isFinite(numericTimestamp)
    ? numericTimestamp
    : Date.parse(performedAtValue)
  const workoutDate = new Date(performedAt)
  if (!Number.isFinite(workoutDate.getTime())) return workout
  return {
    ...workout,
    performedDate: getLocalDateValue(workoutDate),
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    workoutTimezoneOffsetMinutes: workoutDate.getTimezoneOffset(),
  }
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (response.status === 204) return null

  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(result.error || 'Unable to load workout records. Please try again.')
  }
  return result
}

export async function listWorkouts(userId) {
  if (userId != null) {
    const historyKey = getHistoryKey(userId)
    try {
      const legacyWorkouts = JSON.parse(localStorage.getItem(historyKey) || '[]')
      if (Array.isArray(legacyWorkouts) && legacyWorkouts.length > 0) {
        await request('/api/workouts/import', {
          method: 'POST',
          body: JSON.stringify({ workouts: legacyWorkouts.map(addLocalDateMetadata) }),
        })
      }
      localStorage.removeItem(historyKey)
    } catch (error) {
      if (error instanceof SyntaxError) localStorage.removeItem(historyKey)
      else throw error
    }
  }
  const result = await request('/api/workouts')
  return result.workouts
}

export async function getWorkout(workoutId) {
  const result = await request(`/api/workouts/${workoutId}`)
  return result.workout
}

export async function createWorkout(workout) {
  const result = await request('/api/workouts', {
    method: 'POST',
    body: JSON.stringify(workout),
  })
  return result.workout
}

export async function updateWorkout(workoutId, workout) {
  const result = await request(`/api/workouts/${workoutId}`, {
    method: 'PUT',
    body: JSON.stringify(workout),
  })
  return result.workout
}

export function deleteWorkout(workoutId) {
  return request(`/api/workouts/${workoutId}`, { method: 'DELETE' })
}

export function deleteAllWorkouts() {
  return request('/api/workouts', { method: 'DELETE' })
}