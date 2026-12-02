import { useEffect, useState } from 'react'
import {
  Activity,
  Archive,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Dumbbell,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { getAdminDashboard } from '../services/adminStorage'
import '../styles/admin.css'

const dateRanges = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]

const exercisePieColors = [
  '#B8F36B',
  '#9FDE65',
  '#83C95F',
  '#6FB865',
  '#61A978',
  '#57988A',
  '#4F857A',
  '#47776B',
]
const exercisePieRadius = 75
const exercisePieCircumference = 2 * Math.PI * exercisePieRadius

const activityLabels = {
  user_registered: 'New user registered',
  admin_login: 'Administrator signed in',
  account_status_changed: 'Account status changed',
  user_suspended: 'User account suspended',
  user_reactivated: 'User account reactivated',
  user_role_changed: 'User role updated',
  report_deleted: 'User report deleted',
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatBucketLabel(bucket, granularity) {
  const date = new Date(`${bucket}T00:00:00Z`)
  return date.toLocaleDateString(undefined, granularity === 'month'
    ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
    : { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function TrendChart({ title, description, data, granularity }) {
  const width = 700
  const height = 250
  const padding = { top: 16, right: 12, bottom: 34, left: 36 }
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom
  const maximum = Math.max(1, ...data.map((point) => point.count))
  const step = plotWidth / Math.max(data.length, 1)
  const barWidth = Math.max(2, Math.min(20, step * 0.68))
  const labelEvery = Math.max(1, Math.ceil(data.length / 5))
  const ticks = [...new Set([0, Math.ceil(maximum / 2), maximum])]
  const total = data.reduce((sum, point) => sum + point.count, 0)

  return (
    <section className="admin-panel admin-chart-panel">
      <div className="admin-panel-heading">
        <div>
          <p className="admin-eyebrow">{description}</p>
          <h3>{title}</h3>
        </div>
        <strong className="admin-chart-total">{total.toLocaleString()}</strong>
      </div>
      <svg
        className="admin-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title}: ${total.toLocaleString()} total`}
      >
        {ticks.map((tick) => {
          const y = padding.top + plotHeight - (tick / maximum) * plotHeight
          return (
            <g key={tick}>
              <line className="admin-chart-gridline" x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
              <text className="admin-chart-axis-label" x={padding.left - 8} y={y + 4} textAnchor="end">{tick}</text>
            </g>
          )
        })}
        {data.map((point, index) => {
          const barHeight = (point.count / maximum) * plotHeight
          const x = padding.left + index * step + (step - barWidth) / 2
          const y = padding.top + plotHeight - barHeight
          const showLabel = index % labelEvery === 0 || index === data.length - 1
          return (
            <g key={point.bucket}>
              <rect
                className="admin-chart-bar"
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx="2"
                style={{ '--admin-bar-delay': `${Math.min(index * 10, 320)}ms` }}
              >
                <title>{`${formatBucketLabel(point.bucket, granularity)}: ${point.count}`}</title>
              </rect>
              {showLabel && (
                <text
                  className="admin-chart-axis-label"
                  x={padding.left + index * step + step / 2}
                  y={height - 8}
                  textAnchor="middle"
                >
                  {formatBucketLabel(point.bucket, granularity)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {total === 0 && <p className="admin-chart-empty">No activity recorded for this period.</p>}
    </section>
  )
}

function ExerciseUsagePie({ exercises }) {
  const usage = exercises
    .map((exercise) => ({ ...exercise, count: Number(exercise.count) }))
    .filter((exercise) => Number.isFinite(exercise.count) && exercise.count > 0)
  const total = usage.reduce((sum, exercise) => sum + exercise.count, 0)

  if (!total) return <p className="admin-empty">No exercises logged for this period.</p>

  const slices = usage.map((exercise, index) => {
    const proportion = exercise.count / total
    const sliceLength = proportion * exercisePieCircumference
    const gap = usage.length > 1 ? Math.min(2, sliceLength * 0.15) : 0
    const visibleLength = sliceLength - gap
    const cumulativeLength = usage
      .slice(0, index)
      .reduce((sum, previous) => sum + (previous.count / total) * exercisePieCircumference, 0)
    const slice = {
      ...exercise,
      proportion,
      dashArray: `${visibleLength} ${exercisePieCircumference - visibleLength}`,
      dashOffset: -(cumulativeLength + gap / 2),
      color: exercisePieColors[index % exercisePieColors.length],
      delay: `${Math.min(index * 70, 420)}ms`,
    }
    return slice
  })

  return (
    <div className="admin-exercise-pie-layout">
      <div className="admin-exercise-pie-chart">
        <svg
          className="admin-exercise-pie-svg"
          viewBox="0 0 230 230"
          role="img"
          aria-label={`Distribution across ${usage.length} most logged exercises, ${total.toLocaleString()} total logs`}
        >
          <g transform="rotate(-90 115 115)">
            <circle className="admin-exercise-pie-track" cx="115" cy="115" r={exercisePieRadius} />
            {slices.map((slice) => (
              <circle
                className="admin-exercise-pie-slice"
                key={slice.name}
                cx="115"
                cy="115"
                r={exercisePieRadius}
                style={{
                  '--admin-pie-color': slice.color,
                  '--admin-pie-dash': slice.dashArray,
                  '--admin-pie-delay': slice.delay,
                  strokeDasharray: slice.dashArray,
                  strokeDashoffset: slice.dashOffset,
                }}
              >
                <title>{`${slice.name}: ${slice.count.toLocaleString()} logs, ${(slice.proportion * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`}</title>
              </circle>
            ))}
          </g>
        </svg>
        <div className="admin-exercise-pie-center">
          <span>Top exercise logs</span>
          <strong>{total.toLocaleString()}</strong>
        </div>
      </div>

      <ul className="admin-exercise-pie-legend">
        {slices.map((slice) => (
          <li key={slice.name}>
            <span className="admin-exercise-pie-dot" style={{ '--admin-pie-color': slice.color }} aria-hidden="true" />
            <strong title={slice.name}>{slice.name}</strong>
            <span className="admin-exercise-pie-value">
              <b>{slice.count.toLocaleString()}</b>
              <small>{(slice.proportion * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function AdminDashboard() {
  const [dashboard, setDashboard] = useState(null)
  const [range, setRange] = useState('30d')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    getAdminDashboard(range)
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
  }, [range, refreshKey])

  function refreshDashboard() {
    setError('')
    setIsLoading(true)
    setRefreshKey((key) => key + 1)
  }

  if (!dashboard && isLoading) return <p className="admin-status" role="status">Loading system overview...</p>
  if (!dashboard) {
    return (
      <div className="admin-error" role="alert">
        <p>{error || 'Unable to load the system overview.'}</p>
        <button type="button" className="admin-dashboard-retry" onClick={refreshDashboard}>Try again</button>
      </div>
    )
  }

  const stats = [
    { label: 'Registered users', value: dashboard.stats.totalUsers, icon: Users, note: 'All accounts' },
    { label: 'Active users', value: dashboard.stats.activeUsers, icon: Activity, note: `With workouts · ${dashboard.range.label}` },
    { label: 'Active accounts', value: dashboard.stats.activeAccounts, icon: ShieldCheck, note: 'Current account status' },
    { label: 'Suspended accounts', value: dashboard.stats.suspendedUsers, icon: ShieldAlert, note: 'Includes legacy deactivated accounts' },
    { label: 'New registrations', value: dashboard.stats.newRegistrations, icon: UserPlus, note: dashboard.range.label },
    { label: 'Workout sessions', value: dashboard.stats.totalWorkoutSessions, icon: Dumbbell, note: dashboard.range.label },
    { label: 'Completed workouts', value: dashboard.stats.completedWorkoutSessions, icon: CheckCircle2, note: `Finished · ${dashboard.range.label}` },
    { label: 'Active exercises', value: dashboard.stats.activeExercises, icon: Dumbbell, note: 'Available in the library' },
    { label: 'Archived exercises', value: dashboard.stats.archivedExercises, icon: Archive, note: 'Current exercise inventory' },
    { label: 'Workout routines', value: dashboard.stats.totalRoutines, icon: ClipboardList, note: 'Saved across accounts' },
  ]

  return (
    <div className="admin-page admin-dashboard admin-dashboard-enter" aria-busy={isLoading}>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">OVERVIEW</p>
          <h2>System dashboard</h2>
          <p>Account totals, exercise inventory, and activity trends from RepTrack records.</p>
        </div>
        <div className="admin-dashboard-controls">
          <label className="admin-dashboard-range-label" htmlFor="admin-dashboard-range">Date range</label>
          <select
            id="admin-dashboard-range"
            className="admin-dashboard-range"
            value={range}
            onChange={(event) => {
              setError('')
              setIsLoading(true)
              setRange(event.target.value)
            }}
          >
            {dateRanges.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <button
            type="button"
            className="admin-icon-button"
            onClick={refreshDashboard}
            aria-label="Refresh system overview"
            disabled={isLoading}
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>

      {error && <p className="admin-error" role="alert">{error}</p>}
      {isLoading && <p className="admin-status" role="status">Updating dashboard...</p>}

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

      <div className="admin-analytics-grid">
        <TrendChart
          key={`registrations-${dashboard.range.value}`}
          title="New user registrations"
          description="REGISTRATION TREND"
          data={dashboard.trends.registrations}
          granularity={dashboard.range.granularity}
        />
        <TrendChart
          key={`workouts-${dashboard.range.value}`}
          title="Workout sessions"
          description="WORKOUT TREND"
          data={dashboard.trends.workouts}
          granularity={dashboard.range.granularity}
        />
        <section key={`top-exercises-${dashboard.range.value}`} className="admin-panel admin-chart-panel admin-top-exercises-panel">
          <div className="admin-panel-heading">
            <div>
              <p className="admin-eyebrow">EXERCISE USAGE</p>
              <h3>Most logged exercises</h3>
            </div>
          </div>
          <ExerciseUsagePie exercises={dashboard.topExercises} />
        </section>
      </div>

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
