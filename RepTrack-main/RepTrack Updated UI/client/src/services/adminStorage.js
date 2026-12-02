async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (response.status === 204) return null

  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to load administrative data.')
  return result
}

export function getAdminDashboard(range = '30d') {
  const params = new URLSearchParams({ range })
  return request(`/api/admin/dashboard?${params}`).then((result) => {
    const hasTrend = (trend) => Array.isArray(trend)
      && trend.every((point) => typeof point.bucket === 'string' && Number.isFinite(Number(point.count)))
    const hasStats = result?.stats
      && ['totalUsers', 'activeUsers', 'activeAccounts', 'suspendedUsers', 'newRegistrations',
        'totalWorkoutSessions', 'completedWorkoutSessions', 'activeExercises', 'archivedExercises',
        'totalRoutines'].every((key) => Number.isFinite(Number(result.stats[key])))

    if (!hasStats || !result.range || !result.trends
      || !hasTrend(result.trends.registrations) || !hasTrend(result.trends.workouts)
      || !Array.isArray(result.topExercises)
      || !Array.isArray(result.recentUserRegistrations) || !Array.isArray(result.recentActivity)) {
      throw new Error('The dashboard API is outdated. Restart the server and refresh this page.')
    }

    return result
  })
}

export function listAdminUsers({ q = '', role = 'all', status = 'all', limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ q, role, status, limit: String(limit), offset: String(offset) })
  return request(`/api/admin/users?${params}`)
}

export function listAdminExercises({
  q = '',
  muscleGroup = '',
  equipment = '',
  difficulty = 'all',
  status = 'all',
  limit = 50,
  offset = 0,
} = {}) {
  const params = new URLSearchParams({
    q,
    muscleGroup,
    equipment,
    difficulty,
    status,
    limit: String(limit),
    offset: String(offset),
  })
  return request(`/api/admin/exercises?${params}`)
}

export function getAdminExerciseFilters() {
  return request('/api/admin/exercises/filters')
}

export function createAdminExercise(exercise) {
  return request('/api/admin/exercises', {
    method: 'POST',
    body: JSON.stringify(exercise),
  })
}

export function updateAdminExercise(exerciseId, exercise) {
  return request(`/api/admin/exercises/${encodeURIComponent(exerciseId)}`, {
    method: 'PUT',
    body: JSON.stringify(exercise),
  })
}

export function updateAdminExerciseStatus(exerciseId, status) {
  return request(`/api/admin/exercises/${encodeURIComponent(exerciseId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export function getAdminUser(userId) {
  return request(`/api/admin/users/${encodeURIComponent(userId)}`)
}

export function updateAdminUserStatus(userId, accountStatus) {
  return request(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ accountStatus }),
  })
}

export function updateAdminUserRole(userId, role) {
  return request(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export function listAdminActivity({ limit = 100, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return request(`/api/admin/activity?${params}`)
}

export function listAdminAnnouncements({ status = 'all', limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ status, limit: String(limit), offset: String(offset) })
  return request(`/api/admin/announcements?${params}`)
}

export function createAdminAnnouncement(announcement) {
  return request('/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(announcement),
  })
}

export function updateAdminAnnouncement(announcementId, announcement) {
  return request(`/api/admin/announcements/${encodeURIComponent(announcementId)}`, {
    method: 'PUT',
    body: JSON.stringify(announcement),
  })
}

export function deleteAdminAnnouncement(announcementId) {
  return request(`/api/admin/announcements/${encodeURIComponent(announcementId)}`, {
    method: 'DELETE',
  })
}
