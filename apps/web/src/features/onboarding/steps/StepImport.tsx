// Step 5 · Import birthdays: .ics dropzone → preview count → target pick.
import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, IconButton } from '../../../ui/index.ts';
import { getClientId } from '../../../api/client.ts';

export interface StepImportValue {
  fileName: string | null;
  fileId: string | null;
  count: number | null;
  target: string;
}

interface StepImportProps {
  targets: { name: string }[];
  value: StepImportValue;
  onChange: (v: StepImportValue) => void;
}

export function StepImport({ targets, value, onChange }: StepImportProps) {
  const { t } = useTranslation('onboarding');
  const [busy, setBusy] = useState(false);

  async function pickFile(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/import/ics/preview', {
        method: 'POST',
        headers: { 'X-Prime-Client': 'web', 'X-Prime-Client-Id': getClientId() },
        body: form,
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { fileId: string; count: number };
      onChange({ fileName: file.name, fileId: data.fileId, count: data.count, target: value.target || (targets[0]?.name ?? '') });
    } catch {
      onChange({ fileName: null, fileId: null, count: null, target: value.target });
    } finally {
      setBusy(false);
    }
  }

  const clear = (): void => onChange({ fileName: null, fileId: null, count: null, target: value.target });

  return (
    <>
      <p className="ob-body__intro">{t('step.import.intro')}</p>
      {value.fileName ? (
        <div className="ob-file">
          <span className="ob-file__icon c-red">
            <Icon name="calendar" />
          </span>
          <span className="ob-file__name">{value.fileName}</span>
          <span className="ob-file__sep">·</span>
          <span className="ob-file__count">{t('step.import.found', { count: value.count ?? 0 })}</span>
          <span className="ob-file__into">
            <span className="dot c-red" />
            <span>{t('step.import.into')}</span>
            <select
              className="select ob-file__select"
              aria-label="target-calendar"
              value={value.target}
              onChange={(e) => onChange({ ...value, target: e.target.value })}
            >
              {targets.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </span>
          <IconButton icon="x" size="sm" label={t('step.import.remove')} onClick={clear} />
        </div>
      ) : (
        <label className="ob-drop">
          {busy ? (
            <span>
              <span className="spinner" />
              {t('step.import.parsing')}
            </span>
          ) : (
            <>
              <span className="ob-drop__icon">
                <Icon name="upload" className="i i-xl" />
              </span>
              <span className="ob-drop__main">{t('step.import.dropTitle')}</span>
              <span className="ob-drop__sub">
                {t('step.import.dropHint')}
              </span>
              <input type="file" accept=".ics" style={{ display: 'none' }} onChange={(e) => void pickFile(e)} />
            </>
          )}
        </label>
      )}
      <p className="ob-helper">
        <svg className="i">
          <use href="#i-info" />
        </svg>
        {t('step.import.importHelp')}
      </p>
    </>
  );
}