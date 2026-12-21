// Space/project autocomplete after `#`: prefix-matches slugified names,
// choosing a row replaces the trailing `#…` token in the input.
import { useMemo } from 'react';
import type { SpaceDTO } from '@prime/contracts';
import { Icon, type IconName } from '../../ui/index.ts';
import { colorProps } from '../../lib/color.ts';
import { slugify } from './slug.ts';

interface SpaceAutocompleteProps {
  input: string;
  spaces?: SpaceDTO[];
  onPick: (replacement: string) => void;
}

/** Input has a trailing `#`/`#abc` token worth autocompleting. */
export function trailingHashToken(input: string): string | null {
  const m = /(^|\s)(#[\w-]*)$/.exec(input);
  return m ? m[2] ?? null: null;
}

export function SpaceAutocomplete({ input, spaces, onPick }: SpaceAutocompleteProps) {
  const prefix = useMemo(() => {
    const token = trailingHashToken(input);
    return token ? token.slice(1): '';
  }, [input]);

  // Projects are offered under their parent space with the `#space/project` form.
  const options = useMemo(() => {
    const out: Array<{ value: string; space: SpaceDTO; projectName?: string }> = [];
    for (const space of spaces ?? []) {
      if (slugify(space.name).startsWith(prefix) && !space.archivedAt) {
        out.push({ value: `#${slugify(space.name)}`, space });
      }
      for (const project of space.projects) {
        if (slugify(project.name).startsWith(prefix) && !space.archivedAt) {
          out.push({ value: `#${slugify(space.name)}/${slugify(project.name)}`, space, projectName: project.name });
        }
      }
    }
    return out.slice(0, 8);
  }, [spaces, prefix]);

  if (prefix === '' || options.length === 0) return null;

  return (
    <div className="qa-autocomplete" role="listbox" data-testid="qa-autocomplete">
      {options.map((opt) => {
        const swatchColor = colorProps(opt.space.color);
        return (
          <button
            key={opt.value}
            type="button"
            role="option"
            aria-selected={false}
            className="qa-autocomplete__row"
            onClick={() => onPick(opt.value)}
          >
            <span
              className={['qa-autocomplete__swatch', swatchColor.className].filter(Boolean).join(' ')}
              style={swatchColor.style}
            >
              <Icon name={opt.space.icon as IconName} />
            </span>
            <span className="qa-autocomplete__name">
              {opt.space.name}
              {opt.projectName ? ` / ${opt.projectName}` : ''}
            </span>
            <span className="qa-autocomplete__slug">{opt.value}</span>
          </button>
        );
      })}
    </div>
  );
}
