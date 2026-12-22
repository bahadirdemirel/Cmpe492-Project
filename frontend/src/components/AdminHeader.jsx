import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context.js'
import { LogoMark } from './ui.jsx'

/** The admin pages' header: brand, live badge, the signed-in admin and Log out. No radio controls. */
export function AdminHeader({ onAir }) {
  const { user, logout } = useAuth()
  return <header className="app-header">
    <div className="header-inner admin">
      <div className="brand-block">
        <Link to="/admin-panel" className="brand-button"><LogoMark /><span className="brand-name">RadioJuke</span><span className="brand-sub">Admin Panel</span></Link>
        <span className={`on-air ${onAir ? '' : 'off'}`}><span className="dot" />{onAir ? 'Live' : 'Off air'}</span>
      </div>
      <div className="admin-user"><span className="faint">Signed in as</span><strong>{user.username}</strong>
        <button type="button" className="btn small" onClick={logout}>Log out</button></div>
    </div>
  </header>
}
