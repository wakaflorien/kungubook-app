/**
 * On-device message parsers (TRD §5.1). Pure TypeScript, no React Native imports.
 * The result never holds the raw text, only the parsed fields and the `source_hash`. Callers keep the text in its own
 * table on this phone.
 */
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
