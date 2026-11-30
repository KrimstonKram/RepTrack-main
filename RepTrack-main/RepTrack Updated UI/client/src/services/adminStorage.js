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

export function getAdminDashboard() {
  return request('/api/admin/dashboard')
}

export function listAdminUsers({ q = '', role = 'all', status = 'all', limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ q, role, status, limit: String(limit), offset: String(offset) })
  return request(`/api/admin/users?${params}`)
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
