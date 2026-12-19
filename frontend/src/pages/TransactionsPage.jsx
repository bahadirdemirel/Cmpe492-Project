import { AppShell } from '../components/AppShell.jsx'
import { TransactionHistory } from '../components/TransactionHistory.jsx'

export default function TransactionsPage() {
  return <AppShell section="transactions"><TransactionHistory /></AppShell>
}
