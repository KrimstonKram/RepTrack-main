import { useEffect, useState } from 'react'
import { Activity, ArrowUpRight, Clock3, RefreshCw, Users, Dumbbell, ClipboardList } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getAdminDashboard } from '../services/adminStorage'
import '../styles/admin.css'

const activityLabels = {
  user_registered: 'New user registered',
  admin_login: 'Administrator signed in',
  account_status_changed: 'Account status changed',
  user_role_changed: 'User role updated',
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function AdminDashboard() {
  const [dashboard, setDashboard] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    getAdminDashboard()
      .then((result) => {
        if (active) setDashboard(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [refreshKey])

  if (isLoading) return <p className="admin-status" role="status">Loading system overview...</p>
  if (error) return <p className="admin-error" role="alert">{error}</p>
  if (!dashboard) return null

  const stats = [
    { label: 'Registered users', value: dashboard.stats.totalUsers, icon: Users, note: 'All accounts' },
    { label: 'Active users', value: dashboard.stats.activeUsers30d, icon: Activity, note: 'With workouts in 30 days' },
    { label: 'Workout sessions', value: dashboard.stats.totalWorkoutSessions, icon: Dumbbell, note: 'Recorded across accounts' },
    { label: 'Workout routines', value: dashboard.stats.totalRoutines, icon: ClipboardList, note: 'Saved across accounts' },
  ]

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">OVERVIEW</p>
          <h2>System dashboard</h2>
          <p>Current activity and account totals from RepTrack records.</p>
        </div>
        <button type="button" className="admin-icon-button" onClick={() => { setError(''); setIsLoading(true); setRefreshKey((key) => key + 1) }} aria-label="Refresh system overview">
          <RefreshCw size={17} />
        </button>
      </div>

      <section className="admin-stats-grid" aria-label="System statistics">
        {stats.map(({ label, value, icon: Icon, note }) => (
          <article className="admin-stat" key={label}>
            <span className="admin-stat-icon"><Icon size={19} /></span>
            <span className="admin-stat-label">{label}</span>
            <strong>{Number(value).toLocaleString()}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>

      <div className="admin-dashboard-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <p className="admin-eyebrow">LATEST ACCOUNTS</p>
              <h3>Recent registrations</h3>
            </div>
            <Link to="/admin/users" className="admin-text-link">All users <ArrowUpRight size={15} /></Link>
          </div>
          {dashboard.recentUserRegistrations.length ? (
            <div className="admin-list">
              {dashboard.recentUserRegistrations.map((account) => (
                <Link to={`/admin/users/${account.id}`} className="admin-list-row" key={account.id}>
                  <span className="admin-avatar">{account.fullName?.trim().charAt(0).toUpperCase() || '?'}</span>
                  <span className="admin-list-primary">
                    <strong>{account.fullName}</strong>
                    <small>{account.email}</small>
                  </span>
                  <span className={`admin-status-pill ${account.accountStatus}`}>{account.accountStatus}</span>
                  <time>{formatTimestamp(account.createdAt)}</time>
                </Link>
              ))}
            </div>
          ) : <p className="admin-empty">No registered users yet.</p>}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <p className="admin-eyebrow">SYSTEM EVENTS</p>
              <h3>Recent activity</h3>
            </div>
            <Link to="/admin/activity" className="admin-text-link">Activity log <ArrowUpRight size={15} /></Link>
          </div>
          {dashboard.recentActivity.length ? (
            <div className="admin-activity-list">
              {dashboard.recentActivity.map((item) => (
                <article className="admin-activity-row" key={item.id}>
                  <span className="admin-activity-mark"><Clock3 size={15} /></span>
                  <div>
                    <strong>{activityLabels[item.action] || item.action.replaceAll('_', ' ')}</strong>
                    <p>{item.targetName || item.details.email || item.actorName || 'System'}{item.details.from ? ` · ${item.details.from} → ${item.details.to}` : ''}</p>
                  </div>
                  <time>{formatTimestamp(item.createdAt)}</time>
                </article>
              ))}
            </div>
          ) : <p className="admin-empty">No system activity recorded yet.</p>}
        </section>
      </div>
    </div>
  )
}

export default AdminDashboard
