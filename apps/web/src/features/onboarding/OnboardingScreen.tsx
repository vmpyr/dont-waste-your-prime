// Onboarding wizard: 5 skippable steps → finish sets onboardingDone and
// creates the starter spaces/projects/channels picked along the way.
import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  archiveSpace,
  createChannel,
  createProject,
  createSpace,
  deleteSpace,
  importIcs,
  listSpaces,
  newId,
  patchSettings,
  patchSpace,
  type Id,
  type MeResponse,
  type UserSettingsPatch,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useInstance } from '../../hooks/useQueries.ts';
import { useToasts } from '../../state/toasts.ts';
import { Button } from '../../ui/index.ts';
import { LogoMark } from '../auth/LogoMark.tsx';
import { localeToPatch, StepLocale, type StepLocaleValue } from './steps/StepLocale.tsx';
import { defaultBoundaries, StepDay, type StepDayValue } from './steps/StepDay.tsx';
import { StepSpaces, type StepSpacesValue } from './steps/StepSpaces.tsx';
import { StepReminders, type StepRemindersValue } from './steps/StepReminders.tsx';
import { StepImport, type StepImportValue } from './steps/StepImport.tsx';
import { detectBrowserTimezone } from './steps/StepLocale.tsx';
import './onboarding.css';

const STEPS = 5;
const PROJECT_COLORS = ['orange', 'teal', 'pink'] as const;

interface Draft {
  locale: StepLocaleValue;
  day: StepDayValue;
  spaces: StepSpacesValue;
  reminders: StepRemindersValue;
  importDraft: StepImportValue;
}

