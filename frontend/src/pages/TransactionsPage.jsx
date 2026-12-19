import { Link } from 'react-router'
import { TransactionHistory } from '../components/TransactionHistory.jsx'

export default function TransactionsPage() {
  return <main className="library"><div className="toolbar"><Link className="button" to="/dashboard">Global jukebox</Link>
    <Link className="button" to="/local">Local jukebox</Link></div><TransactionHistory /></main>
}
