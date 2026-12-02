import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ClipboardList, Search, Trash2, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import {
  getAdminReport,
  deleteAdminReport,
  listAdminReports,
  updateAdminReport,
} from '../services/reportStorage'
import { reportCategories, reportCategoryLabel, reportStatuses } from '../data/reportOptions'
import '../styles/admin.css'

const pageSize = 25
const emptyStats = { total: 0, pending: 0, inProgress: 0, resolved: 0, closed: 0 }

function formatDate(timestamp) {
  if (!timestamp) return '—'
  return new Date(Number(timestamp)).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function localDayStart(value) {
  if (!value) return undefined
  return new Date(`${value}T00:00:00`).getTime()
}

function localDayEnd(value) {
  if (!value) return undefined
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() + 1)
  return date.getTime() - 1
}

function AdminReports() {
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedReportId = searchParams.get('report')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [sort, setSort] = useState('newest')
  const [offset, setOffset] = useState(0)
  const [reports, setReports] = useState([])
  const [total, setTotal] = useState(0)
  const [stats, setStats] = useState(emptyStats)
  const [refreshKey, setRefreshKey] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [selectedReport, setSelectedReport] = useState(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [statusDraft, setStatusDraft] = useState('pending')
  const [adminNote, setAdminNote] = useState('')
  const [resolutionDetails, setResolutionDetails] = useState('')
  const isLinkedReportLoading = Boolean(linkedReportId && !selectedReport && !detailError)
  const shouldShowDetail = isDetailOpen || Boolean(linkedReportId)

  useEffect(() => {
    let active = true
    listAdminReports({
      q: search,
      category,
      status,
      startAt: localDayStart(startDate),
      endAt: localDayEnd(endDate),
      sort,
      limit: pageSize,
      offset,
    })
      .then((result) => {
        if (!active) return
        setReports(result.reports)
        setTotal(result.total)
        setStats(result.stats)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [search, category, status, startDate, endDate, sort, offset, refreshKey])

  const applyFilter = (setter, value) => {
    setIsLoading(true)
    setError('')
    setSuccess('')
    setOffset(0)
    setter(value)
  }

  const openReport = useCallback(async (reportId) => {
    setIsDetailOpen(true)
    setIsDetailLoading(true)
    setSelectedReport(null)
    setAdminNote('')
    setDetailError('')
    setSuccess('')
    try {
      const result = await getAdminReport(reportId)
      setSelectedReport(result.report)
      setStatusDraft(result.report.status)
      setResolutionDetails(result.report.resolutionDetails || '')
    } catch (requestError) {
      setDetailError(requestError.message)
    } finally {
      setIsDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!linkedReportId) return undefined
    let active = true
    getAdminReport(linkedReportId)
      .then((result) => {
        if (!active) return
        setSelectedReport(result.report)
        setStatusDraft(result.report.status)
        setResolutionDetails(result.report.resolutionDetails || '')
      })
      .catch((requestError) => {
        if (active) setDetailError(requestError.message)
      })
    return () => { active = false }
  }, [linkedReportId])

  const closeDetails = () => {
    if (isSaving || isDeleting) return
    setIsDetailOpen(false)
    setSelectedReport(null)
    setDetailError('')
    if (linkedReportId) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('report')
      setSearchParams(nextParams, { replace: true })
    }
  }

  const saveReport = async (event) => {
    event.preventDefault()
    if (!selectedReport || isSaving) return
    const isReopening = ['resolved', 'closed'].includes(selectedReport.status)
      && ['pending', 'in_progress'].includes(statusDraft)
    if (statusDraft === 'closed' && selectedReport.status !== 'closed'
      && !window.confirm(`Close report #${selectedReport.reportNumber}?`)) return
    if (isReopening
      && !window.confirm(`Reopen report #${selectedReport.reportNumber}? The previous resolution will no longer be shown to the user.`)) return
    setIsSaving(true)
    setDetailError('')
    setSuccess('')
    const updates = { status: statusDraft }
    if (adminNote.trim()) updates.adminNote = adminNote.trim()
    if (statusDraft === 'resolved') updates.resolutionDetails = resolutionDetails
    try {
      const result = await updateAdminReport(selectedReport.id, updates)
      setSelectedReport(result.report)
      setStatusDraft(result.report.status)
      setResolutionDetails(result.report.resolutionDetails || '')
      setAdminNote('')
      setSuccess(`Report #${result.report.reportNumber} was updated.`)
      setIsLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setDetailError(requestError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const deleteReport = async () => {
    if (!selectedReport || isSaving || isDeleting) return
    if (!window.confirm(`Permanently delete report #${selectedReport.reportNumber}? This cannot be undone.`)) return
    setIsDeleting(true)
    setDetailError('')
    setSuccess('')
    try {
      await deleteAdminReport(selectedReport.id)
      setSuccess(`Report #${selectedReport.reportNumber} was deleted.`)
      setIsDetailOpen(false)
      setSelectedReport(null)
      if (linkedReportId) {
        const nextParams = new URLSearchParams(searchParams)
        nextParams.delete('report')
        setSearchParams(nextParams, { replace: true })
      }
      if (reports.length === 1 && offset > 0) setOffset(Math.max(0, offset - pageSize))
      setIsLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setDetailError(requestError.message)
    } finally {
      setIsDeleting(false)
    }
  }

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + pageSize, total)
  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">USER SUPPORT</p>
          <h2>Feedback &amp; reports</h2>
          <p>Review user feedback, investigate reported issues, and communicate resolutions.</p>
        </div>
        <span className="admin-total-count"><ClipboardList size={16} /> {stats.total.toLocaleString()} reports</span>
      </div>

      <div className="admin-stats-grid admin-report-stats">
        {[
          ['Total reports', stats.total, 'all'],
          ['Pending', stats.pending, 'pending'],
          ['In progress', stats.inProgress, 'in_progress'],
          ['Resolved', stats.resolved, 'resolved'],
          ['Closed', stats.closed, 'closed'],
        ].map(([label, count, value]) => (
          <button
            type="button"
            className={`admin-stat admin-report-stat ${status === value ? 'is-selected' : ''}`}
            aria-pressed={status === value}
            key={value}
            onClick={() => applyFilter(setStatus, value)}
          >
            <span className="admin-stat-label">{label}</span>
            <strong>{count.toLocaleString()}</strong>
          </button>
        ))}
      </div>

      <section className="admin-panel admin-user-panel">
        <div className="admin-report-toolbar">
          <label className="admin-search">
            <Search size={17} />
            <span className="sr-only">Search reports by number, user, email, or subject</span>
            <input
              type="search"
              value={search}
              maxLength={100}
              placeholder="Search report number, user, email, or subject"
              onChange={(event) => applyFilter(setSearch, event.target.value)}
            />
          </label>
          <label className="admin-filter">
            <span>Category</span>
            <select value={category} onChange={(event) => applyFilter(setCategory, event.target.value)}>
              <option value="all">All categories</option>
              {reportCategories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="admin-filter">
            <span>Status</span>
            <select value={status} onChange={(event) => applyFilter(setStatus, event.target.value)}>
              <option value="all">All statuses</option>
              {reportStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="admin-filter">
            <span>From</span>
            <input type="date" value={startDate} onChange={(event) => applyFilter(setStartDate, event.target.value)} />
          </label>
          <label className="admin-filter">
            <span>To</span>
            <input type="date" value={endDate} onChange={(event) => applyFilter(setEndDate, event.target.value)} />
          </label>
          <label className="admin-filter">
            <span>Sort</span>
            <select value={sort} onChange={(event) => applyFilter(setSort, event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>

        {error && <p className="admin-error" role="alert">{error}</p>}
        {success && <p className="admin-success admin-exercise-message" role="status">{success}</p>}
        <div className="admin-table-wrap">
          <table className="admin-table admin-report-table">
            <thead>
              <tr>
                <th scope="col">Report</th>
                <th scope="col">Submitted by</th>
                <th scope="col">Category</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr key={report.id}>
                  <td className="admin-report-subject">
                    <strong>#{report.reportNumber} · {report.subject}</strong>
                  </td>
                  <td className="admin-report-user">
                    <strong>{report.userName}</strong>
                    <small>{report.userEmail}</small>
                  </td>
                  <td>{reportCategoryLabel(report.category)}</td>
                  <td><time>{formatDate(report.createdAt)}</time></td>
                  <td><span className={`admin-status-pill ${report.status}`}>{report.status.replaceAll('_', ' ')}</span></td>
                  <td>
                    <button type="button" className="admin-small-button" onClick={() => openReport(report.id)}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
              {!isLoading && reports.length === 0 && (
                <tr><td className="admin-table-empty" colSpan="6">No reports match these filters.</td></tr>
              )}
            </tbody>
          </table>
          {isLoading && <p className="admin-table-loading" role="status">Loading reports...</p>}
        </div>
        <div className="admin-pagination">
          <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
          <div>
            <button
              type="button"
              className="admin-small-button"
              disabled={offset === 0 || isLoading}
              onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}
            >
              <ChevronLeft size={15} /> Previous
            </button>
            <button
              type="button"
              className="admin-small-button"
              disabled={offset + pageSize >= total || isLoading}
              onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}
            >
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {shouldShowDetail && (
        <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetails() }}>
          <section className="admin-modal admin-report-modal" role="dialog" aria-modal="true" aria-labelledby="admin-report-title">
            <div className="admin-modal-heading">
              <div>
                <p className="admin-eyebrow">REPORT REVIEW</p>
                <h3 id="admin-report-title">{selectedReport ? `Report #${selectedReport.reportNumber}` : 'Loading report'}</h3>
              </div>
              <button type="button" className="admin-icon-button" aria-label="Close report" onClick={closeDetails} disabled={isSaving || isDeleting}><X size={18} /></button>
            </div>
            {detailError && <p className="admin-error" role="alert">{detailError}</p>}
            {(isDetailLoading || isLinkedReportLoading) && <p className="admin-status" role="status">Loading report details...</p>}
            {selectedReport && (
              <form className="admin-report-detail" onSubmit={saveReport}>
                <dl className="admin-report-metadata">
                  <div><dt>Submitted by</dt><dd>{selectedReport.userName} · {selectedReport.userEmail}</dd></div>
                      <div><dt>Category</dt><dd>{reportCategoryLabel(selectedReport.category)}</dd></div>
                  <div><dt>Submitted</dt><dd>{formatDate(selectedReport.createdAt)}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatDate(selectedReport.updatedAt)}</dd></div>
                </dl>
                <div className="admin-report-description">
                  <strong>{selectedReport.subject}</strong>
                  <p>{selectedReport.description}</p>
                </div>
                {selectedReport.adminNotes && (
                  <div className="admin-report-notes">
                    <strong>Internal administrative notes (not visible to the user)</strong>
                    <p>{selectedReport.adminNotes}</p>
                  </div>
                )}
                <label>
                  Status
                  <select value={statusDraft} onChange={(event) => setStatusDraft(event.target.value)}>
                    {reportStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </label>
                {statusDraft === 'resolved' && (
                  <label>
                    Resolution response (visible to the user)
                    <textarea
                      value={resolutionDetails}
                      maxLength={5000}
                      rows="4"
                      onChange={(event) => setResolutionDetails(event.target.value)}
                      required
                    />
                  </label>
                )}
                <label>
                  Add internal note (private)
                  <textarea
                    value={adminNote}
                    maxLength={3000}
                    rows="3"
                    onChange={(event) => setAdminNote(event.target.value)}
                    placeholder="Add a note for administrators only"
                  />
                </label>
                {selectedReport.resolutionDetails && ['resolved', 'closed'].includes(selectedReport.status) && (
                  <div className="admin-report-resolution">
                    <strong>Current user-facing resolution</strong>
                    <p>{selectedReport.resolutionDetails}</p>
                  </div>
                )}
                <div className="admin-report-form-actions">
                  <button type="button" className="admin-danger-button" onClick={deleteReport} disabled={isSaving || isDeleting}>
                    <Trash2 size={14} /> {isDeleting ? 'Deleting…' : 'Delete report'}
                  </button>
                  <button type="button" className="admin-small-button" onClick={closeDetails} disabled={isSaving || isDeleting}>Cancel</button>
                  <button type="submit" className="admin-primary-button" disabled={isSaving || isDeleting}>
                    {isSaving ? 'Saving…' : 'Save updates'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default AdminReports
