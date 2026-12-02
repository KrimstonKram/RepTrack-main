import { useEffect, useState } from 'react'
import { Activity, Bell, ClipboardList, Dumbbell, LayoutDashboard, LogOut, Menu, MessageSquare, Moon, ShieldCheck, Sun, Users, X } from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { getAdminNotifications } from '../services/reportStorage'
import { useTheme } from '../useTheme'
import { useAuth } from '../useAuth'
import '../styles/admin.css'

const adminNavigation = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Exercise Management', to: '/admin/exercises', icon: Dumbbell },
  { label: 'User Management', to: '/admin/users', icon: Users },
  { label: 'Activity Logs', to: '/admin/activity', icon: ClipboardList },
  { label: 'Announcements', to: '/admin/announcements', icon: Bell },
  { label: 'Reports', to: '/admin/reports', icon: MessageSquare },
]

function AdminLayout() {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [isNavigationOpen, setIsNavigationOpen] = useState(false)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [pendingReportCount, setPendingReportCount] = useState(0)
  const [notificationError, setNotificationError] = useState('')

  useEffect(() => {
    let active = true
    const refreshNotifications = async () => {
      try {
        const result = await getAdminNotifications()
        if (!active) return
        setNotifications(result.notifications)
        setPendingReportCount(result.pendingReportCount)
        setNotificationError('')
      } catch (requestError) {
        if (active) setNotificationError(requestError.message)
      }
    }

    refreshNotifications()
    const intervalId = window.setInterval(refreshNotifications, 30000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [user?.id])

  const handleLogout = async () => {
    await logout()
    navigate('/admin/login', { replace: true })
  }

  return (
    <div className="admin-layout">
      {isNavigationOpen && (
        <button
          className="admin-sidebar-overlay"
          aria-label="Close administrator navigation"
          onClick={() => setIsNavigationOpen(false)}
        />
      )}
      <aside className={`admin-sidebar ${isNavigationOpen ? 'is-open' : ''}`}>
        <div className="admin-brand">
          <span className="admin-brand-mark"><Activity size={21} /></span>
          <span>RepTrack</span>
        </div>
        <p className="admin-sidebar-label">ADMINISTRATION</p>
        <nav className="admin-nav" aria-label="Administrator navigation">
          {adminNavigation.map(({ label, to, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setIsNavigationOpen(false)}
              className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="admin-sidebar-footer">
          <div className="admin-user-badge"><ShieldCheck size={17} /></div>
          <div className="admin-user-meta">
            <strong>{user?.fullName}</strong>
            <span>{user?.email}</span>
          </div>
          <button type="button" className="admin-logout" onClick={handleLogout} aria-label="Log out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-menu-toggle"
            aria-label={isNavigationOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setIsNavigationOpen((open) => !open)}
          >
            {isNavigationOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div>
            <span className="admin-eyebrow">SYSTEM CONTROL</span>
            <h1>Administration</h1>
          </div>
          <div className="admin-topbar-actions">
            <div className="admin-notification-wrap">
              <button
                type="button"
                className="admin-notification-button"
                aria-label={`Pending report notifications: ${pendingReportCount}`}
                aria-expanded={isNotificationsOpen}
                aria-controls="admin-notifications-panel"
                onClick={() => setIsNotificationsOpen((open) => !open)}
              >
                <Bell size={18} />
                {pendingReportCount > 0 && (
                  <span className="admin-notification-badge">
                    {pendingReportCount > 99 ? '99+' : pendingReportCount}
                  </span>
                )}
              </button>
              {isNotificationsOpen && (
                <section className="admin-notification-panel" id="admin-notifications-panel" aria-label="Pending report notifications">
                  <div className="admin-notification-heading">
                    <strong>Pending reports</strong>
                    <span>{pendingReportCount}</span>
                  </div>
                  {notificationError && <p className="admin-notification-error" role="alert">{notificationError}</p>}
                  {!notificationError && notifications.length === 0 && (
                    <p className="admin-notification-empty">No pending reports.</p>
                  )}
                  {notifications.length > 0 && (
                    <div className="admin-notification-list">
                      {notifications.map((notification) => (
                        <Link
                          key={notification.id}
                          to={`/admin/reports?report=${notification.id}`}
                          className="admin-notification-item"
                          onClick={() => setIsNotificationsOpen(false)}
                        >
                          <strong>Report #{notification.reportNumber} · {notification.subject}</strong>
                          <span>{notification.userName} · {new Date(Number(notification.createdAt)).toLocaleString()}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  <Link
                    to="/admin/reports"
                    className="admin-notification-all"
                    onClick={() => setIsNotificationsOpen(false)}
                  >
                    View all reports
                  </Link>
                </section>
              )}
            </div>
            <button
              type="button"
              className="appearance-toggle"
              onClick={toggleTheme}
              aria-pressed={theme === 'light'}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
            </button>
            <div className="admin-topbar-status"><span /> Admin access</div>
          </div>
        </header>
        <section className="admin-content"><Outlet /></section>
      </main>
    </div>
  )
}

export default AdminLayout
