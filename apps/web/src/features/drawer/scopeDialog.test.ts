// Tests: scope dialog store flows: opening (with default scope), apply
// routing (edit vs delete), and close clearing.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDrawerFeature } from './state.ts';
import { openScopeDialog } from './entries.ts';

beforeEach(() => {
  useDrawerFeature.getState().closeScope();
  useDrawerFeature.getState().openSpaceModal(null);
  useDrawerFeature.getState().openProjectModal(null);
});

describe('scope dialog store', () => {
  it('opens with a request and applies the default scope', () => {
    const onApply = vi.fn();
    useDrawerFeature.setState({
      scope: null,
      // initialize the rest untouched
    });
    openScopeDialog({
      title: 'Change recurring task',
      itemLabel: 'Math practice · Wed 16:00–17:00',
      variant: 'edit',
      defaultScope: 'following',
      onApply,
    });
    const request = useDrawerFeature.getState().scope;
    expect(request).not.toBeNull();
    expect(request?.defaultScope).toBe('following');
    expect(request?.variant).toBe('edit');
    // The dialog applies the selected scope through the stored request.
    request?.onApply('all');
    expect(onApply).toHaveBeenCalledWith('all');
  });

  it('open in delete variant keeps its sub-copy context', () => {
    const onApply = vi.fn();
    openScopeDialog({
      title: 'Delete recurring occurrence',
      itemLabel: 'Math practice · Wed 16:00–17:00',
      variant: 'delete',
      followingDate: '2026-12-23',
      onApply,
    });
    const request = useDrawerFeature.getState().scope;
    expect(request?.variant).toBe('delete');
    expect(request?.followingDate).toBe('2026-12-23');
    expect(request?.defaultScope).toBe('this');
  });

  it('closeScope clears the request', () => {
    openScopeDialog({
      title: 'T',
      itemLabel: 'x',
      variant: 'edit',
      onApply: () => {},
    });
    useDrawerFeature.getState().closeScope();
    expect(useDrawerFeature.getState().scope).toBeNull();
  });

  it('scope defaults to this when omitted', () => {
    openScopeDialog({ title: 'T', itemLabel: 'x', variant: 'delete', onApply: () => {} });
    expect(useDrawerFeature.getState().scope?.defaultScope).toBe('this');
  });
});
