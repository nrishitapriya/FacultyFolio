import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react'
import { getHomeRouteForRole, useAuth } from '../context/AuthContext'
import { authService } from '../services/authService'
import { ErrorBanner, SuccessBanner } from '../components/layout/StatusBanner'
import { Modal } from '../components/layout/Modal'
import { BrandLogo } from '../components/layout/BrandLogo'

const ROLE_CARDS = [
  {
    role: 'ADMIN',
    title: 'ADMIN – College Administration',
    subtitle: 'Manage faculty profiles, FDP records, user accounts, analytics, and reports.',
    icon: ShieldCheck,
    accentRing: 'hover:border-sky-400 hover:ring-sky-500/20',
    iconBg: 'bg-sky-50 text-sky-700 ring-sky-200',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-200',
    emailLabel: 'Admin Email',
    passwordLabel: 'Admin Password',
    placeholderEmail: 'admin@college.edu',
  },
  {
    role: 'FACULTY',
    title: 'FACULTY – Individual Faculty',
    subtitle: 'Manage your FDPs, achievements, certificates, AI summary, and appraisal reports.',
    icon: UserCheck,
    accentRing: 'hover:border-teal-400 hover:ring-teal-500/20',
    iconBg: 'bg-teal-50 text-teal-700 ring-teal-200',
    badgeClass: 'bg-teal-50 text-teal-700 ring-teal-200',
    emailLabel: 'Faculty Email',
    passwordLabel: 'Faculty Password',
    placeholderEmail: 'faculty@college.edu',
  },
]

const INITIAL_REGISTER_FORM = {
  full_name: '',
  email: '',
  department: '',
  designation: '',
  password: '',
  confirm_password: '',
  college_passkey: '',
}

