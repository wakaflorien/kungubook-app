import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { AFTER_WRITE_MS, repos, requestSync } from '../../config/data';
import { readInbox, removeFromInbox } from './inbox';
import { recordReceived } from './received';
import { useCapture, useScreenshots, type ReadMessage } from './useCapture';

/** Messages the app won't record on its own, for the banner on Home. */
export const useWaitingMessages = create<{ waiting: ReadMessage[] }>()(() => ({ waiting: [] }));

let running: Promise<void> | null = null;

async function recordAll() {
  const waiting: ReadMessage[] = [];
  let changed = false;
  for (const m of await readInbox()) {
    try {
      const outcome = await recordReceived(repos, m);
      if (outcome.result === 'waiting') {
        waiting.push({ ...outcome.read, waitingId: m.id });
        continue;
      }
      changed ||= outcome.result !== 'ignored';
      removeFromInbox(m.id);
    } catch {
      // Stays in the inbox for the next try.
    }
  }
  useWaitingMessages.setState({ waiting });
  if (changed) requestSync(AFTER_WRITE_MS);
}

/** One pass at a time, so a message is never recorded twice. */
export function recordInbox(): Promise<void> {
  running ??= recordAll()
    .catch(() => undefined)
    .finally(() => {
      running = null;
    });
  return running;
}

/** Call once a message has been saved, merged or discarded. Does nothing for a pasted one. */
export function finishMessage() {
  const read = useCapture.getState().read;
  if (read?.screenshot) {
    const hash = read.parsed.source_hash;
    useScreenshots.setState((s) => ({ found: s.found.filter((m) => m.parsed.source_hash !== hash) }));
  }
  const id = read?.waitingId;
  if (!id) return;
  removeFromInbox(id);
  useWaitingMessages.setState((s) => ({ waiting: s.waiting.filter((m) => m.waitingId !== id) }));
}

const POLL_MS = 5_000;

/** Records received messages while the app is unlocked: on opening, on coming back, and every few seconds. */
export function useMessageInbox() {
  useEffect(() => {
    void recordInbox();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void recordInbox();
    }, POLL_MS);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void recordInbox();
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, []);
}
