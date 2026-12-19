import { Navigate, Route, Routes } from 'react-router'
import { RedirectIfAuthenticated, RequireAuth } from './auth/RouteGuards.jsx'
import DashboardPage from './pages/JukeboxPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SharedPlaylistPage from './pages/SharedPlaylistPage.jsx'
import LocalJukeboxPage from './pages/LocalJukeboxPage.jsx'
import TransactionsPage from './pages/TransactionsPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/playlist/:token" element={<SharedPlaylistPage />} />
      <Route element={<RedirectIfAuthenticated />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/local" element={<LocalJukeboxPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/local/join/:invite" element={<LocalJukeboxPage />} />
        <Route path="/local/rooms/:roomId" element={<LocalJukeboxPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}
