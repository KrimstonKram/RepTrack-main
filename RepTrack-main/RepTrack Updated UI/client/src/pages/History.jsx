
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  History as HistoryIcon,
  Dumbbell,
  CalendarDays,
  Clock3,
  CheckCircle2,
  Trash2,
  Eye,
  Pencil,
  X,
  Weight,
} from 'lucide-react'
import { useAuth } from '../useAuth'
import { deleteAllWorkouts, deleteWorkout as removeWorkout, listWorkouts } from '../services/workoutStorage'
import { exercises as exerciseCatalog } from '../data/exerciseData'
import { useNotifications } from '../useNotifications'

function displayWorkoutDate(workout) {
  const date = new Date(workout.performedAt || workout.date)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString()
}

function displayWorkoutTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function weightInKg(set) {
  const weight = Number(set.weight) || 0
  return set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
}

function workoutStats(workout) {
  let volume = 0
  let completedSets = 0
  let repetitions = 0
  workout.exercises?.forEach((exercise) => {
    exercise.sets?.forEach((set) => {
      if (!set.completed) return
      completedSets += 1
      const reps = set.repMode === 'range'
        ? (Number(set.repsMax) || Number(set.repsMin) || 0)
        : (Number(set.reps) || 0)
      repetitions += reps
      volume += weightInKg(set) * reps
    })
  })
  return { volume, completedSets, repetitions, totalSets: workout.exercises?.reduce((sum, exercise) => sum + (exercise.sets?.length || 0), 0) || 0 }
}

function formatDuration(seconds) {
  const value = Number(seconds) || 0
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const secs = value % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function muscleSplit(workout) {
  const upper = new Set(['Abdominals','Biceps','Chest','Forearms','Lats','Lower Back','Neck','Shoulders','Traps','Triceps','Upper Back'])
  const lower = new Set(['Abductors','Adductors','Calves','Glutes','Hamstrings','Quadriceps'])
  const counts = {}
  let total = 0
  workout.exercises?.forEach((exerciseRecord) => {
    const catalogExercise = exerciseCatalog.find((exercise) => exercise.name === exerciseRecord.name)
    if (!catalogExercise) return
    const muscles = [catalogExercise.primaryMuscle, ...(catalogExercise.secondaryMuscles || [])].filter(Boolean)
    muscles.forEach((muscle) => {
      counts[muscle] = (counts[muscle] || 0) + 1
      total += 1
    })
  })
  if (!total) return { groups: [], muscles: [] }
  const grouped = { 'Upper Body': 0, 'Lower Body': 0, 'Other': 0 }
  Object.entries(counts).forEach(([muscle, count]) => {
    const group = upper.has(muscle) ? 'Upper Body' : lower.has(muscle) ? 'Lower Body' : 'Other'
    grouped[group] += count
  })
  return {
    groups: Object.entries(grouped).filter(([, count]) => count > 0).map(([name, count]) => ({ name, percentage: Math.round(count / total * 1000) / 10 })),
    muscles: Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, percentage: Math.round(count / total * 1000) / 10 })),
  }
}

