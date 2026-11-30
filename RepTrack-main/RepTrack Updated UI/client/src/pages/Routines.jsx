import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Plus,
  Search,
  ClipboardList,
  Dumbbell,
  CalendarDays,
  Trash2,
  X,
  Eye,
  Play,
  Pencil,
} from 'lucide-react'

import { exercises, exerciseImages, exerciseImageFallback, equipmentFilters, muscleFilterGroups } from '../data/exerciseData'
import { useAuth } from '../useAuth'
import { createRoutine, deleteRoutine, listRoutines, updateRoutine } from '../services/routineStorage'
import { listCustomExercises } from '../services/exerciseStorage'
import { getRoutineExerciseChanges } from '../services/routineExerciseChanges'
import FilterDropdown from '../components/FilterDropdown'
import { useNotifications } from '../useNotifications'

function Routines() {
  const { user } = useAuth()
  const { addNotification } = useNotifications()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedRoutineId = searchParams.get('routineId')
  const [routines, setRoutines] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [availableExercises, setAvailableExercises] = useState(exercises)
  const [searchTerm, setSearchTerm] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [selectedRoutine, setSelectedRoutine] = useState(null)
  const [editingRoutineId, setEditingRoutineId] = useState(null)
  const [selectionSearch, setSelectionSearch] = useState('')
  const [selectedEquipment, setSelectedEquipment] = useState('All Equipment')
  const [selectedMuscle, setSelectedMuscle] = useState('All Muscles')

  const [formData, setFormData] = useState({
    name: '',
    focus: '',
    description: '',
    daysPerWeek: '3',
    exercises: [],
  })

  useEffect(() => {
    let active = true
    const loadRoutines = async () => {
      setIsLoading(true)
      setError('')
      try {
        const legacyKey = `repTrackRoutines:${user.id}`
        const legacy = JSON.parse(localStorage.getItem(legacyKey) || 'null')
        if (Array.isArray(legacy) && legacy.length > 0) {
          for (const routine of legacy) {
            await createRoutine(routine).catch(() => null)
          }
          localStorage.removeItem(legacyKey)
        }
        const [records, customExercises] = await Promise.all([listRoutines(), listCustomExercises()])
        if (active) {
          setRoutines(records)
          setAvailableExercises([...exercises, ...customExercises])
          if (requestedRoutineId) {
            const requestedRoutine = records.find((routine) => String(routine.id) === requestedRoutineId)
            if (requestedRoutine) setSelectedRoutine(requestedRoutine)
            else {
              setSelectedRoutine(null)
              setError('That routine is no longer available.')
            }
          } else {
            setSelectedRoutine(null)
          }
        }
      } catch (loadError) {
        if (active) setError(loadError.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }
    loadRoutines()
    return () => {
      active = false
    }
  }, [user.id, requestedRoutineId])

  const filteredRoutines = useMemo(() => {
    return routines.filter((routine) => {
      const search = searchTerm.toLowerCase()

      return (
        routine.name.toLowerCase().includes(search) ||
        routine.focus.toLowerCase().includes(search)
      )
    })
  }, [routines, searchTerm])

  const handleExerciseChange = (exerciseName) => {
    setFormData((previous) => {
      const alreadySelected = previous.exercises.some((exercise) => exercise.name === exerciseName)

      return {
        ...previous,
        exercises: alreadySelected
          ? previous.exercises.filter((exercise) => exercise.name !== exerciseName)
          : [...previous.exercises, {
              name: exerciseName,
              restSeconds: 90,
              weightUnit: 'kg',
              repMode: 'reps',
              sets: [{ setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '' }],
              note: '',
            }],
      }
    })
  }

  const selectionFilteredExercises = useMemo(() => availableExercises.filter((exercise) => {
    const searchMatches = exercise.name.toLowerCase().includes(selectionSearch.toLowerCase())
    const equipmentMatches = selectedEquipment === 'All Equipment' || exercise.equipment === selectedEquipment
    const muscleMatches = selectedMuscle === 'All Muscles'
      || exercise.primaryMuscle === selectedMuscle
      || exercise.muscleGroup === selectedMuscle
      || exercise.secondaryMuscles?.includes(selectedMuscle)
    return searchMatches && equipmentMatches && muscleMatches
  }), [availableExercises, selectionSearch, selectedEquipment, selectedMuscle])

  const imageForRoutineExercise = (routineExercise) => {
    const name = typeof routineExercise === 'string' ? routineExercise : routineExercise.name
    const libraryExercise = availableExercises.find((exercise) => exercise.name === name)
    return (typeof routineExercise === 'string' ? '' : routineExercise.image)
      || libraryExercise?.image
      || exerciseImages[name]
      || exerciseImageFallback
  }

  const updateExercise = (exerciseName, patch) => {
    setFormData((previous) => ({
      ...previous,
      exercises: previous.exercises.map((exercise) =>
        exercise.name === exerciseName ? { ...exercise, ...patch } : exercise,
      ),
    }))
  }

  const updateSet = (exerciseName, setIndex, patch) => {
    setFormData((previous) => ({
      ...previous,
      exercises: previous.exercises.map((exercise) => exercise.name === exerciseName
        ? {
            ...exercise,
            sets: exercise.sets.map((set, index) => index === setIndex ? { ...set, ...patch } : set),
          }
        : exercise),
    }))
  }

  const reorderExercise = (index, direction) => {
    setFormData((previous) => {
      const nextIndex = index + direction
      if (nextIndex < 0 || nextIndex >= previous.exercises.length) return previous
      const exercisesCopy = [...previous.exercises]
      const [item] = exercisesCopy.splice(index, 1)
      exercisesCopy.splice(nextIndex, 0, item)
      return { ...previous, exercises: exercisesCopy }
    })
  }

  const routineStats = useMemo(() => {
    let totalSets = 0
    let totalReps = 0
    let volume = 0
    formData.exercises.forEach((exercise) => {
      exercise.sets.forEach((set) => {
        totalSets += 1
        const weight = Number(set.weight) || 0
        const reps = set.repMode === 'range'
          ? ((Number(set.repsMin) || 0) + (Number(set.repsMax) || 0)) / 2
          : Number(set.reps) || 0
        if (reps > 0) totalReps += reps
        const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
        if (weight > 0 && reps > 0) volume += weightKg * reps
      })
    })
    return { totalSets, totalReps, volume, exerciseCount: formData.exercises.length }
  }, [formData.exercises])

  const handleCreateRoutine = async (event) => {
    event.preventDefault()

    if (!formData.name.trim() || formData.exercises.length === 0) {
      return
    }

    const newRoutine = {
      name: formData.name.trim(),
      focus: formData.focus.trim() || 'General Fitness',
      description: formData.description.trim(),
      daysPerWeek: Number(formData.daysPerWeek),
      exercises: formData.exercises,
    }

    setError('')
    const previousRoutine = editingRoutineId
      ? routines.find((routine) => String(routine.id) === String(editingRoutineId))
      : null
    try {
      const wasEditing = Boolean(editingRoutineId)
      const savedRoutine = editingRoutineId
        ? await updateRoutine(editingRoutineId, newRoutine)
        : await createRoutine(newRoutine)
      addNotification({
        type: 'routine',
        title: wasEditing ? 'Routine updated' : 'Routine created',
        message: wasEditing
          ? `${savedRoutine.name} was updated in your routines.`
          : `${savedRoutine.name} was added to your routines.`,
        href: `/app/routines?routineId=${savedRoutine.id}`,
      })
      if (previousRoutine) {
        const { added: addedNames, removed: removedNames } = getRoutineExerciseChanges(previousRoutine, savedRoutine)
        const routineHref = `/app/routines?routineId=${savedRoutine.id}`
        if (addedNames.length > 0) {
          addNotification({
            type: 'routine',
            title: addedNames.length === 1 ? 'Exercise added to routine' : 'Exercises added to routine',
            message: `${addedNames.join(', ')} ${addedNames.length === 1 ? 'was' : 'were'} added to ${savedRoutine.name}.`,
            href: routineHref,
          })
        }
        if (removedNames.length > 0) {
          addNotification({
            type: 'routine',
            title: removedNames.length === 1 ? 'Exercise removed from routine' : 'Exercises removed from routine',
            message: `${removedNames.join(', ')} ${removedNames.length === 1 ? 'was' : 'were'} removed from ${savedRoutine.name}.`,
            href: routineHref,
          })
        }
      }
      setRoutines((previous) => editingRoutineId
        ? previous.map((routine) => routine.id === editingRoutineId ? savedRoutine : routine)
        : [savedRoutine, ...previous])
      setFormData({
        name: '',
        focus: '',
        description: '',
        daysPerWeek: '3',
        exercises: [],
      })
      setEditingRoutineId(null)
      setShowModal(false)
    } catch (saveError) {
      setError(saveError.message)
    }
  }

  const handleDeleteRoutine = async (routineId) => {
    setError('')
    const deletedRoutine = routines.find((routine) => String(routine.id) === String(routineId))
    try {
      await deleteRoutine(routineId)
    } catch (deleteError) {
      setError(deleteError.message)
      return
    }
    addNotification({
      type: 'routine',
      title: 'Routine deleted',
      message: `${deletedRoutine?.name || 'Your routine'} was removed from your routines.`,
      href: '/app/routines',
    })
    setRoutines((previous) =>
      previous.filter((routine) => routine.id !== routineId),
    )

    closeSelectedRoutine()
  }

  const closeSelectedRoutine = () => {
    setSelectedRoutine(null)
    if (searchParams.has('routineId')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('routineId')
      setSearchParams(nextParams, { replace: true })
    }
  }

  const startRoutine = (routine) => {
    addNotification({
      type: 'workout',
      title: 'Workout started',
      message: `${routine.name} was started from your routines.`,
      href: '/app/workout-log',
    })
    navigate('/app/workout-log', { state: { routine } })
  }

  const openRoutineEditor = (routine) => {
    setEditingRoutineId(routine.id)
    setFormData({
      name: routine.name,
      focus: routine.focus || '',
      description: routine.description || '',
      daysPerWeek: String(routine.daysPerWeek || 3),
      exercises: (routine.exercises || []).map((exercise) =>
        typeof exercise === 'string'
          ? { name: exercise, restSeconds: 90, weightUnit: 'kg', repMode: 'reps', sets: [{ setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '' }], note: '' }
          : {
              ...exercise,
              restSeconds: exercise.restSeconds ?? 90,
              weightUnit: exercise.weightUnit || 'kg',
              repMode: exercise.repMode || 'reps',
              sets: Array.isArray(exercise.sets) && exercise.sets.length
                ? exercise.sets
                : [{ setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '' }],
              note: exercise.note || '',
            },
      ),
    })
    setShowModal(true)
  }

  return (
    <div className="routines-page">
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">TRAINING PLANS</span>
          <h1>Workout Routines</h1>
          <p>Build and organize your personal workout plans.</p>
        </div>

        <button
          className="primary-button"
          onClick={() => {
            setEditingRoutineId(null)
            setFormData({ name: '', focus: '', description: '', daysPerWeek: '3', exercises: [] })
            setShowModal(true)
          }}
        >
          <Plus size={18} />
          Create Routine
        </button>
      </div>

      {error && <div className="workout-error" role="alert">{error}</div>}
      {isLoading && <p className="workout-status" role="status">Loading your routines...</p>}

      <div className="routine-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search routines..."
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <span className="routine-count">
          {filteredRoutines.length} routines
        </span>
      </div>

      <div className="routine-grid">
        {filteredRoutines.length > 0 ? (
          filteredRoutines.map((routine) => (
            <div className="routine-card" key={routine.id}>
              <div className="routine-card-header">
                <div className="routine-icon">
                  <ClipboardList size={23} />
                </div>

                <button
                  className="routine-delete"
                  onClick={() => handleDeleteRoutine(routine.id)}
                  aria-label={`Delete ${routine.name}`}
                >
                  <Trash2 size={17} />
                </button>
              </div>

              <h3>{routine.name}</h3>
              <p className="routine-focus">{routine.focus}</p>
              {routine.description && (
                <p className="routine-description">{routine.description}</p>
              )}

              <div className="routine-information">
                <div>
                  <Dumbbell size={17} />
                  <span>{routine.exercises.length} exercises</span>
                </div>

                <div>
                  <CalendarDays size={17} />
                  <span>{routine.daysPerWeek} days/week</span>
                </div>
              </div>

              <button
                className="view-routine-button"
                onClick={() => setSelectedRoutine(routine)}
              >
                <Eye size={17} />
                View Routine
              </button>
              <button
                className="view-routine-button"
                onClick={() => openRoutineEditor(routine)}
              >
                <Pencil size={17} />
                Edit Routine
              </button>
            </div>
          ))
        ) : !isLoading ? (
          <div className="empty-state">
            <ClipboardList size={35} />
            <h3>No routines found</h3>
            <p>Try another search or create a new workout routine.</p>
          </div>
        ) : null}
      </div>

      {showModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowModal(false)}
        >
          <div
            className="routine-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="section-eyebrow">NEW TRAINING PLAN</span>
                <h2>{editingRoutineId ? 'Edit Routine' : 'Create Routine'}</h2>
              </div>

              <button
                className="modal-close"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateRoutine}>
              <label htmlFor="routine-name">Routine Name</label>
              <input
                id="routine-name"
                className="routine-input"
                type="text"
                placeholder="e.g. Upper Body Day"
                value={formData.name}
                onChange={(event) =>
                  setFormData({
                    ...formData,
                    name: event.target.value,
                  })
                }
                required
              />

              <label htmlFor="routine-focus">Muscle Focus</label>
              <input
                id="routine-focus"
                className="routine-input"
                type="text"
                placeholder="e.g. Chest, Back, Shoulders"
                value={formData.focus}
                onChange={(event) =>
                  setFormData({
                    ...formData,
                    focus: event.target.value,
                  })
                }
              />

              <label htmlFor="routine-description">Routine Description</label>
              <textarea
                id="routine-description"
                className="routine-input"
                rows="3"
                maxLength={1000}
                placeholder="Describe the purpose or goal of this routine"
                value={formData.description}
                onChange={(event) => setFormData({ ...formData, description: event.target.value })}
              />

              <label htmlFor="routine-days">Training Days Per Week</label>
              <select
                id="routine-days"
                className="routine-input"
                value={formData.daysPerWeek}
                onChange={(event) =>
                  setFormData({
                    ...formData,
                    daysPerWeek: event.target.value,
                  })
                }
              >
                {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                  <option key={day} value={day}>
                    {day} {day === 1 ? 'day' : 'days'}
                  </option>
                ))}
              </select>

              <label>Select Exercises</label>
              <div className="routine-exercise-filters">
                <input
                  className="routine-input"
                  type="search"
                  placeholder="Search exercises..."
                  value={selectionSearch}
                  onChange={(event) => setSelectionSearch(event.target.value)}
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
              </div>
              <div className="exercise-selection">
                {selectionFilteredExercises.map((exercise) => (
                  <label className="exercise-option" key={`${exercise.isCustom ? 'custom' : 'catalog'}-${exercise.id}`}>
                    <input
                      type="checkbox"
                      checked={formData.exercises.some((selected) => selected.name === exercise.name)}
                      onChange={() => handleExerciseChange(exercise.name)}
                    />
                    <img
                      className="routine-exercise-thumb"
                      src={exercise.image || exerciseImages[exercise.name] || exerciseImageFallback}
                      alt=""
                      onError={(event) => {
                        event.currentTarget.onerror = null
                        event.currentTarget.src = exerciseImageFallback
                      }}
                    />
                    <span>{exercise.name}</span>
                    <small>{exercise.primaryMuscle || exercise.muscleGroup} · {exercise.equipment}</small>
                  </label>
                ))}
              </div>

              {formData.exercises.length > 0 && (
                <div className="configured-routine-exercises">
                  <div className="routine-stats-grid">
                    <div><span>Exercises</span><strong>{routineStats.exerciseCount}</strong></div>
                    <div><span>Planned sets</span><strong>{routineStats.totalSets}</strong></div>
                    <div><span>Planned reps</span><strong>{routineStats.totalReps || '—'}</strong></div>
                    <div><span>Estimated volume</span><strong>{routineStats.volume ? `${routineStats.volume.toLocaleString()} kg` : '—'}</strong></div>
                  </div>
                  {formData.exercises.map((exercise, exerciseIndex) => (
                    <article className="routine-configured-exercise" key={exercise.name}>
                      <div className="routine-configured-header">
                        <div className="routine-configured-title">
                          <img
                            src={imageForRoutineExercise(exercise)}
                            alt=""
                            onError={(event) => {
                              event.currentTarget.onerror = null
                              event.currentTarget.src = exerciseImageFallback
                            }}
                          />
                          <strong>{exerciseIndex + 1}. {exercise.name}</strong>
                        </div>
                        <div>
                          <button type="button" disabled={exerciseIndex === 0} onClick={() => reorderExercise(exerciseIndex, -1)}>↑</button>
                          <button type="button" disabled={exerciseIndex === formData.exercises.length - 1} onClick={() => reorderExercise(exerciseIndex, 1)}>↓</button>
                          <button type="button" onClick={() => handleExerciseChange(exercise.name)}>Remove</button>
                        </div>
                      </div>
                      <label>Rest timer (seconds)
                        <input className="routine-input" type="number" min="0" max="3600" value={exercise.restSeconds} onChange={(event) => updateExercise(exercise.name, { restSeconds: Number(event.target.value) })} />
                      </label>
                      <label>Weight unit
                        <select className="routine-input" value={exercise.weightUnit} onChange={(event) => updateExercise(exercise.name, { weightUnit: event.target.value })}>
                          <option value="kg">KG</option><option value="lbs">LBS</option>
                        </select>
                      </label>
                      {exercise.sets.map((set, setIndex) => (
                        <div className="routine-set-config" key={setIndex}>
                          <span>Set {setIndex + 1}</span>
                          <select value={set.setType} onChange={(event) => updateSet(exercise.name, setIndex, { setType: event.target.value })}>
                            <option>Warm-up Set</option><option>Normal Set</option><option>Failure Set</option><option>Drop Set</option>
                          </select>
                          <input type="number" min="0" step="0.5" placeholder={`Weight (${exercise.weightUnit})`} value={set.weight} onChange={(event) => updateSet(exercise.name, setIndex, { weight: event.target.value })} />
                          <select value={set.repMode || 'reps'} onChange={(event) => updateSet(exercise.name, setIndex, { repMode: event.target.value })}>
                            <option value="reps">Reps</option><option value="range">Rep Range</option>
                          </select>
                          {(set.repMode || 'reps') === 'range' ? (
                            <>
                              <input type="number" min="0" placeholder="Min" value={set.repsMin} onChange={(event) => updateSet(exercise.name, setIndex, { repsMin: event.target.value })} />
                              <input type="number" min="0" placeholder="Max" value={set.repsMax} onChange={(event) => updateSet(exercise.name, setIndex, { repsMax: event.target.value })} />
                            </>
                          ) : (
                            <input type="number" min="0" placeholder="Reps" value={set.reps} onChange={(event) => updateSet(exercise.name, setIndex, { reps: event.target.value })} />
                          )}
                          <button type="button" onClick={() => updateExercise(exercise.name, { sets: exercise.sets.filter((_, index) => index !== setIndex) })}>Remove Set</button>
                        </div>
                      ))}
                      <button type="button" onClick={() => updateExercise(exercise.name, { sets: [...exercise.sets, { setType: 'Normal Set', weight: '', reps: '', repsMin: '', repsMax: '' }] })}>Add Set</button>
                      <label>Exercise Note
                        <textarea className="routine-input" rows="2" value={exercise.note} maxLength={500} onChange={(event) => updateExercise(exercise.name, { note: event.target.value })} />
                      </label>
                    </article>
                  ))}
                </div>
              )}

              <div className="routine-editor-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={
                    !formData.name.trim() ||
                    formData.exercises.length === 0
                  }
                >
                  <Plus size={18} />
                  {editingRoutineId ? 'Save Changes' : 'Save Routine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedRoutine && (
        <div
          className="modal-overlay"
          onClick={closeSelectedRoutine}
        >
          <div
            className="routine-modal routine-details-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="section-eyebrow">ROUTINE DETAILS</span>
                <h2>{selectedRoutine.name}</h2>
              </div>

              <button
                className="modal-close"
                onClick={closeSelectedRoutine}
                aria-label="Close details"
              >
                <X size={20} />
              </button>
            </div>

            <p className="routine-focus">{selectedRoutine.focus}</p>
            {selectedRoutine.description && (
              <p className="routine-description">{selectedRoutine.description}</p>
            )}

            <div className="detail-summary">
              <span>
                {selectedRoutine.exercises.length} exercises
              </span>
              <span>{selectedRoutine.daysPerWeek} days per week</span>
            </div>

            <h3 className="exercise-list-heading">Exercises included</h3>

            <div className="routine-exercise-list">
              {selectedRoutine.exercises.map((exercise, index) => (
                <div className="routine-exercise-item" key={typeof exercise === 'string' ? exercise : exercise.name}>
                  <span className="exercise-number">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <img
                    className="routine-detail-thumb"
                    src={imageForRoutineExercise(exercise)}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = exerciseImageFallback
                    }}
                  />
                  <div className="routine-detail-exercise-copy">
                    <strong>{typeof exercise === 'string' ? exercise : exercise.name}</strong>
                    {typeof exercise !== 'string' && (
                      <div className="routine-detail-set-summary">
                        <span>{exercise.sets?.length || 0} planned sets</span>
                        {exercise.restSeconds !== undefined && <span>{exercise.restSeconds}s rest</span>}
                        {exercise.note && <span className="routine-detail-note">Note: {exercise.note}</span>}
                        {exercise.sets?.length > 0 && (
                          <div className="routine-detail-set-list">
                            {exercise.sets.map((set, setIndex) => (
                              <span key={setIndex}>
                                Set {setIndex + 1}: {set.setType || 'Normal Set'} · {set.weight || 0} {set.weightUnit || 'kg'} × {set.repMode === 'range'
                                  ? `${set.repsMin || 0}-${set.repsMax || 0}`
                                  : (set.reps || 0)} reps
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="routine-detail-actions">
              <button
                className="primary-button"
                onClick={() => startRoutine(selectedRoutine)}
              >
                <Play size={17} />
                Start This Routine
              </button>

              <button
                className="secondary-button"
                onClick={() => handleDeleteRoutine(selectedRoutine.id)}
              >
                <Trash2 size={17} />
                Delete Routine
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Routines