import { Link } from 'react-router'
import { TransactionHistory } from '../components/TransactionHistory.jsx'

export default function TransactionsPage() {
  return <div className="app-shell"><header className="app-header"><nav className="header-inner" aria-label="Activity navigation">
    <Link className="brand-name" to="/transactions">Transactions & income</Link><div className="button-row"><Link className="btn" to="/dashboard">Global jukebox</Link>
      <Link className="btn" to="/local">Local jukebox</Link></div></nav></header><main className="app-main"><TransactionHistory /></main></div>
}
