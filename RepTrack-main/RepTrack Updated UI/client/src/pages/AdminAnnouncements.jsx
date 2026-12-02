import { useEffect, useRef, useState } from 'react'
import { Bell, ChevronLeft, ChevronRight, Megaphone, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  createAdminAnnouncement,
  deleteAdminAnnouncement,
  listAdminAnnouncements,
  updateAdminAnnouncement,
} from '../services/adminStorage'
import { imageTypes, maxImageBytes, readImageAsDataUrl } from '../services/imageStorage'
import '../styles/admin.css'

const pageSize = 25
const announcementTypes = [
  { value: 'general', label: 'General' },
  { value: 'important', label: 'Important' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'new_feature', label: 'New feature' },
  { value: 'system_update', label: 'System update' },
]
const emptyForm = { title: '', message: '', type: 'general', publishAt: '', image: '' }

function formatDate(timestamp) {
  return timestamp ? new Date(Number(timestamp)).toLocaleString() : '—'
}

function toLocalDateTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(Number(timestamp))
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function todayAtMidnight() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return toLocalDateTime(date.getTime())
}

function AdminAnnouncements() {
  const imageInputRef = useRef(null)
  const [announcements, setAnnouncements] = useState([])
  const [total, setTotal] = useState(0)
  const [status, setStatus] = useState('all')
  const [offset, setOffset] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [pendingId, setPendingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [imageUrl, setImageUrl] = useState('')
  const [isReadingImage, setIsReadingImage] = useState(false)
  const [editingAnnouncement, setEditingAnnouncement] = useState(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    listAdminAnnouncements({ status, limit: pageSize, offset })
      .then((result) => {
        if (!active) return
        setAnnouncements(result.announcements)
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
  }, [status, offset, refreshKey])

  const openCreate = () => {
    setEditingAnnouncement(null)
    setForm(emptyForm)
    setImageUrl('')
    if (imageInputRef.current) imageInputRef.current.value = ''
    setError('')
    setSuccess('')
    setIsFormOpen(true)
  }

  const openEdit = (announcement) => {
    setEditingAnnouncement(announcement)
    const image = announcement.image || ''
    setForm({
      title: announcement.title,
      message: announcement.message,
      type: announcement.type,
      publishAt: toLocalDateTime(announcement.publishAt),
      image,
    })
    setImageUrl(image.startsWith('data:') ? '' : image)
    setError('')
    setSuccess('')
    setIsFormOpen(true)
  }

  const closeForm = () => {
    if (isSaving || isReadingImage) return
    setIsFormOpen(false)
    setEditingAnnouncement(null)
    setForm(emptyForm)
    setImageUrl('')
    setError('')
    if (imageInputRef.current) imageInputRef.current.value = ''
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
      setError('Announcement images must be 512 KB or smaller.')
      event.target.value = ''
      return
    }
    setIsReadingImage(true)
    try {
      const image = await readImageAsDataUrl(file)
      setForm((previous) => ({ ...previous, image }))
      setImageUrl('')
      setError('')
    } catch (imageError) {
      setError(imageError.message)
      event.target.value = ''
    } finally {
      setIsReadingImage(false)
    }
  }

  const saveAnnouncement = async (targetStatus) => {
    if (isReadingImage) return
    if (!form.title.trim()) {
      setError('Announcement title is required.')
      return
    }
    if (!form.message.trim()) {
      setError('Announcement message is required.')
      return
    }
    const publishAt = form.publishAt ? new Date(form.publishAt).getTime() : null
    if (form.publishAt && !Number.isSafeInteger(publishAt)) {
      setError('Choose a valid publication date.')
      return
    }
    if (form.publishAt && form.publishAt.slice(0, 10) < todayAtMidnight().slice(0, 10)) {
      setError('The publication date cannot be before today.')
      return
    }

    setIsSaving(true)
    setError('')
    setSuccess('')
    const payload = {
      title: form.title,
      message: form.message,
      type: form.type,
      status: targetStatus,
      publishAt,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      publishAtTimezoneOffsetMinutes: form.publishAt
        ? new Date(form.publishAt).getTimezoneOffset()
        : new Date().getTimezoneOffset(),
      image: form.image.trim() || null,
    }
    try {
      const result = editingAnnouncement
        ? await updateAdminAnnouncement(editingAnnouncement.id, payload)
        : await createAdminAnnouncement(payload)
      const saved = result.announcement
      setSuccess(`“${saved.title}” was saved as ${saved.status}.`)
      setIsLoading(true)
      setRefreshKey((previous) => previous + 1)
      setIsFormOpen(false)
      setEditingAnnouncement(null)
      setForm(emptyForm)
      setImageUrl('')
      if (imageInputRef.current) imageInputRef.current.value = ''
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const removeAnnouncement = async (announcement) => {
    if (!window.confirm(`Delete “${announcement.title}”? This also removes its read receipts.`)) return
    setPendingId(announcement.id)
    setError('')
    setSuccess('')
    try {
      await deleteAdminAnnouncement(announcement.id)
      setSuccess(`“${announcement.title}” was deleted.`)
      if (offset > 0 && announcements.length === 1) setOffset(Math.max(0, offset - pageSize))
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
          <p className="admin-eyebrow">USER COMMUNICATION</p>
          <h2>Announcements</h2>
          <p>Create drafts, publish updates, or schedule announcements for all users.</p>
        </div>
        <button type="button" className="admin-primary-button" onClick={openCreate}>
          <Plus size={16} /> Create announcement
        </button>
      </div>

      <section className="admin-panel admin-user-panel">
        <div className="admin-user-toolbar">
          <label className="admin-filter">
            <span>Status</span>
            <select
              value={status}
              onChange={(event) => {
                setIsLoading(true)
                setError('')
                setSuccess('')
                setOffset(0)
                setStatus(event.target.value)
              }}
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
            </select>
          </label>
          <span className="admin-announcement-total"><Bell size={15} /> {total.toLocaleString()} announcements</span>
        </div>

        {error && !isFormOpen && <p className="admin-error admin-exercise-message" role="alert">{error}</p>}
        {success && <p className="admin-success admin-exercise-message" role="status">{success}</p>}
        <div className="admin-table-wrap">
          <table className="admin-table admin-announcement-table">
            <thead>
              <tr>
                <th scope="col">Announcement</th>
                <th scope="col">Type</th>
                <th scope="col">Status</th>
                <th scope="col">Creator / created</th>
                <th scope="col">Publication</th>
                <th scope="col">Updated</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {announcements.map((announcement) => (
                <tr key={announcement.id}>
                  <td className="admin-announcement-cell">
                    <div className="admin-announcement-cell-content">
                      {announcement.image
                        ? <img src={announcement.image} alt="" />
                        : <span className="admin-announcement-placeholder" aria-hidden="true"><Megaphone size={18} /></span>}
                      <div>
                        <strong>{announcement.title}</strong>
                        <span>{announcement.message}</span>
                      </div>
                    </div>
                  </td>
                  <td>{announcementTypes.find((type) => type.value === announcement.type)?.label || announcement.type}</td>
                  <td><span className={`admin-status-pill ${announcement.status}`}>{announcement.status}</span></td>
                  <td className="admin-announcement-creator">
                    <strong>{announcement.creatorName || 'Former administrator'}</strong>
                    <time>{formatDate(announcement.createdAt)}</time>
                  </td>
                  <td>{announcement.status === 'scheduled' ? formatDate(announcement.publishAt) : formatDate(announcement.publishedAt)}</td>
                  <td><time>{formatDate(announcement.updatedAt)}</time></td>
                  <td>
                    <div className="admin-row-actions">
                      <button type="button" className="admin-small-button" onClick={() => openEdit(announcement)} aria-label={`Edit ${announcement.title}`}>
                        <Pencil size={14} /> Edit
                      </button>
                      <button type="button" className="admin-small-button" disabled={pendingId === announcement.id} onClick={() => removeAnnouncement(announcement)} aria-label={`Delete ${announcement.title}`}>
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!isLoading && announcements.length === 0 && (
                <tr><td className="admin-table-empty" colSpan="7">No announcements match this status.</td></tr>
              )}
            </tbody>
          </table>
          {isLoading && <p className="admin-table-loading" role="status">Loading announcements...</p>}
        </div>
        <div className="admin-pagination">
          <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
          <div>
            <button type="button" className="admin-small-button" disabled={offset === 0 || isLoading} onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}>
              <ChevronLeft size={15} /> Previous
            </button>
            <button type="button" className="admin-small-button" disabled={offset + pageSize >= total || isLoading} onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}>
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {isFormOpen && (
        <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm() }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-announcement-form-title">
            <div className="admin-modal-heading">
              <div>
                <p className="admin-eyebrow">{editingAnnouncement ? 'EDIT USER UPDATE' : 'USER COMMUNICATION'}</p>
                <h3 id="admin-announcement-form-title">{editingAnnouncement ? 'Edit announcement' : 'Create announcement'}</h3>
              </div>
              <button type="button" className="admin-icon-button" aria-label="Close form" onClick={closeForm} disabled={isSaving}><X size={18} /></button>
            </div>
            <form className="admin-exercise-form admin-announcement-form" onSubmit={(event) => event.preventDefault()}>
              {error && <p className="admin-error" role="alert">{error}</p>}
              <label>
                Title
                <input value={form.title} maxLength={150} required onChange={(event) => setForm({ ...form, title: event.target.value })} />
              </label>
              <div className="admin-exercise-form-grid">
                <label>
                  Type
                  <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                    {announcementTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </label>
                <label>
                  Publication date (optional)
                  <input type="datetime-local" min={todayAtMidnight()} value={form.publishAt} onChange={(event) => setForm({ ...form, publishAt: event.target.value })} />
                </label>
              </div>
              <label>
                Message
                <textarea value={form.message} maxLength={10000} rows="7" required onChange={(event) => setForm({ ...form, message: event.target.value })} />
              </label>
              <label>
                Image URL (optional)
                <input
                  type="url"
                  maxLength={2048}
                  placeholder="https://example.com/image.jpg"
                  value={imageUrl}
                  onChange={(event) => {
                    const value = event.target.value
                    setImageUrl(value)
                    setForm((previous) => ({ ...previous, image: value.trim() }))
                    if (imageInputRef.current) imageInputRef.current.value = ''
                  }}
                />
              </label>
              <label>
                Or upload an image
                <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} />
              </label>
              <small className="admin-announcement-help">Use an HTTPS image URL or upload a JPEG, PNG, or WebP up to 512 KB. Messages are plain text. A future date schedules publication.</small>
              {form.image && (
                <div className="admin-image-preview">
                  <img src={form.image} alt={`Preview for ${form.title || 'announcement'}`} />
                  <button
                    type="button"
                    className="admin-small-button"
                    disabled={isSaving || isReadingImage}
                    onClick={() => {
                      setForm((previous) => ({ ...previous, image: '' }))
                      setImageUrl('')
                      if (imageInputRef.current) imageInputRef.current.value = ''
                    }}
                  >
                    Remove image
                  </button>
                </div>
              )}
              <div className="admin-modal-actions">
                <button type="button" className="admin-small-button" disabled={isSaving || isReadingImage} onClick={closeForm}>Cancel</button>
                <button type="button" className="admin-small-button" disabled={isSaving || isReadingImage} onClick={() => saveAnnouncement('draft')}>Save draft</button>
                <button type="button" className="admin-primary-button" disabled={isSaving || isReadingImage} onClick={() => saveAnnouncement('published')}>
                  {isReadingImage ? 'Reading image…' : isSaving ? 'Saving…' : 'Publish or schedule'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default AdminAnnouncements
