import { exercises as builtInExercises } from '../data/exerciseData'

const storageKey = (userId) => `repTrackCustomExercises:${userId}`

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to complete exercise request.')
  return result
}

export async function listCustomExercises() {
  const result = await request('/api/exercises/custom')
  return result.exercises
}

export async function listGlobalExercises() {
  const result = await request('/api/exercises/global')
  return result.exercises
}

export async function listAvailableExercises() {
  const [globalExercises, customExercises] = await Promise.all([
    listGlobalExercises(),
    listCustomExercises(),
  ])
  const globalNames = new Set(globalExercises.map((exercise) => exercise.name.toLowerCase()))
  const builtInExercisesWithoutDuplicates = builtInExercises.filter(
    (exercise) => !globalNames.has(exercise.name.toLowerCase()),
  )
  return [...globalExercises, ...builtInExercisesWithoutDuplicates, ...customExercises]
}

export async function saveCustomExerciseApi(exercise) {
  const result = await request('/api/exercises/custom', {
    method: 'POST',
    body: JSON.stringify(exercise),
  })
  return result.exercise
}

export function deleteCustomExerciseApi(exerciseId) {
  return request(`/api/exercises/custom/${exerciseId}`, { method: 'DELETE' })
}

export function getExercises(userId) {
  if (userId == null) return builtInExercises
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]')
    return [...builtInExercises, ...(Array.isArray(saved) ? saved : [])]
  } catch {
    return builtInExercises
  }
}

export function saveCustomExercise(userId, exercise) {
  if (userId == null) throw new Error('Log in to add a custom exercise.')
  const saved = getExercises(userId)
  if (saved.some((item) => item.name.toLowerCase() === exercise.name.toLowerCase())) {
    throw new Error('An exercise with this name already exists.')
  }
  const customExercises = saved.filter((item) => item.isCustom)
  const newExercise = {
    ...exercise,
    id: `custom-${Date.now()}`,
    image: '',
    isCustom: true,
  }
  localStorage.setItem(storageKey(userId), JSON.stringify([...customExercises, newExercise]))
  return newExercise
}

export function deleteCustomExercise(userId, exerciseId) {
  if (userId == null) return
  const customExercises = getExercises(userId).filter(
    (exercise) => exercise.isCustom && exercise.id !== exerciseId,
  )
  localStorage.setItem(storageKey(userId), JSON.stringify(customExercises))
}