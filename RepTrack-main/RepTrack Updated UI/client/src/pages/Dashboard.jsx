
import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Dumbbell,
  ListChecks,
  Plus,
  Weight,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../useAuth'
import { listWorkouts } from '../services/workoutStorage'

function workoutDate(workout) {
  let value = workout.performedAt ?? workout.date
  if ((value === null || value === undefined || value === '') && Number(workout.id) > 1000000000000) {
    value = Number(workout.id)
  }
  if (value === null || value === undefined || value === '') return null
  const numericValue = Number(value)
  const date = new Date(
    typeof value === 'number' || Number.isFinite(numericValue) ? numericValue : value,
  )
  return date && !Number.isNaN(date.getTime()) ? date : null
}

function workoutStats(workout) {
  return (workout.exercises || []).reduce((total, exercise) => {
    const sets = exercise.sets || []
    total.totalSets += sets.length
    sets.forEach((set) => {
      if (!set.completed) return
      const weight = Number(set.weight) || 0
      const reps = set.repMode === 'range'
        ? (Number(set.repsMax) || Number(set.repsMin) || 0)
        : (Number(set.reps) || 0)
      const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
      total.completedSets += 1
      total.volume += weightKg * reps
    })
    return total
  }, { totalSets: 0, completedSets: 0, volume: 0 })
}