function History() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedWorkoutId = searchParams.get('workoutId')
  const { addNotification } = useNotifications()
  const [workouts, setWorkouts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedWorkout, setSelectedWorkout] = useState(null)

  useEffect(() => {
    let active = true
    listWorkouts(user?.id)
      .then((records) => {
        if (!active) return
        setWorkouts(records)
        if (requestedWorkoutId) {
          const requestedWorkout = records.find((workout) => String(workout.id) === requestedWorkoutId)
          if (requestedWorkout) setSelectedWorkout(requestedWorkout)
          else {
            setSelectedWorkout(null)
            setError('That workout is no longer available. You can still review the rest of your history.')
          }
        } else {
          setSelectedWorkout(null)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id, requestedWorkoutId])

  const closeWorkoutDetails = () => {
    setSelectedWorkout(null)
    if (searchParams.has('workoutId')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('workoutId')
      setSearchParams(nextParams, { replace: true })
    }
  }

  const deleteWorkout = async (workoutId) => {
    const workoutToDelete = workouts.find((workout) => String(workout.id) === String(workoutId))
    if (!window.confirm(`Delete "${workoutToDelete?.name || 'this workout'}" from your history? This cannot be undone.`)) {
      return
    }
    setError('')
    try {
      await removeWorkout(workoutId)
    } catch (requestError) {
      setError(requestError.message)
      return
    }
    const updatedWorkouts = workouts.filter(
      (workout) => workout.id !== workoutId,
    )

    const deletedWorkout = workouts.find((workout) => String(workout.id) === String(workoutId))
    addNotification({
      type: 'workout',
      title: 'Workout record deleted',
      message: `${deletedWorkout?.name || 'A workout'} was deleted from your workout history.`,
      href: '/app/history',
    })
    setWorkouts(updatedWorkouts)
    closeWorkoutDetails()
  }

  const clearHistory = async () => {
    setError('')
    try {
      await deleteAllWorkouts()
    } catch (requestError) {
      setError(requestError.message)
      return
    }
    addNotification({
      type: 'workout',
      title: 'Workout history cleared',
      message: 'Your workout history was cleared.',
      href: '/app/history',
    })
    setWorkouts([])
    closeWorkoutDetails()
  }

  const getTotalSets = (workout) => {
    return workout.exercises.reduce(
      (total, exercise) => total + exercise.sets.length,
      0,
    )
  }

  const getCompletedSets = (workout) => {
    return workout.exercises.reduce(
      (total, exercise) =>
        total + exercise.sets.filter((set) => set.completed).length,
      0,
    )
  }

  return (
    <div className="history-page">
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">WORKOUT RECORDS</span>
          <h1>Workout History</h1>
          <p>Review your previous workout sessions and records.</p>
        </div>

        {workouts.length > 0 && (
          <button
            className="history-clear-button"
            onClick={clearHistory}
          >
            <Trash2 size={17} />
            Clear History
          </button>
        )}
      </div>

      {location.state?.workoutMessage && (
        <div className="success-message" role="status">
          <CheckCircle2 size={18} />
          {location.state.workoutMessage}
        </div>
      )}
      {location.state?.workoutWarning && (
        <div className="workout-error" role="alert">{location.state.workoutWarning}</div>
      )}
      {error && <div className="workout-error" role="alert">{error}</div>}
      {isLoading && <p className="workout-status" role="status">Loading workout history...</p>}

      <div className="history-stats">
        <div className="history-stat-card">
          <HistoryIcon size={21} />
          <div>
            <strong>{workouts.length}</strong>
            <span>Total Sessions</span>
          </div>
        </div>

        <div className="history-stat-card">
          <Dumbbell size={21} />
          <div>
            <strong>
              {workouts.reduce(
                (total, workout) => total + workout.exercises.length,
                0,
              )}
            </strong>
            <span>Total Exercises</span>
          </div>
        </div>

        <div className="history-stat-card">
          <CalendarDays size={21} />
          <div>
            <strong>
              {workouts.reduce(
                (total, workout) => total + getCompletedSets(workout),
                0,
              )}
            </strong>
            <span>Completed Sets</span>
          </div>
        </div>
      </div>

      <div className="history-section">
        <div className="history-section-header">
          <div>
            <h2>Recent Sessions</h2>
            <p>Your saved workout activities</p>
          </div>

          <span className="history-count">
            {workouts.length} records
          </span>
        </div>

        {!isLoading && workouts.length > 0 ? (
          <div className="history-list">
            {workouts.map((workout) => (
              <div className="history-card" key={workout.id}>
                <div className="history-card-icon">
                  <Dumbbell size={23} />
                </div>

                <div className="history-card-content">
                  <h3>{workout.name}</h3>
                  {workout.description && <p className="history-description">{workout.description}</p>}

                  <div className="history-card-meta">
                    <span>
                      <CalendarDays size={14} />
                      {displayWorkoutDate(workout)}
                    </span>
                    {workout.startAt && <span><Clock3 size={14} /> Start {displayWorkoutTime(workout.startAt)}</span>}
                    {workout.finishedAt && <span><Clock3 size={14} /> Finish {displayWorkoutTime(workout.finishedAt)}</span>}

                    <span>
                      <Dumbbell size={14} />
                      {workout.exercises.length} exercises
                    </span>

                    <span>
                      <Weight size={14} />
                      {workoutStats(workout).volume.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg volume
                    </span>
                    <span>{workoutStats(workout).completedSets} completed sets</span>
                    <span>{formatDuration(workout.durationSeconds || 0)} duration</span>
                  </div>
                </div>

                <div className="history-card-actions">
                  <button
                    className="history-view-button"
                    onClick={() => setSelectedWorkout(workout)}
                  >
                    <Eye size={17} />
                    View
                  </button>

                  <button
                    className="history-view-button"
                    onClick={() => navigate(`/app/workout-log?edit=${workout.id}`)}
                    aria-label={`Edit ${workout.name}`}
                  >
                    <Pencil size={17} />
                    Edit
                  </button>

                  <button
                    className="history-delete-button"
                    onClick={() => deleteWorkout(workout.id)}
                    aria-label={`Delete ${workout.name}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : !isLoading ? (
          <div className="history-empty-state">
            <div className="history-empty-icon">
              <HistoryIcon size={32} />
            </div>

            <h3>No workout history yet</h3>

            <p>
              Your completed workout sessions will appear here.
              Start logging a workout to build your history.
            </p>
          </div>
        ) : null}
      </div>

      {selectedWorkout && (
        <div
          className="modal-overlay"
          onClick={closeWorkoutDetails}
        >
          <div
            className="routine-modal history-details-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="section-eyebrow">WORKOUT RECORD</span>
                <h2>{selectedWorkout.name}</h2>
              </div>

              <button
                className="modal-close"
                onClick={closeWorkoutDetails}
                aria-label="Close details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="history-detail-meta">
              <span>
                <CalendarDays size={15} />
                {displayWorkoutDate(selectedWorkout)}
              </span>
              {selectedWorkout.startAt && (
                <span><Clock3 size={15} /> Started {displayWorkoutTime(selectedWorkout.startAt)}</span>
              )}
              {selectedWorkout.finishedAt && (
                <span><Clock3 size={15} /> Finished {displayWorkoutTime(selectedWorkout.finishedAt)}</span>
              )}

              <span>
                <Dumbbell size={15} />
                {selectedWorkout.exercises.length} exercises
              </span>
              {selectedWorkout.gymLocation && <span>Gym: {selectedWorkout.gymLocation}</span>}
            </div>

            {selectedWorkout.description && <p className="history-detail-description">{selectedWorkout.description}</p>}

            <div className="history-session-summary">
              <div><span>Duration</span><strong>{formatDuration(selectedWorkout.durationSeconds || 0)}</strong></div>
              <div><span>Total volume</span><strong>{workoutStats(selectedWorkout).volume.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</strong></div>
              <div><span>Total sets</span><strong>{workoutStats(selectedWorkout).totalSets}</strong></div>
              <div><span>Completed sets</span><strong>{workoutStats(selectedWorkout).completedSets}</strong></div>
              <div><span>Total repetitions</span><strong>{workoutStats(selectedWorkout).repetitions}</strong></div>
            </div>

            {muscleSplit(selectedWorkout).groups.length > 0 && (
              <section className="history-muscle-split">
                <h3>Muscle Split</h3>
                <div className="muscle-split-groups">
                  {muscleSplit(selectedWorkout).groups.map((group) => (
                    <div key={group.name}><span>{group.name}</span><strong>{group.percentage}%</strong></div>
                  ))}
                </div>
                <div className="muscle-split-individual">
                  {muscleSplit(selectedWorkout).muscles.map((muscle) => (
                    <span key={muscle.name}>{muscle.name}: {muscle.percentage}%</span>
                  ))}
                </div>
              </section>
            )}

            <div className="history-completion">
              <strong>{getCompletedSets(selectedWorkout)}</strong>
              <span>
                completed out of {getTotalSets(selectedWorkout)} sets
              </span>
            </div>

            <h3 className="exercise-list-heading">
              Exercise Records
            </h3>

            <div className="history-detail-list">
              {selectedWorkout.exercises.map((exercise, index) => (
                <div
                  className="history-detail-exercise"
                  key={exercise.id}
                >
                  <div className="history-detail-exercise-header">
                    <strong>
                      {String(index + 1).padStart(2, '0')}. {exercise.name}
                    </strong>

                    <span>{exercise.sets.length} sets</span>
                  </div>

                  <div className="history-set-list">
                    {exercise.sets.map((set, setIndex) => (
                      <div className="history-set-row" key={set.id}>
                        <span>Set {setIndex + 1}</span>
                        <span>{set.setType || 'Normal Set'}</span>
                        <span>
                          {set.weight || 0} {set.weightUnit || 'kg'} × {set.repMode === 'range'
                            ? `${set.repsMin || 0}-${set.repsMax || 0}`
                            : (set.reps || 0)} reps
                        </span>

                        <span className={set.completed ? 'set-complete' : 'set-incomplete'}>
                          {set.completed ? 'Completed' : 'Not completed'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="history-detail-actions">
              <button
                className="primary-button"
                onClick={() => navigate(`/app/workout-log?edit=${selectedWorkout.id}`)}
              >
                <Pencil size={17} />
                Edit Workout
              </button>
              <button
                className="secondary-button history-detail-delete-button"
                onClick={() => deleteWorkout(selectedWorkout.id)}
              >
                <Trash2 size={16} />
                Delete Workout Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default History
