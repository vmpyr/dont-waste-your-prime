// Admin · Instance: name, registration mode, read-only DB + version,
// and the CLI password-recovery hint.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, VERSION, getInstanceAdmin, patchInstanceAdmin, type RegistrationMode } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { useOnline } from '../../hooks/useOnline.ts';
import { useToasts } from '../../state/toasts.ts';
import { Button, Icon, Input } from '../../ui/index.ts';
import { Row, SaveStatus, Section } from '../settings/controls.tsx';
import '../settings/settings.css';

export function InstancePage() {
  const { t } = useTranslation('admin');
  const online = useOnline();
  const queryClient = useQueryClient();
  const { data: instance } = useQuery({
    queryKey: queryKeys.admin('instance'),
    queryFn: () => api(getInstanceAdmin, {}).then((r) => r.data),
  });
  const { data: pub } = useInstance();
  const [name, setName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const patchMut = useMutation({
    mutationFn: (body: { name?: string; registrationMode?: RegistrationMode }) =>
      api(patchInstanceAdmin, { body }).then((r) => r.data),
    onSuccess: (d) => {
      queryClient.setQueryData(queryKeys.admin('instance'), d);
      void queryClient.invalidateQueries({ queryKey: ['instance'] });
      setName(null);
    },
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('instance.title'), duration: 6000 });
    },
  });

  const regMode = instance?.registrationMode ?? 'invite';

  const copyCmd = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(t('instance.recoveryCmd'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const dbLabel = (instance?.dbBackend ?? 'sqlite') === 'sqlite' ? t('instance.dbBackend.sqlite') : t('instance.dbBackend.postgres');

  return (
    <>
      <Section
        title={t('instance.title')}
        status={<SaveStatus saving={patchMut.isPending} online={online} />}
      />
      <Row label={t('instance.name')} desc={t('instance.nameDesc')}>
        <Input
          style={{ width: 220 }}
          value={name ?? instance?.name ?? ''}
          disabled={!online}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim() !== '') patchMut.mutate({ name: e.target.value.trim() });
          }}
          onBlur={() => {
            if (name != null && name.trim() === '') setName(instance?.name ?? '');
          }}
          aria-label={t('instance.name')}
        />
      </Row>
      <Row label={t('instance.regMode')} desc={t('instance.regModeDesc')} stack>
        {(['invite', 'open', 'closed'] as RegistrationMode[]).map((mode) => (
          <label
            key={mode}
            className={['st-radio-card', regMode === mode && 'is-active'].filter(Boolean).join(' ')}
          >
            <span className="radio">
              <input
                type="radio"
                name="reg-mode"
                checked={regMode === mode}
                disabled={!online}
                aria-label={t(`instance.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}`)}
                onChange={() => patchMut.mutate({ registrationMode: mode })}
              />
              <span className="radio__box" />
            </span>
            <span className="st-radio-card__text">
              <span className="st-radio-card__title">{t(`instance.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}`)}</span>
              <span className="st-radio-card__desc">{t(`instance.reg${mode === 'invite' ? 'Invite' : mode === 'open' ? 'Open' : 'Closed'}Desc`)}</span>
            </span>
          </label>
        ))}
      </Row>

      <Section title={t('instance.systemTitle')} />
      <Row label={t('instance.database')} desc={t('instance.databaseDesc')}>
        <span className="st-dbval">
          <code className="mono" style={{ color: 'var(--text-2)' }}>
            {dbLabel}
          </code>
          <code className="mono" style={{ color: 'var(--text-3)' }}>
            {instance?.dbLocation ?? ''}
          </code>
        </span>
      </Row>
      <Row label={t('instance.version')} desc={t('instance.versionDesc')}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span className="mono" style={{ color: 'var(--text-2)' }}>
            {'v' + (instance?.version ?? pub?.version ?? VERSION)}
          </span>
          <a href={pub?.sourceUrl} target="_blank" rel="noreferrer" className="st-link">
            <Icon name="external-link" className="st-link__i" />
            {t('instance.source')}
          </a>
        </span>
      </Row>

      <Section title={t('instance.recoveryTitle')} />
      <div className="card st-chan" style={{ marginTop: 6 }}>
        <div className="st-chan__head">
          <Icon name="key" className="st-chan__icon" />
          <span className="st-chan__name">{t('instance.recoveryName')}</span>
          <span className="st-chan__status">
            <span className="chip chip--reason">{t('instance.recoveryChip')}</span>
          </span>
        </div>
        <p className="st-note" style={{ marginTop: 0 }}>
          {t('instance.recoveryNote')}
        </p>
        <div className="st-cmd">
          <code>{t('instance.recoveryCmd')}</code>
          <Button variant="secondary" size="sm" onClick={() => void copyCmd()}>
            {copied ? t('copied') : t('copy')}
          </Button>
        </div>
        <p className="st-note" style={{ marginTop: 0 }}>
          {t('instance.recoveryHint')}
        </p>
      </div>
    </>
  );
}