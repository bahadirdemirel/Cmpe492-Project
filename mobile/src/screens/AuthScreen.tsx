import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { AuthLayout, Body, Button, Field, FormError } from '../components/UI';
import { useTheme } from '../theme';

export function AuthScreen({ mode, onChangeMode }: { mode: 'login' | 'register'; onChangeMode(): void }) {
  const { login, register } = useAuth();
  const { styles } = useTheme();
  const registering = mode === 'register';
  const [form, setForm] = useState({ username: '', email: '', password: '', confirmPassword: '' });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const update = (field: keyof typeof form) => (text: string) => setForm(previous => ({ ...previous, [field]: text }));

  async function submit() {
    if (lock.current) return;
    setFieldErrors({});
    setFormError('');
    const errors: Record<string, string> = {};
    if (!form.username.trim()) errors.username = 'This field is required.';
    if (!form.password) errors.password = 'This field is required.';
    if (registering && form.password !== form.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
    if (Object.keys(errors).length) { setFieldErrors(errors); return; }
    lock.current = true;
    setSubmitting(true);
    try {
      if (registering) await register({ username: form.username.trim(), email: form.email.trim(), password: form.password });
      else await login(form.username.trim(), form.password);
    } catch (error) {
      setFieldErrors(error instanceof ApiError ? error.fieldErrors() : {});
      setFormError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally { lock.current = false; setSubmitting(false); }
  }

  return <AuthLayout title={registering ? 'Create an account' : 'Log in'}
    subtitle={registering ? 'Sign up to browse the library and request songs.' : 'Welcome back. Log in to pick the next song.'}
    footer={<>{registering ? 'Already have an account? ' : 'No account yet? '}
      <Body style={styles.link} accessibilityRole="link" onPress={onChangeMode}>{registering ? 'Log in' : 'Create one'}</Body>
    </>}>
    <View style={styles.form}>
      <FormError message={formError} />
      <Field label="Username" autoComplete="username" autoFocus value={form.username} onChangeText={update('username')}
        error={fieldErrors.username} editable={!submitting} returnKeyType="next" />
      {registering && <Field label="Email (optional)" autoComplete="email" keyboardType="email-address" value={form.email}
        onChangeText={update('email')} error={fieldErrors.email} editable={!submitting} />}
      <Field label="Password" secureTextEntry autoComplete={registering ? 'new-password' : 'current-password'}
        value={form.password} onChangeText={update('password')} error={fieldErrors.password} editable={!submitting}
        hint={registering ? 'At least 8 characters. Not too common, not only numbers, not close to your username.' : undefined}
        onSubmitEditing={registering ? undefined : submit} returnKeyType={registering ? 'next' : 'go'} />
      {registering && <Field label="Confirm password" secureTextEntry autoComplete="new-password" value={form.confirmPassword}
        onChangeText={update('confirmPassword')} error={fieldErrors.confirmPassword} editable={!submitting}
        onSubmitEditing={submit} returnKeyType="go" />}
      <Button accent disabled={submitting} onPress={() => { void submit(); }}>
        {submitting ? (registering ? 'Creating account…' : 'Logging in…') : (registering ? 'Create account' : 'Log in')}
      </Button>
    </View>
  </AuthLayout>;
}
