import { ArrowRight, ShieldCheck } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../useAuth'

import '../styles/landing.css'

function LoginPage() {
  const { user, isLoading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isLoading) return <div className="auth-shell"><p role="status">Checking your session...</p></div>
  if (user) return <Navigate to="/app" replace />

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
      await login({ email: normalizedEmail, password })
      const returnTo = location.state?.from?.pathname
      navigate(returnTo?.startsWith('/app') ? returnTo : '/app', {
        replace: true,
        state: { authMessage: 'You are logged in. Welcome back!' },
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card login-card">
        <div className="login-card-top">
          <div className="auth-badge">
            <ShieldCheck size={18} />
            RepTrack Access
          </div>
          <Link to="/" className="landing-secondary auth-button secondary-auth login-back-link">
            Back to landing page
          </Link>
        </div>

        <h1>Log in to your fitness dashboard</h1>
        <p>
          Welcome back. Sign in to continue to your workouts and progress.
        </p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {error && <div className="auth-message auth-error" role="alert">{error}</div>}
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button type="submit" className="landing-cta auth-button" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Log In'} <ArrowRight size={16} />
          </button>
        </form>

        <div className="auth-actions login-actions">
          <span className="auth-switch">New to RepTrack? <Link to="/register">Create an account</Link></span>
          <Link to="/admin/login" className="admin-access-link">Administrator sign in</Link>
        </div>
      </div>
    </div>
  )
}

export default LoginPage
