import { useEffect, useRef, useState } from 'react'
import { Archive, Eye, Pencil, Plus, RotateCcw, Search, X } from 'lucide-react'
import {
  createAdminExercise,
  getAdminExerciseFilters,
  listAdminExercises,
  updateAdminExercise,
  updateAdminExerciseStatus,
} from '../services/adminStorage'
import { imageTypes, maxImageBytes, readImageAsDataUrl } from '../services/imageStorage'
import { exerciseImageFallback } from '../data/exerciseData'
import '../styles/admin.css'

const pageSize = 25
const emptyExercise = {
  name: '',
  muscleGroup: '',
  secondaryMuscles: '',
  equipment: '',
  difficulty: 'Beginner',
  category: 'Strength',
  description: '',
  instructions: '',
  image: '',
}

function formatDate(timestamp) {
  return timestamp ? new Date(timestamp).toLocaleString() : '—'
}

function exerciseToForm(exercise) {
  return {
    name: exercise.name,
    muscleGroup: exercise.muscleGroup,
    secondaryMuscles: (exercise.secondaryMuscles || []).join(', '),
    equipment: exercise.equipment,
    difficulty: exercise.difficulty,
    category: exercise.category || 'Strength',
    description: exercise.description || '',
    instructions: (exercise.instructions || []).join('\n'),
    image: exercise.image || '',
  }
}

