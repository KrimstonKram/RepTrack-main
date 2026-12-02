
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import MainLayout from './layouts/MainLayout'
import Dashboard from './pages/Dashboard'
import Exercises from './pages/Exercises'
import Routines from './pages/Routines'
import WorkoutLogger from './pages/WorkoutLogger'
import History from './pages/History'
import Progress from './pages/Progress'
import Profile from './pages/Profile'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import { useAuth } from './useAuth'
import AdminLoginPage from './pages/AdminLoginPage'
import AdminLayout from './layouts/AdminLayout'
import AdminDashboard from './pages/AdminDashboard'
import AdminUsers from './pages/AdminUsers'
import AdminUserDetails from './pages/AdminUserDetails'
import AdminActivity from './pages/AdminActivity'
import AdminExercises from './pages/AdminExercises'
import AdminAnnouncements from './pages/AdminAnnouncements'
import Announcements from './pages/Announcements'
import Reports from './pages/Reports'
import AdminReports from './pages/AdminReports'

function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="auth-shell">
        <p role="status">Checking your session...</p>
      </div>
    )
  }

  return user ? children : <Navigate to="/login" replace />
}

function AdminRoute({ children }) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="admin-auth-shell">
        <p role="status">Checking administrator access...</p>
      </div>
    )
  }

  return user?.role === 'admin' ? children : <Navigate to="/admin/login" replace />
}

function RootRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="auth-shell">
        <p role="status">Checking your session...</p>
      </div>
    )
  }

  return user ? <Navigate to="/app" replace /> : <LandingPage />
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RootRoute />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />

        <Route path="/admin" element={<AdminRoute><AdminLayout /></AdminRoute>}>
          <Route index element={<AdminDashboard />} />
          <Route path="exercises" element={<AdminExercises />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="users/:userId" element={<AdminUserDetails />} />
          <Route path="activity" element={<AdminActivity />} />
          <Route path="announcements" element={<AdminAnnouncements />} />
          <Route path="reports" element={<AdminReports />} />
        </Route>

        <Route path="/app" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="exercises" element={<Exercises />} />
          <Route path="routines" element={<Routines />} />
          <Route path="workout-log" element={<WorkoutLogger />} />
          <Route path="history" element={<History />} />
          <Route path="progress" element={<Progress />} />
          <Route path="profile" element={<Profile />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="reports" element={<Reports />} />
        </Route>

        <Route path="/exercises" element={<Navigate to="/app/exercises" replace />} />
        <Route path="/routines" element={<Navigate to="/app/routines" replace />} />
        <Route path="/workout-log" element={<Navigate to="/app/workout-log" replace />} />
        <Route path="/history" element={<Navigate to="/app/history" replace />} />
        <Route path="/progress" element={<Navigate to="/app/progress" replace />} />
        <Route path="/profile" element={<Navigate to="/app/profile" replace />} />
        <Route path="/*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
