// Accept invite (/invite/:token): validate the token, then create the
// account. Invalid/expired/used tokens show a calm state card.
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, acceptInvite, inviteInfo } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { Button, Field, Icon, Input } from '../../ui/index.ts';
import { AuthShell } from './AuthShell.tsx';
import { PasswordMeter } from './PasswordMeter.tsx';
import { isValidEmail, storeSession } from './session.ts';
import './auth.css';

function tokenFromPath(pathname: string): string {
  const parts = pathname.split('/');
  return parts[2] ?? '';
}

export default function InviteScreen() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const location = useLocation();
  const { data: instance } = useInstance();
  const token = tokenFromPath(location.pathname);

  const [info, setInfo] = useState<{ valid: boolean; inviterName: string | null; instanceName: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api(inviteInfo, { params: { token } })
      .then((r) => {
        if (!cancelled) setInfo(r.data);
      })
      .catch(() => {
        if (!cancelled) setInfo({ valid: false, inviterName: null, instanceName: instance?.name ?? '' });
      });
    return () => {
      cancelled = true;
    };
  }, [token, instance?.name]);

  const done = () => navigate({ to: '/calendar' });

  return (
    <AuthShell instance={instance}>
      {!info ? (
        <div className="au-card">
          <div className="au-state">
            <div className="skeleton" style={{ width: 240, height: 20 }} />
            <div className="skeleton" style={{ width: 180, height: 14 }} />
          </div>
        </div>
      ) : info.valid ? (
        <InviteForm
          inviterName={info.inviterName}
          instanceName={info.instanceName}
          token={token}
          onDone={done}
        />
      ) : (
        <div className="au-card">
          <div className="au-state">
            <span className="au-state__icon">
              <Icon name="alert-circle" className="i i-xl" />
            </span>
            <span className="au-state__title">{t('invite.invalidTitle')}</span>
            <span className="au-state__hint">{t('invite.invalidHint', { name: info.inviterName ?? '' })}</span>
            <div className="au-state__action">
              <Button variant="secondary" onClick={() => navigate({ to: '/login' })}>
                {t('invite.backToLogin')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AuthShell>
  );
}

interface InviteFormProps {
  inviterName: string | null;
  instanceName: string;
  token: string;
  onDone: () => void;
}

export function InviteForm({ inviterName, instanceName, token, onDone }: InviteFormProps) {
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
    if (confirm !== password) next.confirm = t('invite.mismatch');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function doSubmit(): Promise<void> {
    setServerError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      const { data } = await api(acceptInvite, {
        params: { token },
        body: { name: name.trim(), email: email.trim(), password },
      });
      storeSession(data);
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
      <h1 className="au-card__title">{t('invite.title')}</h1>
      <div className="au-invite">
        <span className="avatar avatar--lg" style={{ '--avatar-bg': 'var(--accent)' } as CSSProperties}>
          {initials(inviterName)}
        </span>
        <p className="au-invite__text">
          {t('invite.invitedBy', { name: inviterName ?? '' })} <b>{instanceName}</b>
        </p>
      </div>
      <Field label={t('invite.name')} htmlFor="s02i-name" error={errors.name}>
        <Input id="s02i-name" value={name} onChange={(e) => setName(e.target.value)} disabled={submitting} autoComplete="name" />
      </Field>
      <Field label={t('invite.email')} htmlFor="s02i-email" help={t('invite.emailHelp')} error={errors.email}>
        <Input id="s02i-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} autoComplete="email" />
      </Field>
      <Field label={t('invite.password')} htmlFor="s02i-pass" error={errors.password}>
        <Input id="s02i-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} autoComplete="new-password" />
        <PasswordMeter password={password} />
      </Field>
      <Field label={t('invite.confirm')} htmlFor="s02i-confirm" error={errors.confirm}>
        <Input id="s02i-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={submitting} autoComplete="new-password" />
      </Field>
      <Button variant="primary" className="au-submit" loading={submitting} disabled={submitting} type="submit">
        {t('invite.submit')}
      </Button>
    </form>
  );
}

function initials(name: string | null): string {
  return (name ?? '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
