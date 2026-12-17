// Data: JSON export download, JSON import (preview → merge/replace),
// and the delete-account danger zone (email confirm → pending_deletion).
import { useState, type ChangeEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, deleteAccount, exportData, importJson, importJsonPreview, type ExportData } from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { useMe } from '../../../hooks/useQueries.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { useToasts } from '../../../state/toasts.ts';
import { Button, Dialog, Icon, Input } from '../../../ui/index.ts';
import { clearSession } from '../../auth/session.ts';
import { Row, Section } from '../controls.tsx';
import '../settings.css';

interface ImportCounts {
  spaces: number;
  projects: number;
  tasks: number;
  events: number;
  routines: number;
  blocks: number;
}

export function DataPage() {
  const { t } = useTranslation('settings');
  const navigate = useNavigate();
  const { data: me } = useMe();
  const online = useOnline();
  const [parsed, setParsed] = useState<ExportData | null>(null);
  const [counts, setCounts] = useState<ImportCounts | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');

  const email = me?.user.email ?? '';

  const previewMut = useMutation({
    mutationFn: (data: ExportData) => api(importJsonPreview, { body: { data } }).then((r) => r.data),
    onSuccess: (c) => setCounts(c.counts),
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('saveError'), duration: 6000 });
      setParsed(null);
      setFileName(null);
    },
  });
  const importMut = useMutation({
    mutationFn: (v: { data: ExportData; mode: 'merge' | 'replace' }) => api(importJson, { query: { mode: v.mode }, body: { data: v.data } }).then((r) => r.data),
    onSuccess: (r) => {
      const total = r.imported.tasks + r.imported.events + r.imported.spaces;
      setParsed(null);
      setFileName(null);
      setCounts(null);
      useToasts.getState().show({ variant: 'success', message: `${t('data.imported')} · ${total}`, duration: 5000 });
    },
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('saveError'), duration: 6000 });
    },
  });
  const deleteMut = useMutation({
    mutationFn: () => api(deleteAccount, { body: { email: email.trim() } }).then((r) => r.data),
    onSuccess: () => {
      clearSession();
      navigate({ to: '/login' });
    },
    onError: (err) => {
      useToasts.getState().show({ variant: 'danger', message: err instanceof ApiError ? err.message : t('saveError'), duration: 6000 });
    },
  });

  async function exportJson(): Promise<void> {
    try {
      const { data } = await api(exportData, {});
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prime-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      useToasts.getState().show({ variant: 'danger', message: t('saveError'), duration: 6000 });
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const text = await file.text();
      const data = JSON.parse(text) as ExportData;
      if (data?.format !== 'prime-export') throw new Error('bad format');
      setParsed(data);
      previewMut.mutate(data);
    } catch {
      setParsed(null);
      setCounts(null);
      useToasts.getState().show({ variant: 'danger', message: t('saveError'), duration: 6000 });
    }
  }

  const confirmReady = typedEmail.trim() === email;

  return (
    <>
      <Section title={t('data.exportTitle')} />
      <Row label={t('data.exportTitle')} desc={t('data.exportDesc')}>
        <Button variant="secondary" disabled={!online} onClick={() => void exportJson()}>
          {t('data.export')}
        </Button>
      </Row>

      <Section title={t('data.importTitle')} />
      <Row label={t('data.importTitle')} desc={t('data.importDesc')} stack>
        {counts ? (
          <div className="card" style={{ width: '100%', padding: 14 }}>
            <div className="st-import__file">
              <Icon name="note" />
              {fileName} · {t('data.counts', { spaces: counts.spaces, tasks: counts.tasks, events: counts.events, routines: counts.routines })}
            </div>
            <div className="st-import__foot">
              <Button variant="secondary" onClick={() => { setParsed(null); setCounts(null); setFileName(null); }}>
                {t('cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={!online || !parsed}
                loading={importMut.isPending && importMut.variables?.mode === 'merge'}
                onClick={() => parsed && importMut.mutate({ data: parsed, mode: 'merge' })}
              >
                {t('data.modeMerge')}
              </Button>
              <Button
                variant="danger"
                disabled={!online || !parsed}
                onClick={() => setReplaceOpen(true)}
              >
                {t('data.modeReplace')}
              </Button>
            </div>
          </div>
        ) : (
          <label className="st-dropzone" style={{ width: '100%' }}>
            <Icon name="upload" className="i i-xl" />
            <span className="st-dropzone__title">{t('data.importFile')}</span>
            <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => void pickFile(e)} />
          </label>
        )}
      </Row>

      <Section title={t('data.sectionDanger')} />
      <div className="st-danger">
        <div className="st-danger__head">
          <Icon name="alert-triangle" />
          {t('data.deleteAccount')}
        </div>
        <div className="st-row" style={{ padding: '14px 16px', borderBottom: 0 }}>
          <div className="st-row__text">
            <div className="st-row__label">{t('data.deleteAccount')}</div>
            <div className="st-row__desc">{t('data.deleteAccountDesc')}</div>
          </div>
          <div className="st-row__ctl">
            <Button variant="danger-ghost" disabled={!online} onClick={() => setDeleteOpen(true)}>
              {t('data.deleteAccountBtn')}
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        open={replaceOpen}
        onOpenChange={setReplaceOpen}
        title={t('data.replaceConfirm')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReplaceOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={!online || !parsed}
              loading={importMut.isPending && importMut.variables?.mode === 'replace'}
              onClick={() => {
                if (parsed) importMut.mutate({ data: parsed, mode: 'replace' });
                setReplaceOpen(false);
              }}
            >
              {t('data.modeReplace')}
            </Button>
          </>
        }
      >
        {t('data.replaceConfirmHint')}
      </Dialog>

      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('data.deleteAccount')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" disabled={!confirmReady || deleteMut.isPending} loading={deleteMut.isPending} onClick={() => deleteMut.mutate()}>
              {t('data.deleteAccountBtn')}
            </Button>
          </>
        }
      >
        <p className="st-row__desc">{t('data.deleteAccountDesc')}</p>
        <div style={{ marginTop: 12 }}>
          <Input
            placeholder={email}
            value={typedEmail}
            onChange={(e) => setTypedEmail(e.target.value)}
            aria-label="email"
          />
          <p className="st-note">{t('data.typeEmail')}</p>
        </div>
      </Dialog>
    </>
  );
}