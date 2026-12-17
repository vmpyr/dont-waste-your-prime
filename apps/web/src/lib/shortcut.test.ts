// Command labels resolve across their namespaces and
// shortcuts render as human-readable chords.
import { describe, expect, it } from 'vitest';
import { commandLabel, formatShortcut } from './shortcut.ts';

function stubT(keys: Record<string, string>): (key: string, opts?: Record<string, unknown>) => string {
  return (key, opts) => {
    const value = keys[key];
    if (value == null) return (opts?.defaultValue as string | undefined) ?? key;
    const interpolated = value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
      String((opts?.[name] as string | number | undefined) ?? ''),
    );
    return interpolated;
  };
}

describe('commandLabel', () => {
  it('resolves bare keys against the common namespace', () => {
    const t = stubT({ 'commands.quickadd.open': 'Quick add' });
    expect(commandLabel(t, 'commands.quickadd.open')).toBe('Quick add');
  });

  it('resolves ns:key prefixes against that namespace', () => {
    const t = stubT({ 'command.spaceToggle': 'Toggle space visibility' });
    expect(commandLabel(t, 'sidebar:command.spaceToggle')).toBe('Toggle space visibility');
  });

  it('falls back to the raw key when missing', () => {
    const t = stubT({});
    expect(commandLabel(t, 'missing:key.something')).toBe('missing:key.something');
  });
});

describe('formatShortcut', () => {
  it('maps $mod to Ctrl on non-mac and keeps one + between tokens', () => {
    expect(formatShortcut('$mod+k', 'Linux x86_64')).toBe('Ctrl + K');
    expect(formatShortcut('$mod+Shift+t', 'linux')).toBe('Ctrl + Shift + T');
    expect(formatShortcut('$mod+z', 'MacIntel')).toBe('⌘ + Z');
  });

  it('formats arrows, sequences and optional-modifier syntax', () => {
    expect(formatShortcut('arrowleft', 'linux')).toBe('←');
    expect(formatShortcut('g c', 'linux')).toBe('G · C');
    expect(formatShortcut('[Shift]+?', 'linux')).toBe('Shift + ?');
    expect(formatShortcut('Space', 'linux')).toBe('Space');
  });
});