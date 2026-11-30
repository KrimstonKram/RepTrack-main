import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Dumbbell,
  Flame,
  Menu,
  NotebookPen,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Users,
  X,
} from 'lucide-react'

import { dashboardStats, weeklyActivity } from '../data/dashboardData'
import { exercises, muscleGroups } from '../data/exerciseData'
import { initialRoutines } from '../data/routineData'
import { useAuth } from '../useAuth'
import { useTheme } from '../useTheme'
import { useNotifications } from '../useNotifications'

import '../styles/landing.css'

const navItems = [
  { label: 'Home', id: 'top' },
  { label: 'About', id: 'about' },
  { label: 'Features', id: 'features' },
  { label: 'Explore', id: 'explore' },
  { label: 'How It Works', id: 'how-it-works' },
]

const featureCards = [
  {
    title: 'Fitness Dashboard',
    description:
      'See your training volume, active streaks, and daily workout momentum in one clear overview.',
    icon: BarChart3,
  },
  {
    title: 'Exercise Library',
    description:
      'Browse meaningful movements by muscle group, equipment, and experience level to keep training intentional.',
    icon: Dumbbell,
  },
  {
    title: 'Workout Routines',
    description:
      'Build structured weekly plans for strength, endurance, and recovery that stay aligned with your goals.',
    icon: Target,
  },
  {
    title: 'Workout Logger',
    description:
      'Capture weight, reps, and completed sets in a simple session flow designed for real progress tracking.',
    icon: NotebookPen,
  },
  {
    title: 'Workout History',
    description:
      'Review previous sessions to understand consistency, identify patterns, and maintain momentum.',
    icon: Clock3,
  },
  {
    title: 'Progress Tracking',
    description:
      'Measure performance over time with training summaries, set completion trends, and volume insights.',
    icon: TrendingUp,
  },
]

const benefits = [
  'Organized workout tracking',
  'Better workout management',
  'Convenient exercise exploration',
  'Consistent performance monitoring',
  'Personalized training routines',
  'Easy access to workout records',
]

const processSteps = [
  {
    number: '01',
    title: 'Explore',
    text: 'Discover exercises, routines, and training ideas designed around your fitness goals.',
    icon: Search,
  },
  {
    number: '02',
    title: 'Create Your Routine',
    text: 'Build a focused training plan based on your preferred muscle groups and schedule.',
    icon: Target,
  },
  {
    number: '03',
    title: 'Track Your Workout',
    text: 'Log exercises, sets, weights, and repetitions with a structured and easy-to-follow workflow.',
    icon: NotebookPen,
  },
  {
    number: '04',
    title: 'Monitor Your Progress',
    text: 'Review trends, workload, and session history to stay accountable and stay consistent.',
    icon: BarChart3,
  },
]