function AdminExercises() {
  const imageInputRef = useRef(null)
  const [exercises, setExercises] = useState([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [muscleGroup, setMuscleGroup] = useState('')
  const [equipment, setEquipment] = useState('')
  const [filterOptions, setFilterOptions] = useState({ muscleGroups: [], equipment: [] })
  const [filterOptionsError, setFilterOptionsError] = useState('')
  const [isFilterOptionsLoading, setIsFilterOptionsLoading] = useState(true)
  const [difficulty, setDifficulty] = useState('all')
  const [status, setStatus] = useState('all')
  const [offset, setOffset] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [pendingId, setPendingId] = useState(null)
  const [form, setForm] = useState(emptyExercise)
  const [editingExercise, setEditingExercise] = useState(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [detailsExercise, setDetailsExercise] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    getAdminExerciseFilters()
      .then((result) => {
        if (!active) return
        setFilterOptions(result)
        setFilterOptionsError('')
        setMuscleGroup((current) => result.muscleGroups.some((value) => value.toLowerCase() === current.toLowerCase()) ? current : '')
        setEquipment((current) => result.equipment.some((value) => value.toLowerCase() === current.toLowerCase()) ? current : '')
      })
      .catch((requestError) => {
        if (active) setFilterOptionsError(requestError.message)
      })
      .finally(() => {
        if (active) setIsFilterOptionsLoading(false)
      })
    return () => { active = false }
  }, [refreshKey])

  useEffect(() => {
    let active = true
    listAdminExercises({
      q: search,
      muscleGroup,
      equipment,
      difficulty,
      status,
      limit: pageSize,
      offset,
    })
      .then((result) => {
        if (!active) return
        setExercises(result.exercises)
        setTotal(result.total)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [search, muscleGroup, equipment, difficulty, status, offset, refreshKey])

  const applyFilter = (setter, value) => {
    setIsLoading(true)
    setError('')
    setSuccess('')
    setOffset(0)
    setter(value)
  }

  const openCreate = () => {
    setEditingExercise(null)
    setForm(emptyExercise)
    setError('')
    setSuccess('')
    setIsSaving(false)
    setIsFormOpen(true)
  }

  const openEdit = (exercise) => {
    setEditingExercise(exercise)
    setForm(exerciseToForm(exercise))
    setError('')
    setSuccess('')
    setIsFormOpen(true)
  }

  const closeForm = () => {
    if (isSaving) return
    setEditingExercise(null)
    setForm(emptyExercise)
    setError('')
    setIsFormOpen(false)
  }

  const handleImageChange = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!imageTypes.has(file.type)) {
      setError('Choose a JPEG, PNG, or WebP image.')
      event.target.value = ''
      return
    }
    if (file.size > maxImageBytes) {
      setError('Exercise images must be 512 KB or smaller.')
      event.target.value = ''
      return
    }
    try {
      const image = await readImageAsDataUrl(file)
      setForm((previous) => ({ ...previous, image }))
      setError('')
    } catch (imageError) {
      setError(imageError.message)
      event.target.value = ''
    }
  }

  const saveExercise = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setError('')
    setSuccess('')
    const payload = {
      ...form,
      name: form.name.trim(),
      muscleGroup: form.muscleGroup.trim(),
      equipment: form.equipment.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      instructions: form.instructions.split('\n').map((line) => line.trim()).filter(Boolean),
      secondaryMuscles: form.secondaryMuscles.split(',').map((muscle) => muscle.trim()).filter(Boolean),
    }
    try {
      if (editingExercise) {
        const result = await updateAdminExercise(editingExercise.id, payload)
        setSuccess(`${result.exercise.name} was updated.`)
      } else {
        const result = await createAdminExercise(payload)
        setSuccess(`${result.exercise.name} was added to the global exercise library.`)
        setOffset(0)
        setStatus('all')
        setSearch('')
        setMuscleGroup('')
        setEquipment('')
        setDifficulty('all')
      }
      setIsLoading(true)
      setRefreshKey((previous) => previous + 1)
      setEditingExercise(null)
      setForm(emptyExercise)
      setIsFormOpen(false)
      if (imageInputRef.current) imageInputRef.current.value = ''
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const changeStatus = async (exercise) => {
    const nextStatus = exercise.status === 'active' ? 'archived' : 'active'
    const action = nextStatus === 'archived' ? 'Archive' : 'Restore'
    if (!window.confirm(`${action} ${exercise.name}?${nextStatus === 'archived' ? ' It will no longer be available for new routines or workouts.' : ''}`)) return
    setPendingId(exercise.id)
    setError('')
    setSuccess('')
    try {
      const result = await updateAdminExerciseStatus(exercise.id, nextStatus)
      setSuccess(`${result.exercise.name} was ${nextStatus === 'archived' ? 'archived' : 'restored'}.`)
      setIsLoading(true)
      setRefreshKey((previous) => previous + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setPendingId(null)
    }
  }

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + pageSize, total)
  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">GLOBAL EXERCISE LIBRARY</p>
          <h2>Exercise management</h2>
          <p>Create and maintain exercises available to all users. Archiving preserves existing workout and routine history.</p>
        </div>
        <button type="button" className="admin-primary-button" onClick={openCreate}>
          <Plus size={16} /> Add exercise
        </button>
      </div>

      <section className="admin-panel admin-user-panel">
        <div className="admin-user-toolbar admin-exercise-toolbar">
          <label className="admin-search">
            <Search size={17} />
            <span className="sr-only">Search exercises</span>
            <input
              type="search"
              value={search}
              maxLength={100}
              placeholder="Search exercise name"
              onChange={(event) => applyFilter(setSearch, event.target.value)}
            />
          </label>
          <label className="admin-filter">
            <span>Muscle group</span>
            <select value={muscleGroup} disabled={isFilterOptionsLoading} onChange={(event) => applyFilter(setMuscleGroup, event.target.value)}>
              <option value="">{isFilterOptionsLoading ? 'Loading groups…' : 'All groups'}</option>
              {filterOptions.muscleGroups.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="admin-filter">
            <span>Equipment</span>
            <select value={equipment} disabled={isFilterOptionsLoading} onChange={(event) => applyFilter(setEquipment, event.target.value)}>
              <option value="">{isFilterOptionsLoading ? 'Loading equipment…' : 'All equipment'}</option>
              {filterOptions.equipment.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="admin-filter">
            <span>Difficulty</span>
            <select value={difficulty} onChange={(event) => applyFilter(setDifficulty, event.target.value)}>
              <option value="all">All levels</option>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </label>
          <label className="admin-filter">
            <span>Status</span>
            <select value={status} onChange={(event) => applyFilter(setStatus, event.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>

        {filterOptionsError && <p className="admin-error admin-exercise-message" role="alert">{filterOptionsError}</p>}
        {error && !editingExercise && <p className="admin-error admin-exercise-message" role="alert">{error}</p>}
        {success && <p className="admin-success admin-exercise-message" role="status">{success}</p>}
        <div className="admin-table-wrap">
          <table className="admin-table admin-exercise-table">
            <thead>
              <tr>
                <th scope="col">Exercise</th>
                <th scope="col">Muscle group</th>
                <th scope="col">Equipment</th>
                <th scope="col">Difficulty</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {exercises.map((exercise) => {
                const pending = pendingId === exercise.id
                return (
                  <tr key={exercise.id}>
                    <td>
                      <button type="button" className="admin-exercise-name" onClick={() => setDetailsExercise(exercise)}>
                        <img src={exercise.image || exerciseImageFallback} alt="" onError={(event) => { event.currentTarget.src = exerciseImageFallback }} />
                        <strong>{exercise.name}</strong>
                      </button>
                    </td>
                    <td>{exercise.muscleGroup}</td>
                    <td>{exercise.equipment}</td>
                    <td>{exercise.difficulty}</td>
                    <td><span className={`admin-status-pill ${exercise.status}`}>{exercise.status}</span></td>
                    <td><time>{formatDate(exercise.updatedAt)}</time></td>
                    <td>
                      <div className="admin-row-actions">
                        <button type="button" className="admin-small-button" onClick={() => setDetailsExercise(exercise)} aria-label={`View ${exercise.name}`}>
                          <Eye size={14} /> View
                        </button>
                        <button type="button" className="admin-small-button" onClick={() => openEdit(exercise)} aria-label={`Edit ${exercise.name}`}>
                          <Pencil size={14} /> Edit
                        </button>
                        <button type="button" className="admin-small-button" disabled={pending} onClick={() => changeStatus(exercise)}>
                          {exercise.status === 'active' ? <Archive size={14} /> : <RotateCcw size={14} />}
                          {exercise.status === 'active' ? 'Archive' : 'Restore'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!isLoading && exercises.length === 0 && (
                <tr><td className="admin-table-empty" colSpan="7">No exercises match these filters.</td></tr>
              )}
            </tbody>
          </table>
          {isLoading && <p className="admin-table-loading" role="status">Loading exercises...</p>}
        </div>
        <div className="admin-pagination">
          <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
          <div>
            <button type="button" className="admin-small-button" disabled={offset === 0 || isLoading} onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}>Previous</button>
            <button type="button" className="admin-small-button" disabled={offset + pageSize >= total || isLoading} onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}>Next</button>
          </div>
        </div>
      </section>

      {isFormOpen && (
        <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm() }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-exercise-form-title">
            <div className="admin-modal-heading">
              <div>
                <p className="admin-eyebrow">{editingExercise ? 'UPDATE LIBRARY ENTRY' : 'GLOBAL EXERCISE LIBRARY'}</p>
                <h3 id="admin-exercise-form-title">{editingExercise ? 'Edit exercise' : 'Add exercise'}</h3>
              </div>
              <button type="button" className="admin-icon-button" aria-label="Close form" onClick={closeForm} disabled={isSaving}><X size={18} /></button>
            </div>
            <form className="admin-exercise-form" onSubmit={saveExercise}>
              {error && <p className="admin-error" role="alert">{error}</p>}
              <label>Exercise name<input value={form.name} maxLength={100} required onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
              <div className="admin-exercise-form-grid">
                <label>Target muscle group<input value={form.muscleGroup} maxLength={100} required onChange={(event) => setForm({ ...form, muscleGroup: event.target.value })} /></label>
                <label>Secondary muscle groups<input value={form.secondaryMuscles} maxLength={500} placeholder="Separate with commas" onChange={(event) => setForm({ ...form, secondaryMuscles: event.target.value })} /></label>
                <label>Equipment<input value={form.equipment} maxLength={100} required onChange={(event) => setForm({ ...form, equipment: event.target.value })} /></label>
                <label>Difficulty<select value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
                <label>Category<input value={form.category} maxLength={50} required onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
              </div>
              <label>Description<textarea value={form.description} maxLength={2000} rows="3" onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
              <label>Instructions<textarea value={form.instructions} maxLength={15000} rows="5" placeholder="One step per line" onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></label>
              <label>Exercise image<input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} /></label>
              <small className="admin-image-help">JPEG, PNG, or WebP. Maximum file size: 512 KB.</small>
              <div className="admin-image-preview">
                <img src={form.image || exerciseImageFallback} alt={form.image ? `Preview of ${form.name || 'exercise'}` : 'Default exercise image preview'} onError={(event) => { event.currentTarget.src = exerciseImageFallback }} />
                {form.image && <button type="button" className="admin-small-button" onClick={() => { setForm({ ...form, image: '' }); if (imageInputRef.current) imageInputRef.current.value = '' }}>Remove image</button>}
              </div>
              <div className="admin-modal-actions">
                <button type="button" className="admin-small-button" disabled={isSaving} onClick={closeForm}>Cancel</button>
                <button type="submit" className="admin-primary-button" disabled={isSaving}>{isSaving ? 'Saving…' : editingExercise ? 'Save changes' : 'Create exercise'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {detailsExercise && (
        <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsExercise(null) }}>
          <section className="admin-modal admin-exercise-details" role="dialog" aria-modal="true" aria-labelledby="admin-exercise-details-title">
            <div className="admin-modal-heading">
              <div>
                <p className="admin-eyebrow">EXERCISE DETAILS</p>
                <h3 id="admin-exercise-details-title">{detailsExercise.name}</h3>
              </div>
              <button type="button" className="admin-icon-button" aria-label="Close details" onClick={() => setDetailsExercise(null)}><X size={18} /></button>
            </div>
            <img className="admin-exercise-detail-image" src={detailsExercise.image || exerciseImageFallback} alt={detailsExercise.name} onError={(event) => { event.currentTarget.src = exerciseImageFallback }} />
            <p>{detailsExercise.description || 'No description provided.'}</p>
            <dl className="admin-exercise-detail-grid">
              <div><dt>Muscle group</dt><dd>{detailsExercise.muscleGroup}</dd></div>
              <div><dt>Secondary muscles</dt><dd>{detailsExercise.secondaryMuscles?.join(', ') || 'None specified'}</dd></div>
              <div><dt>Equipment</dt><dd>{detailsExercise.equipment}</dd></div>
              <div><dt>Difficulty</dt><dd>{detailsExercise.difficulty}</dd></div>
              <div><dt>Category</dt><dd>{detailsExercise.category}</dd></div>
              <div><dt>Status</dt><dd>{detailsExercise.status}</dd></div>
              <div><dt>Created</dt><dd>{formatDate(detailsExercise.createdAt)}</dd></div>
              <div><dt>Updated</dt><dd>{formatDate(detailsExercise.updatedAt)}</dd></div>
            </dl>
            <h4>Instructions</h4>
            {detailsExercise.instructions?.length
              ? <ol>{detailsExercise.instructions.map((instruction, index) => <li key={`${instruction}-${index}`}>{instruction}</li>)}</ol>
              : <p>No instructions provided.</p>}
          </section>
        </div>
      )}
    </div>
  )
}

export default AdminExercises
