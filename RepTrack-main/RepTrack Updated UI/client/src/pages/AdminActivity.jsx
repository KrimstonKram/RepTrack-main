import { useEffect, useState } from 'react'
import { Activity, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import { listAdminActivity } from '../services/adminStorage'
import '../styles/admin.css'

const pageSize = 50
const activityLabels = {
  user_registered: 'New user registered',
  admin_login: 'Administrator signed in',
  account_status_changed: 'Account status changed',
  user_role_changed: 'User role updated',
  announcement_created: 'Announcement created',
  announcement_updated: 'Announcement updated',
  announcement_deleted: 'Announcement deleted',
  announcement_published: 'Announcement published',
  announcement_scheduled: 'Announcement scheduled',
  announcement_drafted: 'Announcement returned to draft',
  announcement_auto_published: 'Scheduled announcement published',
  report_reviewed: 'User report reviewed',
  report_submitted: 'New user report submitted',
  report_deleted: 'User report deleted',
  report_status_updated: 'Report status updated',
  report_note_added: 'Internal report note added',
  report_resolved: 'User report resolved',
  report_reopened: 'User report reopened',
  report_closed: 'User report closed',
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function AdminActivity() {
  const [activities, setActivities] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listAdminActivity({ limit: pageSize, offset })
      .then((result) => {
        if (!active) return
        setActivities(result.activities)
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
  }, [offset])

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">AUDIT TRAIL</p>
          <h2>System activity</h2>
          <p>Backend-recorded account, announcement, and report activity.</p>
        </div>
        <span className="admin-total-count"><Activity size={16} /> {total.toLocaleString()} events</span>
      </div>

      <section className="admin-panel">
        {error && <p className="admin-error" role="alert">{error}</p>}
        {activities.length ? (
          <div className="admin-audit-list">
            {activities.map((item) => (
              <article className="admin-audit-row" key={item.id}>
                <span className="admin-activity-mark"><Clock3 size={16} /></span>
                <div className="admin-audit-main">
                  <strong>{activityLabels[item.action] || item.action.replaceAll('_', ' ')}</strong>
                  <p>
                    {item.actorName || 'System'}
                    {item.targetName ? ` · ${item.targetName}` : item.details.email ? ` · ${item.details.email}` : ''}
                    {item.details.title ? ` · ${item.details.title}` : ''}
                    {item.details.reportNumber ? ` · Report #${item.details.reportNumber}` : ''}
                    {item.details.subject ? ` · ${item.details.subject}` : ''}
                    {item.details.from ? ` · ${item.details.from} → ${item.details.to}` : ''}
                  </p>
                </div>
                <time>{formatTimestamp(item.createdAt)}</time>
              </article>
            ))}
          </div>
        ) : !isLoading ? <p className="admin-empty">No system activity has been recorded.</p> : null}
        {isLoading && <p className="admin-status" role="status">Loading activity...</p>}
        <div className="admin-pagination">
          <span>{total ? `${offset + 1}–${Math.min(offset + pageSize, total)} of ${total}` : '0 events'}</span>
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
    </div>
  )
}

export default AdminActivity
