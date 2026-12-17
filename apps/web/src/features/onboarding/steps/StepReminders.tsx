// Step 4 · Reminders: push on this device + optional ntfy/gotify
// channels. Channels are created on Continue when their fields are filled.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, Input, Button } from '../../../ui/index.ts';
import { looksLikePrivateServer, subscribePush, pushPermissionState } from '../../settings/push.ts';

export interface StepRemindersValue {
  ntfy: { server: string; topic: string; token: string } | null;
  gotify: { url: string; token: string } | null;
}

interface StepRemindersProps {
  instance: { vapidPublicKey: string | null } | undefined;
  value: StepRemindersValue;
  onChange: (v: StepRemindersValue) => void;
}

export function StepReminders({ instance, value, onChange }: StepRemindersProps) {
  const { t } = useTranslation('onboarding');
  const [pushState, setPushState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>(() =>
    pushPermissionState(),
  );
  const [pushBusy, setPushBusy] = useState(false);

  const ntfy = value.ntfy ?? { server: 'https://ntfy.sh', topic: '', token: '' };
  const gotify = value.gotify ?? { url: '', token: '' };
  const setNtfy = (patch: Partial<typeof ntfy>): void =>
    onChange({ ...value, ntfy: { ...ntfy, ...patch } });
  const setGotify = (patch: Partial<typeof gotify>): void =>
    onChange({ ...value, gotify: { ...gotify, ...patch } });

  const pushOn = pushState === 'granted';

  async function enablePush(): Promise<void> {
    setPushBusy(true);
    const result = await subscribePush({ vapidPublicKey: instance?.vapidPublicKey ?? null });
    setPushBusy(false);
    if (result.ok) setPushState('granted');
    else setPushState(result.errorKey === 'denied' ? 'denied' : 'unsupported');
  }

  return (
    <>
      <div className="ob-chan">
        <div className="ob-chan__head">
          <span className="ob-chan__icon">
            <Icon name="smartphone" />
          </span>
          <span className="ob-chan__title">{t('step.reminders.pushTitle')}</span>
          <span className="ob-chan__status">
            {pushOn ? (
              <span className="ob-state__status ob-state__status--ok">
                {t('step.reminders.pushGranted')}
              </span>
            ) : pushState === 'denied' ? (
              <span className="ob-state__status ob-state__status--err">
                {t('step.reminders.pushDenied')}
              </span>
            ) : (
              t('step.reminders.pushNotAsked')
            )}
          </span>
          {!pushOn && pushState !== 'denied' && pushState !== 'unsupported' && (
            <Button
              variant="secondary"
              size="sm"
              loading={pushBusy}
              onClick={() => void enablePush()}
            >
              {t('step.reminders.enable')}
            </Button>
          )}
        </div>
        <p className="ob-chan__hint">{t('step.reminders.pushHint')}</p>
      </div>

      <div className="ob-chan">
        <div className="ob-chan__head">
          <span className="ob-chan__icon">
            <Icon name="send" />
          </span>
          <span className="ob-chan__title">{t('step.reminders.ntfy')}</span>
          <span className="ob-chan__status">{t('step.reminders.notTested')}</span>
        </div>
        <div className="ob-chan__fields">
          <div className="field">
            <label className="field__label">{t('step.reminders.ntfyServer')}</label>
            <Input value={ntfy.server} onChange={(e) => setNtfy({ server: e.target.value })} />
          </div>
          <div className="field">
            <label className="field__label">{t('step.reminders.ntfyTopic')}</label>
            <Input value={ntfy.topic} onChange={(e) => setNtfy({ topic: e.target.value })} />
          </div>
        </div>
        <p className="ob-chan__hint">{t('step.reminders.ntfyHint')}</p>
        {looksLikePrivateServer(ntfy.server) && (
          <p className="ob-chan__hint ob-chan__hint--err">{t('step.reminders.ntfyPrivateHint')}</p>
        )}
      </div>

      <div className="ob-chan">
        <div className="ob-chan__head">
          <span className="ob-chan__icon">
            <Icon name="bell" />
          </span>
          <span className="ob-chan__title">{t('step.reminders.gotify')}</span>
          <span className="ob-chan__status">{t('step.reminders.notTested')}</span>
        </div>
        <div className="ob-chan__fields">
          <div className="field">
            <label className="field__label">{t('step.reminders.gotifyServer')}</label>
            <Input value={gotify.url} onChange={(e) => setGotify({ url: e.target.value })} />
          </div>
          <div className="field">
            <label className="field__label">{t('step.reminders.gotifyToken')}</label>
            <Input
              type="password"
              value={gotify.token}
              onChange={(e) => setGotify({ token: e.target.value })}
            />
          </div>
        </div>
        <p className="ob-chan__hint">{t('step.reminders.gotifyHint')}</p>
      </div>

      <p className="ob-helper">
        <svg className="i">
          <use href="#i-info" />
        </svg>
        {t('step.reminders.skipHint')}
      </p>
    </>
  );
}