function LandingPage() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { addNotification } = useNotifications()
  const landingRef = useRef(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedExploreTab, setSelectedExploreTab] = useState('exercises')
  const [selectedMuscleGroup, setSelectedMuscleGroup] = useState('All Muscles')
  const [exerciseSearch, setExerciseSearch] = useState('')
  const [demoExercises, setDemoExercises] = useState([
    { id: 1, name: 'Barbell Bench Press', weight: '60', reps: '8', sets: [
      { id: 11, weight: '60', reps: '8', completed: true },
      { id: 12, weight: '65', reps: '6', completed: false },
    ] },
    { id: 2, name: 'Lat Pulldown', weight: '50', reps: '10', sets: [
      { id: 21, weight: '50', reps: '10', completed: true },
      { id: 22, weight: '55', reps: '8', completed: false },
    ] },
    { id: 3, name: 'Barbell Squat', weight: '80', reps: '6', sets: [
      { id: 31, weight: '80', reps: '6', completed: true },
    ] },
  ])

  const handleThemeToggle = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    toggleTheme()
    if (user?.id != null) {
      addNotification({
        type: 'appearance',
        title: 'Appearance changed',
        message: `Your appearance is now set to ${nextTheme} mode.`,
        href: '/app',
      })
    }
  }

  useEffect(() => {
    const root = landingRef.current
    if (!root) return undefined

    const revealElements = root.querySelectorAll('[data-reveal], [data-reveal-group]')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion || !('IntersectionObserver' in window)) {
      revealElements.forEach((element) => element.classList.add('is-visible'))
      return undefined
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      })
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' })

    revealElements.forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  const filteredExercises = useMemo(() => {
    return exercises.filter((exercise) => {
      const term = exerciseSearch.toLowerCase()
      const matchesText =
        exercise.name.toLowerCase().includes(term) ||
        exercise.equipment.toLowerCase().includes(term) ||
        exercise.muscleGroup.toLowerCase().includes(term)

      const matchesGroup =
        selectedMuscleGroup === 'All Muscles' ||
        exercise.muscleGroup === selectedMuscleGroup

      return matchesText && matchesGroup
    })
  }, [exerciseSearch, selectedMuscleGroup])

  const totalDemoVolume = demoExercises.reduce((total, exercise) => {
    const exerciseVolume = exercise.sets.reduce((exerciseTotal, set) => {
      const weight = Number(set.weight) || 0
      const reps = Number(set.reps) || 0
      return exerciseTotal + weight * reps
    }, 0)

    return total + exerciseVolume
  }, 0)

  const totalDemoSets = demoExercises.reduce(
    (total, exercise) => total + exercise.sets.length,
    0,
  )

  const scrollToSection = (id) => {
    if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      setMobileMenuOpen(false)
      return
    }

    const target = document.getElementById(id)

    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    setMobileMenuOpen(false)
  }

  const handleLogout = async () => {
    await logout()
    setMobileMenuOpen(false)
  }

  const handleDemoSetChange = (exerciseId, setId, field, value) => {
    setDemoExercises((previous) =>
      previous.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise

        return {
          ...exercise,
          sets: exercise.sets.map((set) =>
            set.id === setId ? { ...set, [field]: value } : set,
          ),
        }
      }),
    )
  }

  const handleAddSet = (exerciseId) => {
    setDemoExercises((previous) =>
      previous.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise

        return {
          ...exercise,
          sets: [
            ...exercise.sets,
            {
              id: Date.now(),
              weight: '',
              reps: '',
              completed: false,
            },
          ],
        }
      }),
    )
  }

  const handleRemoveSet = (exerciseId, setId) => {
    setDemoExercises((previous) =>
      previous.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise

        return {
          ...exercise,
          sets: exercise.sets.filter((set) => set.id !== setId),
        }
      }),
    )
  }

  const handleDemoExerciseAdd = (exerciseName) => {
    const existing = demoExercises.some(
      (item) => item.name.toLowerCase() === exerciseName.toLowerCase(),
    )

    if (existing) return

    setDemoExercises((previous) => [
      ...previous,
      {
        id: Date.now(),
        name: exerciseName,
        weight: '40',
        reps: '8',
        sets: [{ id: Date.now() + 1, weight: '40', reps: '8', completed: false }],
      },
    ])
  }

  return (
    <div className="landing-page landing-reveal-enabled" id="top" ref={landingRef}>
      <header className="landing-header">
        <nav className="landing-nav">
          <div className="landing-brand" role="button" tabIndex={0} onClick={() => scrollToSection('top')} onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              scrollToSection('top')
            }
          }}>
            <div className="landing-brand-mark"><Activity size={20} /></div>
            <span>RepTrack</span>
          </div>

          <div className="landing-nav-links">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="landing-nav-link"
                onClick={() => scrollToSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="landing-nav-actions">
            <button
              type="button"
              className="appearance-toggle"
              onClick={handleThemeToggle}
              aria-pressed={theme === 'light'}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
            </button>
            {user ? (
              <>
                <button type="button" className="landing-login" onClick={() => navigate('/app')}>
                  Dashboard
                </button>
                <button type="button" className="landing-cta" onClick={handleLogout}>Log Out</button>
              </>
            ) : (
              <>
                <button type="button" className="landing-login" onClick={() => navigate('/login')}>
                  Log In
                </button>
                <button type="button" className="landing-cta" onClick={() => navigate('/register')}>
                  Sign Up
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            className="landing-mobile-toggle"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </nav>

        {mobileMenuOpen && (
          <div className="landing-mobile-menu">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="landing-mobile-link"
                onClick={() => scrollToSection(item.id)}
              >
                {item.label}
              </button>
            ))}
            <div className="landing-mobile-actions">
              <button
                type="button"
                className="appearance-toggle"
                onClick={handleThemeToggle}
                aria-pressed={theme === 'light'}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
              </button>
              {user ? (
                <>
                  <button type="button" className="landing-login" onClick={() => navigate('/app')}>
                    Dashboard
                  </button>
                  <button type="button" className="landing-cta" onClick={handleLogout}>Log Out</button>
                </>
              ) : (
                <>
                  <button type="button" className="landing-login" onClick={() => navigate('/login')}>
                    Log In
                  </button>
                  <button type="button" className="landing-cta" onClick={() => navigate('/register')}>
                    Sign Up
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="landing-main">
        <section className="landing-hero section-shell">
          <div className="landing-hero-copy" data-reveal>
            <span className="landing-eyebrow">FITNESS MADE FOCUSED</span>
            <h1>
              BUILD YOUR <span>STRENGTH.</span><br />
              TRACK YOUR <span>PROGRESS.</span>
            </h1>
            <p>
              Your fitness journey deserves more than just numbers. RepTrack helps you organize workouts,
              build personalized routines, record your performance, and monitor your progress — all in one place.
            </p>

            <div className="landing-hero-actions">
              <button type="button" className="landing-cta" onClick={() => scrollToSection('features')}>
                Explore RepTrack
              </button>
              <button type="button" className="landing-secondary" onClick={() => navigate(user ? '/app' : '/register')}>
                {user ? 'Go to Dashboard' : 'Get Started'}
              </button>
            </div>

            <div className="landing-trust-row" aria-label="RepTrack highlights">
              <div>
                <strong>24+</strong>
                <span>Weekly Sessions</span>
              </div>
              <div>
                <strong>4.9/5</strong>
                <span>User Rating</span>
              </div>
              <div>
                <strong>100%</strong>
                <span>Goal Focused</span>
              </div>
            </div>
          </div>

          <div className="landing-hero-visual" data-reveal>
            <div className="dashboard-preview-card">
              <div className="dashboard-preview-header">
                <div>
                  <span className="preview-label">Performance Overview</span>
                  <h3>Training Snapshot</h3>
                </div>
                <span className="preview-pill">This week</span>
              </div>

              <div className="preview-stats-grid">
                {dashboardStats.map((stat) => (
                  <div className="preview-stat" key={stat.id}>
                    <div className="preview-stat-icon">
                      {stat.icon === 'dumbbell' ? <Dumbbell size={18} /> : null}
                      {stat.icon === 'weight' ? <Target size={18} /> : null}
                      {stat.icon === 'clock' ? <Clock3 size={18} /> : null}
                      {stat.icon === 'flame' ? <Flame size={18} /> : null}
                    </div>
                    <span>{stat.label}</span>
                    <strong>{stat.value}</strong>
                    <small>{stat.unit}</small>
                  </div>
                ))}
              </div>

              <div className="preview-chart">
                {weeklyActivity.map((day) => (
                  <div key={day.day} className="preview-chart-col">
                    <span className="preview-chart-bar" style={{ height: `${(day.workouts / 6) * 100}%` }} />
                    <small>{day.day}</small>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="about" className="landing-section section-shell" data-reveal>
          <div className="landing-section-header">
            <span className="landing-eyebrow">ABOUT REPTRACK</span>
            <h2>Everything You Need to Track Your Fitness Journey.</h2>
          </div>

          <div className="about-grid">
            <div className="about-copy">
              <p>
                RepTrack is a fitness tracking application built to help you stay organized, consistent, and focused on long-term improvement.
              </p>
              <p>
                Whether you are planning a strength block, exploring new exercises, or reviewing your latest training sessions, RepTrack brings your routine, performance, and progress into one streamlined experience.
              </p>

              <div className="about-feature-list">
                <div>
                  <CheckCircle2 size={18} />
                  <span>Organize your workout routines</span>
                </div>
                <div>
                  <CheckCircle2 size={18} />
                  <span>Explore exercises by focus and equipment</span>
                </div>
                <div>
                  <CheckCircle2 size={18} />
                  <span>Record sessions and monitor results</span>
                </div>
                <div>
                  <CheckCircle2 size={18} />
                  <span>Track your performance over time</span>
                </div>
              </div>
            </div>

            <div className="about-panel-grid" data-reveal-group>
              <div className="about-panel">
                <div className="about-panel-icon"><Users size={20} /></div>
                <h3>Structured Support</h3>
                <span>Build your routine around real training goals.</span>
              </div>
              <div className="about-panel">
                <div className="about-panel-icon"><ShieldCheck size={20} /></div>
                <h3>Clear Progress</h3>
                <span>Stay accountable with consistent workout insights.</span>
              </div>
              <div className="about-panel">
                <div className="about-panel-icon"><Sparkles size={20} /></div>
                <h3>Smarter Training</h3>
                <span>Focus on the exercises and sessions that move you forward.</span>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="landing-section section-shell" data-reveal>
          <div className="landing-section-header">
            <span className="landing-eyebrow">FEATURES</span>
            <h2>Everything you need to train with purpose.</h2>
          </div>

          <div className="feature-grid" data-reveal-group>
            {featureCards.map(({ title, description, icon: Icon }) => (
              <div className="feature-card" key={title}>
                <div className="feature-icon">
                  <Icon size={20} />
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
                <button type="button" onClick={() => scrollToSection('explore')}>
                  Learn more <ArrowRight size={16} />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section id="explore" className="landing-section section-shell" data-reveal>
          <div className="landing-section-header">
            <span className="landing-eyebrow">EXPLORE REPTRACK</span>
            <h2>Preview the training experience before you log in.</h2>
          </div>

          <div className="explore-tabs">
            <button
              type="button"
              className={selectedExploreTab === 'exercises' ? 'active' : ''}
              onClick={() => setSelectedExploreTab('exercises')}
            >
              Browse Exercises
            </button>
            <button
              type="button"
              className={selectedExploreTab === 'routines' ? 'active' : ''}
              onClick={() => setSelectedExploreTab('routines')}
            >
              Preview Routines
            </button>
            <button
              type="button"
              className={selectedExploreTab === 'logger' ? 'active' : ''}
              onClick={() => setSelectedExploreTab('logger')}
            >
              Workout Demo
            </button>
            <button
              type="button"
              className={selectedExploreTab === 'progress' ? 'active' : ''}
              onClick={() => setSelectedExploreTab('progress')}
            >
              Progress Preview
            </button>
          </div>

          {selectedExploreTab === 'exercises' && (
            <div className="explore-panel">
              <div className="explore-controls">
                <div className="explore-search">
                  <Search size={18} />
                  <input
                    type="text"
                    value={exerciseSearch}
                    onChange={(event) => setExerciseSearch(event.target.value)}
                    placeholder="Search exercises, muscle groups, or equipment"
                  />
                </div>

                <div className="explore-muscle-filter">
                  <label htmlFor="landing-muscle-filter">Muscle group</label>
                  <div className="explore-muscle-select-wrap">
                    <select
                      id="landing-muscle-filter"
                      className="explore-muscle-select"
                      value={selectedMuscleGroup}
                      onChange={(event) => setSelectedMuscleGroup(event.target.value)}
                    >
                      {muscleGroups.map((group) => (
                        <option key={group} value={group}>{group}</option>
                      ))}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </div>
                </div>
              </div>

              <div className="exercise-preview-grid">
                {filteredExercises.slice(0, 6).map((exercise) => (
                  <div className="exercise-preview-card" key={exercise.id}>
                    <div className="exercise-preview-image">
                      <img
                        src={exercise.image}
                        alt={exercise.name}
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror = null
                          event.currentTarget.src = '/exercise-fallback.svg'
                        }}
                      />
                    </div>
                    <div className="exercise-preview-content">
                      <span>{exercise.muscleGroup}</span>
                      <h3>{exercise.name}</h3>
                      <p>{exercise.equipment}</p>
                      <strong>{exercise.difficulty}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedExploreTab === 'routines' && (
            <div className="explore-panel">
              <div className="routine-preview-grid">
                {initialRoutines.map((routine) => (
                  <div className="routine-preview-card" key={routine.id}>
                    <div className="routine-preview-header">
                      <div className="routine-icon-mini">
                        <Target size={18} />
                      </div>
                      <span>{routine.daysPerWeek} days/week</span>
                    </div>
                    <h3>{routine.name}</h3>
                    <p>{routine.focus}</p>
                    <ul>
                      {routine.exercises.map((exercise) => (
                        <li key={exercise}><ChevronRight size={15} /> {exercise}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedExploreTab === 'logger' && (
            <div className="explore-panel demo-panel">
              <div className="demo-summary-row">
                <div>
                  <span>Demo workout</span>
                  <strong>{demoExercises.length} exercises</strong>
                </div>
                <div>
                  <span>Volume</span>
                  <strong>{totalDemoVolume} kg</strong>
                </div>
                <div>
                  <span>Total sets</span>
                  <strong>{totalDemoSets}</strong>
                </div>
              </div>

              <div className="demo-exercise-list">
                {demoExercises.map((exercise) => (
                  <div className="demo-exercise-card" key={exercise.id}>
                    <div className="demo-exercise-header">
                      <strong>{exercise.name}</strong>
                      <button type="button" onClick={() => handleDemoExerciseAdd(exercise.name)}>Add to routine</button>
                    </div>

                    {exercise.sets.map((set) => (
                      <div className="demo-set-row" key={set.id}>
                        <input
                          type="number"
                          value={set.weight}
                          onChange={(event) =>
                            handleDemoSetChange(exercise.id, set.id, 'weight', event.target.value)
                          }
                          placeholder="kg"
                        />
                        <input
                          type="number"
                          value={set.reps}
                          onChange={(event) =>
                            handleDemoSetChange(exercise.id, set.id, 'reps', event.target.value)
                          }
                          placeholder="reps"
                        />
                        <label>
                          <input
                            type="checkbox"
                            checked={set.completed}
                            onChange={(event) =>
                              handleDemoSetChange(exercise.id, set.id, 'completed', event.target.checked)
                            }
                          />
                          Done
                        </label>
                        <button type="button" className="demo-remove-set" onClick={() => handleRemoveSet(exercise.id, set.id)}>
                          Remove
                        </button>
                      </div>
                    ))}

                    <button type="button" className="demo-add-set" onClick={() => handleAddSet(exercise.id)}>
                      + Add Set
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedExploreTab === 'progress' && (
            <div className="explore-panel progress-preview-panel">
              <div className="progress-preview-header">
                <div>
                  <span>Sample progress</span>
                  <h3>Performance Overview</h3>
                </div>
                <div className="progress-preview-badge">
                  <TrendingUp size={16} />
                  +18.2%
                </div>
              </div>

              <div className="progress-preview-stats">
                <div>
                  <strong>189</strong>
                  <span>total workouts</span>
                </div>
                <div>
                  <strong>7,480</strong>
                  <span>kg lifted</span>
                </div>
                <div>
                  <strong>5</strong>
                  <span>week streak</span>
                </div>
              </div>

              <div className="landing-mini-chart">
                {[2, 5, 3, 6, 4, 7, 5].map((value, index) => (
                  <div className="landing-mini-chart-col" key={index}>
                    <span style={{ height: `${value * 18}%` }} />
                    <small>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</small>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section id="how-it-works" className="landing-section section-shell" data-reveal>
          <div className="landing-section-header">
            <span className="landing-eyebrow">HOW IT WORKS</span>
            <h2>Train with a simple four-step system.</h2>
          </div>

          <div className="steps-grid" data-reveal-group>
            {processSteps.map(({ number, title, text, icon: Icon }) => (
              <div className="step-card" key={number}>
                <div className="step-number">{number}</div>
                <div className="step-icon">
                  <Icon size={20} />
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-section section-shell benefits-section" data-reveal>
          <div className="landing-section-header">
            <span className="landing-eyebrow">BENEFITS</span>
            <h2>Built to support stronger habits and better training.</h2>
          </div>

          <div className="benefits-grid" data-reveal-group>
            {benefits.map((benefit) => (
              <div className="benefit-item" key={benefit}>
                <CheckCircle2 size={18} />
                <span>{benefit}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-image-section section-shell" data-reveal>
          <div className="landing-image-frame">
            <img
              src="https://i.pinimg.com/736x/fa/86/5e/fa865e85d5f1fe0c359135648024d175.jpg"
              alt=""
              loading="lazy"
            />
          </div>
        </section>

        <section className="landing-cta-section section-shell" data-reveal>
          <div className="landing-cta-panel" data-reveal>
            <div>
              <span className="landing-eyebrow">READY TO GET STARTED?</span>
              <h2>READY TO TAKE CONTROL OF YOUR FITNESS JOURNEY?</h2>
              <p>Start organizing your workouts, tracking your performance, and building better training habits with RepTrack.</p>
            </div>

            <div className="landing-cta-group">
              {user ? (
                <>
                  <button type="button" className="landing-cta" onClick={() => navigate('/app')}>
                    Dashboard
                  </button>
                  <button type="button" className="landing-secondary" onClick={handleLogout}>
                    Log Out
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="landing-cta" onClick={() => navigate('/register')}>
                    Create Your Account
                  </button>
                  <button type="button" className="landing-secondary" onClick={() => navigate('/login')}>
                    Log In
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-brand">
          <div className="landing-brand-mark"><Activity size={20} /></div>
          <div>
            <strong>RepTrack</strong>
            <span>Fitness tracking for a stronger routine.</span>
          </div>
        </div>

        <div className="landing-footer-links">
          <div>
            <h4>Quick Links</h4>
            <button type="button" onClick={() => scrollToSection('about')}>About</button>
            <button type="button" onClick={() => scrollToSection('features')}>Features</button>
            <button type="button" onClick={() => scrollToSection('explore')}>Explore</button>
          </div>

          <div>
            <h4>Features</h4>
            <button type="button" onClick={() => navigate('/app/exercises')}>Exercise Library</button>
            <button type="button" onClick={() => navigate('/app/routines')}>Workout Routines</button>
            <button type="button" onClick={() => navigate('/app/progress')}>Progress Tracking</button>
          </div>

          <div>
            <h4>Account</h4>
            {user ? (
              <>
                <button type="button" onClick={() => navigate('/app')}>Dashboard</button>
                <button type="button" onClick={handleLogout}>Log Out</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => navigate('/login')}>Log In</button>
                <button type="button" onClick={() => navigate('/register')}>Sign Up</button>
              </>
            )}
          </div>
        </div>
      </footer>

      <div className="landing-copyright">© 2026 RepTrack. All rights reserved.</div>
    </div>
  )
}

export default LandingPage
