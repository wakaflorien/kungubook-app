import { create } from 'zustand';

interface BalancesState {
  /** Balances start hidden. Kept in memory only, so a cold start always hides them again. */
  shown: boolean;
  toggle(): void;
  hide(): void;
}

/** Whether balances are readable on Home, Money and the account screens. One switch for all of them. */
export const useBalances = create<BalancesState>()((set) => ({
  shown: false,
  toggle: () => set((s) => ({ shown: !s.shown })),
  hide: () => set({ shown: false }),
}));
