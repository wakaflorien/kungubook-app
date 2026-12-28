import { beforeEach, describe, expect, it } from 'vitest';
import { useBalances } from './balances';

describe('balance visibility', () => {
  beforeEach(() => useBalances.setState(useBalances.getInitialState()));

  it('starts hidden', () => {
    expect(useBalances.getState().shown).toBe(false);
  });

  it('shows and hides with the same control', () => {
    useBalances.getState().toggle();
    expect(useBalances.getState().shown).toBe(true);
    useBalances.getState().toggle();
    expect(useBalances.getState().shown).toBe(false);
  });

  it('hides again after being shown, and stays hidden when asked twice', () => {
    useBalances.getState().toggle();
    useBalances.getState().hide();
    useBalances.getState().hide();
    expect(useBalances.getState().shown).toBe(false);
  });
});