function formatDuration(seconds) {
  const totalMinutes = Math.floor((Number(seconds) || 0) / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [workouts, setWorkouts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let active = true
    listWorkouts(user?.id)
      .then((records) => {
        if (active) setWorkouts(records)
      })
      .catch((error) => {
        if (active) setLoadError(error.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id])

  const dashboardData = useMemo(() => {
    let totalDuration = 0
    let completedSets = 0
    let totalVolume = 0

    workouts.forEach((workout) => {
      const stats = workoutStats(workout)
      completedSets += stats.completedSets
      totalVolume += stats.volume
      totalDuration += Number(workout.durationSeconds) || 0
    })

    const today = new Date()
    const dateKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    const weeklyActivity = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today)
      date.setDate(today.getDate() - (6 - index))
      return {
        day: date.toLocaleDateString(undefined, { weekday: 'short' }),
        workouts: workouts.filter((workout) => {
          const dateOfWorkout = workoutDate(workout)
          return dateOfWorkout && dateKey(dateOfWorkout) === dateKey(date)
        }).length,
      }
    })

    return {
      weeklyActivity,
      totalWorkouts: workouts.length,
      totalDuration,
      completedSets,
      totalVolume,
      recentWorkouts: workouts.slice(0, 3),
    }
  }, [workouts])
  const maxWorkouts = Math.max(...dashboardData.weeklyActivity.map((item) => item.workouts), 1)
  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'there'
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).toUpperCase()

  if (isLoading) return <p className="workout-status" role="status">Loading your training data...</p>
  if (loadError) return <p className="workout-error" role="alert">{loadError}</p>

  return (
    <div className="dashboard dashboard-enter">
      <section className="welcome-section">
        <div>
          <p className="section-eyebrow">{todayLabel}</p>
          <h1>Welcome to RepTrack, {firstName}.</h1>
          <p className="welcome-description">
            {dashboardData.totalWorkouts === 0
              ? 'Your training starts here. Log your first workout to see your progress.'
              : 'Ready to make progress? Let’s get to work.'}
          </p>
        </div>

        <button className="primary-button" onClick={() => navigate('/app/workout-log')}>
          <Plus size={18} />
          {dashboardData.totalWorkouts === 0 ? 'Record First Workout' : 'Start Workout'}
        </button>
      </section>

      <section className="stats-grid">
        {[
          { id: 'workouts', label: 'Total Workouts', value: dashboardData.totalWorkouts, unit: 'sessions', icon: Dumbbell },
          { id: 'duration', label: 'Total Duration', value: formatDuration(dashboardData.totalDuration), unit: 'time trained', icon: Clock3 },
          { id: 'sets', label: 'Completed Sets', value: dashboardData.completedSets.toLocaleString(), unit: 'across all sessions', icon: ListChecks },
          { id: 'volume', label: 'Training Volume', value: dashboardData.totalVolume.toLocaleString(undefined, { maximumFractionDigits: 1 }), unit: 'kg lifted', icon: Weight },
        ].map((stat) => {
          const Icon = stat.icon
          return (
            <div className="stat-card" key={stat.id}>
              <div className="stat-top">
                <div className="stat-icon">
                  <Icon size={20} />
                </div>

                <ArrowUpRight size={17} className="stat-arrow" />
              </div>
              <p className="stat-label">{stat.label}</p>
              <h2>{stat.value}</h2>
              <p className="stat-unit">{stat.unit}</p>
            </div>
          )
        })}
      </section>

      <section className="dashboard-grid">
        <div className="dashboard-card activity-card">
          <div className="card-header">
            <div>
              <h3>Weekly Activity</h3>
              <p>Your workout frequency over the last seven days</p>
            </div>
          </div>

          <div className="activity-summary">
            <div>
              <h2>{dashboardData.weeklyActivity.reduce((sum, day) => sum + day.workouts, 0)}</h2>
              <p>Workouts this week</p>
            </div>
            <span className="activity-badge">
              <Activity size={14} />
              Last 7 days
            </span>
          </div>

          {dashboardData.totalWorkouts > 0 ? (
            <div className="chart" role="list" aria-label="Workouts per day over the last seven days">
              {dashboardData.weeklyActivity.map((item, index) => (
                <div
                  className="chart-column"
                  key={item.day}
                  role="listitem"
                  aria-label={`${item.day}: ${item.workouts} ${item.workouts === 1 ? 'workout' : 'workouts'}`}
                >
                  <span className="chart-value">{item.workouts}</span>
                  <div className="chart-track">
                    <div
                      className={`chart-bar${item.workouts === 0 ? ' empty' : item.workouts === maxWorkouts ? ' highlight' : ''}`}
                      style={{
                        height: `${(item.workouts / maxWorkouts) * 100}%`,
                        '--dashboard-bar-delay': `${index * 55}ms`,
                      }}
                    />
                  </div>
                  <span className="chart-day">{item.day}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state compact-empty-state">
              <Activity size={24} />
              <div>
                <strong>No activity yet</strong>
                <p>Your weekly summary will appear after your first workout.</p>
              </div>
            </div>
          )}
        </div>

        <div className="dashboard-card quick-actions-card">
          <div className="card-header">
            <div>
              <h3>Quick Actions</h3>
              <p>Manage your training</p>
            </div>
          </div>

          <div className="quick-actions">
            <button className="quick-action" onClick={() => navigate('/app/workout-log')}>
              <div className="quick-action-icon">
                <Plus size={20} />
              </div>

              <div>
                <span>Start Workout</span>
                <small>Log a training session</small>
              </div>

              <ArrowUpRight size={17} />
            </button>

            <button className="quick-action" onClick={() => navigate('/app/exercises')}>
              <div className="quick-action-icon">
                <Dumbbell size={20} />
              </div>

              <div>
                <span>View Exercises</span>
                <small>Explore the exercise library</small>
              </div>

              <ArrowUpRight size={17} />
            </button>

            <button className="quick-action" onClick={() => navigate('/app/routines')}>
              <div className="quick-action-icon">
                <ListChecks size={20} />
              </div>

              <div>
                <span>View Routines</span>
                <small>Choose a saved training plan</small>
              </div>

              <ArrowUpRight size={17} />
            </button>

            <button className="quick-action" onClick={() => navigate('/app/history')}>
              <div className="quick-action-icon">
                <CalendarDays size={20} />
              </div>

              <div>
                <span>Workout History</span>
                <small>Review your previous sessions</small>
              </div>

              <ArrowUpRight size={17} />
            </button>
          </div>
        </div>
      </section>

      <section className="dashboard-card recent-card">
        <div className="card-header">
          <div>
            <h3>Recent Workouts</h3>
            <p>Your latest training sessions</p>
          </div>

          <button className="text-button" onClick={() => navigate('/app/history')}>
            View All
            <ArrowUpRight size={16} />
          </button>
        </div>

        <div className="recent-workout-list">
          {dashboardData.recentWorkouts.length > 0 ? (
            dashboardData.recentWorkouts.map((workout) => (
              <div className="workout-row" key={workout.id}>
                <div className="workout-icon"><Dumbbell size={20} /></div>
                <div className="workout-details">
                  <h4>{workout.name}</h4>
                  <p>{workoutDate(workout)?.toLocaleDateString() || 'Date unavailable'}</p>
                </div>
                <div className="workout-meta">
                  <span>{formatDuration(workout.durationSeconds)}</span>
                  <small>Duration</small>
                </div>
                <div className="workout-meta">
                  <span>{workoutStats(workout).totalSets.toLocaleString()}</span>
                  <small>Total sets</small>
                </div>
                <div className="workout-volume">
                  <span>{workoutStats(workout).volume.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</span>
                  <small>Volume</small>
                </div>
              </div>
            ))
          ) : (
            <div className="dashboard-empty-state recent-empty-state">
              <Dumbbell size={28} />
              <div>
                <strong>No workouts recorded yet</strong>
                <p>Your completed sessions will show up here.</p>
              </div>
              <button className="primary-button" onClick={() => navigate('/app/workout-log')}>
                <Plus size={16} /> Log First Workout
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export default Dashboard
