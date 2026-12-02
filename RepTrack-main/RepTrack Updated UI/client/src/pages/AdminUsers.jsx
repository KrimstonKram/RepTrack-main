import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Search, ShieldCheck, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../useAuth'
import { listAdminUsers, updateAdminUserRole, updateAdminUserStatus } from '../services/adminStorage'
import '../styles/admin.css'

const pageSize = 25

function AdminUsers() {
  const { user: currentUser } = useAuth()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [offset, setOffset] = useState(0)
  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [pendingUserId, setPendingUserId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    listAdminUsers({ q: search, role, status, limit: pageSize, offset })
      .then((result) => {
        if (!active) return
        setUsers(result.users)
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
  }, [search, role, status, offset])

  const applyFilter = (setter, value) => {
    setIsLoading(true)
    setError('')
    setSuccess('')
    setOffset(0)
    setter(value)
  }

  const changeStatus = async (account) => {
    const nextStatus = account.accountStatus === 'active' ? 'suspended' : 'active'
    const action = nextStatus === 'suspended' ? 'Suspend' : 'Reactivate'
    if (!window.confirm(`${action} ${account.fullName}'s account?${nextStatus === 'suspended' ? ' Their active sessions will be revoked.' : ''}`)) return
    setPendingUserId(account.id)
    setError('')
    setSuccess('')
    try {
      const result = await updateAdminUserStatus(account.id, nextStatus)
      setUsers((previous) => {
        const filteredOut = status !== 'all' && status !== result.user.accountStatus
        if (filteredOut) return previous.filter((entry) => entry.id !== account.id)
        return previous.map((entry) => entry.id === account.id
          ? { ...entry, accountStatus: result.user.accountStatus }
          : entry)
      })
      if (status !== 'all' && status !== result.user.accountStatus) setTotal((previous) => Math.max(0, previous - 1))
      setSuccess(`${account.fullName}'s account was ${result.user.accountStatus === 'suspended' ? 'suspended' : 'reactivated'}.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setPendingUserId(null)
    }
  }

  const changeRole = async (account) => {
    const nextRole = account.role === 'admin' ? 'user' : 'admin'
    const action = nextRole === 'admin' ? 'Grant administrator access to' : 'Remove administrator access from'
    if (!window.confirm(`${action} ${account.fullName}? This changes their access immediately.`)) return
    setPendingUserId(account.id)
    setError('')
    setSuccess('')
    try {
      const result = await updateAdminUserRole(account.id, nextRole)
      setUsers((previous) => previous.map((entry) => entry.id === account.id
        ? { ...entry, role: result.user.role }
        : entry))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setPendingUserId(null)
    }
  }

  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + pageSize, total)

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">ACCOUNT DIRECTORY</p>
          <h2>User management</h2>
          <p>Search accounts, review activity, and manage account access.</p>
        </div>
        <span className="admin-total-count">{total.toLocaleString()} accounts</span>
      </div>

      <section className="admin-panel admin-user-panel">
        <div className="admin-user-toolbar">
          <label className="admin-search">
            <Search size={17} />
            <span className="sr-only">Search by name, username, or email</span>
            <input
              type="search"
              value={search}
              maxLength={100}
              placeholder="Search name, username, or email"
              onChange={(event) => applyFilter(setSearch, event.target.value)}
            />
          </label>
          <label className="admin-filter">
            <span>Role</span>
            <select value={role} onChange={(event) => applyFilter(setRole, event.target.value)}>
              <option value="all">All roles</option>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <label className="admin-filter">
            <span>Status</span>
            <select value={status} onChange={(event) => applyFilter(setStatus, event.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>
        </div>

        {error && <p className="admin-error" role="alert">{error}</p>}
        {success && <p className="admin-success admin-exercise-message" role="status">{success}</p>}
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Workouts</th>
                <th scope="col">Routines</th>
                <th scope="col">Registered</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((account) => {
                const isSelf = account.id === currentUser?.id
                const isPending = pendingUserId === account.id
                return (
                  <tr key={account.id}>
                    <td>
                      <Link className="admin-account-cell" to={`/admin/users/${account.id}`}>
                        <span className="admin-avatar">{account.fullName?.trim().charAt(0).toUpperCase() || <UserRound size={15} />}</span>
                        <span><strong>{account.fullName}</strong><small>{account.email}</small></span>
                      </Link>
                    </td>
                    <td><span className={`admin-role-pill ${account.role}`}>{account.role === 'admin' && <ShieldCheck size={13} />}{account.role}</span></td>
                    <td><span className={`admin-status-pill ${account.accountStatus}`}>{account.accountStatus}</span></td>
                    <td>{account.workoutCount}</td>
                    <td>{account.routineCount}</td>
                    <td><time>{new Date(account.createdAt).toLocaleDateString()}</time></td>
                    <td>
                      {!isSelf && (
                        <div className="admin-row-actions">
                          <button type="button" className="admin-small-button" disabled={isPending} onClick={() => changeRole(account)}>
                            {account.role === 'admin' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
                            {account.role === 'admin' ? 'Demote' : 'Promote'}
                          </button>
                          <button type="button" className="admin-small-button" disabled={isPending} onClick={() => changeStatus(account)}>
                            {account.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </div>
                      )}
                      {isSelf && <span className="admin-self-label">Current admin</span>}
                    </td>
                  </tr>
                )
              })}
              {!isLoading && users.length === 0 && (
                <tr><td className="admin-table-empty" colSpan="7">No accounts match these filters.</td></tr>
              )}
            </tbody>
          </table>
          {isLoading && <p className="admin-table-loading" role="status">Loading accounts...</p>}
        </div>

        <div className="admin-pagination">
          <span>Showing {rangeStart}–{rangeEnd} of {total}</span>
          <div>
            <button type="button" className="admin-small-button" disabled={offset === 0 || isLoading} onClick={() => { setIsLoading(true); setOffset(Math.max(0, offset - pageSize)) }}>Previous</button>
            <button type="button" className="admin-small-button" disabled={offset + pageSize >= total || isLoading} onClick={() => { setIsLoading(true); setOffset(offset + pageSize) }}>Next</button>
          </div>
        </div>
      </section>
    </div>
  )
}

export default AdminUsers
