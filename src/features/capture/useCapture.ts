import { create } from 'zustand';
import type { MessageCapture, TransactionDraft } from '../../db/repositories';
import type { ParsedTxn } from '../../lib/parsers';

export interface ReadMessage {
  text: string;
  parsed: ParsedTxn;
  /** How it reached the app; pasted unless set. */
  source?: MessageCapture['source'];
  /** The inbox file it came from, removed once it's saved or discarded. */
  waitingId?: string;
}

interface CaptureState {
  /** The message being added (screens 14 → 15 → 13). Held in memory so its text never goes in a route. */
  read: ReadMessage | null;
  /** The checked form, handed to the comparison (13). */
  draft: TransactionDraft | null;
}

export const useCapture = create<CaptureState>()(() => ({ read: null, draft: null }));
export const clearCapture = () => useCapture.setState({ read: null, draft: null });

/** What to save with the transaction. The balance only makes sense in the account's own currency. */
export function messageCapture({ text, parsed, source }: ReadMessage, accountCurrency: string): MessageCapture {
  return {
    source: source ?? 'paste',
    text: text.trim(),
    source_hash: parsed.source_hash,
    reference: parsed.reference,
    balance_after: parsed.currency === accountCurrency ? parsed.balance_after : undefined,
  };
}

/** "ALINE UMUTONI" → "Aline Umutoni". Short words stay as they are ("MTN", "BK", "LTD"), and so do mixed-case names. "NETFLIX.COM" → "Netflix.com". */
export function tidyName(name: string | undefined): string {
  if (!name) return '';
  if (name !== name.toUpperCase()) return name;
  return name
    .replace(/\p{L}{4,}/gu, (w) => w.charAt(0) + w.slice(1).toLowerCase())
    .replace(/\.[A-Z]{2,}\b/g, (ending) => ending.toLowerCase());
}
