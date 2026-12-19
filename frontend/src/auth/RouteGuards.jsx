import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './auth-context.js'

function Restoring() {
  return <p className="page-status">Loading…</p>
}

/** Renders child routes only for logged-in users; sends everyone else to /login. */
export function RequireAuth() {
  const { user, restoring } = useAuth()
  const location = useLocation()

  if (restoring) return <Restoring />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

/** Keeps logged-in users off the login and register pages. Admin accounts always go to the admin panel. */
export function RedirectIfAuthenticated() {
  const { user, restoring } = useAuth()
  const location = useLocation()

  if (restoring) return <Restoring />
  if (user?.is_staff) return <Navigate to="/admin-panel" replace />
  if (user) return <Navigate to={location.state?.from?.pathname ?? '/dashboard'} replace />
  return <Outlet />
}

/** The admin panel: admin accounts only. Everyone else goes back to the radio. */
export function RequireStaff() {
  const { user } = useAuth()
  if (!user?.is_staff) return <Navigate to="/dashboard" replace />
  return <Outlet />
}

/** The radio: listeners only. Admin accounts only watch the system, so they go to the admin panel. */
export function MembersOnly() {
  const { user } = useAuth()
  if (user?.is_staff) return <Navigate to="/admin-panel" replace />
  return <Outlet />
}
