// Drop-column resolution: day columns are wrapped in `display: contents`
// wrappers with no box of their own, so the drag controller must resolve the
// inner `.cal__col[data-date]` element (whose rect drives drop coordinates).
import { describe, expect, it } from 'vitest';
import type { LocalDate } from '@prime/contracts';
import { dropColumnElement, dropColumns } from './columns.ts';

const D17 = '2026-12-17' as LocalDate;

function mountBody(): HTMLElement | null {
  document.body.innerHTML = `
    <div class="cal__body">
      <div data-col-date="2026-12-17" style="display: contents">
        <div class="cal__col" data-date="2026-12-17" role="gridcell"></div>
      </div>
      <div data-col-date="2026-12-18" style="display: contents">
        <div class="cal__col" data-date="2026-12-18" role="gridcell"></div>
      </div>
    </div>`;
  return document.querySelector('.cal__body');
}

describe('dropColumns', () => {
  it('resolves the inner .cal__col, not the boxless wrapper', () => {
    const body = mountBody();
    const el = dropColumnElement(body, D17);
    expect(el?.className).toContain('cal__col');
    expect(el?.dataset.date).toBe(D17);
    expect(el?.getAttribute('role')).toBe('gridcell');
  });

  it('maps every column date to its element', () => {
    const body = mountBody();
    const cols = dropColumns(body, ['2026-12-17' as LocalDate, '2026-12-18' as LocalDate]);
    expect(cols).toHaveLength(2);
    for (const col of cols) {
      expect(col.el?.className).toContain('cal__col');
      expect(col.el?.dataset.date).toBe(col.date);
    }
  });

  it('returns null for a missing column', () => {
    const body = mountBody();
    expect(dropColumnElement(body, '2026-12-19' as LocalDate)).toBeNull();
    expect(dropColumnElement(null, D17)).toBeNull();
  });
});