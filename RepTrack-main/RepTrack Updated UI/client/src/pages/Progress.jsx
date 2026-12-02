
import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Dumbbell,
  TrendingUp,
  Weight,
  CalendarDays,
  Target,
  ChartNoAxesColumnIncreasing,
} from 'lucide-react'
import { useAuth } from '../useAuth'
import { listWorkouts } from '../services/workoutStorage'
import { exercises as exerciseCatalog } from '../data/exerciseData'

function getWorkoutDate(workout) {
  const value = workout.performedAt || workout.date
  if (value == null || value === '') return null
  const numericValue = Number(value)
  const date = new Date(Number.isFinite(numericValue) ? numericValue : value)
  return Number.isNaN(date.getTime()) ? null : date
}

function Progress() {
  const { user } = useAuth()
  const [workouts, setWorkouts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [dateFilter, setDateFilter] = useState('all')
  const [selectedExerciseName, setSelectedExerciseName] = useState('')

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

  const progressData = useMemo(() => {
    const completedWorkouts = workouts

    let totalSets = 0
    let totalVolume = 0
    let totalExercises = 0

    const exerciseStats = {}

    completedWorkouts.forEach((workout) => {
      workout.exercises?.forEach((exercise) => {
        totalExercises += 1

        exerciseStats[exercise.name] ??= {
          name: exercise.name,
          sets: 0,
          volume: 0,
        }

        exercise.sets?.forEach((set) => {
          if (set.completed) {
            const weight = Number(set.weight) || 0
            const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
            const reps = Number(set.reps) || 0

            totalSets += 1
            totalVolume += weightKg * reps

            exerciseStats[exercise.name].sets += 1
            exerciseStats[exercise.name].volume += weightKg * reps
          }
        })
      })
    })

    const today = new Date()
    const dateKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    const workoutDates = completedWorkouts.map(getWorkoutDate).filter(Boolean)
    const workoutDateKeys = new Set(workoutDates.map(dateKey))
    const weeklyActivity = []

    for (let i = 6; i >= 0; i--) {
      const date = new Date(today)
      date.setDate(today.getDate() - i)

      const dayCount = workoutDates.filter((workoutDate) => dateKey(workoutDate) === dateKey(date)).length

      weeklyActivity.push({
        day: date.toLocaleDateString('en-US', {
          weekday: 'short',
        }),
        count: dayCount,
      })
    }

    const activeDaysThisWeek = weeklyActivity.filter((day) => day.count > 0).length
    const workoutsThisWeek = weeklyActivity.reduce((sum, day) => sum + day.count, 0)
    const streakDate = new Date(today)
    streakDate.setHours(0, 0, 0, 0)
    if (!workoutDateKeys.has(dateKey(streakDate))) streakDate.setDate(streakDate.getDate() - 1)
    let currentStreak = 0
    while (workoutDateKeys.has(dateKey(streakDate))) {
      currentStreak += 1
      streakDate.setDate(streakDate.getDate() - 1)
    }

    const mostActiveDay = [...weeklyActivity].sort(
      (a, b) => b.count - a.count,
    )[0]

    const topExercises = Object.values(exerciseStats)
      .sort((a, b) => b.sets - a.sets)
      .slice(0, 5)

    return {
      totalWorkouts: completedWorkouts.length,
      totalSets,
      totalVolume,
      totalExercises,
      weeklyActivity,
      mostActiveDay,
      activeDaysThisWeek,
      workoutsThisWeek,
      weeklyConsistency: Math.round(activeDaysThisWeek / 7 * 100),
      currentStreak,
      topExercises,
    }
  }, [workouts])

  const filteredWorkouts = useMemo(() => {
    if (dateFilter === 'all') return workouts
    const now = new Date()
    const start = new Date(now)
    if (dateFilter === 'week') start.setDate(now.getDate() - 7)
    if (dateFilter === 'month') start.setMonth(now.getMonth() - 1)
    return workouts.filter((workout) => {
      const timestamp = Number(workout.performedAt || workout.date)
      return !Number.isNaN(timestamp) && timestamp >= start.getTime()
    })
  }, [workouts, dateFilter])

  const enhancedData = useMemo(() => {
    let duration = 0
    let completedSets = 0
    let repetitions = 0
    let volume = 0
    const records = {}
    const muscleCounts = {}
    const upper = new Set(['Abdominals','Biceps','Chest','Forearms','Lats','Lower Back','Neck','Shoulders','Traps','Triceps','Upper Back'])
    const lower = new Set(['Abductors','Adductors','Calves','Glutes','Hamstrings','Quadriceps'])

    filteredWorkouts.forEach((workout) => {
      duration += Number(workout.durationSeconds) || 0
      workout.exercises?.forEach((exercise) => {
        records[exercise.name] ??= { name: exercise.name, bestWeight: 0, bestReps: 0, bestSetVolume: 0, performances: [] }
        const catalogExercise = exerciseCatalog.find((item) => item.name === exercise.name)
        if (catalogExercise) {
          ;[catalogExercise.primaryMuscle, ...(catalogExercise.secondaryMuscles || [])].forEach((muscle) => {
            muscleCounts[muscle] = (muscleCounts[muscle] || 0) + 1
          })
        }
        let exerciseMaxWeight = 0
        let exerciseMaxReps = 0
        exercise.sets?.forEach((set) => {
          if (!set.completed) return
          completedSets += 1
          const reps = set.repMode === 'range'
            ? (Number(set.repsMax) || Number(set.repsMin) || 0)
            : (Number(set.reps) || 0)
          const weight = Number(set.weight) || 0
          const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
          repetitions += reps
          volume += weightKg * reps
          exerciseMaxWeight = Math.max(exerciseMaxWeight, weightKg)
          exerciseMaxReps = Math.max(exerciseMaxReps, reps)
          records[exercise.name].bestWeight = Math.max(records[exercise.name].bestWeight, weightKg)
          records[exercise.name].bestReps = Math.max(records[exercise.name].bestReps, reps)
          records[exercise.name].bestSetVolume = Math.max(records[exercise.name].bestSetVolume, weightKg * reps)
        })
        if (exerciseMaxWeight > 0 || exerciseMaxReps > 0) {
          records[exercise.name].performances.push({
            date: workout.performedAt || workout.date,
            weight: exerciseMaxWeight,
            reps: exerciseMaxReps,
            volume: exerciseMaxWeight * exerciseMaxReps,
          })
        }
      })
    })

    const monthlyCount = filteredWorkouts.filter((workout) => {
      const date = new Date(workout.performedAt || workout.date)
      const now = new Date()
      return !Number.isNaN(date.getTime()) && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
    }).length

    const muscleTotal = Object.values(muscleCounts).reduce((sum, count) => sum + count, 0)
    const groups = { 'Upper Body': 0, 'Lower Body': 0, 'Other': 0 }
    Object.entries(muscleCounts).forEach(([muscle, count]) => {
      const group = upper.has(muscle) ? 'Upper Body' : lower.has(muscle) ? 'Lower Body' : 'Other'
      groups[group] += count
    })
    const muscleDistribution = muscleTotal ? {
      groups: Object.entries(groups).filter(([, count]) => count > 0).map(([name, count]) => ({ name, percentage: Math.round(count / muscleTotal * 1000) / 10 })),
      muscles: Object.entries(muscleCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, percentage: Math.round(count / muscleTotal * 1000) / 10 })),
    } : { groups: [], muscles: [] }

    const exerciseNames = Object.keys(records)
    return {
      duration,
      completedSets,
      repetitions,
      volume,
      monthlyCount,
      records,
      exerciseNames,
      muscleDistribution,
    }
  }, [filteredWorkouts])

  const maximumActivity = Math.max(
    ...progressData.weeklyActivity.map((day) => day.count),
    1,
  )

  const hasWorkoutData = progressData.totalWorkouts > 0

  if (isLoading) return <p className="workout-status" role="status">Loading your progress...</p>
  if (loadError) return <p className="workout-error" role="alert">{loadError}</p>

  return (
    <div className="progress-page">
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">PERFORMANCE ANALYTICS</span>
          <h1>Progress Overview</h1>
          <p>Track your training activity and monitor your performance.</p>
        </div>
        <div className="progress-date-filter">
          {[
            ['week', 'Weekly'],
            ['month', 'Monthly'],
            ['all', 'All Time'],
          ].map(([value, label]) => (
            <button key={value} type="button" className={dateFilter === value ? 'selected' : ''} onClick={() => setDateFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="progress-stats-grid">
        <div className="progress-stat-card">
          <div className="progress-stat-icon">
            <Dumbbell size={21} />
          </div>
          <span>Total Workouts</span>
          <strong>{filteredWorkouts.length}</strong>
          <small>Saved workout sessions</small>
        </div>

        <div className="progress-stat-card">
          <div className="progress-stat-icon">
            <Target size={21} />
          </div>
          <span>Completed Sets</span>
          <strong>{enhancedData.completedSets}</strong>
          <small>Successfully completed sets</small>
        </div>

        <div className="progress-stat-card">
          <div className="progress-stat-icon">
            <Weight size={21} />
          </div>
          <span>Training Volume</span>
          <strong>
            {enhancedData.volume.toLocaleString(undefined, { maximumFractionDigits: 1 })}
            <small className="stat-unit"> kg</small>
          </strong>
          <small>Total weight × repetitions</small>
        </div>

        <div className="progress-stat-card">
          <div className="progress-stat-icon">
            <Activity size={21} />
          </div>
          <span>Exercises Logged</span>
          <strong>{progressData.totalExercises}</strong>
          <small>Across all workout sessions</small>
        </div>
        <div className="progress-stat-card">
          <div className="progress-stat-icon"><CalendarDays size={21} /></div>
          <span>Workout Duration</span>
          <strong>{Math.floor(enhancedData.duration / 3600)}h {Math.floor((enhancedData.duration % 3600) / 60)}m</strong>
          <small>Total recorded session time</small>
        </div>
        <div className="progress-stat-card">
          <div className="progress-stat-icon"><Target size={21} /></div>
          <span>Completed Repetitions</span>
          <strong>{enhancedData.repetitions.toLocaleString()}</strong>
          <small>Across completed sets</small>
        </div>
      </div>

      <div className="progress-main-grid">
        <section className="progress-panel weekly-panel">
          <div className="progress-panel-header">
            <div>
              <span className="section-eyebrow">ACTIVITY REPORT</span>
              <h2>Weekly Workout Activity</h2>
              <p>Number of saved workouts per day</p>
            </div>

            <div className="progress-panel-icon">
              <ChartNoAxesColumnIncreasing size={21} />
            </div>
          </div>

          {hasWorkoutData ? (
            <div className="weekly-chart">
              {progressData.weeklyActivity.map((day, index) => (
                <div className="weekly-chart-column" key={day.day}>
                  <span className="weekly-chart-value">
                    {day.count}
                  </span>

                  <div className="weekly-chart-track">
                    <div
                      className="weekly-chart-bar"
                      style={{
                        height: `${(day.count / maximumActivity) * 100}%`,
                        minHeight: day.count > 0 ? '8px' : '0',
                        animationDelay: `${index * 55}ms`,
                      }}
                    />
                  </div>

                  <span className="weekly-chart-label">
                    {day.day}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="progress-empty-chart">
              <ChartNoAxesColumnIncreasing size={35} />
              <strong>No activity data yet</strong>
              <span>Complete a workout to see your weekly activity.</span>
            </div>
          )}
        </section>

        <section className="progress-panel activity-summary-panel">
          <div className="progress-panel-header">
            <div>
              <span className="section-eyebrow">LAST 7 DAYS</span>
              <h2>Workout Consistency</h2>
            </div>
            <CalendarDays size={21} className="summary-icon" />
          </div>

          <div className="consistency-summary">
            <div className="consistency-summary-header">
              <span>Active-day consistency</span>
              <strong>{progressData.weeklyConsistency}%</strong>
            </div>
            <div
              className="consistency-meter"
              role="progressbar"
              aria-label="Active-day consistency over the last seven days"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressData.weeklyConsistency}
            >
              <span style={{ width: `${progressData.weeklyConsistency}%`, animationDelay: '90ms' }} />
            </div>
            <p>{progressData.activeDaysThisWeek} of 7 days with a workout</p>
          </div>

          <div className="activity-summary-item">
            <span>Workouts this week</span>
            <strong>{progressData.workoutsThisWeek}</strong>
          </div>

          <div className="activity-summary-item">
            <span>Active days</span>
            <strong>{progressData.activeDaysThisWeek} / 7</strong>
          </div>

          <div className="activity-summary-item">
            <span>Current streak</span>
            <strong>{progressData.currentStreak} {progressData.currentStreak === 1 ? 'day' : 'days'}</strong>
          </div>

          <div className="activity-summary-item">
            <span>Most Active Day</span>
            <strong>
              {hasWorkoutData && progressData.mostActiveDay?.count > 0
                ? progressData.mostActiveDay.day
                : '—'}
            </strong>
          </div>
        </section>
      </div>

      <section className="progress-panel exercise-performance-panel">
        <div className="progress-panel-header">
          <div>
            <span className="section-eyebrow">EXERCISE ANALYTICS</span>
            <h2>Exercise Performance</h2>
            <p>Your most frequently completed exercises</p>
          </div>

          <TrendingUp size={22} className="summary-icon" />
        </div>

        {progressData.topExercises.length > 0 ? (
          <div className="performance-list">
            {progressData.topExercises.map((exercise, index) => (
              <div className="performance-item" key={exercise.name}>
                <div className="performance-rank">
                  {String(index + 1).padStart(2, '0')}
                </div>

                <div className="performance-information">
                  <strong>{exercise.name}</strong>
                  <span>{exercise.sets} completed sets</span>
                </div>

                <div className="performance-volume">
                  <strong>
                    {exercise.volume.toLocaleString()} kg
                  </strong>
                  <span>Training volume</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="progress-empty-chart">
            <Dumbbell size={35} />
            <strong>No exercise records yet</strong>
            <span>
              Your exercise performance will appear after completing sets.
            </span>
          </div>
        )}
      </section>
      {enhancedData.exerciseNames.length > 0 && (
        <section className="progress-panel exercise-progress-panel">
          <div className="progress-panel-header">
            <div><span className="section-eyebrow">EXERCISE PROGRESS</span><h2>Performance Over Time</h2></div>
            <select className="progress-exercise-select" value={selectedExerciseName || enhancedData.exerciseNames[0]} onChange={(event) => setSelectedExerciseName(event.target.value)}>
              {enhancedData.exerciseNames.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          {(() => {
            const exerciseName = selectedExerciseName || enhancedData.exerciseNames[0]
            const performance = enhancedData.records[exerciseName]?.performances || []
            if (!performance.length) return <div className="progress-empty-chart"><TrendingUp size={35} /><strong>No completed set data</strong><span>Complete sets for this exercise to view progress.</span></div>
            const maximumWeight = Math.max(...performance.map((item) => item.weight), 1)
            return (
              <div className="exercise-progress-chart">
                {performance.map((item, index) => (
                  <div className="exercise-progress-column" key={`${item.date}-${index}`}>
                    <strong>{item.weight.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</strong>
                    <div className="exercise-progress-track"><div style={{ height: `${item.weight / maximumWeight * 100}%`, animationDelay: `${index * 55}ms` }} /></div>
                    <span>{item.reps} reps</span>
                    <small>{new Date(item.date).toLocaleDateString()}</small>
                  </div>
                ))}
              </div>
            )
          })()}
        </section>
      )}

      <section className="progress-panel records-distribution-grid">
        <div>
          <div className="progress-panel-header"><div><span className="section-eyebrow">PERSONAL RECORDS</span><h2>Exercise Records</h2></div></div>
          {Object.values(enhancedData.records).length > 0 ? (
            <div className="personal-record-list">
              {Object.values(enhancedData.records).sort((a, b) => b.bestSetVolume - a.bestSetVolume).slice(0, 8).map((record) => (
                <div className="personal-record-item" key={record.name}>
                  <strong>{record.name}</strong>
                  <span>Best weight: {record.bestWeight.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</span>
                  <span>Best reps: {record.bestReps}</span>
                  <span>Best set volume: {record.bestSetVolume.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</span>
                </div>
              ))}
            </div>
          ) : <div className="progress-empty-chart"><Target size={35} /><strong>No personal records</strong><span>Complete weighted sets to establish records.</span></div>}
        </div>
        <div>
          <div className="progress-panel-header"><div><span className="section-eyebrow">MUSCLE DISTRIBUTION</span><h2>Training Distribution</h2></div></div>
          {enhancedData.muscleDistribution.groups.length > 0 ? (
            <>
              <div className="muscle-distribution-groups">
                {enhancedData.muscleDistribution.groups.map((group, index) => (
                  <div key={group.name}><span>{group.name}</span><strong>{group.percentage}%</strong><div><i style={{ width: `${group.percentage}%`, animationDelay: `${index * 55}ms` }} /></div></div>
                ))}
              </div>
              <div className="muscle-distribution-individual">
                {enhancedData.muscleDistribution.muscles.map((muscle) => <span key={muscle.name}>{muscle.name}: {muscle.percentage}%</span>)}
              </div>
            </>
          ) : <div className="progress-empty-chart"><Activity size={35} /><strong>No muscle data</strong><span>Completed exercises are needed for distribution.</span></div>}
        </div>
      </section>

      <div className="progress-note">
        <Activity size={17} />
        <p>
          Progress statistics are calculated from completed sets
          in your saved workout history.
        </p>
      </div>
    </div>
  )
}

export default Progress
