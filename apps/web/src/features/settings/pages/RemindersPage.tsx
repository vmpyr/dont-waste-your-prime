// Reminders & channels: default reminders, quiet night, push/ntfy/gotify.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  createChannel,
  deleteChannel,
  listChannels,
  newId,
  testChannel,
  type ChannelDTO,
  type ReminderRule,
} from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useInstance, useSettings } from '../../../hooks/useQueries.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Button, Field, Icon, IconButton, Input, Switch } from '../../../ui/index.ts';
import { Row, SaveStatus, Section } from '../controls.tsx';
import { looksLikePrivateServer, subscribePush, type PushState } from '../push.ts';
import { useSettingsPatch } from '../useSettingsPatch.ts';
import '../settings.css';

const OFFSETS: { min: number; label: string; day?: boolean }[] = [
  { min: 10, label: '10m before' },
  { min: 30, label: '30m before' },
  { min: 60, label: '1h before' },
  { min: 120, label: '2h before' },
  { min: 1440, label: '1 day before @ 09:00', day: true },
];

function ruleLabel(rule: ReminderRule): string {
  if (rule.offsetMin != null) {
    const m = rule.offsetMin;
    if (m < 60) return `${m}m before`;
    if (m < 1440) return `${m / 60}h before`;
    return `${m / 1440} day before @ 09:00`;
  }
  return `${rule.daysBefore ?? 0} day before @ ${rule.at ?? '09:00'}`;
}

/** Map a transport error code to an actionable, human-readable message. */
function channelErrorText(error: string | undefined, t: (key: string) => string): string | null {
  if (!error) return null;
  switch (error) {
    case 'blocked':
      return t('reminders.errorBlocked');
    case 'invalid_url':
      return t('reminders.errorInvalidUrl');
    case 'network_error':
    case 'delivery failed':
    case 'test failed':
      return t('reminders.errorNetwork');
    default:
      return t('reminders.testFailed');
  }
}

