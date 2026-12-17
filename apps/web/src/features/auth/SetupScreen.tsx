// Instance setup: admin account + instance name + registration mode.
import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ApiError, setup, type RegistrationMode } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { Button, Field, Icon, Input } from '../../ui/index.ts';
import { AuthShell } from './AuthShell.tsx';
import { PasswordMeter } from './PasswordMeter.tsx';
import { isValidEmail, storeSession } from './session.ts';
import './auth.css';

export default function SetupScreen() {
  const navigate = useNavigate();
  const { data: instance } = useInstance();
  return (
    <AuthShell instance={instance}>
      <SetupForm onDone={() => navigate({ to: '/calendar' })} />
    </AuthShell>
  );
}

const REG_MODES: RegistrationMode[] = ['invite', 'open', 'closed'];

interface SetupFormProps {
  onDone: () => void;
}

export function SetupForm({ onDone }: SetupFormProps) {
  const { t } = useTranslation('auth');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [instanceName, setInstanceName] = useState('Prime @ home');
  const [regMode, setRegMode] = useState<RegistrationMode>('invite');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (name.trim() === '') next.name = t('setup.nameError');
    if (!isValidEmail(email)) next.email = t('setup.emailError');
    if (password.length < 10) next.password = t('meter.hint');
    if (confirm !== password) next.confirm = t('setup.mismatch');
    if (setupCode.trim() === '') next.setupCode = t('setup.codeError');
    if (instanceName.trim() === '') next.instanceName = t('setup.instanceError');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function doSubmit(): Promise<void> {
    setServerError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      const { data } = await api(setup, {
        body: {
          setupToken: setupCode.trim(),
          admin: { name: name.trim(), email: email.trim(), password },
          instanceName: instanceName.trim(),
          registrationMode: regMode,
        },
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
          <Icon name="alert-circle" />
          <div className="banner__body">
            {serverError}
            <div className="banner__actions">
              <Button variant="ghost" size="sm" onClick={() => void doSubmit()} type="button">
                {t('setup.retry')}
              </Button>
            </div>
          </div>
        </div>
      )}
      <h1 className="au-card__title">{t('setup.title')}</h1>
      <span className="au-sec">{t('setup.secAdmin')}</span>
      <Field label={t('setup.name')} htmlFor="s01-name" error={errors.name}>
        <Input id="s01-name" value={name} onChange={(e) => setName(e.target.value)} disabled={submitting} autoComplete="name" />
      </Field>
      <Field label={t('setup.email')} htmlFor="s01-email" error={errors.email}>
        <Input id="s01-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} autoComplete="email" />
      </Field>
      <Field label={t('setup.password')} htmlFor="s01-pass" error={errors.password}>
        <Input id="s01-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} autoComplete="new-password" />
        <PasswordMeter password={password} />
      </Field>
      <Field label={t('setup.confirm')} htmlFor="s01-confirm" error={errors.confirm}>
        <Input id="s01-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={submitting} autoComplete="new-password" />
      </Field>
      <Field label={t('setup.code')} htmlFor="s01-code" help={t('setup.codeHelp')} error={errors.setupCode}>
        <Input id="s01-code" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} disabled={submitting} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </Field>
      <span className="au-sec">{t('setup.secInstance')}</span>
      <Field label={t('setup.instanceName')} htmlFor="s01-instance" help={t('setup.instanceHelp')} error={errors.instanceName}>
        <Input id="s01-instance" value={instanceName} onChange={(e) => setInstanceName(e.target.value)} disabled={submitting} />
      </Field>
      <span className="au-sec">{t('setup.secReg')}</span>
      <div className="au-opts">
        {REG_MODES.map((mode) => (
          <label className="au-opt" key={mode}>
            <input className="au-opt__input" type="radio" name="s01-reg" aria-label={t(`setup.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}`)} checked={regMode === mode} disabled={submitting} onChange={() => setRegMode(mode)} />
            <span className="au-opt__box">
              <span className="au-opt__icon">
                <Icon name={mode === 'invite' ? 'lock' : mode === 'open' ? 'users' : 'key'} />
              </span>
              <span className="au-opt__text">
                <span className="au-opt__title">
                  {t(`setup.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}`)}
                  {mode === 'invite' && <span className="au-rec">{t('setup.regInviteRec')}</span>}
                </span>
                <span className="au-opt__desc">{t(`setup.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}Desc`)}</span>
              </span>
              <span className="au-opt__radio" />
            </span>
          </label>
        ))}
      </div>
      <Button variant="primary" className="au-submit" loading={submitting} disabled={submitting} type="submit">
        {submitting ? t('setup.submitting') : t('setup.submit')}
      </Button>
    </form>
  );
}
