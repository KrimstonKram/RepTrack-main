async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to load reports.')
  return result
}

export function listMyReports({ limit = 25, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return request(`/api/reports?${params}`)
}

export function createReport(report) {
  return request('/api/reports', {
    method: 'POST',
    body: JSON.stringify(report),
  })
}

export function listAdminReports({
  q = '',
  category = 'all',
  status = 'all',
  startAt,
  endAt,
  sort = 'newest',
  limit = 25,
  offset = 0,
} = {}) {
  const params = new URLSearchParams({
    q,
    category,
    status,
    sort,
    limit: String(limit),
    offset: String(offset),
  })
  if (startAt !== undefined && startAt !== null) params.set('startAt', String(startAt))
  if (endAt !== undefined && endAt !== null) params.set('endAt', String(endAt))
  return request(`/api/admin/reports?${params}`)
}

export function getAdminNotifications() {
  return request('/api/admin/notifications')
}

export function getAdminReport(reportId) {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}`)
}

export function updateAdminReport(reportId, updates) {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

export function deleteAdminReport(reportId) {
  return request(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'DELETE',
  })
}
