// Integrations: per-space + all ICS feeds with rotate, API tokens
// (created tokens shown once, then revocable), ICS file import with preview.
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  createToken,
  deleteToken,
  importIcs,
  listSpaces,
  listTokens,
  rotateIcsAllToken,
  rotateSpaceIcsToken,
  type TokenScope,
} from '@prime/contracts';
import { api, getClientId } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { useSettings } from '../../../hooks/useQueries.ts';
import { useOnline } from '../../../hooks/useOnline.ts';
import { useToasts } from '../../../state/toasts.ts';
import { Button, Dialog, Field, Icon, IconButton, Input } from '../../../ui/index.ts';
import { Section } from '../controls.tsx';
import '../settings.css';

interface PreviewResult {
  fileId: string;
  count: number;
}

export function IntegrationsPage() {
  const { t } = useTranslation('settings');
  const online = useOnline();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState<string | null>(null);
  const [rotating, setRotating] = useState<'all' | string | null>(null);
  const [tokenDialog, setTokenDialog] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [tokenScope, setTokenScope] = useState<TokenScope>('rw');
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importTarget, setImportTarget] = useState<string>('');
  const [importBusy, setImportBusy] = useState(false);

  const { data: spaces } = useQuery({
    queryKey: queryKeys.spaces(),
    queryFn: () => api(listSpaces, { query: {} }).then((r) => r.data),
  });
  const { data: settings } = useSettings();
  const { data: tokens } = useQuery({
    queryKey: queryKeys.tokens(),
    queryFn: () => api(listTokens, {}).then((r) => r.data),
  });

  const invalidateTokens = () => void queryClient.invalidateQueries({ queryKey: queryKeys.tokens() });
  const invalidateSpaces = () => void queryClient.invalidateQueries({ queryKey: queryKeys.spaces() });

  const rotateAllMut = useMutation({
    mutationFn: () => api(rotateIcsAllToken, { body: {} }).then((r) => r.data),
    onSuccess: (data) => {
      const current = queryClient.getQueryData<unknown>(queryKeys.settings());
      if (current && typeof current === 'object') {
        queryClient.setQueryData(queryKeys.settings(), { ...(current as object), icsAllToken: data.icsToken });
      }
      setRotating(null);
    },
  });
  const rotateSpaceMut = useMutation({
    mutationFn: (id: string) => api(rotateSpaceIcsToken, { params: { id }, body: {} }).then((r) => r.data),
    onSuccess: () => {
      invalidateSpaces();
      setRotating(null);
    },
  });
  const revokeMut = useMutation({
    mutationFn: (id: string) => api(deleteToken, { params: { id } }).then((r) => r.data),
    onSuccess: invalidateTokens,
  });
  const createMut = useMutation({
    mutationFn: (v: { name: string; scope: TokenScope }) => api(createToken, { body: v }).then((r) => r.data),
    onSuccess: (data) => {
      setCreatedToken(data.token);
      setTokenName('');
      invalidateTokens();
    },
  });
  const importMut = useMutation({
    mutationFn: (v: { fileId: string; spaceId: string }) => api(importIcs, { body: v }).then((r) => r.data),
    onSuccess: (data) => {
      setPreview(null);
      setImportFile(null);
      useToasts.getState().show({ variant: 'success', message: t('integrations.imported', { count: data.imported }), duration: 5000 });
    },
  });

  const feedUrl = (token: string | null): string => (token ? `${window.location.origin}/ics/${token}.ics` : '');

  async function copy(text: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked — ignore */
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/import/ics/preview', {
        method: 'POST',
        headers: { 'X-Prime-Client': 'web', 'X-Prime-Client-Id': getClientId() },
        body: form,
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as PreviewResult;
      setPreview(data);
      const first = (spaces ?? []).find((s) => s.kind === 'calendar');
      setImportTarget(first?.id ?? '');
    } catch {
      setPreview(null);
      useToasts.getState().show({ variant: 'danger', message: t('saveError'), duration: 5000 });
    } finally {
      setImportBusy(false);
    }
  }

  function submitToken(e: FormEvent): void {
    e.preventDefault();
    if (tokenName.trim() === '') return;
    createMut.mutate({ name: tokenName.trim(), scope: tokenScope });
  }

  const allToken = settings?.icsAllToken;

  return (
    <>
      <Section title={t('integrations.icsTitle')} />
      <div className="card" style={{ marginTop: 6 }}>
        <div style={{ padding: '4px 0' }}>
          {(spaces ?? [])
            .filter((s) => !s.archivedAt)
            .map((s) => (
              <div className="st-feed" key={s.id}>
                <span className="st-feed__name">{t('integrations.feedName', { name: s.name })}</span>
                {s.icsToken ? (
                  <>
                    <span className="st-feed__url mono trunc">{feedUrl(s.icsToken)}</span>
                    <Button variant="ghost" size="sm" disabled={!online} onClick={() => void copy(feedUrl(s.icsToken), `space-${s.id}`)}>
                      {copied === `space-${s.id}` ? t('copied') : t('copy')}
                    </Button>
                    <Button variant="ghost" size="sm" disabled={!online} onClick={() => setRotating(s.id)}>
                      {t('integrations.rotate')}
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="st-feed__url">{t('integrations.noToken')}</span>
                    <Button variant="ghost" size="sm" disabled={!online} onClick={() => setRotating(s.id)}>
                      {t('integrations.rotate')}
                    </Button>
                  </>
                )}
              </div>
            ))}
          <div className="st-feed">
            <span className="st-feed__name">{t('integrations.allFeed')}</span>
            {allToken ? (
              <>
                <span className="st-feed__url mono trunc">{feedUrl(allToken)}</span>
                <Button variant="ghost" size="sm" disabled={!online} onClick={() => void copy(feedUrl(allToken), 'all')}>
                  {copied === 'all' ? t('copied') : t('copy')}
                </Button>
                <Button variant="ghost" size="sm" disabled={!online} onClick={() => setRotating('all')}>
                  {t('integrations.rotate')}
                </Button>
              </>
            ) : (
              <>
                <span className="st-feed__url">{t('integrations.noToken')}</span>
                <Button variant="ghost" size="sm" disabled={!online} onClick={() => setRotating('all')}>
                  {t('integrations.rotate')}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <Section title={t('integrations.importTitle')} />
      <div className="card" style={{ marginTop: 6, padding: 14 }}>
        <label className="st-dropzone" style={{ display: 'block', textAlign: 'center' }}>
          {importBusy ? (
            <span>{t('onboarding.parsing')}</span>
          ) : (
            <>
              <Icon name="upload" className="i i-xl" />
              <span className="st-dropzone__title">{t('integrations.chooseFile')}</span>
              <span className="st-dropzone__hint">{'.ics'}</span>
              <input type="file" accept=".ics" style={{ display: 'none' }} onChange={(e) => void pickFile(e)} />
            </>
          )}
        </label>
        {preview && (
          <div className="st-import__meta" style={{ marginTop: 12 }}>
            <div className="st-import__file">
              <Icon name="calendar" />
              {importFile?.name} · {t('integrations.found', { count: preview.count })}
              <IconButton icon="x" size="sm" label={t('integrations.removeFile')} onClick={() => { setPreview(null); setImportFile(null); }} />
            </div>
            <div className="st-import__foot">
              <select className="select" value={importTarget} onChange={(e) => setImportTarget(e.target.value)}>
                {(spaces ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button variant="primary" disabled={!online || !importTarget} loading={importMut.isPending} onClick={() => importMut.mutate({ fileId: preview.fileId, spaceId: importTarget })}>
                {t('integrations.import')}
              </Button>
            </div>
          </div>
        )}
      </div>

      <Section
        title={t('integrations.apiTitle')}
        status={
          <Button variant="primary" size="sm" disabled={!online} onClick={() => setTokenDialog(true)}>
            {t('integrations.newToken')}
          </Button>
        }
      />
      <div className="card" style={{ marginTop: 6 }}>
        {!tokens || tokens.length === 0 ? (
          <div className="st-emptyline">
            <Icon name="key" />
            <span className="st-emptyline__title">{t('integrations.newToken')}</span>
          </div>
        ) : (
          (tokens ?? []).map((tok) => (
            <div className="st-dev" key={tok.id} style={{ borderTop: 'none' }}>
              <Icon name="key" className="st-block__icon" />
              <span className="st-dev__name">
                {tok.name} <span className="mono trunc" style={{ marginLeft: 6 }}>{tok.prefix}…</span>
              </span>
              <span className="chip chip--reason">{tok.scope === 'rw' ? t('integrations.scopeRw') : t('integrations.scopeRead')}</span>
              <span className="st-dev__acts">
                <IconButton icon="trash" size="sm" label={t('integrations.revoke')} onClick={() => revokeMut.mutate(tok.id)} />
              </span>
            </div>
          ))
        )}
      </div>

      <Dialog
        open={tokenDialog}
        onOpenChange={(v) => {
          setTokenDialog(v);
          if (!v) setCreatedToken(null);
        }}
        title={createdToken ? t('integrations.tokenCreated') : t('integrations.newToken')}
        footer={
          createdToken ? (
            <>
              <Button variant="primary" onClick={() => setTokenDialog(false)}>
                {t('close')}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setTokenDialog(false)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" type="submit" form="token-form" loading={createMut.isPending}>
                {t('integrations.create')}
              </Button>
            </>
          )
        }
      >
        {createdToken ? (
          <div className="st-cmd">
            <code className="mono trunc">{createdToken}</code>
            <Button variant="secondary" size="sm" onClick={() => void copy(createdToken, 'token')}>
              {copied === 'token' ? t('copied') : t('copy')}
            </Button>
          </div>
        ) : (
          <form id="token-form" onSubmit={submitToken}>
            <Field label={t('integrations.tokenName')} htmlFor="token-name">
              <Input id="token-name" placeholder={t('integrations.tokenNamePh')} value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
            </Field>
            <Field label={t('integrations.scope')} htmlFor="token-scope">
              <select id="token-scope" className="select" value={tokenScope} onChange={(e) => setTokenScope(e.target.value as TokenScope)}>
                <option value="rw">{t('integrations.scopeRw')}</option>
                <option value="read">{t('integrations.scopeRead')}</option>
              </select>
            </Field>
          </form>
        )}
      </Dialog>

      <Dialog
        open={rotating !== null}
        onOpenChange={(v) => !v && setRotating(null)}
        title={t('integrations.rotateConfirm')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRotating(null)}>
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              loading={rotateAllMut.isPending || rotateSpaceMut.isPending}
              onClick={() => {
                if (rotating === 'all') rotateAllMut.mutate();
                else if (rotating) rotateSpaceMut.mutate(rotating);
              }}
            >
              {t('integrations.rotate')}
            </Button>
          </>
        }
      >
        {t('integrations.rotateConfirmHint')}
      </Dialog>
    </>
  );
}