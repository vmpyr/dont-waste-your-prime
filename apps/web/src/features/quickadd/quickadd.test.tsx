//  quick-add highlighting: token segments render the right classes,
// invalid tokens turn red, space tokens get the space tint.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseQuickAdd } from '@prime/core/quickadd';
import { TokenHighlighter } from './TokenHighlighter.tsx';

afterEach(cleanup);

const CTX = {
  now: Date.now(),
  tz: 'UTC',
  weekStart: 1 as const,
  spaces: [
    { id: 'sp-exam', name: 'Competitive Exam', projects: [{ id: 'pr-math', name: 'Math' }] },
    { id: 'sp-home', name: 'Home', projects: [] },
  ],
  defaults: { defaultEstimateMin: 60, defaultPriority: 3 as const },
};

describe('TokenHighlighter', () => {
  it('renders recognized tokens with their type class', () => {
    const parsed = parseQuickAdd('Study algebra #exam 1h30m', CTX);
    const { container } = render(<TokenHighlighter input="Study algebra #exam 1h30m" tokens={parsed.tokens} />);
    const spaceTok = container.querySelector('.qa-tok--space');
    expect(spaceTok?.textContent).toBe('#exam');
    const durTok = container.querySelector('.qa-tok--dur');
    expect(durTok?.textContent).toBe('1h30m');
    expect(container.querySelector('.qa-tok--title')?.textContent?.trim()).toBe('Study algebra');
  });

  it('marks invalid space tokens red', () => {
    const parsed = parseQuickAdd('Prep #nope', CTX);
    const { container } = render(<TokenHighlighter input="Prep #nope" tokens={parsed.tokens} />);
    const invalid = container.querySelector('.qa-tok--space.is-invalid');
    expect(invalid?.textContent).toBe('#nope');
  });

  it('applies the space color class when resolved', () => {
    const parsed = parseQuickAdd('#exam Study', CTX);
    const { container } = render(
      <TokenHighlighter
        input="#exam Study"
        tokens={parsed.tokens}
        spaceColorForToken={() => 'c-indigo'}
      />,
    );
    const spaceTok = container.querySelector('.qa-tok--space');
    expect(spaceTok?.className).toContain('c-indigo');
  });
});
