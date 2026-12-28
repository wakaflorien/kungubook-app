import { useSyncExternalStore } from 'react';

/**
 * The book's opening plays once, on a cold start that lands on Welcome. It isn't played after signing out,
 * or when Welcome comes back into view.
 */
let pending = true;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The opening has begun, or the app started somewhere else (locked, or part-way through setup). */
export function skipOpening() {
  if (!pending) return;
  pending = false;
  listeners.forEach((l) => l());
}

/**
 * True until the opening begins. Reading it changes nothing: the navigator can mount Welcome twice
 * on a cold start, and the copy that stays is the one that has to play.
 */
export function isOpeningPending(): boolean {
  return pending;
}

/** Same, kept up to date: the green splash screen is still what's on the screen. */
export const useOpeningPending = () => useSyncExternalStore(subscribe, isOpeningPending);