export function LoginPage({ initialFacultyRegister = false }) {
  const { isAuthenticated, user, login, sessionNotice, clearSessionNotice } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const roleParam = searchParams.get('role')?.toUpperCase()
  const modeParam = searchParams.get('mode')
  const validRoleParam =
    roleParam === 'ADMIN' || roleParam === 'FACULTY' ? roleParam : null

  const [selectedRole, setSelectedRole] = useState(
    initialFacultyRegister ? 'FACULTY' : validRoleParam,
  )
  const [facultyMode, setFacultyMode] = useState(
    initialFacultyRegister || (validRoleParam === 'FACULTY' && modeParam === 'register')
      ? 'register'
      : 'login',
  ) // 'login' | 'register'

  useEffect(() => {
    if (initialFacultyRegister) {
      setSelectedRole('FACULTY')
      setFacultyMode('register')
    } else if (validRoleParam) {
      setSelectedRole(validRoleParam)
      if (validRoleParam === 'FACULTY' && modeParam === 'register') {
        setFacultyMode('register')
      } else {
        setFacultyMode('login')
      }
    }
  }, [initialFacultyRegister, validRoleParam, modeParam])

  // Login state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [loginSuccessNotice, setLoginSuccessNotice] = useState('')

  // Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotLoading, setForgotLoading] = useState(false)
  const [forgotError, setForgotError] = useState('')
  const [forgotResult, setForgotResult] = useState(null)

  // Faculty registration state (College Password registration only)
  const [collegeRegStatus, setCollegeRegStatus] = useState(null)
  const [regForm, setRegForm] = useState(INITIAL_REGISTER_FORM)
  const [showRegPassword, setShowRegPassword] = useState(false)
  const [showRegConfirm, setShowRegConfirm] = useState(false)
  const [showCollegePass, setShowCollegePass] = useState(false)
  const [regSubmitting, setRegSubmitting] = useState(false)
  const [regRedirecting, setRegRedirecting] = useState(false)
  const [regError, setRegError] = useState('')
  const [regSuccess, setRegSuccess] = useState('')
  const regInFlightRef = useRef(false)
  const redirectTimerRef = useRef(null)

  const clearRedirectTimer = () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current)
      redirectTimerRef.current = null
    }
    setRegRedirecting(false)
  }

  useEffect(() => () => clearRedirectTimer(), [])

  useEffect(() => {
    if (selectedRole === 'FACULTY' && facultyMode === 'register') {
      authService
        .getCollegeRegistrationStatus()
        .then((status) => setCollegeRegStatus(status))
        .catch(() => setCollegeRegStatus(null))
    }
  }, [selectedRole, facultyMode])

  if (isAuthenticated && user) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />
  }

  const activeConfig = ROLE_CARDS.find((item) => item.role === selectedRole) || null

  const handleSelectRole = (role) => {
    clearRedirectTimer()
    regInFlightRef.current = false
    setSelectedRole(role)
    setFacultyMode('login')
    setError('')
    setLoginSuccessNotice('')
    setRegError('')
    setRegSuccess('')
    setPassword('')
    setShowPassword(false)
    clearSessionNotice()
  }

  const handleBackToRoles = () => {
    clearRedirectTimer()
    regInFlightRef.current = false
    setSelectedRole(null)
    setFacultyMode('login')
    setSearchParams({})
    setError('')
    setLoginSuccessNotice('')
    setRegError('')
    setRegSuccess('')
    setPassword('')
    setShowPassword(false)
  }

  const handleLoginSubmit = async (event) => {
    event.preventDefault()
    if (!selectedRole) return

    setError('')
    setRegSuccess('')
    setLoginSuccessNotice('')
    clearSessionNotice()

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.')
      return
    }

    setSubmitting(true)
    try {
      const signedInUser = await login(email.trim(), password, selectedRole)
      navigate(getHomeRouteForRole(signedInUser.role), { replace: true })
    } catch (err) {
      setError(err.message || 'Sign in failed. Check your credentials.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgotSubmit = async (event) => {
    event.preventDefault()
    setForgotError('')
    setForgotResult(null)
    if (!forgotEmail.trim()) {
      setForgotError('Please enter your registered email address.')
      return
    }
    setForgotLoading(true)
    try {
      const res = await authService.forgotPassword(forgotEmail.trim())
      setForgotResult(res)
    } catch (err) {
      setForgotError(err.message || 'Unable to process password reset request.')
    } finally {
      setForgotLoading(false)
    }
  }

  const handleRegChange = (event) => {
    const { name, value } = event.target
    setRegForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleRegisterSubmit = async (event) => {
    event.preventDefault()
    if (regInFlightRef.current || regSubmitting || regRedirecting) {
      return
    }
    setRegError('')
    setRegSuccess('')

    const fullName = regForm.full_name.trim()
    const cleanEmail = regForm.email.trim().toLowerCase()
    const department = regForm.department.trim()
    const designation = regForm.designation.trim()
    const collegePasskey = regForm.college_passkey

    if (!fullName || !cleanEmail || !department || !designation || !collegePasskey) {
      setRegError('All registration fields including College Passkey are required.')
      return
    }
    if (regForm.password.length < 8) {
      setRegError('Password must contain at least 8 characters.')
      return
    }
    if (regForm.password !== regForm.confirm_password) {
      setRegError('Password and Confirm Password do not match.')
      return
    }

    regInFlightRef.current = true
    setRegSubmitting(true)
    try {
      const res = await authService.registerFacultyWithCollegePassword({
        full_name: fullName,
        email: cleanEmail,
        department,
        designation,
        password: regForm.password,
        confirm_password: regForm.confirm_password,
        college_passkey: collegePasskey,
      })
      const successMessage = res.message || 'Registration Successful! Please Login.'
      setRegSuccess(successMessage)
      setEmail(cleanEmail)
      setPassword('')
      setRegForm(INITIAL_REGISTER_FORM)
      setShowRegPassword(false)
      setShowRegConfirm(false)
      setShowCollegePass(false)

      clearRedirectTimer()
      setRegRedirecting(true)
      redirectTimerRef.current = setTimeout(() => {
        redirectTimerRef.current = null
        regInFlightRef.current = false
        setRegRedirecting(false)
        setLoginSuccessNotice(successMessage)
        setRegSuccess('')
        setError('')
        setFacultyMode('login')
        navigate('/login?role=FACULTY', { replace: true })
      }, 2000)
    } catch (err) {
      regInFlightRef.current = false
      clearRedirectTimer()
      setRegError(err.message || 'Registration failed. Please check your details.')
    } finally {
      setRegSubmitting(false)
    }
  }

  const isRegisterView = selectedRole === 'FACULTY' && facultyMode === 'register'

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-50 via-sky-50/40 to-teal-50/50 px-4 py-12 sm:px-6 lg:px-8">
      <div className={`mx-auto w-full ${selectedRole ? 'max-w-md' : 'max-w-2xl'}`}>
        <div className="mb-8 text-center">
          <div className="mb-4 flex justify-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-2xs transition hover:border-sky-200 hover:text-sky-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </Link>
          </div>
          <BrandLogo className="mx-auto h-12 w-12" rounded="rounded-2xl" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Welcome to FacultyFolio
          </h1>
          <p className="mt-1 text-base font-medium text-teal-700">
            Individual Faculty Development Summary
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            {!selectedRole
              ? 'Select your portal role to sign in securely'
              : isRegisterView
                ? 'Register your Faculty account linked to your Faculty Profile'
                : 'Enter your credentials to continue'}
          </p>
        </div>

        {!selectedRole ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <ErrorBanner message={sessionNotice} />

            <div className="mb-5 text-center">
              <h2 className="text-lg font-semibold text-slate-900">Who are you?</h2>
              <p className="mt-1 text-xs text-slate-500">
                Your account role is verified securely by the server upon sign in.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => handleSelectRole(card.role)}
                    className={`group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left shadow-xs ring-1 ring-transparent transition ${card.accentRing} hover:bg-slate-50/60 focus:ring-2 focus:ring-sky-500/30 focus:outline-none`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${card.iconBg}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${card.badgeClass}`}
                        >
                          {card.role}
                        </span>
                      </div>
                      <h3 className="mt-4 text-sm font-bold text-slate-900">{card.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {card.subtitle}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-sky-700 group-hover:text-teal-700">
                      <span>Continue as {card.role}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <span>
                New faculty members can register using the College Registration Password and sign in
                immediately.
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <div className="mb-5 flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <button
                type="button"
                onClick={handleBackToRoles}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change Role
              </button>

              {activeConfig && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${activeConfig.badgeClass}`}
                >
                  <activeConfig.icon className="h-3.5 w-3.5" />
                  {activeConfig.title}
                </span>
              )}
            </div>

            {isRegisterView ? (
              <div>
                <div className="mb-4">
                  <h2 className="text-lg font-bold text-slate-900">New Faculty Registration</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Register using your details and institutional College Passkey to create your
                    profile and sign in immediately.
                  </p>
                </div>

                {collegeRegStatus && !collegeRegStatus.enabled && (
                  <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    College passkey registration is currently disabled. Please contact the
                    Administrator.
                  </div>
                )}

                <SuccessBanner message={regSuccess} onDismiss={() => setRegSuccess('')} />
                <ErrorBanner message={regError} />

                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reg-full-name"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="reg-full-name"
                        name="full_name"
                        type="text"
                        required
                        value={regForm.full_name}
                        onChange={handleRegChange}
                        placeholder="e.g., Dr. Priya Nair"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      College Email ID <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="reg-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={regForm.email}
                        onChange={handleRegChange}
                        placeholder="priya.nair@college.edu"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reg-department"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Department <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          id="reg-department"
                          name="department"
                          type="text"
                          required
                          value={regForm.department}
                          onChange={handleRegChange}
                          placeholder="e.g., Computer Science"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-designation"
                        className="mb-1.5 block text-sm font-medium text-slate-700"
                      >
                        Designation <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Briefcase className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          id="reg-designation"
                          name="designation"
                          type="text"
                          required
                          value={regForm.designation}
                          onChange={handleRegChange}
                          placeholder="e.g., Assistant Professor"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-password"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      Password (min 8 characters) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="reg-password"
                        name="password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={regForm.password}
                        onChange={handleRegChange}
                        placeholder="At least 8 characters"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      >
                        {showRegPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      Confirm Password <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="reg-confirm-password"
                        name="confirm_password"
                        type={showRegConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={regForm.confirm_password}
                        onChange={handleRegChange}
                        placeholder="Re-enter password"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirm((prev) => !prev)}
                        className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label={
                          showRegConfirm ? 'Hide confirm password' : 'Show confirm password'
                        }
                      >
                        {showRegConfirm ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-college-passkey"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      College Passkey <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-teal-600" />
                      <input
                        id="reg-college-passkey"
                        name="college_passkey"
                        type={showCollegePass ? 'text' : 'password'}
                        autoComplete="off"
                        required
                        value={regForm.college_passkey}
                        onChange={handleRegChange}
                        placeholder="Enter institutional College Passkey"
                        className="w-full rounded-lg border border-teal-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCollegePass((prev) => !prev)}
                        className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label={showCollegePass ? 'Hide passkey' : 'Show passkey'}
                      >
                        {showCollegePass ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={regSubmitting || regRedirecting}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    <UserPlus className="h-4 w-4" />
                    {regSubmitting
                      ? 'Activating Account...'
                      : regRedirecting
                        ? 'Redirecting to Sign In...'
                        : 'Register & Activate Account'}
                  </button>
                </form>

                <div className="mt-5 border-t border-slate-100 pt-4 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      clearRedirectTimer()
                      regInFlightRef.current = false
                      navigate('/login?role=FACULTY')
                      setRegError('')
                    }}
                    className="text-xs font-semibold text-sky-700 hover:text-teal-700 hover:underline"
                  >
                    Already have an account? Back to Faculty Sign In
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <SuccessBanner
                  message={loginSuccessNotice}
                  onDismiss={() => setLoginSuccessNotice('')}
                />
                <ErrorBanner message={error || sessionNotice} />

                <form onSubmit={handleLoginSubmit} className="space-y-5">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      {activeConfig?.emailLabel || 'Email'}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={activeConfig?.placeholderEmail || 'name@example.com'}
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-medium text-slate-700"
                      >
                        {activeConfig?.passwordLabel || 'Password'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(email)
                          setForgotError('')
                          setForgotResult(null)
                          setForgotOpen(true)
                        }}
                        className="text-xs font-medium text-sky-700 hover:text-teal-700 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    {submitting ? 'Signing in...' : `Sign In as ${selectedRole}`}
                  </button>
                </form>

                {selectedRole === 'FACULTY' && (
                  <div className="mt-5 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-center">
                    <Link
                      to="/register"
                      onClick={() => {
                        setError('')
                        setRegError('')
                        setRegSuccess('')
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:text-sky-700 hover:underline"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      New Faculty? Register Here
                    </Link>
                  </div>
                )}

                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                  <span>
                    {selectedRole === 'FACULTY'
                      ? 'New Faculty members activate immediately via the institutional College Passkey.'
                      : `${selectedRole} accounts are verified against your registered role on the server.`}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        open={forgotOpen}
        title="Reset Your Password"
        onClose={() => setForgotOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm text-slate-600">
          <div className="flex items-start gap-2.5">
            <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
            <p className="text-xs leading-relaxed text-slate-600">
              Enter your registered email address. If your account is active and approved, we will
              send a single-use password reset link that expires in 20 minutes.
            </p>
          </div>

          <ErrorBanner message={forgotError} />

          {forgotResult && (
            forgotResult.email_service_configured ? (
              <SuccessBanner message={forgotResult.message} />
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <p className="font-semibold">Email Delivery Not Configured</p>
                <p className="mt-1">{forgotResult.message}</p>
                {forgotResult.missing_config_keys?.length > 0 && (
                  <p className="mt-2 font-mono text-[11px]">
                    Missing: {forgotResult.missing_config_keys.join(', ')} (plus SMTP_PORT,
                    SMTP_USERNAME, SMTP_PASSWORD, SMTP_USE_TLS, FRONTEND_BASE_URL)
                  </p>
                )}
              </div>
            )
          )}

          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="forgot-email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Registered Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={forgotLoading}
                className="rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
              >
                {forgotLoading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  )
}
