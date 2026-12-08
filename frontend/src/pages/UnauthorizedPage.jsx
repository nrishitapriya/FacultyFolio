import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { getHomeRouteForRole, useAuth } from '../context/AuthContext'

export function UnauthorizedPage() {
  const { user } = useAuth()
  const homePath = user ? getHomeRouteForRole(user.role) : '/login'

  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Access Restricted</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your current role ({user?.role || 'Unknown'}) does not have permission to view this page.
      </p>
      <div className="mt-6">
        <Link
          to={homePath}
          className="inline-flex rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white hover:from-sky-700 hover:to-teal-700"
        >
          Return to My Dashboard
        </Link>
      </div>
    </div>
  )
}
