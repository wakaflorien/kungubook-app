/**
 * On-device message parsers (TRD §5.1). Pure TypeScript, no React Native imports.
 * The raw text never leaves the phone: callers keep it in local SQLite and send the API
 * only `toParsedMessage(...)`, which carries the parsed fields and the `source_hash`.
 */
import type { components } from '../../api/schema';
import { airtelMoney } from './airtel_money';
import { bk } from './bk';
import { equity } from './equity';
import { parseGeneric } from './generic';
import { mtnMomo } from './mtn_momo';
import type { ParseOptions, ParsedTxn, ProviderParser } from './types';

export type { ParsedHint, ParsedTxn, ParseOptions, ParserProvider, ProviderParser, Template } from './types';
export { normalizeMessage, normalizePhone, parseProviderDate, sourceHash } from './template';
export { parseGeneric } from './generic';

export const PROVIDER_PARSERS: readonly ProviderParser[] = [mtnMomo, airtelMoney, bk, equity];

/**
 * Parses a pasted or received message. Tries the parsers that match the sender first, then every
 * provider (a paste has no sender), then the generic fallback. Null when no amount can be found.
 */
export function parseMessage(text: string, opts: ParseOptions = {}): ParsedTxn | null {
  if (!text.trim()) return null;
  const preferred = PROVIDER_PARSERS.filter((p) => p.match(opts.sender, text));
  const rest = PROVIDER_PARSERS.filter((p) => !preferred.includes(p));
  for (const p of [...preferred, ...rest]) {
    const parsed = p.parse(text, opts);
    if (parsed) return parsed;
  }
  return parseGeneric(text, opts);
}

/** The account fields `matchAccount` reads. */
export interface MatchableAccount {
  id: string;
  provider?: string | null;
  number_last?: string | null;
  archived?: boolean | null;
}

const only = <T>(list: readonly T[]): T | null => (list.length === 1 ? (list[0] ?? null) : null);

/**
 * Picks the user's account for a parsed message: same provider and last digits first, then the only
 * account of that provider. Null lets the user (or the API) choose.
 */
export function matchAccount<A extends MatchableAccount>(parsed: ParsedTxn, accounts: readonly A[]): A | null {
  const live = accounts.filter((a) => !a.archived);
  if (parsed.number_last) {
    const byDigits = live.filter(
      (a) =>
        a.number_last && (a.number_last.endsWith(parsed.number_last!) || parsed.number_last!.endsWith(a.number_last)),
    );
    const sameProvider = byDigits.filter((a) => a.provider === parsed.provider);
    const match = only(sameProvider) ?? only(byDigits);
    if (match) return match;
  }
  if (parsed.provider === 'other') return null;
  return only(live.filter((a) => a.provider === parsed.provider));
}

/** Body for `POST /capture/parsed` (the `ParsedMessage` schema). Never includes the raw text. */
export function toParsedMessage(
  parsed: ParsedTxn,
  ctx: { id: string; source: 'paste' | 'sms' | 'shortcut'; account_id: string | null },
): components['schemas']['ParsedMessage'] {
  return {
    id: ctx.id,
    source: ctx.source,
    source_hash: parsed.source_hash,
    parser: parsed.parser,
    confidence: parsed.confidence,
    account_id: ctx.account_id,
    provider: parsed.provider,
    kind: parsed.kind,
    amount: parsed.amount,
    currency: parsed.currency,
    fee: parsed.fee,
    occurred_at: parsed.occurred_at,
    ...(parsed.counterparty_text ? { counterparty_text: parsed.counterparty_text } : {}),
    ...(parsed.counterparty_phone ? { counterparty_phone: parsed.counterparty_phone } : {}),
    ...(parsed.reference ? { reference: parsed.reference } : {}),
    ...(parsed.balance_after !== undefined ? { balance_after: parsed.balance_after } : {}),
    ...(parsed.transfer_hint ? { transfer_hint: true } : {}),
  };
}
