
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, Plus, Dumbbell, SlidersHorizontal, X, Trash2 } from 'lucide-react'
import {
  exercises,
  exerciseImages,
  exerciseImageFallback,
  muscleGroups,
  muscleFilterGroups,
  equipmentFilters,
} from '../data/exerciseData'
import { useAuth } from '../useAuth'
import {
  deleteCustomExerciseApi,
  listCustomExercises,
  listGlobalExercises,
  saveCustomExerciseApi,
} from '../services/exerciseStorage'
import { listWorkouts } from '../services/workoutStorage'
import FilterDropdown from '../components/FilterDropdown'
import {
  createExerciseNote,
  deleteExerciseNote,
  listExerciseNotes,
  updateExerciseNote,
} from '../services/exerciseNoteStorage'
import { useNotifications } from '../useNotifications'

const exerciseImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxExerciseImageBytes = 512 * 1024

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('The selected image could not be read.'))
    }
    reader.onerror = () => reject(new Error('The selected image could not be read.'))
    reader.readAsDataURL(file)
  })
}

function Exercises() {
  const { user } = useAuth()
  const { addNotification } = useNotifications()
  const imageInputRef = useRef(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedExerciseId = searchParams.get('customExerciseId')
  const requestedExerciseName = searchParams.get('exercise')
  const requestedExerciseTab = searchParams.get('tab')
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('All Muscles')
  const [selectedEquipment, setSelectedEquipment] = useState('All Equipment')
  const [selectedExercise, setSelectedExercise] = useState(null)
  const [detailsTab, setDetailsTab] = useState('summary')
  const [workouts, setWorkouts] = useState([])
  const [exerciseNotes, setExerciseNotes] = useState([])
  const [noteDraft, setNoteDraft] = useState('')
  const [editingNoteId, setEditingNoteId] = useState(null)
  const [customExercises, setCustomExercises] = useState([])
  const [globalExercises, setGlobalExercises] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [error, setError] = useState('')
  const [formData, setFormData] = useState({
    name: '',
    muscleGroup: 'Chest',
    equipment: '',
    difficulty: 'Beginner',
    description: '',
    image: '',
  })

  useEffect(() => {
    let active = true
    const loadExercises = async () => {
      setIsLoading(true)
      setError('')
      try {
        const legacyKey = `repTrackCustomExercises:${user.id}`
        const legacy = JSON.parse(localStorage.getItem(legacyKey) || '[]')
        if (Array.isArray(legacy) && legacy.length > 0) {
          for (const exercise of legacy) {
            await saveCustomExerciseApi(exercise).catch(() => null)
          }
          localStorage.removeItem(legacyKey)
        }
        const [records, globalRecords] = await Promise.all([listCustomExercises(), listGlobalExercises()])
        if (active) {
          setCustomExercises(records)
          setGlobalExercises(globalRecords)
          if (requestedExerciseId || requestedExerciseName) {
            const requestedExercise = requestedExerciseId
              ? records.find((exercise) => String(exercise.id) === requestedExerciseId)
              : [...globalRecords, ...exercises, ...records].find((exercise) => exercise.name === requestedExerciseName)
            if (requestedExercise) {
              setSelectedExercise(requestedExercise)
              setDetailsTab(requestedExerciseTab === 'how-to' ? 'how-to' : 'summary')
            } else {
              setSelectedExercise(null)
              setError('That exercise is no longer available.')
            }
          }
        }
      } catch (loadError) {
        if (active) setError(loadError.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }
    loadExercises()
    return () => {
      active = false
    }
  }, [user.id, requestedExerciseId, requestedExerciseName, requestedExerciseTab])

  useEffect(() => {
    if (!selectedExercise) return undefined
    let active = true
    const exerciseKey = String(selectedExercise.name)
    Promise.all([listWorkouts(user.id), listExerciseNotes(exerciseKey)])
      .then(([records, notes]) => {
        if (!active) return
        setWorkouts(records)
        setExerciseNotes(notes)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
    return () => {
      active = false
    }
  }, [selectedExercise, user.id])

  const allExercises = useMemo(
    () => {
      const globalNames = new Set(globalExercises.map((exercise) => exercise.name.toLowerCase()))
      return [...globalExercises, ...exercises.filter((exercise) => !globalNames.has(exercise.name.toLowerCase())), ...customExercises]
    },
    [customExercises, globalExercises],
  )

  const filteredExercises = useMemo(() => {
    return allExercises.filter((exercise) => {
      const matchesSearch =
        exercise.name.toLowerCase().includes(search.toLowerCase()) ||
        exercise.equipment.toLowerCase().includes(search.toLowerCase())

      const matchesGroup =
        selectedGroup === 'All Muscles' ||
        exercise.primaryMuscle === selectedGroup ||
        exercise.muscleGroup === selectedGroup ||
        exercise.secondaryMuscles?.includes(selectedGroup)

      const matchesEquipment =
        selectedEquipment === 'All Equipment' ||
        exercise.equipment === selectedEquipment

      return matchesSearch && matchesGroup && matchesEquipment
    })
  }, [allExercises, search, selectedGroup, selectedEquipment])

  const handleCreateExercise = async (event) => {
    event.preventDefault()
    setError('')
    try {
      const newExercise = await saveCustomExerciseApi({
        ...formData,
        name: formData.name.trim(),
        equipment: formData.equipment.trim() || 'Bodyweight',
        description: formData.description.trim() || 'Custom exercise added to your personal library.',
        image: formData.image,
      })
      addNotification({
        type: 'exercise',
        title: 'Exercise created',
        message: `${newExercise.name} was added to your exercise library.`,
        href: `/app/exercises?customExerciseId=${newExercise.id}`,
      })
      setCustomExercises((previous) => [...previous, newExercise])
      setSelectedGroup('All Muscles')
      setSearch('')
      setFormData({ name: '', muscleGroup: 'Chest', equipment: '', difficulty: 'Beginner', description: '', image: '' })
      setShowCreate(false)
    } catch (createError) {
      setError(createError.message)
    }
  }

  const handleImageChange = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!exerciseImageTypes.has(file.type)) {
      setError('Choose a JPEG, PNG, or WebP image.')
      event.target.value = ''
      return
    }
    if (file.size > maxExerciseImageBytes) {
      setError('Exercise images must be 512 KB or smaller.')
      event.target.value = ''
      return
    }

    try {
      const image = await readImageAsDataUrl(file)
      setFormData((previous) => ({ ...previous, image }))
      setError('')
    } catch (imageError) {
      setError(imageError.message)
      event.target.value = ''
    }
  }

  const removeSelectedImage = () => {
    setFormData((previous) => ({ ...previous, image: '' }))
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const handleDeleteCustomExercise = async (exerciseId) => {
    setError('')
    const deletedExercise = customExercises.find((exercise) => String(exercise.id) === String(exerciseId))
    try {
      await deleteCustomExerciseApi(exerciseId)
    } catch (deleteError) {
      setError(deleteError.message)
      return
    }
    addNotification({
      type: 'exercise',
      title: 'Exercise deleted',
      message: `${deletedExercise?.name || 'A custom exercise'} was removed from your exercise library.`,
      href: '/app/exercises',
    })
    setCustomExercises((previous) => previous.filter((exercise) => exercise.id !== exerciseId))
    setSelectedExercise(null)
  }

  const exerciseSessions = selectedExercise
    ? workouts.filter((workout) => workout.exercises?.some((exercise) =>
        exercise.name === selectedExercise.name,
      ))
    : []

  const exerciseStats = exerciseSessions.reduce((stats, workout) => {
    workout.exercises?.forEach((exercise) => {
      if (exercise.name !== selectedExercise?.name) return
      exercise.sets?.forEach((set) => {
        const weight = Number(set.weight) || 0
        const reps = set.repMode === 'range'
          ? (Number(set.repsMax) || Number(set.repsMin) || 0)
          : (Number(set.reps) || 0)
        stats.sets += 1
        const weightKg = set.weightUnit === 'lbs' ? weight * 0.45359237 : weight
        stats.volume += set.completed ? weightKg * reps : 0
        if (set.completed && weightKg > stats.bestWeight) stats.bestWeight = weightKg
        if (set.completed && reps > stats.bestReps) stats.bestReps = reps
      })
    })
    return stats
  }, { sets: 0, volume: 0, bestWeight: 0, bestReps: 0 })

  const saveNote = async (event) => {
    event.preventDefault()
    if (!selectedExercise || !noteDraft.trim()) return
    setError('')
    try {
      if (editingNoteId) {
        const updated = await updateExerciseNote(editingNoteId, noteDraft.trim())
        setExerciseNotes((previous) => previous.map((note) =>
          note.id === editingNoteId ? { ...note, ...updated } : note,
        ))
        addNotification({
          type: 'exercise-note',
          title: 'Exercise note updated',
          message: `Your note for ${selectedExercise.name} was updated.`,
          href: `/app/exercises?exercise=${encodeURIComponent(selectedExercise.name)}&tab=how-to`,
        })
      } else {
        const saved = await createExerciseNote(selectedExercise.name, noteDraft.trim())
        setExerciseNotes((previous) => [saved, ...previous])
        addNotification({
          type: 'exercise-note',
          title: 'Exercise note added',
          message: `A note was added to ${selectedExercise.name}.`,
          href: `/app/exercises?exercise=${encodeURIComponent(selectedExercise.name)}&tab=how-to`,
        })
      }
      setNoteDraft('')
      setEditingNoteId(null)
    } catch (noteError) {
      setError(noteError.message)
    }
  }

  const removeNote = async (noteId) => {
    setError('')
    try {
      await deleteExerciseNote(noteId)
      setExerciseNotes((previous) => previous.filter((note) => note.id !== noteId))
      if (editingNoteId === noteId) {
        setEditingNoteId(null)
        setNoteDraft('')
      }
    } catch (noteError) {
      setError(noteError.message)
    }
  }

  const closeExerciseDetails = () => {
    setSelectedExercise(null)
    if (searchParams.has('customExerciseId') || searchParams.has('exercise') || searchParams.has('tab')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('customExerciseId')
      nextParams.delete('exercise')
      nextParams.delete('tab')
      setSearchParams(nextParams, { replace: true })
    }
  }

  return (
    <div className="exercises-page">
      <div className="page-heading">
        <div>
          <p className="section-eyebrow">TRAINING LIBRARY</p>
          <h1>Exercises</h1>
          <p>Explore exercises and find the right movements for your training.</p>
        </div>

        <button className="primary-button" onClick={() => { setError(''); setShowCreate(true) }}>
          <Plus size={18} />
          Add Exercise
        </button>
      </div>

      <div className="exercise-toolbar">
        <div className="search-box">
          <Search size={19} />
          <input
            type="text"
            placeholder="Search exercises or equipment..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search && (
            <button
              className="clear-search"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="exercise-count">
          <SlidersHorizontal size={17} />
          {filteredExercises.length} exercises
        </div>
      </div>

      <div className="exercise-filter-section">
        <FilterDropdown
          label="All Equipment"
          selectedLabel={selectedEquipment === 'All Equipment' ? '' : selectedEquipment}
          options={equipmentFilters}
          onSelect={(equipment) => setSelectedEquipment(equipment)}
        />
        <FilterDropdown
          label="All Muscles"
          selectedLabel={selectedGroup === 'All Muscles' ? '' : selectedGroup}
          options={['All Muscles', ...muscleFilterGroups.map((group) => ({
            label: group.label,
            value: group.label,
            values: group.muscles,
          }))]}
          onSelect={(muscle) => setSelectedGroup(muscle)}
        />
      </div>

      {isLoading && <p className="workout-status" role="status">Loading your exercise library...</p>}

      <div className="exercise-grid">
        {filteredExercises.map((exercise) => (
          <article className="exercise-card" key={`${exercise.isGlobal ? 'global' : exercise.isCustom ? 'custom' : 'catalog'}-${exercise.id}`}>
            <div className="exercise-image">
              <img
                src={exercise.image || exerciseImages[exercise.name] || exerciseImageFallback}
                alt={exercise.name}
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.src = exerciseImageFallback
                }}
              />

              <span className="exercise-group-tag">
                {exercise.muscleGroup}
              </span>
            </div>

            <div className="exercise-card-content">
              <div>
                <h3>{exercise.name}</h3>
                <p>{exercise.equipment}</p>
              </div>

              <div className="exercise-card-footer">
                <span
                  className={`difficulty-tag ${exercise.difficulty.toLowerCase()}`}
                >
                  {exercise.difficulty}
                </span>

                <button
                  className="view-exercise-button"
                  onClick={() => setSelectedExercise(exercise)}
                >
                  View Details
                </button>
                {exercise.isCustom && (
                  <button
                    className="history-delete-button"
                    onClick={() => handleDeleteCustomExercise(exercise.id)}
                    aria-label={`Delete ${exercise.name}`}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {filteredExercises.length === 0 && (
        <div className="empty-state">
          <Dumbbell size={35} />
          <h3>No exercises found</h3>
          <p>Try another search term or muscle group.</p>
          <button
            className="text-button"
            onClick={() => {
              setSearch('')
              setSelectedGroup('All Muscles')
              setSelectedEquipment('All Equipment')
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {selectedExercise && (
        <div
          className="modal-overlay"
          onClick={closeExerciseDetails}
        >
          <div
            className="exercise-modal exercise-details-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="exercise-modal-title"
          >
            <button
              className="modal-close"
              onClick={closeExerciseDetails}
              aria-label="Close details"
            >
              <X size={20} />
            </button>
            <div className="exercise-details-image">
              <img
                src={selectedExercise.image || exerciseImages[selectedExercise.name] || exerciseImageFallback}
                alt={selectedExercise.name}
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.src = exerciseImageFallback
                }}
              />
            </div>

            <div className="modal-content">
              <span className="section-eyebrow">
                {selectedExercise.category || 'Exercise'}
              </span>
              <h2 id="exercise-modal-title">
                {selectedExercise.name}
              </h2>
              <div className="exercise-detail-tabs" role="tablist">
                {['summary', 'history', 'how-to'].map((tab) => (
                  <button
                    key={tab}
                    role="tab"
                    aria-selected={detailsTab === tab}
                    className={detailsTab === tab ? 'active' : ''}
                    onClick={() => setDetailsTab(tab)}
                  >
                    {tab === 'how-to' ? 'How To' : tab[0].toUpperCase() + tab.slice(1)}
                  </button>
                ))}
              </div>

              {detailsTab === 'summary' && (
                <div className="exercise-tab-panel">
                  <p>{selectedExercise.description}</p>
                  <div className="modal-information">
                    <div><span>Primary muscle</span><strong>{selectedExercise.primaryMuscle || selectedExercise.muscleGroup}</strong></div>
                    <div><span>Secondary muscles</span><strong>{selectedExercise.secondaryMuscles?.join(', ') || 'Not specified'}</strong></div>
                    <div><span>Equipment</span><strong>{selectedExercise.equipment}</strong></div>
                    <div><span>Difficulty</span><strong>{selectedExercise.difficulty}</strong></div>
                  </div>
                  <div className="exercise-record-grid">
                    <div><span>Recorded sessions</span><strong>{exerciseSessions.length}</strong></div>
                    <div><span>Total set records</span><strong>{exerciseStats.sets}</strong></div>
                    <div><span>Training volume</span><strong>{exerciseStats.volume.toLocaleString()} kg</strong></div>
                    <div><span>Best weight</span><strong>{exerciseStats.bestWeight ? `${exerciseStats.bestWeight} kg` : 'No record'}</strong></div>
                    <div><span>Best repetitions</span><strong>{exerciseStats.bestReps ? `${exerciseStats.bestReps} reps` : 'No record'}</strong></div>
                  </div>
                </div>
              )}

              {detailsTab === 'history' && (
                <div className="exercise-tab-panel exercise-history-panel">
                  {exerciseSessions.length > 0 ? exerciseSessions.map((workout) => (
                    <article className="exercise-session-record" key={workout.id}>
                      <div className="exercise-session-header">
                        <div>
                          <strong>{workout.name}</strong>
                          <span>{new Date(workout.performedAt || workout.date).toLocaleString()}</span>
                        </div>
                      </div>
                      {workout.exercises?.filter((exercise) => exercise.name === selectedExercise.name).map((exercise) => (
                        <div className="exercise-session-sets" key={exercise.id}>
                          {exercise.sets?.map((set, setIndex) => (
                            <div className="exercise-session-set" key={set.id}>
                              <span>Set {setIndex + 1}</span>
                              <strong>{Number(set.weight) || 0} kg × {Number(set.reps) || 0} reps</strong>
                              <small className={set.completed ? 'set-complete' : 'set-incomplete'}>
                                {set.completed ? 'Completed' : 'Not completed'}
                              </small>
                            </div>
                          ))}
                        </div>
                      ))}
                    </article>
                  )) : (
                    <div className="progress-empty-chart">
                      <Dumbbell size={32} />
                      <strong>No exercise history yet</strong>
                      <span>This exercise will appear here after you record a workout.</span>
                    </div>
                  )}
                </div>
              )}

              {detailsTab === 'how-to' && (
                <div className="exercise-tab-panel exercise-how-to">
                  <h3>Starting Position</h3>
                  <p>{selectedExercise.instructions?.[0] || 'Set up comfortably with stable posture and controlled breathing.'}</p>
                  <h3>Procedure</h3>
                  <ol>
                    {(selectedExercise.instructions?.slice(1) || ['Use controlled, complete repetitions.', 'Keep the working joints aligned.', 'Stop if form deteriorates.']).map((instruction, index) => (
                      <li key={`${instruction}-${index}`}>{instruction}</li>
                    ))}
                  </ol>
                  <h3>Movement Guidance & Reminders</h3>
                  <p>Use a weight you can control, breathe consistently, and prioritize technique before increasing resistance.</p>

                  <section className="pinned-notes">
                    <div className="pinned-notes-header">
                      <h3>Pinned Exercise Notes</h3>
                      <span>{exerciseNotes.length} saved</span>
                    </div>
                    <form onSubmit={saveNote} className="pinned-note-form">
                      <textarea
                        value={noteDraft}
                        maxLength={2000}
                        rows="3"
                        placeholder="Add a personal form cue or reminder..."
                        onChange={(event) => setNoteDraft(event.target.value)}
                      />
                      <button className="primary-button" type="submit" disabled={!noteDraft.trim()}>
                        {editingNoteId ? 'Save Note' : 'Pin Note'}
                      </button>
                    </form>
                    <div className="pinned-note-list">
                      {exerciseNotes.map((note) => (
                        <article className="pinned-note" key={note.id}>
                          <p>{note.note}</p>
                          <div>
                            <button type="button" onClick={() => { setEditingNoteId(note.id); setNoteDraft(note.note) }}>Edit</button>
                            <button type="button" onClick={() => removeNote(note.id)}>Delete</button>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="modal-overlay" onClick={() => setShowCreate(false)}>
          <div className="routine-modal" role="dialog" aria-modal="true" aria-labelledby="create-exercise-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="section-eyebrow">PERSONAL LIBRARY</span>
                <h2 id="create-exercise-title">Add Exercise</h2>
              </div>
              <button className="modal-close" onClick={() => setShowCreate(false)} aria-label="Close form"><X size={20} /></button>
            </div>
            <form onSubmit={handleCreateExercise}>
              {error && <div className="workout-error" role="alert">{error}</div>}
              <label htmlFor="custom-exercise-name">Exercise Name</label>
              <input id="custom-exercise-name" className="routine-input" value={formData.name} maxLength={100} onChange={(event) => setFormData({ ...formData, name: event.target.value })} required />
              <label htmlFor="custom-exercise-group">Muscle Group</label>
              <select id="custom-exercise-group" className="routine-input" value={formData.muscleGroup} onChange={(event) => setFormData({ ...formData, muscleGroup: event.target.value })}>
                {muscleGroups.filter((group) => group !== 'All Muscles').map((group) => <option key={group}>{group}</option>)}
              </select>
              <label htmlFor="custom-exercise-equipment">Equipment</label>
              <input id="custom-exercise-equipment" className="routine-input" value={formData.equipment} maxLength={80} placeholder="Optional, defaults to Bodyweight" onChange={(event) => setFormData({ ...formData, equipment: event.target.value })} />
              <label htmlFor="custom-exercise-difficulty">Difficulty</label>
              <select id="custom-exercise-difficulty" className="routine-input" value={formData.difficulty} onChange={(event) => setFormData({ ...formData, difficulty: event.target.value })}>
                <option>Beginner</option><option>Intermediate</option><option>Advanced</option>
              </select>
              <label htmlFor="custom-exercise-description">Description</label>
              <textarea id="custom-exercise-description" className="routine-input" rows="3" maxLength={500} value={formData.description} onChange={(event) => setFormData({ ...formData, description: event.target.value })} />
              <label htmlFor="custom-exercise-image">Exercise Image</label>
              <div className="exercise-image-upload">
                <img
                  className="exercise-upload-preview"
                  src={formData.image || exerciseImageFallback}
                  alt={formData.image ? `Preview of ${formData.name || 'exercise'}` : 'Default exercise image preview'}
                  onError={(event) => {
                    event.currentTarget.onerror = null
                    event.currentTarget.src = exerciseImageFallback
                  }}
                />
                <div className="exercise-image-upload-controls">
                  <input
                    ref={imageInputRef}
                    id="custom-exercise-image"
                    className="routine-input exercise-image-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageChange}
                  />
                  <small>JPEG, PNG, or WebP. Maximum file size: 512 KB.</small>
                  {formData.image && (
                    <button className="exercise-image-remove" type="button" onClick={removeSelectedImage}>
                      Remove image
                    </button>
                  )}
                </div>
              </div>
              <button className="primary-button modal-submit" type="submit" disabled={!formData.name.trim()}><Plus size={18} /> Save Exercise</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Exercises
