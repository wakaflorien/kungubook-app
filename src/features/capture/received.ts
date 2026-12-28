import type { createRepositories, TransactionDraft } from '../../db/repositories';
import { isForRemoved, matchAccount, parseMessage } from '../../lib/parsers';
import { messageCapture, tidyName, type ReadMessage } from './useCapture';

type Repos = ReturnType<typeof createRepositories>;

/** A message a phone automation handed to the app. */
export interface ReceivedMessage {
  text: string;
  source: 'shortcut' | 'sms';
  /** When the phone got it; stands in for the payment's date if the message has none. */
  receivedAt: Date;
}

export type ReceivedOutcome =
  /** A new transaction. `review`: it may repeat one added by hand, so it waits for a look and isn't counted yet. */
  | { result: 'added' | 'review' | 'merged'; id: string }
  /** Looks like a payment, but the app can't be sure enough to record it. Kept until the user checks it. */
  | { result: 'waiting'; read: ReadMessage }
  /** Not a payment message, or one for an account the user removed. */
  | { result: 'ignored' };

/** Known layouts score above this, even the ones with no date: the message has just arrived, so its time is right. */
const SURE = 0.8;

/**
 * Records a received message without asking (US-25). Only known layouts on a known account are recorded.
 * Banks can send two alerts for one payment, so a certain match is merged into the saved one.
 */
export async function recordReceived(repos: Repos, m: ReceivedMessage): Promise<ReceivedOutcome> {
  const text = m.text.trim();
  const parsed = parseMessage(text, { now: m.receivedAt });
  if (!parsed) return { result: 'ignored' };
  const read: ReadMessage = { text, parsed, source: m.source };
  // Offers and chats mention amounts too. A payment message also has a balance or a reference.
  if (
    parsed.provider === 'other' &&
    parsed.balance_after === undefined &&
    !parsed.reference &&
    !/\b(?:debited|credited)\b/i.test(text)
  ) {
    return { result: 'ignored' };
  }
  const accounts = await repos.accounts.list();
  // Removing an account also means not recording its messages, nor asking about them.
  if (parsed.confidence >= SURE && isForRemoved(parsed, accounts, await repos.accounts.gone())) {
    return { result: 'ignored' };
  }
  const account = matchAccount(parsed, accounts);
  if (parsed.confidence < SURE || !account || account.currency !== parsed.currency) return { result: 'waiting', read };

  const draft: TransactionDraft = {
    account_id: account.id,
    kind: parsed.kind,
    amount: parsed.amount,
    fee: parsed.fee,
    occurred_at: parsed.occurred_at,
    category_id: null,
    counterparty_text: tidyName(parsed.counterparty_text),
  };
  const capture = messageCapture(read, account.currency);
  const match = await repos.transactions.findSimilar(draft, capture);
  if (match?.strength === 'certain') {
    const kept = await repos.transactions.mergeMessage(match.existing.id, draft, capture);
    return { result: 'merged', id: kept.id };
  }
  // Money moving between the user's own accounts isn't spending. Saving it links it to the other account's message;
  // until that one arrives it waits (the inbox is read again every few seconds).
  if (parsed.transfer_hint && !(await repos.transactions.hasOtherLeg(draft, text))) return { result: 'waiting', read };
  // Two messages with different references are two payments, even for the same amount on the same day.
  const review = !!match && !match.existing.source_hash;
  const saved = await repos.transactions.createFromMessage(
    review ? { ...draft, status: 'pending_review' } : draft,
    capture,
  );
  return { result: review ? 'review' : 'added', id: saved.id };
}