export function RemindersPage() {
  const { t } = useTranslation('settings');
  const { data: settings } = useSettings();
  const { data: instance } = useInstance();
  const { patch, saving } = useSettingsPatch();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState<number>(60);

  const { data: channels } = useQuery({
    queryKey: queryKeys.channels(),
    queryFn: () => api(listChannels, {}).then((r) => r.data),
  });
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.channels() });

  const [pushMsg, setPushMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [ntfyForm, setNtfyForm] = useState({ server: 'https://ntfy.sh', topic: '', token: '' });
  const [gotifyForm, setGotifyForm] = useState({ url: '', token: '' });
  const [ntfyErr, setNtfyErr] = useState<string | null>(null);
  const [gotifyErr, setGotifyErr] = useState<string | null>(null);

  const pushChannels = (channels ?? []).filter((c) => c.kind === 'webpush');
  const ntfyChannels = (channels ?? []).filter((c) => c.kind === 'ntfy');
  const gotifyChannels = (channels ?? []).filter((c) => c.kind === 'gotify');

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(deleteChannel, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const testMut = useMutation({
    mutationFn: (id: string) => api(testChannel, { params: { id }, body: {} }).then((r) => r.data),
  });
  const testState = (c: ChannelDTO): { ok: boolean; error?: string } | undefined =>
    testMut.variables === c.id ? testMut.data : undefined;
  const createNtfy = useMutation({
    mutationFn: () =>
      api(createChannel, {
        body: {
          id: newId(),
          kind: 'ntfy' as const,
          name: 'ntfy',
          config: {
            server: ntfyForm.server,
            topic: ntfyForm.topic,
            ...(ntfyForm.token ? { token: ntfyForm.token } : {}),
          },
        },
      }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setNtfyForm({ server: 'https://ntfy.sh', topic: '', token: '' });
      setNtfyErr(null);
    },
    onError: (err) => setNtfyErr(err instanceof ApiError ? err.message : t('saveError')),
  });
  const createGotify = useMutation({
    mutationFn: () =>
      api(createChannel, {
        body: {
          id: newId(),
          kind: 'gotify' as const,
          name: 'Gotify',
          config: { url: gotifyForm.url, ...(gotifyForm.token ? { token: gotifyForm.token } : {}) },
        },
      }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setGotifyForm({ url: '', token: '' });
      setGotifyErr(null);
    },
    onError: (err) => setGotifyErr(err instanceof ApiError ? err.message : t('saveError')),
  });

  const rules = settings?.defaultReminders ?? [];
  const addRule = (): void => {
    const opt = OFFSETS.find((o) => o.min === offset);
    const rule: ReminderRule = opt?.day
      ? {
          id: newId(),
          anchor: 'start',
          daysBefore: 1,
          at: '09:00',
          channels: 'all',
          allowAtNight: false,
        }
      : {
          id: newId(),
          anchor: 'start',
          offsetMin: opt?.min ?? 60,
          channels: 'all',
          allowAtNight: false,
        };
    patch({ defaultReminders: [...rules, rule] });
  };
  const removeRule = (id: string): void => {
    patch({ defaultReminders: rules.filter((r) => r.id !== id) });
  };

  async function enablePush(): Promise<void> {
    setPushBusy(true);
    setPushMsg(null);
    const result = await subscribePush({ vapidPublicKey: instance?.vapidPublicKey ?? null });
    setPushBusy(false);
    if (result.ok) {
      invalidate();
      setPushMsg({ ok: true, text: t('reminders.pushGranted') });
    } else {
      setPushMsg({ ok: false, text: t(`reminders.${result.errorKey ?? 'unsupported'}`) });
    }
  }

  const pushState = (
    'Notification' in window ? Notification.permission : 'unsupported'
  ) as PushState;

  return (
    <>
      <Section
        title={t('reminders.title')}
        status={<SaveStatus saving={saving} online={online} />}
      />
      <Row label={t('reminders.title')} desc={t('reminders.desc')} stack>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
          {rules.map((r) => (
            <div className="st-dev" key={r.id} style={{ borderTop: 'none' }}>
              <Icon name="bell" className="st-block__icon" />
              <span className="st-dev__name">{ruleLabel(r)}</span>
              <span className="st-dev__acts">
                <IconButton
                  icon="trash"
                  size="sm"
                  label={t('reminders.remove')}
                  onClick={() => removeRule(r.id)}
                />
              </span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              className="select"
              value={offset}
              onChange={(e) => setOffset(Number(e.target.value))}
            >
              {OFFSETS.map((o) => (
                <option key={o.min} value={o.min}>
                  {o.label}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" disabled={!online} onClick={addRule}>
              {t('reminders.add')}
            </Button>
          </div>
        </div>
      </Row>
      <Row label={t('reminders.quietNight')} desc={t('reminders.quietNightDesc')}>
        <Switch
          checked={settings?.quietNight ?? true}
          onChange={(v) => patch({ quietNight: v })}
          disabled={!online}
          label={t('reminders.quietNight')}
        />
      </Row>

      <Section title={t('reminders.channelsTitle')} />

      <div className="card st-chan">
        <div className="st-chan__head">
          <span className="st-chan__icon">
            <Icon name="smartphone" />
          </span>
          <span className="st-chan__name">{t('reminders.push')}</span>
          <span className="st-chan__status">
            {pushState === 'granted' || pushChannels.length > 0 ? (
              <span className="st-test-ok">
                <Icon name="check-circle" />
                {t('reminders.pushGranted')}
              </span>
            ) : pushState === 'denied' ? (
              <span className="st-test-err">{t('reminders.denied')}</span>
            ) : (
              t('reminders.notTested')
            )}
          </span>
          {pushState !== 'granted' && pushState !== 'unsupported' && (
            <Button
              variant="secondary"
              size="sm"
              loading={pushBusy}
              disabled={!online || pushBusy}
              onClick={() => void enablePush()}
            >
              {t('reminders.enable')}
            </Button>
          )}
        </div>
        {pushState === 'denied' && (
          <p className="st-note" style={{ marginTop: 0 }}>
            {t('reminders.deniedHint')}
          </p>
        )}
        {pushMsg && (
          <p className={pushMsg.ok ? 'st-test-ok' : 'st-test-err'} style={{ margin: 0 }}>
            {pushMsg.text}
          </p>
        )}
        {pushChannels.length > 0 && (
          <div>
            {pushChannels.map((c) => (
              <ChannelRow
                key={c.id}
                channel={c}
                onDelete={() => deleteMut.mutate(c.id)}
                testMutate={() => testMut.mutate(c.id)}
                testResult={testState(c)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="card st-chan">
        <div className="st-chan__head">
          <span className="st-chan__icon">
            <Icon name="send" />
          </span>
          <span className="st-chan__name">{t('reminders.ntfy')}</span>
          <span className="st-chan__status">
            {ntfyChannels.length > 0 ? (
              <span className="st-test-ok">
                <Icon name="check-circle" />
                {t('reminders.enabled')}
              </span>
            ) : (
              t('reminders.notTested')
            )}
          </span>
        </div>
        <div className="st-fields">
          <Field label={t('reminders.server')} htmlFor="ntfy-server">
            <Input
              id="ntfy-server"
              value={ntfyForm.server}
              onChange={(e) => setNtfyForm((f) => ({ ...f, server: e.target.value }))}
            />
          </Field>
          <Field label={t('reminders.topic')} htmlFor="ntfy-topic">
            <Input
              id="ntfy-topic"
              value={ntfyForm.topic}
              onChange={(e) => setNtfyForm((f) => ({ ...f, topic: e.target.value }))}
            />
          </Field>
        </div>
        {looksLikePrivateServer(ntfyForm.server) && (
          <p className="st-note" style={{ margin: 0 }}>
            {t('reminders.privateServerHint')}
          </p>
        )}
        {ntfyErr && (
          <p className="st-test-err" style={{ margin: 0 }}>
            {ntfyErr}
          </p>
        )}
        <div className="st-chan__foot">
          <Button
            variant="secondary"
            size="sm"
            disabled={!online || ntfyForm.topic === ''}
            loading={createNtfy.isPending}
            onClick={() => createNtfy.mutate()}
          >
            {t('reminders.enable')}
          </Button>
        </div>
        {ntfyChannels.length > 0 && (
          <div>
            {ntfyChannels.map((c) => (
              <ChannelRow
                key={c.id}
                channel={c}
                onDelete={() => deleteMut.mutate(c.id)}
                testMutate={() => testMut.mutate(c.id)}
                testResult={testState(c)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="card st-chan">
        <div className="st-chan__head">
          <span className="st-chan__icon">
            <Icon name="bell" />
          </span>
          <span className="st-chan__name">{t('reminders.gotify')}</span>
          <span className="st-chan__status">
            {gotifyChannels.length > 0 ? (
              <span className="st-test-ok">
                <Icon name="check-circle" />
                {t('reminders.enabled')}
              </span>
            ) : (
              t('reminders.notTested')
            )}
          </span>
        </div>
        <div className="st-fields">
          <Field label={t('reminders.server')} htmlFor="gotify-url">
            <Input
              id="gotify-url"
              value={gotifyForm.url}
              onChange={(e) => setGotifyForm((f) => ({ ...f, url: e.target.value }))}
            />
          </Field>
          <Field label={t('reminders.token')} htmlFor="gotify-token">
            <Input
              id="gotify-token"
              type="password"
              value={gotifyForm.token}
              onChange={(e) => setGotifyForm((f) => ({ ...f, token: e.target.value }))}
            />
          </Field>
        </div>
        {gotifyErr && (
          <p className="st-test-err" style={{ margin: 0 }}>
            {gotifyErr}
          </p>
        )}
        <div className="st-chan__foot">
          <Button
            variant="secondary"
            size="sm"
            disabled={!online || gotifyForm.url === ''}
            loading={createGotify.isPending}
            onClick={() => createGotify.mutate()}
          >
            {t('reminders.enable')}
          </Button>
        </div>
        {gotifyChannels.length > 0 && (
          <div>
            {gotifyChannels.map((c) => (
              <ChannelRow
                key={c.id}
                channel={c}
                onDelete={() => deleteMut.mutate(c.id)}
                testMutate={() => testMut.mutate(c.id)}
                testResult={testState(c)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function ChannelRow({
  channel,
  onDelete,
  testMutate,
  testResult,
}: {
  channel: ChannelDTO;
  onDelete: () => void;
  testMutate: () => void;
  testResult?: { ok: boolean; error?: string };
}) {
  const { t } = useTranslation('settings');
  const cfg = channel.config;
  const name = channel.kind === 'webpush' && 'deviceName' in cfg ? cfg.deviceName : channel.name;
  const meta =
    channel.kind === 'ntfy' && 'server' in cfg
      ? `${cfg.server} / ${cfg.topic}`
      : channel.kind === 'gotify' && 'url' in cfg
        ? cfg.url
        : '';
  // A fresh test result shadows the persisted last-delivery error; the stored
  // error stays visible otherwise so blocked/LAN failures are explained.
  const errorText =
    testResult !== undefined
      ? testResult.ok
        ? null
        : channelErrorText(testResult.error, t)
      : channelErrorText(channel.lastError ?? undefined, t);

  return (
    <div className="st-dev" style={{ flexWrap: 'wrap' }}>
      <Icon name="bell" className="st-block__icon" />
      <span className="st-dev__name">{name}</span>
      {meta && <span className="st-dev__meta">{meta}</span>}
      {testResult !== undefined && testResult.ok && (
        <span className="st-test-ok">{t('reminders.testSent')}</span>
      )}
      {errorText && (
        <span className="st-test-err" style={{ flexBasis: '100%' }}>
          {errorText}
        </span>
      )}
      <span className="st-dev__acts">
        <Button variant="ghost" size="sm" onClick={testMutate}>
          {t('reminders.sendTest')}
        </Button>
        <IconButton icon="trash" size="sm" label={t('reminders.remove')} onClick={onDelete} />
      </span>
    </div>
  );
}