export default function OnboardingScreen() {
  const { t } = useTranslation('onboarding');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: instance } = useInstance();
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(initialDraft());
  const [busy, setBusy] = useState(false);

  const me = queryClient.getQueryData<MeResponse | null>(['me']);

  // Resources created by a previous finish attempt (a partial failure leaves
  // onboardingDone unset and the user retries — these must not be duplicated).
  const createdRef = useRef<{
    spaces: { name: string; id: Id }[];
    projects: string[];
    channels: { ntfy: boolean; gotify: boolean };
    imported: boolean;
  }>({ spaces: [], projects: [], channels: { ntfy: false, gotify: false }, imported: false });

  const patchDraft = (p: Partial<Draft>): void => setDraft((d) => ({ ...d, ...p }));

  async function applySettings(patch: UserSettingsPatch): Promise<void> {
    const { data: updated } = await api(patchSettings, { body: patch });
    queryClient.setQueryData(queryKeys.settings(), updated);
    if (me) queryClient.setQueryData(['me'], { ...me, settings: { ...me.settings, ...updated } });
  }

  async function finish(): Promise<void> {
    setBusy(true);
    try {
      const { spaces, reminders, importDraft } = draft;
      const done = createdRef.current;
      const created = done.spaces;

      // Signup already creates a starter Personal space; reuse it instead of
      // duplicating it, and remove it when the user unchecks Personal.
      const { data: existingSpaces } = await api(listSpaces, { query: {} });
      const findExisting = (name: string) =>
        existingSpaces.find(
          (s) => s.archivedAt == null && s.name.toLowerCase() === name.toLowerCase(),
        );

      // Starter spaces + goal projects (step 3). Each step records what it
      // created before moving on, so a retry resumes where the last attempt
      // stopped instead of re-creating resources that already exist.
      if (spaces.birthdays && !created.some((c) => c.name === t('step.spaces.birthdays'))) {
        const existing = findExisting(t('step.spaces.birthdays'));
        if (existing) {
          created.push({ name: t('step.spaces.birthdays'), id: existing.id });
        } else {
          const { data } = await api(createSpace, {
            body: {
              id: newId(),
              kind: 'calendar',
              name: t('step.spaces.birthdays'),
              color: 'red',
              icon: 'cake',
              defaultReminders: [
                { id: newId(), anchor: 'start', daysBefore: 1, at: '09:00', channels: 'all', allowAtNight: false },
                { id: newId(), anchor: 'start', offsetMin: 60, channels: 'all', allowAtNight: false },
              ],
            },
          });
          created.push({ name: t('step.spaces.birthdays'), id: data.id });
        }
      }
      if (spaces.personal && !created.some((c) => c.name === t('step.spaces.personal'))) {
        const existingPersonal = findExisting(t('step.spaces.personal'));
        if (existingPersonal) {
          // Restyle the signup-created space to match onboarding.
          await api(patchSpace, {
            params: { id: existingPersonal.id },
            body: { color: 'blue', icon: 'home' },
          });
          created.push({ name: t('step.spaces.personal'), id: existingPersonal.id });
        } else {
          const { data } = await api(createSpace, {
            body: { id: newId(), kind: 'calendar', name: t('step.spaces.personal'), color: 'blue', icon: 'home' },
          });
          created.push({ name: t('step.spaces.personal'), id: data.id });
        }
      } else if (!spaces.personal && (spaces.birthdays || spaces.goal)) {
        const existingPersonal = findExisting(t('step.spaces.personal'));
        if (existingPersonal) {
          // Unchecking Personal while another space is being created: remove
          // the starter space instead of leaving it behind.
          await api(archiveSpace, { params: { id: existingPersonal.id }, body: {} });
          await api(deleteSpace, { params: { id: existingPersonal.id } });
        }
      }
      let lastUsed: Id | null = null;
      if (spaces.goal) {
        const goalName = spaces.goalName || t('step.spaces.goal');
        let goalId = created.find((c) => c.name === goalName)?.id ?? null;
        if (!goalId) {
          const { data: goal } = await api(createSpace, {
            body: {
              id: newId(),
              kind: 'goal',
              name: goalName,
              color: 'indigo',
              icon: 'target',
              weeklyTargetMin: spaces.weeklyTargetMin,
            },
          });
          goalId = goal.id;
          created.push({ name: goalName, id: goal.id });
        }
        lastUsed = goalId;
        for (const [i, project] of spaces.projects.entries()) {
          if (done.projects.includes(project)) continue;
          await api(createProject, {
            params: { id: goalId },
            body: { id: newId(), name: project, color: PROJECT_COLORS[i % PROJECT_COLORS.length] ?? 'orange', sortOrder: i },
          });
          done.projects.push(project);
        }
      }

      // Reminder channels (step 4).
      if (reminders.ntfy?.topic && !done.channels.ntfy) {
        await api(createChannel, {
          body: {
            id: newId(),
            kind: 'ntfy',
            name: 'ntfy',
            config: { server: reminders.ntfy.server, topic: reminders.ntfy.topic, ...(reminders.ntfy.token ? { token: reminders.ntfy.token } : {}) },
          },
        });
        done.channels.ntfy = true;
      }
      if (reminders.gotify?.url && !done.channels.gotify) {
        await api(createChannel, {
          body: {
            id: newId(),
            kind: 'gotify',
            name: 'Gotify',
            config: { url: reminders.gotify.url, ...(reminders.gotify.token ? { token: reminders.gotify.token } : {}) },
          },
        });
        done.channels.gotify = true;
      }

      // Birthdays ICS import (step 5) — target by the name chosen in step 5.
      if (!done.imported && importDraft.fileId && importDraft.target) {
        const target = created.find((c) => c.name === importDraft.target) ?? created[0];
        if (target) {
          await api(importIcs, { body: { fileId: importDraft.fileId, spaceId: target.id } });
          done.imported = true;
        }
      }

      // Settings last: onboardingDone flips only once every picked resource
      // exists, so a failed finish never looks complete (and a reload sends the
      // user back to finish, not past it).
      const settingsPatch: UserSettingsPatch = {
        ...localeToPatch(draft.locale),
        dayBoundaries: draft.day.boundaries,
        nightRender: draft.day.nightRender,
        onboardingDone: true,
      };
      if (lastUsed) settingsPatch.lastUsedSpaceId = lastUsed;
      await applySettings(settingsPatch);

      void queryClient.invalidateQueries({ queryKey: queryKeys.spaces() });
      navigate({ to: '/calendar' });
    } catch (err) {
      useToasts.getState().show({
        variant: 'danger',
        message: err instanceof ApiError ? err.message : t('done.title'),
        duration: 6000,
      });
      setBusy(false);
    }
  }

  async function skipSetup(): Promise<void> {
    setBusy(true);
    try {
      await applySettings({ onboardingDone: true });
      navigate({ to: '/calendar' });
    } catch {
      setBusy(false);
    }
  }

  const stepTitles = [
    'step.locale.title',
    'step.day.title',
    'step.spaces.title',
    'step.reminders.title',
    'step.import.title',
  ] as const;

  const targets: { name: string }[] = [
    ...(draft.spaces.birthdays ? [{ name: t('step.spaces.birthdays') }] : []),
    ...(draft.spaces.personal ? [{ name: t('step.spaces.personal') }] : []),
    ...(draft.spaces.goal ? [{ name: draft.spaces.goalName || t('step.spaces.goal') }] : []),
  ];

  return (
    <div className="ob-page">
      <div className="ob-panel">
        <div className="ob-top">
          <span className="ob-brand">
            <LogoMark />
            {t('brand')}
          </span>
          <button className="ob-skipsetup" disabled={busy} onClick={() => void skipSetup()}>
            {t('skipSetup')}
          </button>
        </div>
        <div className="ob-progress">
          <span className="ob-segs">
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className={['ob-seg', i < step - 1 && 'is-done', i === step - 1 && 'is-current'].filter(Boolean).join(' ')} />
            ))}
          </span>
        </div>
        <span className="ob-count">{t('stepCount', { current: step, total: STEPS })}</span>
        <h1 className="ob-title">{t(stepTitles[step - 1] ?? 'step.locale.title')}</h1>
        <div className="ob-body">
          {step === 1 && <StepLocale value={draft.locale} onChange={(locale) => patchDraft({ locale })} />}
          {step === 2 && <StepDay value={draft.day} onChange={(day) => patchDraft({ day })} />}
          {step === 3 && <StepSpaces value={draft.spaces} onChange={(spaces) => patchDraft({ spaces })} />}
          {step === 4 && (
            <StepReminders instance={instance} value={draft.reminders} onChange={(reminders) => patchDraft({ reminders })} />
          )}
          {step === 5 && (
            <StepImport targets={targets} value={draft.importDraft} onChange={(importDraft) => patchDraft({ importDraft })} />
          )}
        </div>
        <div className="ob-foot">
          <Button variant="ghost" disabled={step === 1 || busy} onClick={() => setStep((s) => s - 1)}>
            {t('back')}
          </Button>
          <button className="ob-skipstep" disabled={busy} onClick={() => (step === STEPS ? void finish() : setStep((s) => s + 1))}>
            {step === STEPS ? t('step.import.skipImport') : t('skipStep')}
          </button>
          <div className="ob-foot__spacer" />
          <Button variant="primary" loading={busy} disabled={busy} onClick={() => (step === STEPS ? void finish() : setStep((s) => s + 1))}>
            {step === STEPS ? t('step.import.finish') : t('continue')}
          </Button>
        </div>
      </div>
    </div>
  );
}

function initialDraft(): Draft {
  return {
    locale: { timezone: detectBrowserTimezone(), hour12: 'auto', weekStart: 'auto' },
    day: { boundaries: defaultBoundaries(), nightRender: 'collapsed' },
    spaces: {
      birthdays: true,
      personal: true,
      goal: false,
      goalName: '',
      projects: [],
      weeklyTargetMin: 5 * 60,
    },
    reminders: { ntfy: null, gotify: null },
    importDraft: { fileName: null, fileId: null, count: null, target: '' },
  };
}