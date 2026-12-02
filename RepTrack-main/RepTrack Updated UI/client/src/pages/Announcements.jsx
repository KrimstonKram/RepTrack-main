import { useEffect, useState } from 'react'
import { Bell, Check, ChevronLeft, ChevronRight, Megaphone, RefreshCw } from 'lucide-react'
import {
  announcementReadStateChangedEvent,
  listAnnouncements,
  markAnnouncementRead,
  notifyAnnouncementReadStateChanged,
} from '../services/announcementStorage'

const pageSize = 20
const typeLabels = {
  general: 'General',
  important: 'Important',
  maintenance: 'Maintenance',
  new_feature: 'New feature',
  system_update: 'System update',
}

function formatDate(timestamp) {
  return new Date(Number(timestamp)).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function Announcements() {
  const [announcements, setAnnouncements] = useState([])
  const [total, setTotal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [offset, setOffset] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [pendingId, setPendingId] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listAnnouncements({ limit: pageSize, offset })
      .then((result) => {
        if (!active) return
        setAnnouncements(result.announcements)
        setTotal(result.total)
        setUnreadCount(result.unreadCount)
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

  useEffect(() => {
    const refresh = () => {
      setIsLoading(true)
      setRefreshKey((value) => value + 1)
    }
    window.addEventListener(announcementReadStateChangedEvent, refresh)
    return () => window.removeEventListener(announcementReadStateChangedEvent, refresh)
  }, [])

  const markAsRead = async (announcement) => {
    if (announcement.isRead) return
    setPendingId(announcement.id)
    setError('')
    try {
      const result = await markAnnouncementRead(announcement.id)
      setAnnouncements((current) => current.map((item) => item.id === announcement.id
        ? { ...item, isRead: true, readAt: result.readAt }
        : item))
      setUnreadCount((current) => Math.max(0, current - 1))
      notifyAnnouncementReadStateChanged()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setPendingId(null)
    }
  }

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + pageSize, total)

  return (
    <div className="announcements-page">
      <div className="announcements-heading">
        <div>
          <p className="announcements-eyebrow">UPDATES FROM REPTRACK</p>
          <h2>Announcements</h2>
          <p>Product news, maintenance notices, and important updates from the team.</p>
        </div>
        <div className="announcements-heading-actions">
          <span className="announcements-unread-count">
            <Bell size={16} />
            {unreadCount ? `${unreadCount} unread` : 'All caught up'}
          </span>
          <button
            type="button"
            className="announcements-refresh"
            disabled={isLoading}
            onClick={() => {
              setIsLoading(true)
              setError('')
              setRefreshKey((value) => value + 1)
            }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {error && <p className="announcements-error" role="alert">{error}</p>}
      {isLoading && <p className="announcements-status" role="status">Loading announcements...</p>}
      {!isLoading && announcements.length === 0 && !error && (
        <div className="announcements-empty">
          <Megaphone size={25} />
          <strong>No announcements yet</strong>
          <span>Published updates will appear here.</span>
        </div>
      )}

      <div className="announcements-list">
        {announcements.map((announcement) => (
          <article className={`announcement-card ${announcement.isRead ? 'is-read' : 'is-unread'}`} key={announcement.id}>
            <div className="announcement-card-heading">
              <div>
                <span className={`announcement-type ${announcement.type}`}>{typeLabels[announcement.type] || announcement.type}</span>
                <h3>{announcement.title}</h3>
              </div>
              {!announcement.isRead && <span className="announcement-unread-label"><span /> Unread</span>}
            </div>
            <p className="announcement-message">{announcement.message}</p>
            {announcement.image && (
              <img
                className="announcement-image"
                src={announcement.image}
                alt={`${announcement.title} announcement`}
              />
            )}
            <div className="announcement-card-footer">
              <time dateTime={new Date(Number(announcement.publishedAt)).toISOString()}>
                Published {formatDate(announcement.publishedAt)}
              </time>
              {announcement.isRead ? (
                <span className="announcement-read-state"><Check size={14} /> Read</span>
              ) : (
                <button
                  type="button"
                  className="announcement-mark-read"
                  disabled={pendingId === announcement.id}
                  onClick={() => markAsRead(announcement)}
                >
                  <Check size={15} />
                  {pendingId === announcement.id ? 'Saving…' : 'Mark as read'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {total > pageSize && (
        <div className="announcements-pagination">
          <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
          <div>
            <button type="button" disabled={offset === 0 || isLoading} onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}>
              <ChevronLeft size={15} /> Previous
            </button>
            <button type="button" disabled={offset + pageSize >= total || isLoading} onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}>
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Announcements
