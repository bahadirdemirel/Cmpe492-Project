import { useState } from 'react'
import { useAuth } from '../auth/auth-context.js'
import { AppHeader } from './AppHeader.jsx'

/** Every authenticated workspace uses the same navigation, account menu and page width. */
export function AppShell({ section, tabs, onSectionChange, onAir = false, menuOpen, setMenuOpen, children, footer, mainClassName = '' }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  return <div className="app-shell">
    <AppHeader tabs={tabs} tab={section} setTab={onSectionChange} onAir={onAir} user={user} onLogout={logout}
      menuOpen={menuOpen ?? open} setMenuOpen={setMenuOpen ?? setOpen} />
    <main className={`app-main ${mainClassName}`.trim()}>{children}</main>
    {footer}
  </div>
}
