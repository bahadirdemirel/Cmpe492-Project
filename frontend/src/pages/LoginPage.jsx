import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/auth-context.js'
import { AuthLayout, Field, FormError } from '../components/AuthLayout.jsx'
import { useWallet } from '../web3/wallet-context.js'

export default function LoginPage() {
  const { login, walletSession } = useAuth()
  const wallet = useWallet()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ username: '', password: '' })
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const update = (event) => setForm((f) => ({ ...f, [event.target.name]: event.target.value }))

  async function walletLogin() {
    setSubmitting(true)
    setFormError('')
    try {
      await walletSession(wallet)
      navigate(location.state?.from?.pathname ?? '/dashboard', { replace: true })
    } catch (err) {
      setFormError(err.shortMessage || err.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setFieldErrors({})
    setFormError('')
    try {
      await login(form.username.trim(), form.password)
      navigate(location.state?.from?.pathname ?? '/dashboard', { replace: true })
    } catch (err) {
      setFieldErrors(err.fieldErrors?.() ?? {})
      setFormError(err.message)
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Log in"
      subtitle="Welcome back. Log in to pick the next song."
      footer={
        <>
          No account yet? <Link to="/register" state={location.state}>Create one</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        <FormError message={formError} />
        {wallet.hasWallet && <button type="button" className="button accent wallet-login" disabled={submitting}
          onClick={walletLogin}>Sign in with MetaMask</button>}
        <Field
          label="Username"
          name="username"
          autoComplete="username"
          required
          autoFocus
          value={form.username}
          onChange={update}
          error={fieldErrors.username}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={update}
          error={fieldErrors.password}
        />
        <button type="submit" className="button primary" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthLayout>
  )
}
