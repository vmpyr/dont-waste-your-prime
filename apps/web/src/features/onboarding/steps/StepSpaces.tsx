// Step 3 · Starter spaces: Birthdays + Personal calendars and an optional
// Goal with name, project tags and a weekly target stepper.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '../../../ui/index.ts';

export interface StepSpacesValue {
  birthdays: boolean;
  personal: boolean;
  goal: boolean;
  goalName: string;
  projects: string[];
  weeklyTargetMin: number;
}

interface StepSpacesProps {
  value: StepSpacesValue;
  onChange: (v: StepSpacesValue) => void;
}

export const PROJECT_COLORS = ['orange', 'teal', 'pink'] as const;

export function StepSpaces({ value, onChange }: StepSpacesProps) {
  const { t } = useTranslation('onboarding');
  const [projectInput, setProjectInput] = useState('');
  const set = (patch: Partial<StepSpacesValue>): void => onChange({ ...value, ...patch });

  const addProject = (): void => {
    const name = projectInput.trim();
    if (name === '' || value.projects.includes(name)) return;
    set({ projects: [...value.projects, name] });
    setProjectInput('');
  };

  const bumpTarget = (dir: -1 | 1): void => {
    const min = value.weeklyTargetMin + dir * 60;
    if (min < 0 || min > 40 * 60) return;
    set({ weeklyTargetMin: min });
  };

  return (
    <>
      <SpaceCheck
        checked={value.birthdays}
        onToggle={() => set({ birthdays: !value.birthdays })}
        color="red"
        icon="cake"
        name={t('step.spaces.birthdays')}
        type={t('step.spaces.calendar')}
        desc={t('step.spaces.birthdaysDesc')}
      />
      <SpaceCheck
        checked={value.personal}
        onToggle={() => set({ personal: !value.personal })}
        color="blue"
        icon="home"
        name={t('step.spaces.personal')}
        type={t('step.spaces.calendar')}
        desc={t('step.spaces.personalDesc')}
      />
      <div className="ob-chk">
        <input
          className="ob-chk__input"
          type="checkbox"
          checked={value.goal}
          onChange={(e) => set({ goal: e.target.checked })}
        />
        <div className="ob-chk__box">
          <div className="ob-chk__head">
            <span className="ob-chk__check" />
            <span className="ob-chk__swatch c-indigo">
              <Icon name="target" />
            </span>
            <span className="ob-chk__name">{t('step.spaces.goal')}</span>
            <span className="ob-chk__type">{t('step.spaces.goalType')}</span>
          </div>
          <span className="ob-chk__desc">{t('step.spaces.goalDesc')}</span>
          {value.goal && (
            <div className="ob-chk__fields">
              <div className="field">
                <label className="field__label">{t('step.spaces.name')}</label>
                <input className="input" value={value.goalName} onChange={(e) => set({ goalName: e.target.value })} />
              </div>
              <div className="field">
                <label className="field__label">{t('step.spaces.projects')}</label>
                <div className="ob-tags">
                  {value.projects.map((p, i) => (
                    <span className={`ob-tag c-${PROJECT_COLORS[i % PROJECT_COLORS.length]}`} key={p}>
                      <span className="dot" />
                      {p}
                      <button
                        type="button"
                        className="ob-tag__x"
                        aria-label={t('step.spaces.removeProject', { name: p })}
                        onClick={() => set({ projects: value.projects.filter((x) => x !== p) })}
                      >
                        <Icon name="x" />
                      </button>
                    </span>
                  ))}
                  <input
                    className="ob-tags__input"
                    placeholder={t('step.spaces.addProject')}
                    value={projectInput}
                    onChange={(e) => setProjectInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addProject();
                      }
                    }}
                    onBlur={addProject}
                  />
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="ob-goal-target">
                  {t('step.spaces.weeklyTarget')}
                </label>
                <div className="ob-stepper">
                  <button className="ob-stepper__btn" type="button" aria-label="−" onClick={() => bumpTarget(-1)}>
                    <Icon name="minus" />
                  </button>
                  <input
                    className="input ob-stepper__value"
                    id="ob-goal-target"
                    value={fmtHours(value.weeklyTargetMin)}
                    onChange={(e) => {
                      const h = parseInt(e.target.value.replace(/[^\d]/g, ''), 10);
                      if (!Number.isNaN(h) && h >= 0 && h <= 40) set({ weeklyTargetMin: h * 60 });
                    }}
                  />
                  <button className="ob-stepper__btn" type="button" aria-label="+" onClick={() => bumpTarget(1)}>
                    <Icon name="plus" />
                  </button>
                  <span className="ob-stepper__hint">{t('step.spaces.perWeek')}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function SpaceCheck({
  checked,
  onToggle,
  color,
  icon,
  name,
  type,
  desc,
}: {
  checked: boolean;
  onToggle: () => void;
  color: string;
  icon: IconName;
  name: string;
  type: string;
  desc: string;
}) {
  return (
    <div className="ob-chk">
      <input className="ob-chk__input" type="checkbox" checked={checked} onChange={onToggle} />
      <div className="ob-chk__box">
        <div className="ob-chk__head">
          <span className="ob-chk__check" />
          <span className={`ob-chk__swatch c-${color}`}>
            <Icon name={icon} />
          </span>
          <span className="ob-chk__name">{name}</span>
          <span className="ob-chk__type">{type}</span>
        </div>
        <span className="ob-chk__desc">{desc}</span>
      </div>
    </div>
  );
}

function fmtHours(min: number): string {
  const h = Math.round(min / 60);
  return `${h}h`;
}