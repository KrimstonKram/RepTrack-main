const notificationLimit = 50
const emptySnapshot = Object.freeze({ notifications: [], error: '' })
const snapshots = new Map()
const subscribers = new Map()
const notificationTypes = new Set([
  'workout',
  'routine',
  'exercise',
  'exercise-note',
  'rest-timer',
  'personal-record',
  'profile',
  'appearance',
])
const notificationDestinations = {
  workout: '/app/history',
  routine: '/app/routines',
  exercise: '/app/exercises',
  'exercise-note': '/app/exercises',
  'rest-timer': '/app/workout-log',
  'personal-record': '/app/progress',
  profile: '/app/profile',
  appearance: '/app',
}

function getStorageKey(userId) {
  return `repTrackNotifications:${userId}`
}

function getUserKey(userId) {
  return String(userId)
}

function validateNotifications(value) {
  if (!Array.isArray(value) || value.some((notification) => (
    !notification
    || typeof notification.id !== 'string'
    || !notificationTypes.has(notification.type)
    || typeof notification.title !== 'string'
    || typeof notification.message !== 'string'
    || (notification.href !== undefined && (
      typeof notification.href !== 'string'
      || (notification.href !== '/app' && !notification.href.startsWith('/app/'))
    ))
    || !Number.isFinite(notification.createdAt)
    || Number.isNaN(new Date(notification.createdAt).getTime())
    || !(notification.readAt === null || (
      Number.isFinite(notification.readAt)
      && !Number.isNaN(new Date(notification.readAt).getTime())
    ))
  ))) {
    throw new Error('Saved notifications are invalid. They could not be loaded.')
  }
  return value
}

export function listNotifications(userId) {
  if (userId == null) return []
  const saved = localStorage.getItem(getStorageKey(userId))
  if (!saved) return []

  try {
    return validateNotifications(JSON.parse(saved))
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        'Saved notifications could not be read. Clear this browser’s RepTrack notification data to continue.',
        { cause: error },
      )
    }
    throw error
  }
}

function notifySubscribers(userId, snapshot) {
  const key = getUserKey(userId)
  snapshots.set(key, snapshot)
  subscribers.get(key)?.forEach((listener) => listener())
}

function readSnapshot(userId) {
  try {
    return { notifications: listNotifications(userId), error: '' }
  } catch (error) {
    return { notifications: [], error: error.message }
  }
}

export function getNotificationSnapshot(userId) {
  if (userId == null) return emptySnapshot
  const key = getUserKey(userId)
  if (!snapshots.has(key)) snapshots.set(key, readSnapshot(userId))
  return snapshots.get(key)
}

export function subscribeToNotificationChanges(userId, listener) {
  if (userId == null) return () => {}

  const key = getUserKey(userId)
  const userSubscribers = subscribers.get(key) || new Set()
  userSubscribers.add(listener)
  subscribers.set(key, userSubscribers)

  const handleStorageChange = (event) => {
    if (event.key === getStorageKey(userId)) {
      notifySubscribers(userId, readSnapshot(userId))
    }
  }
  window.addEventListener('storage', handleStorageChange)
  return () => {
    window.removeEventListener('storage', handleStorageChange)
    userSubscribers.delete(listener)
    if (userSubscribers.size === 0) subscribers.delete(key)
  }
}

function saveNotifications(userId, notifications) {
  localStorage.setItem(getStorageKey(userId), JSON.stringify(notifications))
  notifySubscribers(userId, { notifications, error: '' })
}

export function setNotificationStorageError(userId, error) {
  if (userId == null) return
  const snapshot = getNotificationSnapshot(userId)
  notifySubscribers(userId, {
    notifications: snapshot.notifications,
    error: `Notification update failed: ${error.message}`,
  })
}

export function addNotification(userId, notification) {
  const id = globalThis.crypto?.randomUUID?.()
    || `notification-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  const next = [{
    id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    href: notification.href || notificationDestinations[notification.type],
    createdAt: Date.now(),
    readAt: null,
  }, ...listNotifications(userId)].slice(0, notificationLimit)

  saveNotifications(userId, next)
}

export function markNotificationRead(userId, notificationId) {
  const notifications = listNotifications(userId)
  const updated = notifications.map((notification) => (
    notification.id === notificationId && notification.readAt === null
      ? { ...notification, readAt: Date.now() }
      : notification
  ))
  saveNotifications(userId, updated)
}

export function markAllNotificationsRead(userId) {
  const now = Date.now()
  const updated = listNotifications(userId).map((notification) => (
    notification.readAt === null ? { ...notification, readAt: now } : notification
  ))
  saveNotifications(userId, updated)
}

