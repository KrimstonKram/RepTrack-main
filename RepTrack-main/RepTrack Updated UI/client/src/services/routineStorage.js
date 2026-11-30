async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to complete routine request.')
  return result
}

export async function listRoutines() {
  const result = await request('/api/routines')
  return result.routines
}

export async function createRoutine(routine) {
  const result = await request('/api/routines', {
    method: 'POST',
    body: JSON.stringify(routine),
  })
  return result.routine
}

export async function updateRoutine(routineId, routine) {
  const result = await request(`/api/routines/${routineId}`, {
    method: 'PUT',
    body: JSON.stringify(routine),
  })
  return result.routine
}

export function deleteRoutine(routineId) {
  return request(`/api/routines/${routineId}`, { method: 'DELETE' })
}
