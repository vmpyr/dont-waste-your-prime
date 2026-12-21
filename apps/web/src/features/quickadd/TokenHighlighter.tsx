// Inline token highlighting: renders the input text below a transparent
// input; recognized tokens get tinted mono spans, invalid tokens turn red.
import { highlightSegments, type QuickAddToken, type QuickAddTokenType } from '@prime/core/quickadd';
import type { ColorStyleProps } from '../../lib/color.ts';

interface TokenHighlighterProps {
  input: string;
  tokens: QuickAddToken[];
  /** "#exam/math" → color class/style vars, when the token resolves. */
  spaceColorForToken?: (tokenText: string) => string | ColorStyleProps | undefined;
}

const TYPE_CLASS: Record<QuickAddTokenType, string> = {
  space: 'qa-tok--space',
  priority: 'qa-tok--prio',
  due: 'qa-tok--due',
  duration: 'qa-tok--dur',
  datetime: 'qa-tok--date',
  reminder: 'qa-tok--remind',
  recurrence: 'qa-tok--recur',
};

export function TokenHighlighter({ input, tokens, spaceColorForToken }: TokenHighlighterProps) {
  const segments = highlightSegments(input, tokens);

  return (
    <div className="qa-tokens" aria-hidden="true">
      {segments.map((seg, i) => {
        const type = seg.tokenType;
        const rawColor = type === 'space' ? spaceColorForToken?.(seg.text) : undefined;
        const color = typeof rawColor === 'string' ? { className: rawColor } : rawColor;
        const cls = [
          'qa-tok',
          type ? TYPE_CLASS[type] : 'qa-tok--title',
          !seg.valid && 'is-invalid',
          color?.className,
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <span key={i} className={cls} style={color?.style}>
            {seg.text}
          </span>
        );
      })}
    </div>
  );
}
