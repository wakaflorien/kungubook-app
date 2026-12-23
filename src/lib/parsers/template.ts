import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { parseMoney } from '../money/parse';
import type { ParseOptions, ParsedTxn, ParserProvider, ProviderParser, Template } from './types';

/** Rwanda (CAT) is UTC+2 with no daylight saving. */
export const KIGALI_OFFSET_MINUTES = 120;

const CURRENCIES = 'RWF|FRW|USD|EUR|KES|UGX|TZS';

/** Collapses whitespace so copies from different apps hash and match the same. */
export function normalizeMessage(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/** sha256 hex of the normalized message (TRD §5.1). The API only ever sees this, never the text. */
export function sourceHash(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(normalizeMessage(text))));
}

const money = (name: string) =>
  String.raw`(?:(?<${name}c1>${CURRENCIES})\.?\s?)?(?<${name}>\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s?(?<${name}c2>${CURRENCIES})\b)?`;

const TIME = String.raw`(?:,?\s+(?:at\s+)?\d{1,2}:\d{2}(?::\d{2})?)?`;
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';

const SLOTS: Record<string, string> = {
  amount: money('amount'),
  fee: money('fee'),
  /** A second charge on the same message, added to the fee. */
  fee2: money('fee2'),
  bal: money('bal'),
  date: String.raw`(?<date>\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}${TIME}|\d{1,2}[ -](?:${MONTHS})[a-z]*[ -]\d{2,4}${TIME})`,
  party: String.raw`(?<party>[^()]+?)`,
  phone: String.raw`(?<phone>\+?[\d*•xX]{6,15})`,
  ref: String.raw`(?<ref>[A-Z0-9][A-Z0-9-]{4,23})`,
  last: String.raw`[*•xX]*(?<last>\d{3,4})`,
  /** Last digits of the other side's account number. */
  other: String.raw`[*•xX\d]*?(?<other>\d{3,4})(?!\d)`,
  code: String.raw`(?<code>\d{3,8})`,
};

/** Turns a template pattern into a regex: spaces match any whitespace, `{slot}`s become named groups. */
export function compile(pattern: string): RegExp {
  const src = pattern.replace(/ /g, String.raw`\s+`).replace(/\{([a-z]\w*)\}/g, (_, slot: string) => {
    const frag = SLOTS[slot];
    if (!frag) throw new Error(`Unknown template slot {${slot}}`);
    return frag;
  });
  return new RegExp(src, 'i');
}

const MONTH_INDEX = Object.fromEntries(MONTHS.split('|').map((m, i) => [m, i]));

/**
 * Reads a provider date in its local time and returns a UTC ISO instant.
 * Accepts `2026-11-15 18:05:12`, `15/11/2026 18:05`, `15-11-26`, `17-Nov-2026 08:15` and `17 Nov 2026`.
 * A date without a time is read as noon, so it stays on the right day in any nearby time zone.
 */
export function parseProviderDate(raw: string, utcOffsetMinutes = KIGALI_OFFSET_MINUTES): string | null {
  const s = raw.trim().toLowerCase();
  let y: number;
  let mo: number;
  let d: number;
  let rest = '';
  let m = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(s);
  if (m) {
    const [, ys = '', ms = '', ds = '', r = ''] = m;
    [y, mo, d, rest] = [Number(ys), Number(ms) - 1, Number(ds), r];
  } else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(.*)$/.exec(s))) {
    const [, ds = '', ms = '', ys = '', r = ''] = m;
    [d, mo, y, rest] = [Number(ds), Number(ms) - 1, Number(ys), r];
  } else if ((m = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{2,4})(.*)$/.exec(s))) {
    const [, ds = '', mon = '', ys = '', r = ''] = m;
    const idx = MONTH_INDEX[mon];
    if (idx === undefined) return null;
    [d, mo, y, rest] = [Number(ds), idx, Number(ys), r];
  } else {
    return null;
  }
  if (y < 100) y += 2000;
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(rest);
  const [h, mi, sec] = t ? [Number(t[1]), Number(t[2]), Number(t[3] ?? 0)] : [12, 0, 0];
  if (mo < 0 || mo > 11 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) return null;
  const utc = Date.UTC(y, mo, d, h, mi, sec);
  // Reject 31/02 and similar, which Date.UTC would roll into the next month.
  if (new Date(utc).getUTCDate() !== d) return null;
  return new Date(utc - utcOffsetMinutes * 60_000).toISOString();
}

