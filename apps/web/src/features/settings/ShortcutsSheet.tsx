// Keyboard shortcuts sheet, generated from the app/commands registry.
// `openShortcuts()` is wired to the registry's `shortcuts.sheet` command ('?').
import { useMemo, useState } from 'react';
import { create } from 'zustand';
import { useTranslation } from 'react-i18next';
import { Dialog, Icon, Kbd, Input } from '../../ui/index.ts';
import { getCommand, getCommands, registerCommand, type Command, type CommandScope } from '../../app/commands.ts';
import './settings.css';

interface ShortcutsState {
  open: boolean;
}

export const useShortcuts = create<ShortcutsState>(() => ({ open: false }));

export function openShortcuts(): void {
  useShortcuts.setState({ open: true });
}

export function closeShortcuts(): void {
  useShortcuts.setState({ open: false });
}

// Re-point the registry's '?' command at this sheet. Mutating the registered
// Command object keeps keymap bindings (which read .handler on each press)
// correct without adding a duplicate registry entry.
{
  const existing = getCommand('shortcuts.sheet');
  if (existing) {
    existing.handler = () => openShortcuts();
  } else {
    registerCommand({
      id: 'shortcuts.sheet',
      labelKey: 'commands.shortcuts.sheet',
      shortcut: '?',
      group: 'help',
      scope: 'global',
      handler: () => openShortcuts(),
    });
  }
}

const GROUP_ORDER: string[] = ['nav', 'create', 'edit', 'view', 'help', 'prefs'];

function pretty(shortcut: string): string {
  const mod = navigator.platform?.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+';
  return shortcut
    .replace('$mod', mod)
    .replace('arrowleft', '←')
    .replace('arrowright', '→')
    .replace(/\+/g, ' + ')
    .split(' ')
    .filter(Boolean)
    .map((part) => (part === '+' ? part : part.toUpperCase()))
    .join(' ')
    .replace(/ \^ /g, ' ^ ');
}

export function ShortcutsSheet({ scope = 'global' as CommandScope }: { scope?: CommandScope }) {
  const { t } = useTranslation(['settings', 'common']);
  const [query, setQuery] = useState('');
  const open = useShortcuts((s) => s.open);

  const groups = useMemo(() => {
    const commands = getCommands().filter((c) => c.scope === scope && c.shortcut);
    const byGroup = new Map<string, Command[]>();
    for (const c of commands) {
      const arr = byGroup.get(c.group) ?? [];
      arr.push(c);
      byGroup.set(c.group, arr);
    }
    const q = query.trim().toLowerCase();
    return GROUP_ORDER.filter((g) => byGroup.has(g)).map((g) => ({
      group: g,
      items: (byGroup.get(g) ?? []).filter((c) => {
        if (!q) return true;
        const label = String(t(c.labelKey, { ns: 'common' })).toLowerCase();
        return label.includes(q) || (c.shortcut ?? '').toLowerCase().includes(q);
      }),
    })).filter((g) => g.items.length > 0);
  }, [query, scope, t]);

  return (
    <Dialog open={open} onOpenChange={(v) => useShortcuts.setState({ open: v })} title={t('shortcuts.title')} width={720}>
      <div className="st-keys__search">
        <Icon name="search" />
        <Input className="st-keys__search__input" placeholder={t('shortcuts.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="st-keys__body">
        {groups.length === 0 ? (
          <p className="st-emptyline__hint">{t('shortcuts.noResults')}</p>
        ) : (
          <div className="st-keys__cols">
            {groups.map((g) => (
              <div className="st-keys__group" key={g.group}>
                <h4>{t(`shortcuts.groups.${g.group}`)}</h4>
                {g.items.map((c) => (
                  <div className="st-keys__row" key={c.id}>
                    <span className="st-keys__label">{t(c.labelKey, { ns: 'common' })}</span>
                    <span className="st-keys__keys">
                      {pretty(c.shortcut ?? '')
                        .split('or')
                        .map((chord, i) => (
                          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {i > 0 && <span className="st-keys__or">{'or'}</span>}
                            <Kbd>{chord.trim()}</Kbd>
                          </span>
                        ))}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}