
import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Dumbbell,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Timer,
  Trophy,
  UserRound,
  X,
} from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import { useTheme } from '../useTheme'
import { useAuth } from '../useAuth'
import { useNotifications } from '../useNotifications'
import {
  announcementReadStateChangedEvent,
  listAnnouncements,
  markAllAnnouncementsRead,
  markAnnouncementRead,
  notifyAnnouncementReadStateChanged,
} from '../services/announcementStorage'

function notificationTime(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

function NotificationMark({ type }) {
  const icons = {
    workout: Dumbbell,
    routine: ClipboardList,
    exercise: Dumbbell,
    'exercise-note': NotebookPen,
    'rest-timer': Timer,
    'personal-record': Trophy,
    profile: UserRound,
    appearance: Sun,
    announcement: Megaphone,
  }
  const Icon = icons[type] || Bell
  return <Icon size={17} aria-hidden="true" />
}

function notificationDestination(notification) {
  if (notification.source === 'announcement') return '/app/announcements'
  if (notification.href?.startsWith('/app/')) return notification.href
  if (notification.type === 'routine') return '/app/routines'
  if (notification.type === 'workout') return '/app/history'
  if (notification.type === 'exercise' || notification.type === 'exercise-note') return '/app/exercises'
  if (notification.type === 'rest-timer') return '/app/workout-log'
  if (notification.type === 'personal-record') return '/app/progress'
  if (notification.type === 'profile') return '/app/profile'
  return '/app'
}

function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [notificationsOpenPath, setNotificationsOpenPath] = useState(null)
  const [profileMenuOpenPath, setProfileMenuOpenPath] = useState(null)
  const [announcementNotifications, setAnnouncementNotifications] = useState([])
  const [announcementUnreadCount, setAnnouncementUnreadCount] = useState(0)
  const [announcementError, setAnnouncementError] = useState('')
  const [isMarkingAllAnnouncements, setIsMarkingAllAnnouncements] = useState(false)
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { notifications, error: notificationError, addNotification, markAsRead, markAllAsRead } = useNotifications()
  const location = useLocation()
  const navigate = useNavigate()
  const topbarActionsRef = useRef(null)
  const isNotificationsOpen = notificationsOpenPath === location.pathname
  const isProfileMenuOpen = profileMenuOpenPath === location.pathname
  const authMessage = location.state?.authMessage
  const notificationItems = [
    ...notifications.map((notification) => ({ ...notification, source: 'local' })),
    ...announcementNotifications.map((announcement) => ({
      id: `announcement-${announcement.id}`,
      announcementId: announcement.id,
      source: 'announcement',
      type: 'announcement',
      title: announcement.title,
      message: announcement.message.length > 180
        ? `${announcement.message.slice(0, 177)}…`
        : announcement.message,
      href: '/app/announcements',
      createdAt: Number(announcement.publishedAt),
      isRead: announcement.isRead,
      readAt: announcement.readAt,
    })),
  ].sort((first, second) => Number(second.createdAt) - Number(first.createdAt)).slice(0, 50)
  const unreadCount = notifications.filter((notification) => notification.readAt === null).length
    + announcementUnreadCount
  const initials = user?.fullName
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'U'
  const pageTitle = {
    '/app': 'Dashboard',
    '/app/exercises': 'Exercise Library',
    '/app/routines': 'Training Routines',
    '/app/workout-log': 'Workout Logger',
    '/app/history': 'Workout History',
    '/app/progress': 'Your Progress',
    '/app/profile': 'Your Profile',
    '/app/announcements': 'Announcements',
    '/app/reports': 'Feedback & Reports',
  }[location.pathname] || 'RepTrack'

  const closeSidebar = () => {
    setIsSidebarOpen(false)
  }

  const handleThemeToggle = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    toggleTheme()
    addNotification({
      type: 'appearance',
      title: 'Appearance changed',
      message: `Your appearance is now set to ${nextTheme} mode.`,
      href: location.pathname,
    })
  }

  useEffect(() => {
    let active = true
    const refreshAnnouncements = () => {
      listAnnouncements({ limit: 25, offset: 0 })
        .then((result) => {
          if (!active) return
          setAnnouncementNotifications(result.announcements)
          setAnnouncementUnreadCount(result.unreadCount)
          setAnnouncementError('')
        })
        .catch((requestError) => {
          if (active) setAnnouncementError(requestError.message)
        })
    }
    refreshAnnouncements()
    const interval = window.setInterval(refreshAnnouncements, 30000)
    window.addEventListener(announcementReadStateChangedEvent, refreshAnnouncements)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener(announcementReadStateChangedEvent, refreshAnnouncements)
    }
  }, [user?.id])

  const markAnnouncementAsRead = async (announcementId) => {
    const announcement = announcementNotifications.find((item) => item.id === announcementId)
    if (!announcement || announcement.isRead) return true
    setAnnouncementError('')
    try {
      const result = await markAnnouncementRead(announcementId)
      setAnnouncementNotifications((current) => current.map((item) => item.id === announcementId
        ? { ...item, isRead: true, readAt: result.readAt }
        : item))
      setAnnouncementUnreadCount((current) => Math.max(0, current - 1))
      notifyAnnouncementReadStateChanged()
      return true
    } catch (requestError) {
      setAnnouncementError(requestError.message)
      return false
    }
  }

  const markNotificationRead = (notification) => {
    if (notification.source === 'announcement') {
      markAnnouncementAsRead(notification.announcementId)
      return
    }
    markAsRead(notification.id)
  }

  const handleMarkAllNotificationsRead = async () => {
    markAllAsRead()
    if (!announcementUnreadCount || isMarkingAllAnnouncements) return
    setIsMarkingAllAnnouncements(true)
    setAnnouncementError('')
    try {
      const result = await markAllAnnouncementsRead()
      setAnnouncementNotifications((current) => current.map((item) => (
        Number(item.publishedAt) <= result.readAt
          ? { ...item, isRead: true, readAt: item.readAt || result.readAt }
          : item
      )))
      setAnnouncementUnreadCount(result.unreadCount)
      notifyAnnouncementReadStateChanged()
    } catch (requestError) {
      setAnnouncementError(requestError.message)
    } finally {
      setIsMarkingAllAnnouncements(false)
    }
  }

  const handleNotificationOpen = async (event, notification) => {
    if (notification.source !== 'announcement') {
      markAsRead(notification.id)
      setNotificationsOpenPath(null)
      return
    }
    event.preventDefault()
    if (!(await markAnnouncementAsRead(notification.announcementId))) return
    setNotificationsOpenPath(null)
    navigate('/app/announcements')
  }

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!topbarActionsRef.current?.contains(event.target)) {
        setNotificationsOpenPath(null)
        setProfileMenuOpenPath(null)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setNotificationsOpenPath(null)
        setProfileMenuOpenPath(null)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const handleLogout = async () => {
    setProfileMenuOpenPath(null)
    navigate('/', { replace: true })
    await logout()
  }

  return (
    <div className={`app-layout ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        isOpen={isSidebarOpen}
        isCollapsed={isSidebarCollapsed}
        onNavigate={closeSidebar}
        onLogout={handleLogout}
        user={user}
      />

      {isSidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={closeSidebar}
        />
      )}

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="sidebar-collapse-toggle"
              aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!isSidebarCollapsed}
              aria-controls="member-sidebar"
              title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
            >
              {isSidebarCollapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
            <button
              type="button"
              className="mobile-menu"
              aria-label={isSidebarOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isSidebarOpen}
              aria-controls="member-sidebar"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            >
              {isSidebarOpen ? <X size={22} /> : <Menu size={22} />}
            </button>

            <div>
              <span className="topbar-label">YOUR TRAINING SPACE</span>
              <h2>{pageTitle}</h2>
            </div>
          </div>

          <div className="topbar-actions" ref={topbarActionsRef}>
            <button
              type="button"
              className="appearance-toggle"
              onClick={handleThemeToggle}
              aria-pressed={theme === 'light'}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
            </button>
            <div className="topbar-popover-wrap">
              <button
                type="button"
                className="topbar-icon-button notification-trigger"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={isNotificationsOpen}
                aria-controls="notification-panel"
                title="Notifications"
                onClick={() => {
                  setNotificationsOpenPath(isNotificationsOpen ? null : location.pathname)
                  setProfileMenuOpenPath(null)
                }}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="notification-count" aria-label={`${unreadCount} unread`}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {isNotificationsOpen && (
                <section
                  className="notification-panel"
                  id="notification-panel"
                  aria-label="Notifications"
                >
                  <div className="notification-panel-header">
                    <div>
                      <h3>Notifications</h3>
                      <p>{unreadCount ? `${unreadCount} unread` : 'You’re all caught up'}</p>
                    </div>
                    <button
                      type="button"
                      className="notification-mark-all"
                      onClick={handleMarkAllNotificationsRead}
                      disabled={unreadCount === 0 || isMarkingAllAnnouncements}
                    >
                      <CheckCheck size={15} />
                      Mark all as read
                    </button>
                  </div>

                  {notificationError && <p className="notification-error" role="alert">{notificationError}</p>}
                  {announcementError && <p className="notification-error" role="alert">{announcementError}</p>}

                  {notificationItems.length === 0 && !notificationError && !announcementError ? (
                    <div className="notification-empty">
                      <Bell size={22} />
                      <strong>No notifications yet</strong>
                      <span>Updates from your workouts, routines, exercises, profile, and RepTrack announcements will appear here.</span>
                    </div>
                  ) : notificationItems.length > 0 && (
                    <div className="notification-list">
                      {notificationItems.map((notification) => {
                        const isUnread = notification.source === 'announcement'
                          ? !notification.isRead
                          : notification.readAt === null
                        return (
                          <article
                            className={`notification-item ${isUnread ? 'is-unread' : 'is-read'}`}
                            key={`${notification.source}-${notification.id}`}
                          >
                            <Link
                              className="notification-item-link"
                              to={notificationDestination(notification)}
                              onClick={(event) => handleNotificationOpen(event, notification)}
                            >
                              <span className="notification-mark">
                                <NotificationMark type={notification.type} />
                              </span>
                              <span className="notification-content">
                                <span className="notification-item-heading">
                                  <strong>{notification.title}</strong>
                                  {isUnread && <span className="notification-unread-dot" aria-label="Unread" />}
                                </span>
                                <span className="notification-description">{notification.message}</span>
                                <time dateTime={new Date(notification.createdAt).toISOString()}>
                                  {notificationTime(notification.createdAt)}
                                </time>
                              </span>
                            </Link>
                            {isUnread ? (
                              <button
                                type="button"
                                className="notification-mark-read"
                                aria-label={`Mark ${notification.title} as read`}
                                title="Mark as read"
                                onClick={() => markNotificationRead(notification)}
                              >
                                <Check size={15} />
                              </button>
                            ) : (
                              <span className="notification-read-label">Read</span>
                            )}
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>

            <div className="topbar-popover-wrap">
              <button
                type="button"
                className="account-menu-trigger"
                aria-label="Open account menu"
                aria-expanded={isProfileMenuOpen}
                aria-controls="profile-menu"
                title={user?.fullName || 'Account'}
                onClick={() => {
                  setProfileMenuOpenPath(isProfileMenuOpen ? null : location.pathname)
                  setNotificationsOpenPath(null)
                }}
              >
                <span className="account-avatar">{initials}</span>
                <ChevronDown size={15} />
              </button>

              {isProfileMenuOpen && (
                <div className="profile-menu" id="profile-menu" role="group" aria-label="Account">
                  <div className="profile-menu-user">
                    <span className="account-avatar">{initials}</span>
                    <div>
                      <strong>{user?.fullName}</strong>
                      <span>{user?.email}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpenPath(null)
                      navigate('/app/profile')
                    }}
                  >
                    <UserRound size={17} />
                    Profile settings
                  </button>
                  <button type="button" onClick={handleLogout}>
                    <LogOut size={17} />
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <section className="page-content">
          {authMessage && <div className="auth-notice" role="status">{authMessage}</div>}
          <Outlet />
        </section>
      </main>
    </div>
  )
}

export default MainLayout
