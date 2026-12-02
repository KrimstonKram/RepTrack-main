async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Unable to load announcements.')
  return result
}

export function listAnnouncements({ limit = 25, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return request(`/api/announcements?${params}`)
}

export function markAnnouncementRead(announcementId) {
  return request(`/api/announcements/${encodeURIComponent(announcementId)}/read`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function markAllAnnouncementsRead() {
  return request('/api/announcements/read-all', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export const announcementReadStateChangedEvent = 'reptrack:announcement-read-state-changed'

export function notifyAnnouncementReadStateChanged() {
  window.dispatchEvent(new Event(announcementReadStateChangedEvent))
}
