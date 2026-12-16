// Login. 429 (rate_limited) shows a live Retry-After countdown in the
// banner and disables submit until it elapses.
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, login } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { Button, Field, Input } from '../../ui/index.ts';
import { AuthShell } from './AuthShell.tsx';
import { storeSession } from './session.ts';
import './auth.css';

export default function LoginScreen() {
  const navigate = useNavigate();
  const { data: instance } = useInstance();
  return (
    <AuthShell instance={instance}>
      <LoginForm onDone={() => navigate({ to: '/calendar' })} openRegistration={instance?.registrationMode === 'open'} />
    </AuthShell>
  );
}

interface LoginFormProps {
  onDone: () => void;
  openRegistration: boolean;
}

export function LoginForm({ onDone, openRegistration }: LoginFormProps) {
  const { t } = useTranslation('auth');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryIn, setRetryIn] = useState(0);

  useEffect(() => {
    if (retryIn <= 0) return;
    const id = setInterval(() => {
      setRetryIn((s) => {
        if (s <= 1) {
          setError(null);
          window.clearInterval(id);
          return 0;
        }
        const next = s - 1;
        setError(t('login.rateLimited', { seconds: next }));
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [retryIn, t]);

  async function doSubmit(): Promise<void> {
    setError(null);
    if (retryIn > 0) return;
    setSubmitting(true);
    try {
      const { data } = await api(login, { body: { email: email.trim(), password } });
      storeSession(data);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'rate_limited') {
        const seconds = Number((err.details as { retryAfter?: number } | undefined)?.retryAfter) || 30;
        setRetryIn(Math.max(1, seconds));
        setError(t('login.rateLimited', { seconds: Math.max(1, seconds) }));
      } else if (err instanceof ApiError && err.code === 'forbidden') {
        // Disabled / pending-deletion accounts: the server message is specific.
        setError(err.message || t('login.error'));
      } else {
        setError(t('login.error'));
      }
      if (err instanceof ApiError && err.code !== 'rate_limited') setPassword('');
      setSubmitting(false);
    }
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    void doSubmit();
  }

  return (
    <form className="au-card" onSubmit={submit} noValidate>
      {error && (
        <div className="banner banner--error">
          <svg className="i">
            <use href="#i-alert-circle" />
          </svg>
          <div className="banner__body">{error}</div>
        </div>
      )}
      <h1 className="au-card__title">{t('login.title')}</h1>
      <Field label={t('login.email')} htmlFor="s02-email">
        <Input id="s02-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} autoComplete="email" />
      </Field>
      <Field label={t('login.password')} htmlFor="s02-pass">
        <Input id="s02-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} autoComplete="current-password" />
      </Field>
      <Button variant="primary" className="au-submit" loading={submitting} disabled={submitting || retryIn > 0} type="submit">
        {t('login.submit')}
      </Button>
      {openRegistration && (
        <p className="au-helper">
          {t('login.newHere')} <Link to="/register">{t('login.createAccount')}</Link>
        </p>
      )}
      <p className="au-helper">{t('login.forgot')}</p>
    </form>
  );
}
