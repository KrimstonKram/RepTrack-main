async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to complete the exercise note request.')
  return result
}

export async function listExerciseNotes(exerciseKey) {
  const result = await request(`/api/exercise-notes?exerciseKey=${encodeURIComponent(exerciseKey)}`)
  return result.notes
}

export async function createExerciseNote(exerciseKey, note) {
  const result = await request('/api/exercise-notes', {
    method: 'POST',
    body: JSON.stringify({ exerciseKey, note }),
  })
  return result.note
}

export async function updateExerciseNote(noteId, note) {
  const result = await request(`/api/exercise-notes/${noteId}`, {
    method: 'PUT',
    body: JSON.stringify({ note }),
  })
  return result.note
}

export function deleteExerciseNote(noteId) {
  return request(`/api/exercise-notes/${noteId}`, { method: 'DELETE' })
}
