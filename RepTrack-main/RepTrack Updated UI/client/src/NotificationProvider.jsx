import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { NotificationContext } from './notification-context'
import {
  addNotification as storeNotification,
  getNotificationSnapshot,
  markAllNotificationsRead,
  markNotificationRead,
  setNotificationStorageError,
  subscribeToNotificationChanges,
} from './services/notificationStorage'
import { useAuth } from './useAuth'

function NotificationProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const subscribe = useCallback(
    (listener) => subscribeToNotificationChanges(userId, listener),
    [userId],
  )
  const getSnapshot = useCallback(
    () => getNotificationSnapshot(userId),
    [userId],
  )
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const performWrite = useCallback((write) => {
    if (userId == null) return
    try {
      write(userId)
    } catch (writeError) {
      setNotificationStorageError(userId, writeError)
    }
  }, [userId])

  const actions = useMemo(() => ({
    addNotification: (notification) => performWrite((userId) => storeNotification(userId, notification)),
    markAsRead: (notificationId) => performWrite((userId) => markNotificationRead(userId, notificationId)),
    markAllAsRead: () => performWrite(markAllNotificationsRead),
  }), [performWrite])

  const value = useMemo(() => ({
    notifications: snapshot.notifications,
    error: snapshot.error,
    ...actions,
  }), [actions, snapshot])

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

export { NotificationProvider }
