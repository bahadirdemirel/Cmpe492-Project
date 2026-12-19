import { formatUnits } from 'ethers'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { MAIN_SECTIONS, sectionLocation } from '../music/navigation.js'
import { useWallet } from '../web3/wallet-context.js'
import { LogoMark } from './ui.jsx'
import { WalletPanel } from './WalletPanel.jsx'

const TAB_LABELS = { shared: 'Shared playlist', live: 'Live stream', library: 'Library', playlists: 'Playlists', upload: 'Upload', local: 'Local jukebox' }

/** Brand and LIVE badge, the main tabs, the JUKE balance and the account menu (wallet, profile, history, log out). */
export function AppHeader({ tabs, tab, setTab, onAir, user, onLogout, menuOpen, setMenuOpen }) {
  const wallet = useWallet()
  const navigate = useNavigate()
  const menuRef = useRef(null)
  const sections = tabs ? [...tabs.filter(name => name !== 'local'), 'local'] : MAIN_SECTIONS
  const openPage = page => {
    setMenuOpen(false)
    if (page === 'local' || !setTab) navigate(sectionLocation(page))
    else setTab(page)
  }
  useEffect(() => {
    if (!menuOpen) return
    const onClick = event => { if (!menuRef.current?.contains(event.target)) setMenuOpen(false) }
    const onKey = event => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onClick); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [menuOpen, setMenuOpen])
  const connected = wallet.account && wallet.onCorrectChain
  const balance = connected && wallet.balance !== null
    ? Number(formatUnits(wallet.balance, 18)).toLocaleString(undefined, { maximumFractionDigits: 2 }) : null

  return <header className="app-header">
    <div className="header-inner">
      <div className="brand-block">
        <button type="button" className="brand-button" onClick={() => openPage('live')}><LogoMark /><span className="brand-name">Jukebox</span><span className="brand-sub">Community Radio</span></button>
        <span className={`on-air ${onAir ? '' : 'off'}`}><span className="dot" />{onAir ? 'Live' : 'Off air'}</span>
      </div>
      <nav className="main-tabs" aria-label="Jukebox sections">{sections.map(name =>
        <button key={name} type="button" className={tab === name ? 'on' : ''} aria-current={tab === name ? 'page' : undefined} onClick={() => openPage(name)}>{TAB_LABELS[name]}</button>)}
      </nav>
      <div className="account" ref={menuRef}>
        {balance !== null && <span className="balance-pill" title="Your JUKE balance"><span className="coin" aria-hidden="true">J</span>{balance} JUKE</span>}
        <button type="button" className={`account-button ${connected ? 'connected' : ''}`} aria-expanded={menuOpen} aria-haspopup="true" onClick={() => setMenuOpen(!menuOpen)}
          title={connected ? `Wallet connected: ${wallet.account}` : wallet.hasWallet ? 'Wallet not connected' : 'No wallet extension'}>
          {connected && <span className="dot" />}{user.username}
          <span className="caret" aria-hidden="true">▾</span>
        </button>
        {menuOpen && <div className="account-menu" role="menu">
          <div className="menu-user"><span className="avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
            <div><strong>{user.username}</strong><span className="mono">{user.wallet_address ? `${user.wallet_address.slice(0, 6)}…${user.wallet_address.slice(-4)}` : 'No linked wallet'}</span></div></div>
          <WalletPanel />
          <div className="menu-links">
            <button type="button" role="menuitem" className={tab === 'mine' ? 'on' : ''} onClick={() => openPage('mine')}>Your Musics</button>
            <button type="button" role="menuitem" className={tab === 'transactions' ? 'on' : ''} onClick={() => openPage('transactions')}>Transactions And Income</button>
            <button type="button" role="menuitem" className={tab === 'profile' ? 'on' : ''} onClick={() => openPage('profile')}>Profile And Delegation</button>
            <button type="button" role="menuitem" className={tab === 'history' ? 'on' : ''} onClick={() => openPage('history')}>Round History And Charts</button>
            <button type="button" role="menuitem" className="logout" onClick={onLogout}>Log Out</button>
          </div>
        </div>}
      </div>
    </div>
  </header>
}
