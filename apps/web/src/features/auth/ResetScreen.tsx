// Password reset via admin-generated one-time link (/reset/:token).
// The endpoint returns Ok (no session), so success routes back to login.
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, resetInfo, resetPassword } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { Button, Field, Icon, Input } from '../../ui/index.ts';
import { AuthShell } from './AuthShell.tsx';
import { PasswordMeter } from './PasswordMeter.tsx';
import './auth.css';

function tokenFromPath(pathname: string): string {
  const parts = pathname.split('/');
  return parts[2] ?? '';
}

export default function ResetScreen() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const location = useLocation();
  const { data: instance } = useInstance();
  const token = tokenFromPath(location.pathname);
  const [valid, setValid] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api(resetInfo, { params: { token } })
      .then((r) => {
        if (!cancelled) setValid(r.data.valid);
      })
      .catch(() => {
        if (!cancelled) setValid(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthShell instance={instance}>
      {valid === null ? (
        <div className="au-card">
          <div className="au-state">
            <div className="skeleton" style={{ width: 240, height: 20 }} />
          </div>
        </div>
      ) : !valid ? (
        <div className="au-card">
          <div className="au-state">
            <span className="au-state__icon">
              <Icon name="clock" className="i i-xl" />
            </span>
            <span className="au-state__title">{t('reset.expiredTitle')}</span>
            <span className="au-state__hint">{t('reset.expiredHint')}</span>
            <div className="au-state__action">
              <Button variant="secondary" onClick={() => navigate({ to: '/login' })}>
                {t('reset.backToLogin')}
              </Button>
            </div>
          </div>
        </div>
      ) : done ? (
        <div className="au-card">
          <div className="au-state">
            <span className="au-state__icon">
              <Icon name="check-circle" className="i i-xl" />
            </span>
            <span className="au-state__title">{t('reset.doneTitle')}</span>
            <span className="au-state__hint">{t('reset.doneHint')}</span>
            <div className="au-state__action">
              <Button variant="primary" onClick={() => navigate({ to: '/login' })}>
                {t('reset.backToLogin')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <ResetForm
          token={token}
          email={''}
          onDone={() => setDone(true)}
        />
      )}
    </AuthShell>
  );
}

interface ResetFormProps {
  token: string;
  email: string;
  onDone: () => void;
}

export function ResetForm({ token, email, onDone }: ResetFormProps) {
  const { t } = useTranslation('auth');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (password.length < 10) next.password = t('meter.hint');
    if (confirm !== password) next.confirm = t('reset.mismatch');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function doSubmit(): Promise<void> {
    setServerError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      await api(resetPassword, { params: { token }, body: { password } });
      onDone();
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : t('error.generic'));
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
      <h1 className="au-card__title">{t('reset.title')}</h1>
      <p className="au-card__sub">{t('reset.sub', { email: email || '…' })}</p>
      <Field label={t('reset.password')} htmlFor="s02r-pass" error={errors.password}>
        <Input id="s02r-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} autoComplete="new-password" />
        <PasswordMeter password={password} />
      </Field>
      <Field label={t('reset.confirm')} htmlFor="s02r-confirm" error={errors.confirm}>
        <Input id="s02r-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={submitting} autoComplete="new-password" />
      </Field>
      <Button variant="primary" className="au-submit" loading={submitting} disabled={submitting} type="submit">
        {t('reset.submit')}
      </Button>
    </form>
  );
}
