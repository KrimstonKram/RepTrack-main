import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarDays, Dumbbell, ListChecks, UserRound } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { getAdminUser } from '../services/adminStorage'
import '../styles/admin.css'

function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function AdminUserDetails() {
  const { userId } = useParams()
  const [record, setRecord] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getAdminUser(userId)
      .then((result) => {
        if (!active) return
        setRecord(result)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [userId])

  if (isLoading) return <p className="admin-status" role="status">Loading account details...</p>
  if (error) return <p className="admin-error" role="alert">{error}</p>
  if (!record) return null

  const { user, workouts, routines } = record
  const profileItems = [
    ['Username', user.username || 'Not set'],
    ['Fitness goal', user.fitnessGoal || 'Not set'],
    ['Experience', user.experienceLevel || 'Not set'],
    ['Preferred days / week', user.workoutDays ?? 'Not set'],
    ['Birthday', user.birthday || 'Not set'],
    ['Sex', user.sex || 'Not set'],
    ['Height', user.heightCm ? `${user.heightCm} cm` : 'Not set'],
    ['Weight', user.weightKg ? `${user.weightKg} kg` : 'Not set'],
  ]

  return (
    <div className="admin-page">
      <Link to="/admin/users" className="admin-back-link"><ArrowLeft size={16} /> All users</Link>
      <div className="admin-page-heading admin-user-heading">
        <div className="admin-user-title">
          <span className="admin-avatar admin-avatar-large"><UserRound size={20} /></span>
          <div>
            <p className="admin-eyebrow">ACCOUNT DETAILS</p>
            <h2>{user.fullName}</h2>
            <p>{user.email}</p>
          </div>
        </div>
        <div className="admin-user-heading-badges">
          <span className={`admin-role-pill ${user.role}`}>{user.role}</span>
          <span className={`admin-status-pill ${user.accountStatus}`}>{user.accountStatus}</span>
        </div>
      </div>

      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><p className="admin-eyebrow">PROFILE</p><h3>Account information</h3></div>
          <span className="admin-joined"><CalendarDays size={15} /> Joined {formatDate(user.createdAt)}</span>
        </div>
        <dl className="admin-profile-grid">
          {profileItems.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
          {user.bio && <div className="admin-profile-bio"><dt>Bio</dt><dd>{user.bio}</dd></div>}
        </dl>
      </section>

      <div className="admin-dashboard-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div><p className="admin-eyebrow">RECENT TRAINING</p><h3>Workout history</h3></div>
            <span className="admin-panel-count">{workouts.length}</span>
          </div>
          {workouts.length ? (
            <div className="admin-list">
              {workouts.map((workout) => (
                <article className="admin-list-row admin-history-row" key={workout.id}>
                  <span className="admin-activity-mark"><Dumbbell size={16} /></span>
                  <span className="admin-list-primary"><strong>{workout.name}</strong><small>{workout.durationSeconds ? `${Math.round(workout.durationSeconds / 60)} min` : 'Duration not recorded'}</small></span>
                  <time>{formatDate(workout.performedAt)}</time>
                </article>
              ))}
            </div>
          ) : <p className="admin-empty">No workouts recorded.</p>}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div><p className="admin-eyebrow">SAVED PLANS</p><h3>Workout routines</h3></div>
            <span className="admin-panel-count">{routines.length}</span>
          </div>
          {routines.length ? (
            <div className="admin-list">
              {routines.map((routine) => (
                <article className="admin-list-row admin-history-row" key={routine.id}>
                  <span className="admin-activity-mark"><ListChecks size={16} /></span>
                  <span className="admin-list-primary"><strong>{routine.name}</strong><small>{routine.focus} · {routine.daysPerWeek} days / week</small></span>
                  <time>{formatDate(routine.createdAt)}</time>
                </article>
              ))}
            </div>
          ) : <p className="admin-empty">No routines saved.</p>}
        </section>
      </div>
    </div>
  )
}

export default AdminUserDetails
