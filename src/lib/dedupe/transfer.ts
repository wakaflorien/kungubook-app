/**
 * Two messages for one move between the user's own accounts: the bank says money went out, the wallet says it came in
 * (doc 05 §4 stores that as two linked legs, so it's neither income nor spending). Pure TypeScript, no React Native imports.
 */

/** One side of a possible pair. */
export interface TransferSide {
  occurred_at: string;
  counterparty_text?: string | null;
  /** What the message shows of the other side's phone number or account number (its last digits). */
  other_phone?: string;
  other_account?: string;
  /** The user's account this row is on. */
  account: { provider?: string | null; type?: string | null; number_last?: string | null };
}

const MINUTE = 60_000;
/** Clocks differ a little between providers, so the money may seem to arrive just before it leaves. */
const EARLY = 5 * MINUTE;
const WITH_DIGITS = 60 * MINUTE;
const WITH_NAMES = 10 * MINUTE;

const isWallet = (a: TransferSide['account']) =>
  a.type === 'mobile_money' || a.provider === 'mtn_momo' || a.provider === 'airtel_money';

/** Whether the digits one message shows are the other account's. Null when there is nothing to compare. */
function digitsAgree(side: TransferSide, other: TransferSide['account']): boolean | null {
  const shown = isWallet(other) ? side.other_phone : side.other_account;
  if (!shown || !other.number_last) return null;
  return shown.endsWith(other.number_last) || other.number_last.endsWith(shown);
}

const words = (s: string | null | undefined) =>
  (s ?? '')
    .toUpperCase()
    .match(/\p{L}{2,}/gu)
    ?.sort()
    .join(' ') ?? '';

/**
 * True when `out` and `inn` are the two halves of one transfer. The caller has checked that the amounts and currencies
 * are equal and the accounts differ. Equal amounts aren't proof, so the digits in the messages must also match an
 * account, or, when there are none to compare, both messages must name the same person.
 */
export function sameTransfer(out: TransferSide, inn: TransferSide): boolean {
  const gap = Date.parse(inn.occurred_at) - Date.parse(out.occurred_at);
  if (!(gap >= -EARLY && gap <= WITH_DIGITS)) return false;
  const digits = [digitsAgree(out, inn.account), digitsAgree(inn, out.account)];
  if (digits.includes(false)) return false;
  if (digits.includes(true)) return true;
  const name = words(out.counterparty_text);
  return gap <= WITH_NAMES && !!name && name === words(inn.counterparty_text);
}
