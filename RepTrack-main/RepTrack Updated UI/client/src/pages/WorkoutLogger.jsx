
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Plus,
  Trash2,
  Dumbbell,
  Clock,
  CheckCircle2,
  Play,
  X,
  Weight,
} from 'lucide-react'

import { getExercises, listCustomExercises } from '../services/exerciseStorage'
import FilterDropdown from '../components/FilterDropdown'
import { useAuth } from '../useAuth'
import { createWorkout, getWorkout, listWorkouts, updateWorkout } from '../services/workoutStorage'
import { equipmentFilters, muscleFilterGroups, exerciseImages, exerciseImageFallback } from '../data/exerciseData'
import { createRoutine, listRoutines, updateRoutine } from '../services/routineStorage'
import { getRoutineExerciseChanges } from '../services/routineExerciseChanges'
import { useNotifications } from '../useNotifications'
import { getLocalDateValue, isValidWorkoutDate } from '../workoutDate'

function currentTimestamp() {
  return globalThis.Date.now()
}

function toLocalDateValue(timestamp) {
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toLocalTimeValue(timestamp) {
  const date = new Date(timestamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function parseTimeValue(dateValue, timeValue) {
  if (!dateValue || !timeValue) return null
  const timestamp = new Date(`${dateValue}T${timeValue}:00`).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

function secondsToDurationInput(seconds) {
  const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const remainder = safeSeconds % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

function parseDurationInput(value) {
  if (!/^\d{1,8}(?::\d{1,2}){0,2}$/.test(value.trim())) return null
  const parts = value.trim().split(':').map(Number)
  if (parts.length === 1) return parts[0] * 3600
  if (parts.length === 2) {
    if (parts[1] > 59) return null
    return parts[0] * 3600 + parts[1] * 60
  }
  if (parts[1] > 59 || parts[2] > 59) return null
  return parts[0] * 3600 + parts[1] * 60 + parts[2]
}

function getPersonalRecords(workouts, currentWorkout, excludedWorkoutId) {
  const previousBest = new Map()
  workouts
    .filter((workout) => String(workout.id) !== String(excludedWorkoutId))
    .forEach((workout) => {
      ;(workout.exercises || []).forEach((exercise) => {
        ;(exercise.sets || []).forEach((set) => {
          if (!set.completed) return
          const weight = Number(set.weight)
          const name = exercise.name?.trim().toLowerCase()
          if (!name || !Number.isFinite(weight) || weight <= 0) return
          const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
          previousBest.set(name, Math.max(previousBest.get(name) || 0, weightKg))
        })
      })
    })

  const currentBest = new Map()
  ;(currentWorkout.exercises || []).forEach((exercise) => {
    ;(exercise.sets || []).forEach((set) => {
      if (!set.completed) return
      const weight = Number(set.weight)
      const name = exercise.name?.trim()
      if (!name || !Number.isFinite(weight) || weight <= 0) return
      const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
      const key = name.toLowerCase()
      currentBest.set(key, {
        name,
        weight: Math.max(currentBest.get(key)?.weight || 0, weightKg),
      })
    })
  })

  return [...currentBest.entries()]
    .filter(([name, record]) => record.weight > (previousBest.get(name) || 0))
    .map(([, record]) => record)
}

function WorkoutLogger() {
  const { user } = useAuth()
  const { addNotification } = useNotifications()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')
  const nextIdRef = useRef(1)
  const saveKeyRef = useRef('')
  const routineFromLocation = location.state?.routine
  const [workoutName, setWorkoutName] = useState(() => routineFromLocation?.name || '')
  const [performedAt, setPerformedAt] = useState(null)
  const [workoutExercises, setWorkoutExercises] = useState(() =>
    routineFromLocation
      ? routineFromLocation.exercises.map((exercise, exerciseIndex) => {
          const name = typeof exercise === 'string' ? exercise : exercise.name
          const plannedSets = typeof exercise === 'string'
            ? [{ setType: 'Normal Set', weight: '', weightUnit: 'kg', repMode: 'reps', reps: '', repsMin: '', repsMax: '', completed: false }]
            : (exercise.sets?.length ? exercise.sets : [{ setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '', completed: false }]).map((set, setIndex) => ({
                id: 10000 + exerciseIndex * 100 + setIndex + 2,
                setType: set.setType || 'Normal Set',
                weight: set.weight ?? '',
                weightUnit: set.weightUnit || exercise.weightUnit || 'kg',
                repMode: set.repMode || 'reps',
                reps: set.reps ?? '',
                repsMin: set.repsMin ?? '',
                repsMax: set.repsMax ?? '',
                completed: false,
              }))
          return {
            id: 10000 + exerciseIndex * 100 + 1,
            name,
            restSeconds: typeof exercise === 'string' ? 90 : (exercise.restSeconds ?? 90),
            note: typeof exercise === 'string' ? '' : (exercise.note || ''),
            supersetGroup: typeof exercise === 'string' ? null : (exercise.supersetGroup ?? null),
            sets: plannedSets,
          }
        })
      : [],
  )
  const [showExerciseModal, setShowExerciseModal] = useState(false)
  const [isWorkoutStarted, setIsWorkoutStarted] = useState(() => Boolean(routineFromLocation))
  const [savedMessage, setSavedMessage] = useState('')
  const [workoutError, setWorkoutError] = useState('')
  const [isLoadingWorkout, setIsLoadingWorkout] = useState(Boolean(editId))
  const [isSaving, setIsSaving] = useState(false)
  const savingRef = useRef(false)
  const [availableExercises, setAvailableExercises] = useState(() => getExercises(user.id))
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [startedAt, setStartedAt] = useState(() => routineFromLocation ? currentTimestamp() : null)
  const [restRemaining, setRestRemaining] = useState(0)
  const [restDuration, setRestDuration] = useState(90)
  const [restRunning, setRestRunning] = useState(false)
  const [isRestTimerMounted, setIsRestTimerMounted] = useState(false)
  const restTimerHideTimeoutRef = useRef(null)
  const hideRestTimer = useCallback(() => {
    window.clearTimeout(restTimerHideTimeoutRef.current)
    restTimerHideTimeoutRef.current = window.setTimeout(() => {
      setIsRestTimerMounted(false)
      restTimerHideTimeoutRef.current = null
    }, 180)
  }, [])
  const [showFinish, setShowFinish] = useState(false)
  const [finishDescription, setFinishDescription] = useState('')
  const [gymLocation, setGymLocation] = useState('')
  const [exerciseSearch, setExerciseSearch] = useState('')
  const [selectedEquipment, setSelectedEquipment] = useState('All Equipment')
  const [selectedMuscle, setSelectedMuscle] = useState('All Muscles')
  const [replaceExerciseId, setReplaceExerciseId] = useState(null)
  const [savedRoutines, setSavedRoutines] = useState([])
  const [completionDate, setCompletionDate] = useState('')
  const [completionStartTime, setCompletionStartTime] = useState('')
  const [completionFinishTime, setCompletionFinishTime] = useState('')
  const [completionDuration, setCompletionDuration] = useState('')
  const [durationManuallyEdited, setDurationManuallyEdited] = useState(false)
  const [saveAsRoutine, setSaveAsRoutine] = useState(false)

  useEffect(() => {
    let active = true
    listCustomExercises()
      .then((customExercises) => {
        if (active) setAvailableExercises((previous) => [
          ...previous.filter((exercise) => !exercise.isCustom),
          ...customExercises,
        ])
      })
      .catch((error) => {
        if (active) setWorkoutError(error.message)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    listRoutines().then((routines) => {
      if (active) setSavedRoutines(routines)
    }).catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (editId || !isWorkoutStarted || !startedAt) return undefined
    const updateElapsed = () => setElapsedSeconds(Math.max(0, Math.floor((currentTimestamp() - startedAt) / 1000)))
    updateElapsed()
    const interval = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(interval)
  }, [editId, isWorkoutStarted, startedAt])

  useEffect(() => {
    if (!restRunning || restRemaining <= 0) return undefined
    const timeout = window.setTimeout(() => {
      if (restRemaining === 1) {
        setRestRemaining(0)
        setRestRunning(false)
        hideRestTimer()
        addNotification({
          type: 'rest-timer',
          title: 'Rest timer completed',
          message: 'Your rest period is over. Continue your workout when you are ready.',
          href: '/app/workout-log',
        })
      } else {
        setRestRemaining((remaining) => Math.max(remaining - 1, 0))
      }
    }, 1000)
    return () => window.clearTimeout(timeout)
  }, [addNotification, hideRestTimer, restRunning, restRemaining])

  useEffect(() => () => window.clearTimeout(restTimerHideTimeoutRef.current), [])

  useEffect(() => {
    if (!editId) return undefined
    let active = true
    getWorkout(editId)
      .then((workout) => {
        if (!active) return
        setWorkoutName(workout.name)
        setPerformedAt(workout.performedAt)
        setStartedAt(workout.startAt || workout.performedAt)
        setElapsedSeconds(workout.durationSeconds || 0)
        setWorkoutExercises(workout.exercises)
        setIsWorkoutStarted(true)
        const ids = workout.exercises.flatMap((exercise) => [
          exercise.id,
          ...exercise.sets.map((set) => set.id),
        ])
        nextIdRef.current = Math.max(0, ...ids) + 1
      })
      .catch((error) => {
        if (active) setWorkoutError(error.message)
      })
      .finally(() => {
        if (active) setIsLoadingWorkout(false)
      })
    return () => {
      active = false
    }
  }, [editId])

  const makeId = () => {
    const value = nextIdRef.current
    nextIdRef.current += 1
    return value
  }

  const addExercise = (exercise) => {
    const newExercise = {
      id: makeId(),
      name: exercise.name,
      restSeconds: 90,
      note: '',
      supersetGroup: null,
      sets: [
        {
          id: makeId(),
          setType: 'Normal Set',
          weight: '',
          weightUnit: 'kg',
          repMode: 'reps',
          reps: '',
          repsMin: '',
          repsMax: '',
          completed: false,
        },
      ],
    }
    if (replaceExerciseId) {
      setWorkoutExercises((previous) => previous.map((item) => item.id === replaceExerciseId
        ? { ...newExercise, id: replaceExerciseId, supersetGroup: item.supersetGroup }
        : item))
      setReplaceExerciseId(null)
    } else {
      setWorkoutExercises((previous) => [...previous, newExercise])
    }
    setShowExerciseModal(false)
  }

  const addSet = (exerciseId) => {
    setWorkoutExercises((previous) =>
      previous.map((exercise) =>
        exercise.id === exerciseId
          ? {
              ...exercise,
              sets: [
                ...exercise.sets,
                {
                  id: makeId(),
                  setType: 'Normal Set',
                  weight: '',
                  weightUnit: 'kg',
                  repMode: 'reps',
                  reps: '',
                  repsMin: '',
                  repsMax: '',
                  completed: false,
                },
              ],
            }
          : exercise,
      ),
    )
  }

  const startRestTimer = (duration, context) => {
    const seconds = Math.max(0, Number(duration) || 0)
    window.clearTimeout(restTimerHideTimeoutRef.current)
    restTimerHideTimeoutRef.current = null
    setRestDuration(seconds)
    setRestRemaining(seconds)
    setRestRunning(seconds > 0)
    if (seconds > 0) {
      setIsRestTimerMounted(true)
      addNotification({
        type: 'rest-timer',
        title: 'Rest timer started',
        message: context,
        href: '/app/workout-log',
      })
    } else {
      hideRestTimer()
    }
  }

  const updateSet = (exerciseId, setId, field, value) => {
    setWorkoutExercises((previous) =>
      previous.map((exercise) =>
        exercise.id === exerciseId
          ? {
              ...exercise,
              sets: exercise.sets.map((set) =>
                set.id === setId
                  ? { ...set, [field]: value }
                  : set,
              ),
            }
          : exercise,
      ),
    )
    if (field === 'completed' && value) {
      const exercise = workoutExercises.find((item) => item.id === exerciseId)
      const duration = Number(exercise?.restSeconds) || restDuration
      startRestTimer(duration, `A ${duration}-second rest timer started after ${exercise?.name || 'your completed set'}.`)
    }
  }

  const removeExercise = (exerciseId) => {
    setWorkoutExercises((previous) =>
      previous.filter((exercise) => exercise.id !== exerciseId),
    )
  }

  const removeSet = (exerciseId, setId) => {
    setWorkoutExercises((previous) => previous.map((exercise) =>
      exercise.id === exerciseId
        ? { ...exercise, sets: exercise.sets.filter((set) => set.id !== setId) }
        : exercise,
    ))
  }

  const reorderExercise = (exerciseId, direction) => {
    setWorkoutExercises((previous) => {
      const index = previous.findIndex((exercise) => exercise.id === exerciseId)
      const nextIndex = index + direction
      if (index < 0 || nextIndex < 0 || nextIndex >= previous.length) return previous
      const copy = [...previous]
      const [item] = copy.splice(index, 1)
      copy.splice(nextIndex, 0, item)
      return copy
    })
  }

  const updateExercise = (exerciseId, patch) => {
    setWorkoutExercises((previous) => previous.map((exercise) =>
      exercise.id === exerciseId ? { ...exercise, ...patch } : exercise,
    ))
  }

  const toggleSuperset = (exerciseId) => {
    setWorkoutExercises((previous) => {
      const exercise = previous.find((item) => item.id === exerciseId)
      if (!exercise) return previous
      if (exercise.supersetGroup) {
        return previous.map((item) => item.supersetGroup === exercise.supersetGroup
          ? { ...item, supersetGroup: null }
          : item)
      }
      const index = previous.findIndex((item) => item.id === exerciseId)
      const neighbor = previous[index + 1]
      if (!neighbor) return previous
      const group = Math.max(0, ...previous.map((item) => item.supersetGroup || 0)) + 1
      return previous.map((item) => item.id === exerciseId || item.id === neighbor.id
        ? { ...item, supersetGroup: group }
        : item)
    })
  }

  const updateCompletionTiming = (field, value) => {
    if (field === 'date') {
      if (value && !isValidWorkoutDate(value)) {
        setWorkoutError('Workout date cannot be in the future.')
        return
      }
      setCompletionDate(value)
      setWorkoutError('')
    }

    const nextDate = field === 'date' ? value : completionDate
    const nextStart = field === 'start' ? value : completionStartTime
    const nextFinish = field === 'finish' ? value : completionFinishTime
    if (field === 'start') setCompletionStartTime(value)
    if (field === 'finish') setCompletionFinishTime(value)

    if (!durationManuallyEdited) {
      let startTimestamp = parseTimeValue(nextDate, nextStart)
      let finishTimestamp = parseTimeValue(nextDate, nextFinish)
      if (startTimestamp && finishTimestamp) {
        if (finishTimestamp < startTimestamp) finishTimestamp += 24 * 60 * 60 * 1000
        setCompletionDuration(secondsToDurationInput((finishTimestamp - startTimestamp) / 1000))
      }
    }
  }

  const completeWorkout = async () => {
    if (workoutExercises.length === 0) {
      return
    }
    setRestRunning(false)
    setRestRemaining(0)
    hideRestTimer()
    const finishTimestamp = editId && performedAt
      ? (Number(performedAt) || currentTimestamp())
      : currentTimestamp()
    const startTimestamp = startedAt || finishTimestamp - elapsedSeconds * 1000
    setCompletionDate(toLocalDateValue(finishTimestamp))
    setCompletionStartTime(toLocalTimeValue(startTimestamp))
    setCompletionFinishTime(toLocalTimeValue(finishTimestamp))
    setCompletionDuration(secondsToDurationInput(elapsedSeconds))
    setDurationManuallyEdited(false)
    setShowFinish(true)
  }

  const saveWorkoutRecord = async () => {
    if (savingRef.current) return
    savingRef.current = true
    setWorkoutError('')

    if (!completionDate) {
      setWorkoutError('Select a valid workout date.')
      savingRef.current = false
      return
    }
    if (!isValidWorkoutDate(completionDate)) {
      setWorkoutError(/^\d{4}-\d{2}-\d{2}$/.test(completionDate)
        ? 'Workout date cannot be in the future.'
        : 'Select a valid workout date.')
      savingRef.current = false
      return
    }
    if (!completionStartTime || !completionFinishTime) {
      setWorkoutError('Enter both a start time and finish time.')
      savingRef.current = false
      return
    }

    let startTimestamp = parseTimeValue(completionDate, completionStartTime)
    let finishTimestamp = parseTimeValue(completionDate, completionFinishTime)
    if (!startTimestamp || !finishTimestamp) {
      setWorkoutError('Enter valid date and time values.')
      savingRef.current = false
      return
    }
    if (finishTimestamp < startTimestamp) {
      finishTimestamp += 24 * 60 * 60 * 1000
    }

    const parsedDuration = parseDurationInput(completionDuration)
    if (parsedDuration === null) {
      setWorkoutError('Enter duration as HH:MM:SS, with valid minute and second values.')
      savingRef.current = false
      return
    }
    const durationSeconds = parsedDuration
    if (!durationManuallyEdited) {
      finishTimestamp = startTimestamp + durationSeconds * 1000
    }

    setElapsedSeconds(durationSeconds)
    setStartedAt(startTimestamp)

    const finishTime = finishTimestamp
    if (!editId && !saveKeyRef.current) {
      saveKeyRef.current = globalThis.crypto?.randomUUID?.()
        || `workout-${currentTimestamp()}-${nextIdRef.current}`
    }
    const workoutRecord = {
      name: workoutName.trim() || 'Workout Session',
      clientKey: editId ? null : saveKeyRef.current,
      performedDate: completionDate,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      workoutTimezoneOffsetMinutes: new Date(startTimestamp).getTimezoneOffset(),
      description: finishDescription,
      performedAt: startTimestamp,
      startAt: startTimestamp,
      finishedAt: finishTime,
      durationSeconds,
      gymLocation,
      exercises: workoutExercises,
    }
    const routineRecord = {
      name: workoutRecord.name,
      focus: 'General Fitness',
      description: finishDescription.trim(),
      daysPerWeek: 3,
      exercises: workoutExercises.map((exercise) => ({
        name: exercise.name,
        restSeconds: exercise.restSeconds ?? 90,
        note: exercise.note || '',
        supersetGroup: exercise.supersetGroup ?? null,
        weightUnit: exercise.sets[0]?.weightUnit || 'kg',
        sets: exercise.sets.map((set) => ({
          setType: set.setType || 'Normal Set',
          weight: set.weight ?? '',
          weightUnit: set.weightUnit || 'kg',
          repMode: set.repMode || 'reps',
          reps: set.reps ?? '',
          repsMin: set.repsMin ?? '',
          repsMax: set.repsMax ?? '',
        })),
      })),
    }
    setWorkoutError('')
    setIsSaving(true)
    try {
      let existingWorkouts = []
      let personalRecordLookupError = ''
      try {
        existingWorkouts = await listWorkouts(user.id)
      } catch (historyError) {
        personalRecordLookupError = historyError.message
      }

      if (editId) {
        const savedWorkout = await updateWorkout(editId, workoutRecord)
        addNotification({
          type: 'workout',
          title: 'Workout record edited',
          message: `${workoutRecord.name} was updated in your workout history.`,
          href: `/app/history?workoutId=${savedWorkout.id}`,
        })
        if (!personalRecordLookupError) {
          getPersonalRecords(existingWorkouts, workoutRecord, editId).forEach(({ name, weight }) => {
            addNotification({
              type: 'personal-record',
              title: 'Personal record achieved',
              message: `New best completed weight for ${name}: ${weight.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg.`,
              href: `/app/exercises?exercise=${encodeURIComponent(name)}`,
            })
          })
        }
        navigate(`/app/history?workoutId=${savedWorkout.id}`, {
          state: {
            workoutMessage: 'Workout updated successfully.',
            workoutWarning: personalRecordLookupError
              ? `Personal records could not be checked: ${personalRecordLookupError}`
              : '',
          },
        })
        return
      }
      const savedWorkout = await createWorkout(workoutRecord)
      addNotification({
        type: 'workout',
        title: 'Workout completed',
        message: `${workoutRecord.name} was completed and saved to your workout history.`,
        href: `/app/history?workoutId=${savedWorkout.id}`,
      })
      if (!personalRecordLookupError) {
        getPersonalRecords(existingWorkouts, workoutRecord).forEach(({ name, weight }) => {
          addNotification({
            type: 'personal-record',
            title: 'Personal record achieved',
            message: `New best completed weight for ${name}: ${weight.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg.`,
            href: `/app/exercises?exercise=${encodeURIComponent(name)}`,
          })
        })
      } else {
        setWorkoutError(`Workout saved, but personal records could not be checked: ${personalRecordLookupError}`)
      }
      if (saveAsRoutine) {
        const routines = await listRoutines()
        const matchingRoutine = routines.find((routine) => routine.name.trim().toLowerCase() === routineRecord.name.toLowerCase())
        let savedRoutine
        if (matchingRoutine) {
          savedRoutine = await updateRoutine(matchingRoutine.id, routineRecord)
          addNotification({
            type: 'routine',
            title: 'Routine updated',
            message: `${routineRecord.name} was updated from your saved workout.`,
            href: `/app/routines?routineId=${savedRoutine.id}`,
          })
          const { added, removed } = getRoutineExerciseChanges(matchingRoutine, savedRoutine)
          if (added.length > 0) {
            addNotification({
              type: 'routine',
              title: added.length === 1 ? 'Exercise added to routine' : 'Exercises added to routine',
              message: `${added.join(', ')} ${added.length === 1 ? 'was' : 'were'} added to ${savedRoutine.name}.`,
              href: `/app/routines?routineId=${savedRoutine.id}`,
            })
          }
          if (removed.length > 0) {
            addNotification({
              type: 'routine',
              title: removed.length === 1 ? 'Exercise removed from routine' : 'Exercises removed from routine',
              message: `${removed.join(', ')} ${removed.length === 1 ? 'was' : 'were'} removed from ${savedRoutine.name}.`,
              href: `/app/routines?routineId=${savedRoutine.id}`,
            })
          }
        } else {
          savedRoutine = await createRoutine(routineRecord)
          addNotification({
            type: 'routine',
            title: 'Routine created',
            message: `${routineRecord.name} was added to your routines.`,
            href: `/app/routines?routineId=${savedRoutine.id}`,
          })
        }
        setSavedMessage(matchingRoutine
          ? 'Workout saved and matching routine updated.'
          : 'Workout and routine saved successfully!')
      } else {
        setSavedMessage('Workout saved successfully!')
      }
      setWorkoutName('')
      setPerformedAt(null)
      setWorkoutExercises([])
      setIsWorkoutStarted(false)
      setStartedAt(null)
      setShowFinish(false)
      setSaveAsRoutine(false)
      saveKeyRef.current = ''
    } catch (error) {
      setWorkoutError(error.message)
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }

  const totalSets = workoutExercises.reduce(
    (total, exercise) => total + exercise.sets.length,
    0,
  )
  const completedSets = workoutExercises.reduce(
    (total, exercise) => total + exercise.sets.filter((set) => set.completed).length,
    0,
  )
  const liveVolume = workoutExercises.reduce((total, exercise) =>
    total + exercise.sets.reduce((exerciseTotal, set) => {
      if (!set.completed) return exerciseTotal
      const reps = set.repMode === 'range'
        ? (Number(set.repsMax) || Number(set.repsMin) || 0)
        : (Number(set.reps) || 0)
      const weight = Number(set.weight) || 0
      const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
      return exerciseTotal + weightKg * reps
    }, 0),
  0)
  const liveReps = workoutExercises.reduce((total, exercise) =>
    total + exercise.sets.reduce((sum, set) => {
      if (!set.completed) return sum
      return sum + (set.repMode === 'range'
        ? (Number(set.repsMax) || Number(set.repsMin) || 0)
        : (Number(set.reps) || 0))
    }, 0),
  0)
  const formatDuration = (seconds) => `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  const filteredAvailableExercises = availableExercises.filter((exercise) => {
    const searchMatches = exercise.name.toLowerCase().includes(exerciseSearch.toLowerCase())
    const equipmentMatches = selectedEquipment === 'All Equipment' || exercise.equipment === selectedEquipment
    const muscleMatches = selectedMuscle === 'All Muscles'
      || exercise.primaryMuscle === selectedMuscle
      || exercise.muscleGroup === selectedMuscle
      || exercise.secondaryMuscles?.includes(selectedMuscle)
    return searchMatches && equipmentMatches && muscleMatches
  })

  const startRoutine = (routine) => {
    setWorkoutName(routine.name)
    setWorkoutExercises(routine.exercises.map((exercise) => {
      const name = typeof exercise === 'string' ? exercise : exercise.name
      const plannedSets = typeof exercise === 'string'
        ? [{ setType: 'Normal Set', weight: '', weightUnit: 'kg', repMode: 'reps', reps: '', repsMin: '', repsMax: '', completed: false }]
        : (exercise.sets?.length ? exercise.sets : [{ setType: 'Normal Set', weight: '', weightUnit: 'kg', repMode: 'reps', reps: '', repsMin: '', repsMax: '', completed: false }])
      return {
        id: makeId(),
        name,
        restSeconds: typeof exercise === 'string' ? 90 : (exercise.restSeconds ?? 90),
        note: typeof exercise === 'string' ? '' : (exercise.note || ''),
        supersetGroup: typeof exercise === 'string' ? null : (exercise.supersetGroup ?? null),
        sets: plannedSets.map((set) => ({
          id: makeId(),
          setType: set.setType || 'Normal Set',
          weight: set.weight ?? '',
          weightUnit: set.weightUnit || exercise.weightUnit || 'kg',
          repMode: set.repMode || 'reps',
          reps: set.reps ?? '',
          repsMin: set.repsMin ?? '',
          repsMax: set.repsMax ?? '',
          completed: false,
        })),
      }
    }))
    setStartedAt(currentTimestamp())
    setElapsedSeconds(0)
    setIsWorkoutStarted(true)
    addNotification({
      type: 'workout',
      title: 'Workout started',
      message: `${routine.name} was started from your routines.`,
      href: '/app/workout-log',
    })
  }

  return (
    <div className={`logger-page${isRestTimerMounted ? ' has-floating-rest-timer' : ''}`}>
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">TRAINING SESSION</span>
          <h1>Workout Logger</h1>
          <p>Record your exercises and track your workout performance.</p>
        </div>
      </div>

      {savedMessage && (
        <div className="success-message">
          <CheckCircle2 size={18} />
          {savedMessage}
          <button onClick={() => setSavedMessage('')}>
            <X size={16} />
          </button>
        </div>
      )}

      {workoutError && !showFinish && <div className="workout-error" role="alert">{workoutError}</div>}
      {isLoadingWorkout && <p className="workout-status" role="status">Loading workout...</p>}

      <div className="logger-summary">
        <div className="logger-summary-item">
          <Dumbbell size={20} />
          <div>
            <strong>{workoutExercises.length}</strong>
            <span>Exercises</span>
          </div>
        </div>

        <div className="logger-summary-item">
          <Clock size={20} />
          <div>
            <strong>{isWorkoutStarted ? formatDuration(elapsedSeconds) : '00:00:00'}</strong>
            <span>Duration</span>
          </div>
        </div>
        <div className="logger-summary-item">
          <Weight size={20} />
          <div><strong>{liveVolume.toLocaleString()} kg</strong><span>Completed Volume</span></div>
        </div>
        <div className="logger-summary-item">
          <CheckCircle2 size={20} />
          <div><strong>{completedSets} / {totalSets}</strong><span>Completed Sets</span></div>
        </div>
      </div>

      <div className="workout-session-card">
        <div className="session-header">
          <div>
            <span className="section-eyebrow">CURRENT SESSION</span>
            <h2>{editId ? 'Edit Workout' : isWorkoutStarted ? 'Workout in Progress' : 'New Workout'}</h2>
          </div>

          <span className={`session-status ${isWorkoutStarted ? 'active' : ''}`}>
              {editId ? 'EDITING' : isWorkoutStarted ? 'IN PROGRESS' : 'NOT STARTED'}
          </span>
        </div>

        <label className="logger-label" htmlFor="workout-name">
          Workout Name
        </label>

        <input
          id="workout-name"
          className="logger-input"
          type="text"
          placeholder="e.g. Upper Body Strength"
          value={workoutName}
          onChange={(event) => setWorkoutName(event.target.value)}
        />

        {!isWorkoutStarted ? (
          <div className="start-workout-options">
            <button
              className="primary-button start-workout-button"
              onClick={() => {
                setStartedAt(currentTimestamp())
                setElapsedSeconds(0)
                setIsWorkoutStarted(true)
                addNotification({
                  type: 'workout',
                  title: 'Workout started',
                  message: `${workoutName.trim() || 'Workout session'} was started.`,
                  href: '/app/workout-log',
                })
              }}
            >
              <Play size={18} />
              Start Empty Workout
            </button>
            {savedRoutines.length > 0 && (
              <div className="routine-start-list">
                <span>Or start from a routine</span>
                {savedRoutines.map((routine) => (
                  <button type="button" key={routine.id} onClick={() => startRoutine(routine)}>
                    <Dumbbell size={16} />
                    {routine.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {isWorkoutStarted && isRestTimerMounted && (
              <div
                className={`active-rest-timer ${restRemaining > 0 ? 'is-visible' : 'is-hiding'}`}
                role="group"
                aria-label="Rest timer"
              >
                <div>
                  <span>Rest Timer</span>
                  <strong>{formatDuration(restRemaining)}</strong>
                </div>
                <input
                  id="rest-duration"
                  type="number"
                  min="0"
                  max="3600"
                  value={restDuration}
                  onChange={(event) => setRestDuration(Number(event.target.value) || 0)}
                  aria-label="Rest duration in seconds"
                />
                <button
                  type="button"
                  onClick={() => startRestTimer(restDuration, `A ${restDuration}-second rest timer was started.`)}
                >
                  {restRunning ? 'Restart' : 'Start'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (restRunning && restRemaining > 0) {
                      addNotification({
                        type: 'rest-timer',
                        title: 'Rest timer paused',
                        message: 'Your rest timer was paused before it finished.',
                        href: '/app/workout-log',
                      })
                    }
                    setRestRunning(false)
                  }}
                  disabled={!restRunning}
                >
                  Pause
                </button>
                <button
                  type="button"
                  onClick={() => setRestRunning(true)}
                  disabled={restRunning || restRemaining <= 0}
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (restRemaining > 0) {
                      addNotification({
                        type: 'rest-timer',
                        title: 'Rest timer skipped',
                        message: 'You skipped the remaining rest period.',
                        href: '/app/workout-log',
                      })
                    }
                    setRestRunning(false)
                    setRestRemaining(0)
                    hideRestTimer()
                  }}
                  disabled={restRemaining <= 0}
                >
                  Skip
                </button>
              </div>
            )}
            <div className="logger-exercise-list">
              {workoutExercises.map((exercise, index) => (
                <div className="logger-exercise-card" key={exercise.id}>
                  <div className="logger-exercise-header">
                    <div>
                      <span className="exercise-number">
                        EXERCISE {String(index + 1).padStart(2, '0')}
                      </span>
                      <h3>{exercise.name}</h3>
                    </div>

                    <div className="active-exercise-actions">
                      {exercise.supersetGroup && <span className="superset-tag">Superset {exercise.supersetGroup}</span>}
                      <button type="button" onClick={() => reorderExercise(exercise.id, -1)} disabled={index === 0}>↑</button>
                      <button type="button" onClick={() => reorderExercise(exercise.id, 1)} disabled={index === workoutExercises.length - 1}>↓</button>
                      <button type="button" onClick={() => toggleSuperset(exercise.id)}>Superset</button>
                      <button type="button" onClick={() => { setReplaceExerciseId(exercise.id); setShowExerciseModal(true) }}>Replace</button>
                      <button
                        className="routine-delete"
                        onClick={() => removeExercise(exercise.id)}
                        aria-label={`Remove ${exercise.name}`}
                      ><Trash2 size={17} /></button>
                    </div>
                  </div>

                  <div className="set-table">
                    <div className="set-table-header">
                      <span>SET</span>
                      <span>TYPE</span>
                      <span>WEIGHT</span>
                      <span>REPS</span>
                      <span>DONE</span>
                    </div>

                    {exercise.sets.map((set, setIndex) => (
                      <div className="set-table-row" key={set.id}>
                        <span>{setIndex + 1}</span>
                        <select value={set.setType || 'Normal Set'} onChange={(event) => updateSet(exercise.id, set.id, 'setType', event.target.value)}>
                          <option>Warm-up Set</option><option>Normal Set</option><option>Failure Set</option><option>Drop Set</option>
                        </select>
                        <div className="weight-input">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            placeholder="0"
                            value={set.weight}
                            onChange={(event) => updateSet(exercise.id, set.id, 'weight', event.target.value)}
                          />
                          <select value={set.weightUnit || 'kg'} onChange={(event) => updateSet(exercise.id, set.id, 'weightUnit', event.target.value)}>
                            <option value="kg">KG</option><option value="lbs">LBS</option>
                          </select>
                        </div>

                        <div className="reps-input">
                          <select value={set.repMode || 'reps'} onChange={(event) => updateSet(exercise.id, set.id, 'repMode', event.target.value)}>
                            <option value="reps">Reps</option><option value="range">Range</option>
                          </select>
                          {(set.repMode || 'reps') === 'range' ? (
                            <>
                              <input type="number" min="0" placeholder="Min" value={set.repsMin} onChange={(event) => updateSet(exercise.id, set.id, 'repsMin', event.target.value)} />
                              <input type="number" min="0" placeholder="Max" value={set.repsMax} onChange={(event) => updateSet(exercise.id, set.id, 'repsMax', event.target.value)} />
                            </>
                          ) : (
                            <input type="number" min="0" placeholder="Reps" value={set.reps} onChange={(event) => updateSet(exercise.id, set.id, 'reps', event.target.value)} />
                          )}
                        </div>

                        <input
                          type="checkbox"
                          checked={set.completed}
                          onChange={(event) =>
                            updateSet(
                              exercise.id,
                              set.id,
                              'completed',
                              event.target.checked,
                            )
                          }
                        />
                        <button type="button" className="remove-set-button" onClick={() => removeSet(exercise.id, set.id)}>Remove Set</button>
                      </div>
                    ))}
                  </div>

                  <div className="active-exercise-options">
                    <label>Rest after set (seconds)
                      <input type="number" min="0" max="3600" value={exercise.restSeconds ?? 90} onChange={(event) => updateExercise(exercise.id, { restSeconds: Number(event.target.value) || 0 })} />
                    </label>
                    <label>Exercise note
                      <textarea rows="2" maxLength={500} value={exercise.note || ''} onChange={(event) => updateExercise(exercise.id, { note: event.target.value })} />
                    </label>
                  </div>

                  <button
                    className="add-set-button"
                    onClick={() => addSet(exercise.id)}
                  >
                    <Plus size={15} />
                    Add Set
                  </button>
                </div>
              ))}
            </div>

            <button
              className="add-exercise-button"
              onClick={() => setShowExerciseModal(true)}
            >
              <Plus size={18} />
              Add Exercise
            </button>

            <button
              className="primary-button complete-workout-button"
              onClick={completeWorkout}
              disabled={isSaving || workoutExercises.length === 0}
            >
              <CheckCircle2 size={18} />
              {isSaving ? 'Saving...' : editId ? 'Save Changes' : 'Complete Workout'}
            </button>
          </>
        )}
      </div>

      {showExerciseModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowExerciseModal(false)}
        >
          <div
            className="routine-modal logger-exercise-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="section-eyebrow">EXERCISE LIBRARY</span>
                <h2>Add Exercise</h2>
              </div>

              <button
                className="modal-close"
                onClick={() => setShowExerciseModal(false)}
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <input
              className="routine-input"
              type="search"
              placeholder="Search exercises..."
              value={exerciseSearch}
              onChange={(event) => setExerciseSearch(event.target.value)}
            />
            <div className="exercise-filter-section">
              <FilterDropdown
                label="All Equipment"
                selectedLabel={selectedEquipment === 'All Equipment' ? '' : selectedEquipment}
                options={equipmentFilters}
                onSelect={setSelectedEquipment}
              />
              <FilterDropdown
                label="All Muscles"
                selectedLabel={selectedMuscle === 'All Muscles' ? '' : selectedMuscle}
                options={['All Muscles', ...muscleFilterGroups.map((group) => ({
                  label: group.label,
                  value: group.label,
                  values: group.muscles,
                }))]}
                onSelect={setSelectedMuscle}
              />
            </div>
            <div className="logger-exercise-options">
              {filteredAvailableExercises.map((exercise) => (
                <button
                  className="logger-exercise-option"
                  key={`${exercise.isCustom ? 'custom' : 'catalog'}-${exercise.id}`}
                  onClick={() => addExercise(exercise)}
                >
                  <img
                    className="logger-exercise-thumb"
                    src={exercise.image || exerciseImages[exercise.name] || exerciseImageFallback}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = exerciseImageFallback
                    }}
                  />
                  <div>
                    <strong>{exercise.name}</strong>
                    <span>{exercise.muscleGroup}</span>
                  </div>
                  <Plus size={18} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {showFinish && (
        <div className="modal-overlay" onClick={() => setShowFinish(false)}>
          <div className="routine-modal workout-summary-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div><span className="section-eyebrow">SESSION COMPLETE</span><h2>{workoutName.trim() || 'Workout Session'}</h2></div>
              <button className="modal-close" onClick={() => setShowFinish(false)}><X size={20} /></button>
            </div>
            <section className="completion-section">
              <div className="completion-section-heading">
                <span className="section-eyebrow">WORKOUT INFORMATION</span>
                <h3>Session Details</h3>
              </div>
              <div className="completion-field-grid">
                <div className="completion-field completion-field-full">
                  <label htmlFor="completion-title">Workout Title</label>
                  <input id="completion-title" className="routine-input" value={workoutName} maxLength={100} onChange={(event) => setWorkoutName(event.target.value)} />
                </div>
                <div className="completion-field completion-field-full">
                  <label htmlFor="finish-description">How did your workout go?</label>
                  <textarea id="finish-description" className="routine-input" rows="3" maxLength={1000} value={finishDescription} onChange={(event) => setFinishDescription(event.target.value)} placeholder="Add a short workout description..." />
                </div>
                <div className="completion-field">
                  <label htmlFor="completion-date">Workout Date</label>
                  <input id="completion-date" className="routine-input" type="date" max={getLocalDateValue()} value={completionDate} onChange={(event) => updateCompletionTiming('date', event.target.value)} />
                </div>
                <div className="completion-field">
                  <label htmlFor="gym-location">Gym Location</label>
                  <input id="gym-location" className="routine-input" maxLength={200} value={gymLocation} onChange={(event) => setGymLocation(event.target.value)} placeholder="e.g. Downtown Gym" />
                </div>
              </div>
            </section>
            {workoutError && <div className="workout-error" role="alert">{workoutError}</div>}

            <section className="completion-section">
              <div className="completion-section-heading">
                <span className="section-eyebrow">WORKOUT TIMING</span>
                <h3>Timing</h3>
              </div>
              <div className="completion-field-grid completion-timing-grid">
                <div className="completion-field">
                  <label htmlFor="completion-start">Start Time</label>
                  <input id="completion-start" className="routine-input" type="time" value={completionStartTime} onChange={(event) => updateCompletionTiming('start', event.target.value)} />
                </div>
                <div className="completion-field">
                  <label htmlFor="completion-finish">Finish Time</label>
                  <input id="completion-finish" className="routine-input" type="time" value={completionFinishTime} onChange={(event) => updateCompletionTiming('finish', event.target.value)} />
                </div>
                <div className="completion-field">
                  <label htmlFor="completion-duration">Duration (HH:MM:SS)</label>
                  <input
                    id="completion-duration"
                    className="routine-input"
                    type="text"
                    inputMode="numeric"
                    value={completionDuration}
                    onChange={(event) => {
                      setDurationManuallyEdited(true)
                      setCompletionDuration(event.target.value)
                    }}
                  />
                </div>
              </div>
            </section>

            <section className="completion-section">
              <div className="completion-section-heading">
                <span className="section-eyebrow">WORKOUT SUMMARY</span>
                <h3>Results</h3>
              </div>
              <div className="workout-summary-grid">
                <div><span>Total Volume</span><strong>{liveVolume.toLocaleString()} kg</strong></div>
                <div><span>Completed Sets</span><strong>{completedSets}</strong></div>
                <div><span>Completed Reps</span><strong>{liveReps}</strong></div>
                <div><span>Duration</span><strong>{completionDuration || '00:00:00'}</strong></div>
              </div>
            </section>
            {!editId && (
              <label className="save-routine-option">
                <input
                  type="checkbox"
                  checked={saveAsRoutine}
                  onChange={(event) => setSaveAsRoutine(event.target.checked)}
                />
                <span>Save this workout as a routine for later</span>
              </label>
            )}
            <div className="workout-summary-actions">
              <button type="button" className="secondary-button" onClick={() => {
                if (window.confirm('Discard this workout? This cannot be undone.')) {
                  if (isWorkoutStarted || workoutExercises.length > 0) {
                    addNotification({
                      type: 'workout',
                      title: 'Workout discarded',
                      message: `${workoutName.trim() || 'Workout session'} was discarded and was not saved to history.`,
                      href: '/app/workout-log',
                    })
                  }
                  setShowFinish(false)
                  setWorkoutExercises([])
                  setWorkoutName('')
                  setSaveAsRoutine(false)
                  setIsWorkoutStarted(false)
                  setStartedAt(null)
                  setRestRunning(false)
                  setRestRemaining(0)
                  hideRestTimer()
                }
              }}>Discard Workout</button>
              <button type="button" className="primary-button" disabled={isSaving} onClick={saveWorkoutRecord}>
                {isSaving ? 'Saving...' : 'Save to History'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default WorkoutLogger
