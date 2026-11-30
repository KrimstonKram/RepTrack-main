import { useState } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../useAuth'
import '../styles/admin.css'

function AdminLoginPage() {
  const { user, isLoading, adminLogin } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isLoading) return <div className="admin-auth-shell"><p role="status">Checking administrator session...</p></div>
  if (user?.role === 'admin') return <Navigate to="/admin" replace />

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const normalizedEmail = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }

    setIsSubmitting(true)
    try {
      await adminLogin({ email: normalizedEmail, password })
      navigate('/admin', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="admin-auth-shell">
      <section className="admin-auth-card">
        <div className="admin-auth-mark"><ShieldCheck size={20} /></div>
        <p className="admin-eyebrow">REPTRACK ADMINISTRATION</p>
        <h1>Administrator sign in</h1>
        <p className="admin-auth-copy">Sign in with an authorized RepTrack administrator account.</p>
        <form className="admin-auth-form" onSubmit={handleSubmit} noValidate>
          {error && <div className="admin-error" role="alert">{error}</div>}
          <label htmlFor="admin-email">Email address</label>
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Sign in'} <ArrowRight size={17} />
          </button>
        </form>
        <Link className="admin-auth-return" to="/login">Return to member sign in</Link>
      </section>
    </main>
  )
}

export default AdminLoginPage
