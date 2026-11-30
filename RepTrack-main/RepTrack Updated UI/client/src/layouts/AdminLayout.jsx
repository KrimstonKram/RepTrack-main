import { useState } from 'react'
import { Activity, Bell, ClipboardList, LayoutDashboard, LogOut, Menu, Moon, ShieldCheck, Sun, Users, X } from 'lucide-react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useTheme } from '../useTheme'
import { useAuth } from '../useAuth'
import '../styles/admin.css'

const adminNavigation = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'User Management', to: '/admin/users', icon: Users },
  { label: 'Activity Logs', to: '/admin/activity', icon: ClipboardList },
]

function AdminLayout() {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [isNavigationOpen, setIsNavigationOpen] = useState(false)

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
          <span className="admin-nav-link is-disabled" aria-disabled="true">
            <Bell size={18} />
            <span>Notifications</span>
            <small>Later</small>
          </span>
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
