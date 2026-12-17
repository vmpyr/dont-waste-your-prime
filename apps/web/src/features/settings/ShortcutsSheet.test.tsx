// Shortcuts sheet regression: the group map is a Map (not a plain object), so
// enumerating its keys must go through `.keys()` — `Object.keys()` on a Map is
// empty and silently rendered the whole sheet as "no shortcuts".
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '../../i18n/index.ts';
// The core registrations the sheet renders (app/commands.ts registers at import).
import '../../app/commands.ts';
import { ShortcutsSheet, useShortcuts } from './ShortcutsSheet.tsx';

afterEach(() => {
  cleanup();
  useShortcuts.setState({ open: false });
});

describe('ShortcutsSheet', () => {
  it('renders every registered command with a formatted shortcut', () => {
    useShortcuts.setState({ open: true });
    render(<ShortcutsSheet />);

    // Core commands from app/commands.ts must show up grouped.
    expect(screen.getByText('Toggle sidebar')).toBeTruthy();
    expect(screen.getByText('Quick add')).toBeTruthy();
    // Tinykeys syntax is formatted for humans: no raw $mod/arrow tokens.
    expect(screen.getByText('Ctrl + K')).toBeTruthy();
    expect(screen.queryByText('$mod+k')).toBeNull();
    expect(screen.queryByText('arrowleft')).toBeNull();
  });
});