/** E.164 for full Rwandan numbers; undefined when the message masks digits (`0788****21`). */
export function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw || /[*•x]/i.test(raw)) return undefined;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('250')) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith('07')) return `+250${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith('7')) return `+250${digits}`;
  if (raw.trim().startsWith('+') && digits.length >= 8) return `+${digits}`;
  return undefined;
}

/** The digits a message shows at the end of a phone (`0788****214` → `214`) or, for a long unmasked number, an account. */
function otherDigits(raw: string | undefined): Pick<ParsedTxn, 'other_phone' | 'other_account'> {
  const last = /\d{3,}$/.exec(raw ?? '')?.[0];
  if (!raw || !last) return {};
  if (/^(?:\+?250|0)?7/.test(raw)) return { other_phone: last };
  // "*********915" doesn't say what kind of number it is.
  return /[*•x]/i.test(raw) || last.length < 9 ? {} : { other_account: last };
}

export function canonicalCurrency(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const c = code.toUpperCase();
  return c === 'FRW' ? 'RWF' : c;
}

export function detectCurrency(text: string): string | undefined {
  return canonicalCurrency(new RegExp(String.raw`\b(${CURRENCIES})\b`, 'i').exec(text)?.[1]);
}

const cleanParty = (s: string | undefined) => s?.replace(/^[\s:,-]+|[\s.,:;-]+$/g, '').trim() || undefined;

/** Builds a ParsedTxn from a template match. Null when the amount isn't usable. */
export function buildParsed(
  provider: ParserProvider,
  tpl: Template,
  g: Record<string, string | undefined>,
  text: string,
  opts: ParseOptions = {},
): ParsedTxn | null {
  const currency = canonicalCurrency(g.amountc1 ?? g.amountc2) ?? detectCurrency(text) ?? 'RWF';
  const amount = g.amount ? parseMoney(g.amount, currency) : null;
  if (!amount || amount <= 0) return null;
  // A card charged in USD still reports its balance in the account's currency, so each figure uses its own code.
  const minor = (name: 'fee' | 'fee2' | 'bal') => {
    const v = g[name];
    const code = canonicalCurrency(g[`${name}c1`] ?? g[`${name}c2`]) ?? currency;
    return v ? (parseMoney(v, code) ?? undefined) : undefined;
  };
  const offset = opts.utcOffsetMinutes ?? KIGALI_OFFSET_MINUTES;
  const occurred = g.date ? parseProviderDate(g.date, offset) : null;
  const parsed: ParsedTxn = {
    provider,
    parser: `${provider}.${tpl.name}@${tpl.version}`,
    confidence: occurred ? 0.95 : 0.85,
    kind: tpl.kind,
    amount,
    currency,
    fee: (minor('fee') ?? 0) + (minor('fee2') ?? 0),
    occurred_at: occurred ?? (opts.now ?? new Date()).toISOString(),
    date_guessed: !occurred,
    source_hash: sourceHash(text),
  };
  const party = cleanParty(g.party) ?? tpl.party;
  if (party) parsed.counterparty_text = party;
  const phone = normalizePhone(g.phone);
  if (phone) parsed.counterparty_phone = phone;
  Object.assign(parsed, g.other ? { other_account: g.other } : otherDigits(g.phone));
  if (g.ref) parsed.reference = g.ref;
  const bal = minor('bal');
  if (bal !== undefined) parsed.balance_after = bal;
  if (g.last) parsed.number_last = g.last;
  if (g.code) parsed.merchant_code = g.code;
  if (tpl.hint) parsed.hint = tpl.hint;
  if (tpl.transfer_hint) parsed.transfer_hint = true;
  return parsed;
}

/** A provider parser from its sender test and templates (tried in order; put the most specific first). */
export function makeProvider(
  provider: ProviderParser['provider'],
  match: ProviderParser['match'],
  templates: readonly Template[],
): ProviderParser & { templates: readonly Template[] } {
  const compiled = templates.map((t) => [t, compile(t.pattern)] as const);
  return {
    provider,
    templates,
    match,
    parse(text, opts) {
      const norm = normalizeMessage(text);
      for (const [tpl, re] of compiled) {
        const m = re.exec(norm);
        if (!m?.groups) continue;
        const parsed = buildParsed(provider, tpl, m.groups, norm, opts);
        if (parsed) return parsed;
      }
      return null;
    },
  };
}
