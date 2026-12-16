// Inline token highlighting: renders the input text below a transparent
// input; recognized tokens get tinted mono spans, invalid tokens turn red.
import { highlightSegments, type QuickAddToken, type QuickAddTokenType } from '@prime/core/quickadd';

interface TokenHighlighterProps {
  input: string;
  tokens: QuickAddToken[];
  /** "#exam/math" → space color class (c-indigo), when the token resolves. */
  spaceColorForToken?: (tokenText: string) => string | undefined;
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
        const extra =
          type === 'space' ? (spaceColorForToken?.(seg.text) ?? ''): '';
        const cls = [
          'qa-tok',
          type ? TYPE_CLASS[type]: 'qa-tok--title',
          !seg.valid && 'is-invalid',
          extra,
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <span key={i} className={cls}>
            {seg.text}
          </span>
        );
      })}
    </div>
  );
}
