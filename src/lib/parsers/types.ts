/** Providers with a parser. Matches `Provider` in the API spec. */
export type ParserProvider = 'mtn_momo' | 'airtel_money' | 'bk' | 'equity' | 'other';

/** What a kind of message means, for categories and rules. */
export type ParsedHint = 'received' | 'sent' | 'merchant' | 'cash_out' | 'cash_in' | 'airtime' | 'card' | 'interest';

/**
 * A transaction read from a provider message on the phone (TRD §5.1).
 * Amounts are integer minor units. The raw text is never part of this object.
 */
export interface ParsedTxn {
  provider: ParserProvider;
  /** Template that matched, e.g. `mtn_momo.received@1`. Sent to the API as `parser`. */
  parser: string;
  /** 0–1. Known templates are 0.95; the generic fallback is lower. */
  confidence: number;
  kind: 'in' | 'out';
  amount: number;
  currency: string;
  fee: number;
  /** ISO instant in UTC. */
  occurred_at: string;
  /** True when the message had no date and `occurred_at` is when it was read. */
  date_guessed: boolean;
  counterparty_text?: string;
  /** E.164, only when the message shows the full number. */
  counterparty_phone?: string;
  /** Last digits of the other side's phone or account number, to spot a move between the user's own accounts. */
  other_phone?: string;
  other_account?: string;
  reference?: string;
  balance_after?: number;
  /** Last digits of the user's own account or card, to pick the account. */
  number_last?: string;
  /** Merchant or till code (local only, used by rules). */
  merchant_code?: string;
  hint?: ParsedHint;
  /** The parser thinks the money moved to another of the user's own accounts. */
  transfer_hint?: boolean;
  /** sha256 of the normalized message, for exact-duplicate detection. */
  source_hash: string;
}

export interface ParseOptions {
  /** SMS sender ID (`M-Money`, `AirtelMoney`, `BK`…). Narrows which parser runs first. */
  sender?: string;
  /** Used when the message has no date. Defaults to now. */
  now?: Date;
  /** Offset of the provider's local time. Rwanda is UTC+2 all year. */
  utcOffsetMinutes?: number;
}

/** One message layout. Bump `version` when a provider changes its wording; keep the old one while it's still sent. */
export interface Template {
  name: string;
  version: number;
  kind: 'in' | 'out';
  /** Regex source with `{amount}`, `{fee}`, `{fee2}`, `{bal}`, `{date}`, `{party}`, `{phone}`, `{ref}`, `{last}`, `{other}`, `{code}` slots. */
  pattern: string;
  hint?: ParsedHint;
  /** Fixed counterparty when the message doesn't name one (airtime). */
  party?: string;
  transfer_hint?: boolean;
}

export interface ProviderParser {
  provider: Exclude<ParserProvider, 'other'>;
  /** True when the sender ID (or, without one, the text) looks like this provider. */
  match(sender: string | undefined, text: string): boolean;
  parse(text: string, opts?: ParseOptions): ParsedTxn | null;
}
