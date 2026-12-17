// Profile & locale: name + avatar color (patchMe), password change, locale.
import { useState, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, PALETTE_COLORS, changePassword, patchMe, type PaletteColor } from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { useMe, useSettings } from '../../../hooks/useQueries.ts';
import { useToasts } from '../../../state/toasts.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { Button, Field, Input, Segmented } from '../../../ui/index.ts';
import { Row, SaveStatus, Section } from '../controls.tsx';
import { TimezoneSelect } from '../TimezoneSelect.tsx';
import { hour12ToPatch, patchToHour12, patchToWeekStart, weekStartToPatch, type Hour12Choice, type WeekStartChoice } from '../locale.ts';
import { useSettingsPatch } from '../useSettingsPatch.ts';
import { setTheme } from '../../../app/theme.ts';
import type { Theme } from '@prime/contracts';
import '../settings.css';

const AVATAR_COLORS = PALETTE_COLORS as readonly string[];

export function ProfilePage() {
  const { t } = useTranslation('settings');
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { patch, saving } = useSettingsPatch();
  const online = useOnline();

  const name = me?.user.name ?? '';
  const email = me?.user.email ?? '';
  const avatarColor = me?.user.avatarColor ?? 'indigo';
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  // Profile PATCH (name / avatar color); the response replaces the session.
  const profileMut = useMutation({
    mutationFn: (body: { name?: string; avatarColor?: PaletteColor }) =>
      api(patchMe, { body }).then((r) => r.data),
    onSuccess: (data) => {
      queryClient.setQueryData(['me'], data);
      useToasts.getState().show({ variant: 'success', message: t('saved'), duration: 3000 });
    },
  });

  const theme = settings?.theme ?? 'system';
  const hour12 = patchToHour12(settings?.hour12 ?? null);
  const weekStart = patchToWeekStart(settings?.weekStart ?? null);

  function chooseTheme(next: Theme): void {
    setTheme(next);
    patch({ theme: next });
  }

  return (
    <>
      <Section
        title={t('profile.sectionAccount')}
        status={<SaveStatus saving={saving || profileMut.isPending} online={online} />}
      />
      <Row label={t('profile.name')} desc={t('profile.nameDesc')}>
        <span className="st-name-edit">
          <Input
            defaultValue={name}
            style={{ width: 220 }}
            aria-label={t('profile.name')}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next && next !== name) profileMut.mutate({ name: next });
              else e.target.value = name;
            }}
          />
        </span>
      </Row>
      <Row label={t('profile.email')} desc={t('profile.emailDesc')}>
        <Input value={email} disabled readOnly style={{ width: 220 }} aria-label={t('profile.email')} />
      </Row>
      <Row label={t('profile.avatarColor')} desc={t('profile.avatarColorDesc')}>
        <div className="st-avatar-row">
          <span
            className={['avatar', `c-${avatarColor}`].filter(Boolean).join(' ')}
            style={{ '--avatar-bg': 'var(--c)' } as CSSProperties}
          >
            {initials || '?'}
          </span>
          <div className="st-swatches">
            {AVATAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={color}
                className={['swatch', `c-${color}`, color === avatarColor && 'swatch--selected'].filter(Boolean).join(' ')}
                onClick={() => profileMut.mutate({ avatarColor: color as PaletteColor })}
              />
            ))}
          </div>
        </div>
      </Row>

      <PasswordPanel />

      <Section title={t('profile.sectionLocale')} />
      <Row label={t('profile.timezone')} desc={t('profile.timezoneDesc')}>
        <TimezoneSelect
          variant="st"
          value={settings?.timezone ?? 'UTC'}
          onChange={(tz) => patch({ timezone: tz })}
          detected={settings?.timezone == null}
        />
      </Row>
      <Row label={t('profile.timeFormat')} desc={t('profile.timeFormatDesc')}>
        <Segmented<Hour12Choice>
          value={hour12}
          options={[
            { value: 'auto', label: t('auto') },
            { value: 'hour24', label: t('profile.hour24') },
            { value: 'hour12', label: t('profile.hour12') },
          ]}
          onChange={(v) => patch(hour12ToPatch(v))}
        />
      </Row>
      <Row label={t('profile.weekStart')} desc={t('profile.weekStartDesc')}>
        <select
          className="select"
          value={String(weekStart)}
          onChange={(e) => {
            const v = e.target.value;
            patch(weekStartToPatch(v === 'auto' ? 'auto' : (Number(v) as WeekStartChoice)));
          }}
        >
          <option value="auto">{t('auto')}</option>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <option key={d} value={d}>
              {t(`weekdays.${['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][d - 1]}`)}
            </option>
          ))}
        </select>
      </Row>

      <Section title={t('profile.theme')} />
      <Row label={t('profile.theme')} desc={t('profile.themeDesc')}>
        <Segmented<Theme>
          value={theme}
          options={[
            { value: 'system', label: <span><span className="st-theme-prev st-theme-prev--auto" /> {t('profile.themeSystem')}</span> },
            { value: 'light', label: <span><span className="st-theme-prev st-theme-prev--light" /> {t('profile.themeLight')}</span> },
            { value: 'dark', label: <span><span className="st-theme-prev st-theme-prev--dark" /> {t('profile.themeDark')}</span> },
          ]}
          onChange={chooseTheme}
        />
      </Row>
    </>
  );
}

function PasswordPanel() {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    if (next.length < 10) {
      setError(t('passwordHint'));
      return;
    }
    if (next !== confirm) {
      setError(t('profile.mismatch'));
      return;
    }
    setBusy(true);
    try {
      await api(changePassword, { body: { current, next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setOpen(false);
      useToasts.getState().show({ variant: 'success', message: t('profile.passwordChanged'), duration: 4000 });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('saveError'));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Section title={t('profile.passwordTitle')} status={<Button variant="ghost" size="sm" onClick={() => setOpen(true)}>{t('profile.changePassword')}</Button>} />
    );
  }

  return (
    <form className="st-panel" style={{ marginTop: 8 }} onSubmit={(e) => void submit(e)}>
      <div className="st-row__label">{t('profile.passwordTitle')}</div>
      <p className="st-row__desc">{t('profile.passwordDesc')}</p>
      {error && (
        <div className="banner banner--error">
          <svg className="i"><use href="#i-alert-circle" /></svg>
          <div className="banner__body">{error}</div>
        </div>
      )}
      <Field label={t('profile.current')} htmlFor="pw-current">
        <Input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </Field>
      <Field label={t('profile.next')} htmlFor="pw-next">
        <Input id="pw-next" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label={t('profile.confirm')} htmlFor="pw-confirm">
        <Input id="pw-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </Field>
      <div className="st-panel__foot">
        <Button variant="ghost" onClick={() => setOpen(false)} type="button">
          {t('cancel')}
        </Button>
        <Button variant="primary" loading={busy} disabled={busy} type="submit">
          {t('profile.changePassword')}
        </Button>
      </div>
    </form>
  );
}
