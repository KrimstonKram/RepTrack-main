import { ArrowRight, Sparkles } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../useAuth'

import '../styles/landing.css'

function RegisterPage() {
  const { user, isLoading, register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isLoading) return <div className="auth-shell"><p role="status">Checking your session...</p></div>
  if (user) return <Navigate to="/app" replace />

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const trimmedName = fullName.trim()
    const normalizedEmail = email.trim()

    if (!trimmedName || trimmedName.length > 100) {
      setError('Enter your full name (up to 100 characters).')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError('Enter a valid email address.')
      return
    }
    if (
      password.length < 10 ||
      new TextEncoder().encode(password).length > 128 ||
      !/[A-Za-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      setError('Use at least 10 characters, including a letter and a number (maximum 128 bytes).')
      return
    }
    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      await register({ fullName: trimmedName, email: normalizedEmail, password })
      navigate('/app', {
        replace: true,
        state: { authMessage: 'Your account was created successfully. Welcome to RepTrack!' },
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="register-card-top">
          <div className="auth-badge accent-badge">
            <Sparkles size={18} />
            Start Your Journey
          </div>
          <Link to="/" className="landing-secondary auth-button secondary-auth register-top-link">
            Explore the landing page
          </Link>
        </div>

        <h1>Create your RepTrack account</h1>
        <p>
          Create an account to save your routines, workouts, and progress.
        </p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {error && <div className="auth-message auth-error" role="alert">{error}</div>}
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            name="fullName"
            type="text"
            autoComplete="name"
            maxLength={100}
            required
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
          <label htmlFor="register-email">Email address</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="register-password">Password</label>
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <span className="auth-hint">At least 10 characters, with a letter and a number.</span>
          <label htmlFor="register-confirm-password">Confirm password</label>
          <input
            id="register-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <button type="submit" className="landing-cta auth-button" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Create Account'} <ArrowRight size={16} />
          </button>
        </form>

        <div className="auth-actions register-actions">
          <span className="auth-switch">Already registered? <Link to="/login">Log in</Link></span>
        </div>
      </div>
    </div>
  )
}

export default RegisterPage
