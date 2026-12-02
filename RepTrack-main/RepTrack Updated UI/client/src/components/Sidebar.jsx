
import {
  Activity,
  BarChart3,
  ClipboardList,
  Dumbbell,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessageSquare,
  NotebookPen,
  UserRound,
} from 'lucide-react'

import { NavLink } from 'react-router-dom'

const menuItems = [
  { name: 'Dashboard', path: '/app', icon: LayoutDashboard },
  { name: 'Exercises', path: '/app/exercises', icon: Dumbbell },
  { name: 'Routines', path: '/app/routines', icon: ClipboardList },
  { name: 'Workout Logger', path: '/app/workout-log', icon: NotebookPen },
  { name: 'History', path: '/app/history', icon: History },
  { name: 'Progress', path: '/app/progress', icon: BarChart3 },
  { name: 'Announcements', path: '/app/announcements', icon: Megaphone },
  { name: 'Feedback & Reports', path: '/app/reports', icon: MessageSquare },
]

function Sidebar({ isOpen, isCollapsed, onNavigate, onLogout, user }) {
  return (
    <aside
      className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}
      id="member-sidebar"
      aria-label="Main navigation"
    >
      <div className="sidebar-brand">
        <div className="brand-icon">
          <Activity size={22} />
        </div>
        <span className="sidebar-brand-name">RepTrack</span>
      </div>

      <div className="sidebar-section">
        <p className="sidebar-label">MENU</p>

        <nav className="sidebar-nav">
          {menuItems.map((item) => {
            const Icon = item.icon

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/app'}
                onClick={onNavigate}
                title={isCollapsed ? item.name : undefined}
                className={({ isActive }) =>
                  `nav-link ${isActive ? 'active' : ''}`
                }
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="sidebar-bottom">
        <NavLink
          to="/app/profile"
          onClick={onNavigate}
          title={isCollapsed ? 'Profile' : undefined}
          className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        >
          <UserRound size={19} />
          <span>Profile</span>
        </NavLink>

        <button
          type="button"
          className="nav-link sidebar-logout"
          title={isCollapsed ? 'Log out' : undefined}
          onClick={() => {
            onNavigate()
            onLogout()
          }}
        >
          <LogOut size={19} />
          <span>Log out</span>
        </button>

        <div className="sidebar-user">
          <div className="user-avatar">
            <UserRound size={20} />
          </div>

          <div className="user-info">
            <span className="user-name">{user?.fullName}</span>
            <span className="user-role">{user?.email}</span>
          </div>

        </div>
      </div>
    </aside>
  )
}

export default Sidebar
