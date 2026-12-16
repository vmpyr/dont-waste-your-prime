// Open registration: same fields as the invite card, no token.
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, register } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { Button, Field, Input } from '../../ui/index.ts';
import { AuthShell } from './AuthShell.tsx';
import { PasswordMeter } from './PasswordMeter.tsx';
import { isValidEmail, storeSession } from './session.ts';
import './auth.css';

export default function RegisterScreen() {
  const navigate = useNavigate();
  const { data: instance } = useInstance();
  return (
    <AuthShell instance={instance}>
      <RegisterForm onDone={() => navigate({ to: '/calendar' })} />
    </AuthShell>
  );
}

interface RegisterFormProps {
  onDone: () => void;
}

export function RegisterForm({ onDone }: RegisterFormProps) {
  const { t } = useTranslation('auth');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (name.trim() === '') next.name = t('setup.nameError');
    if (!isValidEmail(email)) next.email = t('setup.emailError');
    if (password.length < 10) next.password = t('meter.hint');
    if (confirm !== password) next.confirm = t('register.mismatch');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function doSubmit(): Promise<void> {
    setServerError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      const { data } = await api(register, {
        body: { name: name.trim(), email: email.trim(), password },
      });
      storeSession(data);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'registration_closed') {
        setServerError(t('register.closed'));
      } else {
        setServerError(err instanceof ApiError ? err.message : t('error.generic'));
      }
      setSubmitting(false);
    }
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    void doSubmit();
  }

  return (
    <form className="au-card" onSubmit={submit} noValidate>
      {serverError && (
        <div className="banner banner--error">
          <svg className="i">
            <use href="#i-alert-circle" />
          </svg>
          <div className="banner__body">{serverError}</div>
        </div>
      )}
      <h1 className="au-card__title">{t('register.title')}</h1>
      <Field label={t('register.name')} htmlFor="s02r-name" error={errors.name}>
        <Input id="s02r-name" value={name} onChange={(e) => setName(e.target.value)} disabled={submitting} autoComplete="name" />
      </Field>
      <Field label={t('register.email')} htmlFor="s02r-email" error={errors.email}>
        <Input id="s02r-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} autoComplete="email" />
      </Field>
      <Field label={t('register.password')} htmlFor="s02r-pass" error={errors.password}>
        <Input id="s02r-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} autoComplete="new-password" />
        <PasswordMeter password={password} />
      </Field>
      <Field label={t('register.confirm')} htmlFor="s02r-confirm" error={errors.confirm}>
        <Input id="s02r-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={submitting} autoComplete="new-password" />
      </Field>
      <Button variant="primary" className="au-submit" loading={submitting} disabled={submitting} type="submit">
        {t('register.submit')}
      </Button>
      <p className="au-helper">
        <Link to="/login">{t('register.backToLogin')}</Link>
      </p>
    </form>
  );
}
