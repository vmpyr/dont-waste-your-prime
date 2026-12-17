// Command label + keyboard-shortcut formatting shared by the palette, the
// Shortcuts sheet and any other surface that renders registry commands.
//
// labelKey convention: `ns:key` (e.g. `sidebar:command.spaceToggle`) or a bare
// `commands.*` key living in the `common` namespace.
export function commandLabel(
  t: (key: string, opts?: Record<string, unknown>) => string,
  labelKey: string,
): string {
  const i = labelKey.indexOf(':');
  if (i === -1) return t(labelKey, { ns: 'common', defaultValue: labelKey });
  return t(labelKey.slice(i + 1), { ns: labelKey.slice(0, i), defaultValue: labelKey });
}

/** `$mod` → platform modifier; tinykeys optional-modifier brackets are dropped. */
function keyLabel(part: string, mod: string): string {
  if (part === '$mod') return mod;
  if (part.startsWith('[') && part.endsWith(']')) return keyLabel(part.slice(1, -1), mod);
  if (part === 'space' || part === 'Space') return 'Space';
  if (part === 'arrowleft') return '←';
  if (part === 'arrowright') return '→';
  if (part === 'arrowup') return '↑';
  if (part === 'arrowdown') return '↓';
  if (part.toLowerCase() === 'enter') return 'Enter';
  if (part.toLowerCase() === 'delete') return 'Del';
  if (part.toLowerCase() === 'escape') return 'Esc';
  if (/^[a-z]$/i.test(part)) return part.toUpperCase();
  return part;
}

/**
 * Human-readable shortcut, e.g. `$mod+Shift+t` → `Ctrl + Shift + T`,
 * `arrowleft` → `←`, `[Shift]+?` → `Shift + ?`, `g c` → `G · C`.
 */
export function formatShortcut(shortcut: string, platform: string = navigator.platform ?? ''): string {
  const mod = platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl';
  return shortcut
    .split(' ')
    .map((press) => {
      const tokens = press.match(/\[?[^+\]]+\]?/g) ?? [];
      return tokens.map((part) => keyLabel(part, mod)).join(' + ');
    })
    .join(' · ');
}