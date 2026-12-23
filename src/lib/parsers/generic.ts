import { parseMoney } from '../money/parse';
import {
  canonicalCurrency,
  compile,
  detectCurrency,
  KIGALI_OFFSET_MINUTES,
  normalizeMessage,
  normalizePhone,
  parseProviderDate,
  sourceHash,
} from './template';
import type { ParseOptions, ParsedTxn } from './types';

const AMOUNT = compile('{amount}');
const DATE = compile('{date}');
const IN_WORDS = /\b(received|credited|deposit(?:ed)?|refund(?:ed)?|incoming|salary)\b/i;
// "Payment" alone says nothing about the direction ("Payment received").
const OUT_WORDS = /\b(paid|debited|sent|withdrawn|withdrawal|purchase|transferred|bought|charged)\b/i;

/**
 * Fallback for formats no template knows (TRD §5.1): finds the first amount with a currency, a date,
 * a reference and the other party, and returns a low-confidence draft for the user to check.
 * Null when there is no amount.
 */
export function parseGeneric(text: string, opts: ParseOptions = {}): ParsedTxn | null {
  const norm = normalizeMessage(text);
  // Prefer an amount written with a currency; otherwise take the first number that looks like money.
  // Not `matchAll`: on the phone (Hermes) its matches come without their named groups.
  const amounts = new RegExp(AMOUNT.source, 'gi');
  let amountMatch = amounts.exec(norm);
  while (amountMatch && !amountMatch.groups?.amountc1 && !amountMatch.groups?.amountc2) {
    amountMatch = amounts.exec(norm);
  }
  if (!amountMatch) return null;
  const g = amountMatch.groups!;
  const currency = canonicalCurrency(g.amountc1 ?? g.amountc2) ?? detectCurrency(norm) ?? 'RWF';
  const amount = parseMoney(g.amount!, currency);
  if (!amount || amount <= 0) return null;

  const isIn = IN_WORDS.test(norm);
  const isOut = OUT_WORDS.test(norm);
  const kind = isIn && !isOut ? 'in' : 'out';

  const dateRaw = DATE.exec(norm)?.groups?.date;
  const occurred = dateRaw ? parseProviderDate(dateRaw, opts.utcOffsetMinutes ?? KIGALI_OFFSET_MINUTES) : null;

  const parsed: ParsedTxn = {
    provider: 'other',
    parser: 'generic@1',
    // Lower when the direction was a guess.
    confidence: isIn !== isOut ? 0.6 : 0.4,
    kind,
    amount,
    currency,
    fee: 0,
    occurred_at: occurred ?? (opts.now ?? new Date()).toISOString(),
    date_guessed: !occurred,
    source_hash: sourceHash(norm),
  };

  const party =
    /\b(?:from|to|at)\s+(?!(?:RWF|FRW|USD|your)\b)([A-Za-z][A-Za-z0-9 .&'+-]{1,40}?)(?=\s+(?:on|at|ref|via|for)\b|\s*[.,(]|$)/i.exec(
      norm,
    )?.[1];
  if (party) parsed.counterparty_text = party.trim();
  const phone = normalizePhone(/(\+?\b(?:250)?0?7\d{8})\b/.exec(norm)?.[1]);
  if (phone) parsed.counterparty_phone = phone;
  const ref =
    /\b(?:ref(?:erence)?|txn ?id|transaction id|trans(?:action)? ref)\s*[:#.]?\s*([A-Z0-9][A-Z0-9-]{4,23})/i.exec(
      norm,
    )?.[1];
  if (ref) parsed.reference = ref;
  const bal = /\b(?:new balance|balance|bal)\.?\s*(?:is)?\s*:?\s*(?:RWF|FRW|USD)?\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(
    norm,
  )?.[1];
  const balMinor = bal ? parseMoney(bal, currency) : null;
  if (balMinor !== null) parsed.balance_after = balMinor;
  return parsed;
}
