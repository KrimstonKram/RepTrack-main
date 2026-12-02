import { useEffect, useState } from 'react'
import { ClipboardList, Send } from 'lucide-react'
import { reportCategories, reportCategoryLabel } from '../data/reportOptions'
import { createReport, listMyReports } from '../services/reportStorage'

const pageSize = 25
const emptyForm = { category: 'general_feedback', subject: '', description: '' }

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

function reportStatusLabel(status) {
  return status.replaceAll('_', ' ')
}

function Reports() {
  const [reports, setReports] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [form, setForm] = useState(emptyForm)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    listMyReports({ limit: pageSize, offset })
      .then((result) => {
        if (!active) return
        setReports(result.reports)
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
  }, [offset, refreshKey])

  const submitReport = async (event) => {
    event.preventDefault()
    if (isSubmitting) return
    setIsSubmitting(true)
    setError('')
    setSuccess('')
    try {
      const result = await createReport(form)
      setSuccess(`Report #${result.report.reportNumber} was submitted.`)
      setForm(emptyForm)
      setOffset(0)
      setIsLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + pageSize, total)
  return (
    <div className="reports-page">
      <header className="reports-heading">
        <div>
          <p className="announcements-eyebrow">YOUR VOICE MATTERS</p>
          <h2>Feedback &amp; reports</h2>
          <p>Share feedback or report a problem. You can follow each report’s status here.</p>
        </div>
      </header>

      {error && <p className="announcements-error" role="alert">{error}</p>}
      {success && <p className="reports-success" role="status">{success}</p>}

      <section className="reports-form-panel">
        <div className="reports-section-heading">
          <div>
            <h3>Submit a report</h3>
            <p>Include enough detail for the team to understand and investigate your concern.</p>
          </div>
        </div>
        <form className="reports-form" onSubmit={submitReport}>
          <label>
            Category
            <select
              value={form.category}
              onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
            >
              {reportCategories.map((category) => (
                <option key={category.value} value={category.value}>{category.label}</option>
              ))}
            </select>
          </label>
          <label>
            Subject
            <input
              value={form.subject}
              maxLength={150}
              required
              onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))}
            />
          </label>
          <label>
            Description
            <textarea
              value={form.description}
              maxLength={10000}
              rows="5"
              required
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            />
          </label>
          <div className="reports-form-footer">
            <small>Reports are associated with your signed-in account. Attachments are not accepted.</small>
            <button type="submit" className="reports-submit-button" disabled={isSubmitting}>
              <Send size={15} /> {isSubmitting ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </form>
      </section>

      <section className="reports-list-section" aria-labelledby="my-reports-title">
        <div className="reports-section-heading">
          <div>
            <h3 id="my-reports-title">Your reports</h3>
            <p>Only reports submitted from your account are shown here.</p>
          </div>
          <span className="reports-total-count"><ClipboardList size={16} /> {total.toLocaleString()} total</span>
        </div>

        {isLoading && <p className="announcements-status" role="status">Loading your reports…</p>}
        {!isLoading && reports.length === 0 && !error && (
          <div className="announcements-empty">
            <ClipboardList size={25} />
            <strong>No reports submitted</strong>
            <span>Your submitted feedback and reports will appear here.</span>
          </div>
        )}
        <div className="reports-list">
          {reports.map((report) => (
            <article className="user-report-card" key={report.id}>
              <div className="user-report-heading">
                <div>
                  <span className={`report-status-pill ${report.status}`}>{reportStatusLabel(report.status)}</span>
                  <h4>#{report.reportNumber} · {report.subject}</h4>
                </div>
                <span className="user-report-category">
                  {reportCategoryLabel(report.category)}
                </span>
              </div>
              <p className="user-report-description">{report.description}</p>
              {['resolved', 'closed'].includes(report.status) && report.resolutionDetails && (
                <div className="user-report-resolution">
                  <strong>Administrator response</strong>
                  <p>{report.resolutionDetails}</p>
                </div>
              )}
              <div className="user-report-dates">
                <span>Submitted {formatDate(report.createdAt)}</span>
                <span>Updated {formatDate(report.updatedAt)}</span>
              </div>
            </article>
          ))}
        </div>

        {total > pageSize && (
          <div className="reports-pagination">
            <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
            <div>
              <button
                type="button"
                disabled={offset === 0 || isLoading}
                onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={offset + pageSize >= total || isLoading}
                onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

export default Reports
