// Admin · Users & invites: invite links, users table with status/role
// actions, reset-link generation, restore pending deletion, delete with
// email confirmation (409 last-admin errors surface inline).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  createInvite,
  createResetLink,
  deleteInvite,
  deleteUser,
  listInvites,
  listUsers,
  patchUser,
  restoreUser,
  type AdminUserDTO,
  type InviteDTO,
  type Role,
  type UserStatus,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { colorProps } from '../../lib/color.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useInstance, useMe } from '../../hooks/useQueries.ts';
import { useOnline } from '../../hooks/useOnline.ts';
import { formatDayLabel } from '@prime/core/format';
import { Button, Dialog, Field, Icon, IconButton, Input } from '../../ui/index.ts';
import { Section } from '../settings/controls.tsx';
import type { CSSProperties } from 'react';

const INVITE_EXPIRY = ['24h', '7d', 'never'] as const;
type InviteExpiry = (typeof INVITE_EXPIRY)[number];

function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function lastActive(at: number, now: number): 'now' | 'hours' | 'date' {
  const hours = Math.round((now - at) / 3_600_000);
  if (hours <= 0) return 'now';
  if (hours < 24) return 'hours';
  return 'date';
}

export function UsersPage() {
  const { t } = useTranslation('admin');
  const online = useOnline();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { data: instance } = useInstance();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteExpiry, setInviteExpiry] = useState<InviteExpiry>('24h');
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<AdminUserDTO | null>(null);
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserDTO | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: users, isLoading } = useQuery({
    queryKey: queryKeys.admin('users'),
    queryFn: () => api(listUsers, {}).then((r) => r.data),
  });
  const { data: invites } = useQuery({
    queryKey: queryKeys.admin('invites'),
    queryFn: () => api(listInvites, {}).then((r) => r.data),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.admin('users') });
    void queryClient.invalidateQueries({ queryKey: queryKeys.admin('invites') });
  };

  const inviteMut = useMutation({
    mutationFn: (expiresIn: InviteExpiry) => api(createInvite, { body: { expiresIn } }).then((r) => r.data),
    onSuccess: (d) => {
      setInviteResult(d.url);
      invalidate();
    },
  });
  const revokeMut = useMutation({
    mutationFn: (id: string) => api(deleteInvite, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const resetMut = useMutation({
    mutationFn: (id: string) => api(createResetLink, { params: { id } }).then((r) => r.data),
    onSuccess: (d) => setResetUrl(d.url),
  });
  const patchMut = useMutation({
    mutationFn: (v: { id: string; body: { status?: UserStatus; role?: Role } }) =>
      api(patchUser, { params: { id: v.id }, body: v.body }).then((r) => r.data),
    onSuccess: invalidate,
  });
  const restoreMut = useMutation({
    mutationFn: (id: string) => api(restoreUser, { params: { id } }).then((r) => r.data),
    onSuccess: invalidate,
  });

  // Same instant-fetch pattern as the shell (AppShell uses Temporal.Now directly).
  const now = Temporal.Now.instant().epochMilliseconds;
  const toggleStatus = (u: AdminUserDTO): void => {
    const next: UserStatus = u.status === 'disabled' ? 'active' : u.status === 'pending_deletion' ? 'active' : 'disabled';
    patchMut.mutate({ id: u.id, body: { status: next } });
  };

  const meId = me?.user.id;

  return (
    <>
      <div className="banner banner--info">
        <Icon name="shield" />
        <div className="banner__body">{t('banner')}</div>
      </div>

      <Section
        title={t('invitesTitle')}
        status={
          <Button variant="primary" size="sm" disabled={!online} onClick={() => setInviteOpen(true)}>
            <Icon name="mail" />
            {t('createInvite')}
          </Button>
        }
      />
      {(invites ?? []).length === 0 ? (
        <div className="card st-emptyline">
          <Icon name="mail" />
          <span className="st-emptyline__title">{t('noInvites')}</span>
          <span className="st-emptyline__hint">{t('noInvitesHint')}</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {(invites ?? []).map((inv) => (
            <InviteRow key={inv.id} invite={inv} now={now} onRevoke={() => revokeMut.mutate(inv.id)} />
          ))}
        </div>
      )}

      <Section title={t('usersTitle')} />
      <div className="card">
        {isLoading ? (
          <div className="st-learn">
            {[0, 1, 2].map((i) => (
              <div className="st-learn__row" key={i}>
                <span className="skeleton" style={{ width: 160, height: 14 }} />
              </div>
            ))}
          </div>
        ) : (
          <table className="table st-users">
            <thead>
              <tr>
                <th>{t('thUser')}</th>
                <th>{t('thRole')}</th>
                <th>{t('thStatus')}</th>
                <th>{t('thLastActive')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(users ?? []).map((u) => {
                const la = u.lastActiveAt ? lastActive(u.lastActiveAt, now) : 'date';
                const avatarProps = colorProps(u.avatarColor);
                return (
                  <tr
                    key={u.id}
                    className={u.status === 'disabled' ? 'st-userrow--disabled' : ''}
                    style={{ position: 'relative' }}
                  >
                    <td>
                      <span className="st-user">
                        <span
                          className={['avatar', 'avatar--sm', avatarProps.className].filter(Boolean).join(' ')}
                          style={{ '--avatar-bg': 'var(--c)', ...avatarProps.style } as CSSProperties}
                        >
                          {initials(u.name)}
                        </span>
                        <span className="st-user__name">{u.name}</span>
                        {u.id === meId && <span className="chip chip--reason">{t('you')}</span>}
                      </span>
                    </td>
                    <td>
                      <span className="chip chip--reason">{u.role === 'admin' ? t('roleAdmin') : t('roleUser')}</span>
                    </td>
                    <td>
                      {u.status === 'pending_deletion' && u.deletionRequestedAt ? (
                        <span className="st-status" style={{ color: 'var(--danger)' }}>
                          <span className="st-status__dot" />
                          {t('statusPending', {
                            date: formatDayLabel(
                              Temporal.Instant.fromEpochMilliseconds(u.deletionRequestedAt + 7 * 86_400_000)
                                .toZonedDateTimeISO('UTC')
                                .toPlainDate()
                                .toString(),
                            ),
                          })}
                        </span>
                      ) : (
                        <span className="st-status">
                          <span className={['st-status__dot', u.status === 'active' && 'st-status__dot--on'].filter(Boolean).join(' ')} />
                          {u.status === 'active' ? t('statusActive') : t('statusDisabled')}
                        </span>
                      )}
                    </td>
                    <td className="tnum">
                      {u.lastActiveAt == null
                        ? t('lastActiveNever')
                        : la === 'now'
                          ? t('lastActiveNow')
                          : la === 'hours'
                            ? t('lastActiveAgo', { n: Math.max(1, Math.round((now - u.lastActiveAt) / 3_600_000)) })
                            : formatDayLabel(
                                Temporal.Instant.fromEpochMilliseconds(u.lastActiveAt).toZonedDateTimeISO('UTC').toPlainDate().toString(),
                              )}
                    </td>
                    <td>
                      <IconButton
                        icon="more-horizontal"
                        size="sm"
                        label={u.name}
                        disabled={u.id === meId}
                        onClick={() => setMenuFor(menuFor === u.id ? null : u.id)}
                      />
                      {menuFor === u.id && (
                        <div className="menu st-rowmenu" role="menu" aria-label={t('menuLabel', { name: u.name })}>
                          <button className="menu__item" role="menuitem" onClick={() => { setMenuFor(null); setResetUser(u); setResetUrl(null); resetMut.mutate(u.id); }}>
                            <Icon name="key" />
                            {t('menu.reset')}
                          </button>
                          {u.status === 'active' || u.status === 'disabled' ? (
                            <button className="menu__item" role="menuitem" onClick={() => { setMenuFor(null); toggleStatus(u); }}>
                              <Icon name="user" />
                              {u.status === 'disabled' ? t('menu.enable') : t('menu.disable')}
                            </button>
                          ) : (
                            <button className="menu__item" role="menuitem" onClick={() => { setMenuFor(null); restoreMut.mutate(u.id); }}>
                              <Icon name="undo" />
                              {t('menu.restore')}
                            </button>
                          )}
                          <div className="menu__sep" role="separator" />
                          <button
                            className="menu__item"
                            role="menuitem"
                            onClick={() => { setMenuFor(null); patchMut.mutate({ id: u.id, body: { role: u.role === 'admin' ? 'user' : 'admin' } }); }}
                          >
                            <Icon name="shield" />
                            {u.role === 'admin' ? t('menu.makeMember') : t('menu.makeAdmin')}
                          </button>
                          <div className="menu__sep" role="separator" />
                          <button
                            className="menu__item menu__item--danger"
                            role="menuitem"
                            disabled={u.id === meId}
                            onClick={() => { setMenuFor(null); setDeleteUserTarget(u); }}
                          >
                            <Icon name="trash" />
                            {t('menu.delete')}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <InviteDialog
        open={inviteOpen}
        expiry={inviteExpiry}
        onExpiry={setInviteExpiry}
        result={inviteResult}
        onClose={() => { setInviteOpen(false); setInviteResult(null); }}
        onCreate={() => inviteMut.mutate(inviteExpiry)}
        busy={inviteMut.isPending}
        onCopy={() => inviteResult && void copy(inviteResult, setCopied)}
        copied={copied}
      />

      <ResetLinkDialog
        user={resetUser}
        url={resetUrl}
        busy={resetMut.isPending}
        onClose={() => { setResetUser(null); setResetUrl(null); }}
        onCopy={() => resetUrl && void copy(resetUrl, setCopied)}
        copied={copied}
      />

      {deleteUserTarget && (
        <DeleteUserDialog
          user={deleteUserTarget}
          instanceName={instance?.name ?? ''}
          onClose={() => setDeleteUserTarget(null)}
          onDeleted={() => { setDeleteUserTarget(null); invalidate(); }}
        />
      )}
    </>
  );
}

async function copy(text: string, setCopied: (v: boolean) => void): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  } catch {
    /* ignore */
  }
}

function InviteRow({ invite, now, onRevoke }: { invite: InviteDTO; now: number; onRevoke: () => void }) {
  const { t } = useTranslation('admin');
  const expiresDays =
    invite.expiresAt != null ? Math.max(0, Math.ceil((invite.expiresAt - now) / 86_400_000)) : null;
  const used = invite.usedAt != null;
  return (
    <div className="card st-invite">
      <Icon name="mail" className="i st-invite__icon" />
      <div className="st-invite__text">
        <div className="st-invite__title">{t('inviteTitle')}</div>
        <div className="st-invite__meta">
          {used
            ? t('inviteMetaUsed', { email: invite.usedBy ?? '' })
            : t('inviteMeta', { date: formatDayLabel(Temporal.Instant.fromEpochMilliseconds(invite.createdAt).toZonedDateTimeISO('UTC').toPlainDate().toString()) })}
        </div>
      </div>
      {used ? (
        <span className="chip chip--reason">{t('inviteUsed')}</span>
      ) : expiresDays == null ? (
        <span className="chip chip--reason">{t('inviteNeverExpires')}</span>
      ) : (
        <span className="chip chip--reason">{t('inviteExpires', { days: expiresDays })}</span>
      )}
      <div className="st-invite__acts">
        <Button variant="ghost" size="sm" onClick={onRevoke}>
          {t('revoke')}
        </Button>
      </div>
    </div>
  );
}

function InviteDialog({
  open,
  expiry,
  onExpiry,
  result,
  onCreate,
  onClose,
  busy,
  onCopy,
  copied,
}: {
  open: boolean;
  expiry: InviteExpiry;
  onExpiry: (e: InviteExpiry) => void;
  result: string | null;
  onCreate: () => void;
  onClose: () => void;
  busy: boolean;
  onCopy: () => void;
  copied: boolean;
}) {
  const { t } = useTranslation('admin');
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => !v && onClose()}
      title={t('inviteDialog.title')}
      footer={
        result ? (
          <Button variant="primary" onClick={onClose}>
            {t('inviteDialog.done')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button variant="primary" loading={busy} onClick={onCreate}>
              {t('inviteDialog.create')}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <>
          <div className="st-cmd">
            <code className="mono trunc">{result}</code>
            <Button variant="secondary" size="sm" onClick={onCopy}>
              {copied ? t('copied') : t('copy')}
            </Button>
          </div>
          <p className="st-note">{t('inviteDialog.createdNote')}</p>
        </>
      ) : (
        <Field label={t('inviteDialog.expires')}>
          <div className="segmented">
            {INVITE_EXPIRY.map((e) => (
              <button
                key={e}
                type="button"
                className={['segmented__item', expiry === e && 'is-active'].filter(Boolean).join(' ')}
                onClick={() => onExpiry(e)}
              >
                {t(`inviteDialog.${e === '24h' ? 'h24' : e === '7d' ? 'd7' : 'never'}`)}
              </button>
            ))}
          </div>
          {expiry === 'never' && <span className="field__help">{t('inviteDialog.neverWarn')}</span>}
        </Field>
      )}
    </Dialog>
  );
}

function ResetLinkDialog({
  user,
  url,
  busy,
  onClose,
  onCopy,
  copied,
}: {
  user: AdminUserDTO | null;
  url: string | null;
  busy: boolean;
  onClose: () => void;
  onCopy: () => void;
  copied: boolean;
}) {
  const { t } = useTranslation('admin');
  return (
    <Dialog
      open={user != null}
      onOpenChange={(v) => !v && onClose()}
      title={t('resetDialog.title', { name: user?.name ?? '' })}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t('resetDialog.done')}
        </Button>
      }
    >
      {busy && !url ? (
        <div className="skeleton" style={{ height: 20 }} />
      ) : url ? (
        <>
          <p className="st-row__desc">{t('resetDialog.body', { name: user?.name ?? '' })}</p>
          <div className="st-cmd" style={{ marginTop: 12 }}>
            <code className="mono trunc">{url}</code>
            <Button variant="secondary" size="sm" onClick={onCopy}>
              {copied ? t('copied') : t('copy')}
            </Button>
          </div>
          <p className="st-note">{t('resetDialog.note')}</p>
        </>
      ) : null}
    </Dialog>
  );
}

export function DeleteUserDialog({
  user,
  instanceName,
  onClose,
  onDeleted,
}: {
  user: AdminUserDTO;
  instanceName: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation('admin');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doDelete(): Promise<void> {
    setError(null);
    setBusy(true);
    try {
      await api(deleteUser, { params: { id: user.id } });
      onDeleted();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'conflict') {
        setError(t('deleteDialog.lastAdmin'));
      } else {
        setError(err instanceof ApiError ? err.message : t('deleteDialog.lastAdmin'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={t('deleteDialog.title', { name: user.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button variant="danger" disabled={typed.trim() !== user.email || busy} loading={busy} onClick={() => void doDelete()}>
            {t('deleteDialog.delete')}
          </Button>
        </>
      }
    >
      <p className="st-row__desc">{t('deleteDialog.body', { name: user.name, instance: instanceName })}</p>
      {error && (
        <div className="banner banner--error" style={{ marginTop: 10 }}>
          <Icon name="alert-circle" />
          <div className="banner__body">{error}</div>
        </div>
      )}
      <p className="st-note">{t('deleteDialog.typeEmail')}</p>
      <Input
        placeholder={user.email}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        aria-label="email-confirm"
      />
    </Dialog>
  );
}