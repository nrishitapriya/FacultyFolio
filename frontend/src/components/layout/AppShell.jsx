import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  UserPlus,
  UserCheck,
  BookOpen,
  FilePlus2,
  Upload,
  BarChart3,
  Sparkles,
  FileSpreadsheet,
  GraduationCap,
  Menu,
  X,
  Activity,
  ShieldCheck,
  LogOut,
  Award,
  FolderOpen,
  Clock,
  Files,
  Building2,
  History,
  Settings,
  FileText,
  KeyRound,
} from 'lucide-react'
import { dashboardService } from '../../services/dashboardService'
import { getHomeRouteForRole, useAuth } from '../../context/AuthContext'
import { settingsService } from '../../services/settingsService'
import { BrandLogo } from './BrandLogo'

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      {
        to: '/admin',
        label: 'Dashboard',
        icon: LayoutDashboard,
        roles: ['ADMIN'],
        end: true,
      },
      {
        to: '/my-dashboard',
        label: 'My Dashboard',
        icon: LayoutDashboard,
        roles: ['FACULTY'],
        end: true,
      },
    ],
  },
  {
    label: 'Faculty Management',
    items: [
      {
        to: '/my-profile',
        label: 'My Profile',
        icon: UserCheck,
        roles: ['FACULTY'],
      },
      {
        to: '/faculty',
        label: 'Faculty Management',
        icon: Users,
        roles: ['ADMIN'],
        end: true,
      },
      {
        to: '/faculty/add',
        label: 'Add Faculty',
        icon: UserPlus,
        roles: ['ADMIN'],
      },
      {
        to: '/faculty/profile',
        label: 'Faculty Profile',
        icon: UserCheck,
        roles: ['ADMIN'],
      },
    ],
  },
  {
    label: 'FDP Management',
    items: [
      {
        to: '/fdps',
        label: 'My FDP Records',
        icon: BookOpen,
        roles: ['FACULTY'],
        end: true,
      },
      {
        to: '/fdps',
        label: 'FDP Management',
        icon: BookOpen,
        roles: ['ADMIN'],
        end: true,
      },
      {
        to: '/fdps/add',
        label: 'Add FDP Record',
        icon: FilePlus2,
        roles: ['ADMIN', 'FACULTY'],
      },
      {
        to: '/my-achievements',
        label: 'My Achievements',
        icon: Award,
        roles: ['FACULTY'],
      },
      {
        to: '/my-achievements',
        label: 'Achievements',
        icon: Award,
        roles: ['ADMIN'],
      },
      {
        to: '/my-documents',
        label: 'My Documents',
        icon: FolderOpen,
        roles: ['FACULTY'],
      },
      {
        to: '/my-documents',
        label: 'Documents',
        icon: FolderOpen,
        roles: ['ADMIN'],
      },
      {
        to: '/bulk-upload',
        label: 'Bulk CSV Upload',
        icon: Upload,
        roles: ['ADMIN'],
      },
    ],
  },
  {
    label: 'Approvals & Users',
    items: [
      {
        to: '/pending-approvals',
        label: 'Pending Faculty Approvals',
        icon: Clock,
        roles: ['ADMIN'],
      },
      {
        to: '/users',
        label: 'User Management',
        icon: ShieldCheck,
        roles: ['ADMIN'],
      },
      {
        to: '/college-registration-settings',
        label: 'College Registration Settings',
        icon: KeyRound,
        roles: ['ADMIN'],
      },
      {
        to: '/settings',
        label: 'Settings',
        icon: Settings,
        roles: ['ADMIN'],
      },
    ],
  },
  {
    label: 'Faculty Reports',
    items: [
      {
        to: '/reports/analytics',
        label: 'Report Generator',
        icon: Files,
        roles: ['ADMIN'],
      },
      {
        to: '/reports/individual',
        label: 'Individual Reports',
        icon: FileText,
        roles: ['ADMIN'],
      },
      {
        to: '/reports/bulk',
        label: 'Bulk Individual Reports',
        icon: Files,
        roles: ['ADMIN'],
      },
      {
        to: '/reports/department',
        label: 'Department Reports',
        icon: Building2,
        roles: ['ADMIN'],
      },
      {
        to: '/reports/college',
        label: 'College-wide Reports',
        icon: BarChart3,
        roles: ['ADMIN'],
      },
      {
        to: '/reports/history',
        label: 'Generated Reports History',
        icon: History,
        roles: ['ADMIN'],
      },
      {
        to: '/ai-summary',
        label: 'AI Appraisal Summary',
        icon: Sparkles,
        roles: ['ADMIN', 'FACULTY'],
      },
      {
        to: '/reports',
        label: 'My Reports',
        icon: FileSpreadsheet,
        roles: ['FACULTY'],
      },
    ],
  },
]

