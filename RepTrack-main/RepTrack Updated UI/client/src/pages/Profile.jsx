
import { useEffect, useState } from 'react'
import {
  UserRound,
  Mail,
  AtSign,
  Target,
  Dumbbell,
  CalendarDays,
  Pencil,
  Save,
  X,
  CheckCircle2,
  Users,
  Ruler,
  Weight,
  FileText,
} from 'lucide-react'
import { useAuth } from '../useAuth'
import { useNotifications } from '../useNotifications'

const profileDefaults = {
  fitnessGoal: 'Build Strength',
  customFitnessGoal: '',
  experienceLevel: 'Beginner',
  workoutDays: '3',
  bio: 'Working towards becoming stronger and more consistent.',
  sex: '',
  birthday: '',
  heightCm: '',
  weightKg: '',
}

function Profile() {
  const { user, updateAccount } = useAuth()
  const { addNotification } = useNotifications()
  const profileKey = `repTrackProfile:${user.id}`
  const [profile, setProfile] = useState(() => {
    try {
      const savedProfile = JSON.parse(localStorage.getItem(profileKey) || '{}')
      return {
        ...profileDefaults,
        ...savedProfile,
        fullName: user.fullName,
        email: user.email,
        username: savedProfile.username || user.email.split('@')[0],
        fitnessGoal: user.fitnessGoal || savedProfile.fitnessGoal || profileDefaults.fitnessGoal,
        experienceLevel: user.experienceLevel || savedProfile.experienceLevel || profileDefaults.experienceLevel,
        workoutDays: String(user.workoutDays || savedProfile.workoutDays || profileDefaults.workoutDays),
        bio: user.bio || savedProfile.bio || profileDefaults.bio,
        sex: user.sex || savedProfile.sex || '',
        birthday: user.birthday || savedProfile.birthday || '',
        heightCm: user.heightCm ?? savedProfile.heightCm ?? '',
        weightKg: user.weightKg ?? savedProfile.weightKg ?? '',
      }
    } catch {
      return {
        ...profileDefaults,
        fullName: user.fullName,
        email: user.email,
        username: user.email.split('@')[0],
      }
    }
  })

  const [formData, setFormData] = useState(profile)
  const [isEditing, setIsEditing] = useState(false)
  const [showMessage, setShowMessage] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    let active = true
    const savedProfile = JSON.parse(localStorage.getItem(profileKey) || '{}')
    if (Object.keys(savedProfile).length > 0) {
      updateAccount({
        fullName: profile.fullName,
        email: profile.email,
        username: profile.username,
        fitnessGoal: profile.fitnessGoal,
        experienceLevel: profile.experienceLevel,
        workoutDays: Number(profile.workoutDays),
        bio: profile.bio,
        sex: profile.sex,
        birthday: profile.birthday,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
      }).then((account) => {
        if (!active) return
        localStorage.removeItem(profileKey)
        setProfile((previous) => ({ ...previous, fullName: account.fullName, email: account.email }))
        setFormData((previous) => ({ ...previous, fullName: account.fullName, email: account.email }))
      }).catch((migrationError) => {
        if (active) setSaveError(migrationError.message)
      })
    }
    return () => {
      active = false
    }
  }, [
    profileKey,
    updateAccount,
    profile.fullName,
    profile.email,
    profile.username,
    profile.fitnessGoal,
    profile.experienceLevel,
    profile.workoutDays,
    profile.bio,
    profile.sex,
    profile.birthday,
    profile.heightCm,
    profile.weightKg,
  ])

  const handleChange = (event) => {
    const { name, value } = event.target

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const handleSave = async (event) => {
    event.preventDefault()

    const updatedProfile = {
      ...formData,
      fullName: formData.fullName.trim(),
      username: formData.username.trim(),
      email: formData.email.trim(),
      bio: formData.bio.trim(),
    }
    const heightCm = updatedProfile.heightCm === '' || updatedProfile.heightCm === null || updatedProfile.heightCm === undefined
      ? null
      : Number(updatedProfile.heightCm)
    const weightKg = updatedProfile.weightKg === '' || updatedProfile.weightKg === null || updatedProfile.weightKg === undefined
      ? null
      : Number(updatedProfile.weightKg)

    if (!updatedProfile.fullName || !updatedProfile.username || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updatedProfile.email)) {
      setSaveError('Enter a full name, username, and valid email address.')
      return
    }
    if (updatedProfile.birthday) {
      const birthday = new Date(`${updatedProfile.birthday}T00:00:00`)
      if (Number.isNaN(birthday.getTime()) || birthday > new Date()) {
        setSaveError('Enter a valid birthday that is not in the future.')
        return
      }
    }
    if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm < 30 || heightCm > 300)) {
      setSaveError('Height must be between 30 and 300 cm.')
      return
    }
    if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 500)) {
      setSaveError('Weight must be between 20 and 500 kg.')
      return
    }

    setIsSaving(true)
    setSaveError('')
    try {
      const account = await updateAccount({
        fullName: updatedProfile.fullName,
        email: updatedProfile.email,
        username: updatedProfile.username,
        fitnessGoal: updatedProfile.fitnessGoal,
        experienceLevel: updatedProfile.experienceLevel,
        workoutDays: Number(updatedProfile.workoutDays),
        bio: updatedProfile.bio,
        sex: updatedProfile.sex,
        birthday: updatedProfile.birthday,
        heightCm,
        weightKg,
        customFitnessGoal: updatedProfile.customFitnessGoal,
      })
      const savedProfile = { ...updatedProfile, fullName: account.fullName, email: account.email }
      setProfile(savedProfile)
      localStorage.removeItem(profileKey)

      setFormData(savedProfile)
      setIsEditing(false)
      setShowMessage(true)
      addNotification({
        type: 'profile',
        title: 'Profile updated',
        message: 'Your profile information was saved successfully.',
        href: '/app/profile',
      })
    } catch (error) {
      setSaveError(error.message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    setFormData(profile)
    setIsEditing(false)
  }

  return (
    <div className="profile-page">
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">ACCOUNT SETTINGS</span>
          <h1>My Profile</h1>
          <p>Manage your personal information and fitness preferences.</p>
        </div>

        {!isEditing && (
          <button
            className="primary-button"
            onClick={() => {
              setShowMessage(false)
              setIsEditing(true)
            }}
          >
            <Pencil size={17} />
            Edit Profile
          </button>
        )}
      </div>

      {showMessage && (
        <div className="profile-success-message">
          <CheckCircle2 size={18} />
          Profile updated successfully!
          <button
            onClick={() => setShowMessage(false)}
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {saveError && <div className="workout-error" role="alert">{saveError}</div>}

      <div className="profile-layout">
        <section className="profile-card">
          <div className="profile-cover">
            <div className="profile-avatar">
              <UserRound size={43} />
            </div>
          </div>

          <div className="profile-identity">
            <h2>{profile.fullName}</h2>
            <span>@{profile.username}</span>
            <p>RepTrack Member</p>
          </div>

          <div className="profile-divider" />

          <div className="profile-overview">
            <div>
              <Target size={18} />
              <span>Fitness Goal</span>
              <strong>{profile.fitnessGoal}</strong>
            </div>

            <div>
              <Dumbbell size={18} />
              <span>Experience Level</span>
              <strong>{profile.experienceLevel}</strong>
            </div>

            <div>
              <CalendarDays size={18} />
              <span>Workout Schedule</span>
              <strong>{profile.workoutDays} days per week</strong>
            </div>
          </div>
        </section>

        <section className="profile-form-card">
          <div className="profile-form-heading">
            <div>
              <span className="section-eyebrow">PERSONAL DETAILS</span>
              <h2>Profile Information</h2>
              <p>Keep your account information up to date.</p>
            </div>
          </div>

          <form onSubmit={handleSave}>
            <div className="profile-fields-grid">
              <div className="profile-field">
                <label htmlFor="fullName">
                  <UserRound size={15} />
                  Full Name
                </label>
                <input
                  id="fullName"
                  name="fullName"
                  type="text"
                  value={formData.fullName}
                  onChange={handleChange}
                  disabled={!isEditing}
                  required
                />
              </div>

              <div className="profile-field">
                <label htmlFor="username">
                  <AtSign size={15} />
                  Username
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  value={formData.username}
                  onChange={handleChange}
                  disabled={!isEditing}
                  required
                />
              </div>

              <div className="profile-field full-width">
                <label htmlFor="email">
                  <Mail size={15} />
                  Email Address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  disabled={!isEditing}
                  required
                />
              </div>

              <div className="profile-field">
                <label htmlFor="fitnessGoal">
                  <Target size={15} />
                  Fitness Goal
                </label>
                <select
                  id="fitnessGoal"
                  name="fitnessGoal"
                  value={formData.fitnessGoal}
                  onChange={handleChange}
                  disabled={!isEditing}
                >
                  <option>Build Muscle</option>
                  <option>Build Strength</option>
                  <option>Lose Weight</option>
                  <option>Improve Endurance</option>
                  <option>Maintain Fitness</option>
                  <option>Improve Overall Fitness</option>
                  <option>Other</option>
                </select>
              </div>

              {formData.fitnessGoal === 'Other' && (
                <div className="profile-field">
                  <label htmlFor="customFitnessGoal">Custom Fitness Goal</label>
                  <input
                    id="customFitnessGoal"
                    name="customFitnessGoal"
                    type="text"
                    maxLength={100}
                    value={formData.customFitnessGoal}
                    onChange={handleChange}
                    disabled={!isEditing}
                    placeholder="Specify your fitness goal"
                  />
                </div>
              )}

              <div className="profile-field">
                <label htmlFor="sex"><Users size={15} />Sex</label>
                <select id="sex" name="sex" value={formData.sex} onChange={handleChange} disabled={!isEditing}>
                  <option value="">Prefer not to say</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Intersex">Intersex</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="profile-field">
                <label htmlFor="birthday"><CalendarDays size={15} />Birthday</label>
                <input id="birthday" name="birthday" type="date" max={new Date().toISOString().slice(0, 10)} value={formData.birthday} onChange={handleChange} disabled={!isEditing} />
              </div>

              <div className="profile-field">
                <label htmlFor="heightCm"><Ruler size={15} />Height (cm)</label>
                <input id="heightCm" name="heightCm" type="number" min="30" max="300" step="0.1" value={formData.heightCm} onChange={handleChange} disabled={!isEditing} />
              </div>

              <div className="profile-field">
                <label htmlFor="weightKg"><Weight size={15} />Weight (kg)</label>
                <input id="weightKg" name="weightKg" type="number" min="20" max="500" step="0.1" value={formData.weightKg} onChange={handleChange} disabled={!isEditing} />
              </div>

              <div className="profile-field">
                <label htmlFor="experienceLevel">
                  <Dumbbell size={15} />
                  Experience Level
                </label>
                <select
                  id="experienceLevel"
                  name="experienceLevel"
                  value={formData.experienceLevel}
                  onChange={handleChange}
                  disabled={!isEditing}
                >
                  <option>Beginner</option>
                  <option>Intermediate</option>
                  <option>Advanced</option>
                </select>
              </div>

              <div className="profile-field full-width">
                <label htmlFor="workoutDays">
                  <CalendarDays size={15} />
                  Preferred Workout Days
                </label>
                <select
                  id="workoutDays"
                  name="workoutDays"
                  value={formData.workoutDays}
                  onChange={handleChange}
                  disabled={!isEditing}
                >
                  <option value="1">1 day per week</option>
                  <option value="2">2 days per week</option>
                  <option value="3">3 days per week</option>
                  <option value="4">4 days per week</option>
                  <option value="5">5 days per week</option>
                  <option value="6">6 days per week</option>
                  <option value="7">7 days per week</option>
                </select>
              </div>

              <div className="profile-field full-width">
                <label htmlFor="bio"><FileText size={15} />About Me</label>
                <textarea
                  id="bio"
                  name="bio"
                  rows="4"
                  value={formData.bio}
                  onChange={handleChange}
                  disabled={!isEditing}
                  placeholder="Write something about yourself..."
                />
              </div>
            </div>

            {isEditing && (
              <div className="profile-form-actions">
                <button
                  type="button"
                  className="profile-cancel-button"
                  onClick={handleCancel}
                >
                  <X size={17} />
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={isSaving}
                >
                  <Save size={17} />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  )
}

export default Profile