const ROLE_BADGE_STYLES = {
  ADMIN: 'bg-sky-50 text-sky-700 ring-sky-200',
  FACULTY: 'bg-slate-100 text-slate-700 ring-slate-200',
}

export function AppShell() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [apiStatus, setApiStatus] = useState('checking')
  const [loggingOut, setLoggingOut] = useState(false)
  const [hasCustomLogo, setHasCustomLogo] = useState(false)

  useEffect(() => {
    let active = true
    dashboardService
      .checkHealth()
      .then(() => {
        if (active) setApiStatus('online')
      })
      .catch(() => {
        if (active) setApiStatus('offline')
      })
    settingsService
      .getPublicInstitution()
      .then((info) => {
        if (active) setHasCustomLogo(Boolean(info?.has_logo))
      })
      .catch(() => { })
    return () => {
      active = false
    }
  }, [])

  const visibleGroups = useMemo(() => {
    if (!user?.role) return []
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => item.roles.includes(user.role)),
    })).filter((group) => group.items.length > 0)
  }, [user?.role])

  const homePath = getHomeRouteForRole(user?.role)
  const isAdmin = user?.role === 'ADMIN'
  const canAddFdp = user?.role === 'ADMIN' || user?.role === 'FACULTY'

  const handleLogout = async () => {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  const renderNavLinks = (onNavigate) => (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {visibleGroups.map((group) => (
        <div key={group.label}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.label}
          </p>
          <ul className="mt-2 space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon
              return (
                <li key={`${item.to}-${item.label}`}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive
                        ? 'bg-gradient-to-r from-sky-50 to-teal-50 text-sky-700 ring-1 ring-sky-200/80'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )

  const renderSidebarFooter = () => (
    <div className="space-y-3 border-t border-slate-200 p-4">
      {user && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">{user.full_name}</p>
              <p className="truncate text-[11px] text-slate-500">{user.email}</p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${ROLE_BADGE_STYLES[user.role] || ROLE_BADGE_STYLES.FACULTY
                }`}
            >
              {user.role}
            </span>
          </div>
          {user.department && (
            <p className="mt-1.5 truncate text-[11px] font-medium text-teal-700">
              Dept: {user.department}
            </p>
          )}
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut ? 'Signing out...' : 'Logout'}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-slate-600">
          <Activity className="h-3.5 w-3.5 text-teal-600" />
          Backend API
        </span>
        <span
          className={`inline-flex items-center gap-1.5 font-semibold ${apiStatus === 'online'
              ? 'text-teal-700'
              : apiStatus === 'offline'
                ? 'text-rose-600'
                : 'text-slate-500'
            }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${apiStatus === 'online'
                ? 'bg-teal-500'
                : apiStatus === 'offline'
                  ? 'bg-rose-500'
                  : 'bg-slate-400'
              }`}
          />
          {apiStatus === 'online'
            ? 'Connected'
            : apiStatus === 'offline'
              ? 'Offline'
              : 'Checking'}
        </span>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
          <BrandLogo hasCustomLogo={hasCustomLogo} className="h-9 w-9 shrink-0" rounded="rounded-lg" />
          <div className="min-w-0">
            <Link to={homePath} className="block truncate text-sm font-bold text-slate-900">
              FacultyFolio
            </Link>
            <p className="truncate text-[11px] text-slate-500">FDP Appraisal System</p>
          </div>
        </div>
        {renderNavLinks()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <div className="flex items-center gap-2.5">
                <BrandLogo hasCustomLogo={hasCustomLogo} className="h-8 w-8 shrink-0" rounded="rounded-lg" />
                <span className="text-sm font-bold text-slate-900">FacultyFolio</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <BrandLogo hasCustomLogo={hasCustomLogo} className="hidden h-8 w-8 shrink-0 sm:block" rounded="rounded-lg" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
                Individual Faculty Development Summary
              </h2>
              <p className="hidden text-xs text-slate-500 sm:block">
                Consolidated FDP records by category, duration, and academic year
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {user?.role === 'FACULTY' && canAddFdp && (
              <Link
                to="/fdps/add"
                className="inline-flex items-center rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-sky-700 hover:to-teal-700 sm:text-sm"
              >
                + Add FDP Record
              </Link>
            )}

            {user && (
              <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-3 md:flex">
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-800">{user.full_name}</p>
                  <p className="text-[11px] text-slate-500">{user.email}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${ROLE_BADGE_STYLES[user.role] || ROLE_BADGE_STYLES.FACULTY
                    }`}
                >
                  {user.role}
                </span>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  title="Sign Out"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
