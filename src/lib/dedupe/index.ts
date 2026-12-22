/**
 * Duplicate pre-check (TRD §5.3) for instant feedback on screen 15 (*Compare*) and in Review.
 * The API runs the same rule and decides; where they disagree, the API wins.
 * Pure TypeScript, no React Native imports.
 */
import { dayKey, DEFAULT_TIME_ZONE } from '../ledger';

export type DuplicateStrength = 'certain' | 'likely' | 'possible';
export type DuplicateReason =
  'same_reference' | 'same_hash' | 'same_amount' | 'same_day' | 'near_day' | 'same_counterparty' | 'same_account';

/** The transaction fields the check reads. */
export interface DedupeRow {
  id?: string | null;
  /** Null when the account isn't known yet (a paste before the user picks one). */
  account_id: string | null;
  kind: 'in' | 'out';
  amount: number;
  occurred_at: string;
  reference?: string | null;
  source_hash?: string | null;
  counterparty_text?: string | null;
  deleted_at?: string | null;
  merged_into_id?: string | null;
}

export interface DuplicateMatch<T> {
  existing: T;
  strength: DuplicateStrength;
  reasons: DuplicateReason[];
}

const RANK: Record<DuplicateStrength, number> = { certain: 0, likely: 1, possible: 2 };

const norm = (s: string | null | undefined) => (s ?? '').trim().toUpperCase();

/** Whole days between two instants, counted on the calendar in `timeZone`. */
function dayGap(a: string, b: string, timeZone: string): number {
  const ms = (iso: string) => Date.parse(`${dayKey(iso, timeZone)}T00:00:00Z`);
  return Math.round(Math.abs(ms(a) - ms(b)) / 86_400_000);
}

const WORD = /[A-Z0-9]{3,}/g;
/** Two names share a word of 3+ letters ("SIMBA SUPERMARKET" vs "POS SIMBA SUPERMKT"). */
export function similarCounterparty(a: string | null | undefined, b: string | null | undefined): boolean {
  const wa = new Set(norm(a).match(WORD) ?? []);
  if (!wa.size) return false;
  return (norm(b).match(WORD) ?? []).some((w) => wa.has(w));
}

/**
 * Existing transactions that look like `incoming`, strongest first.
 * - certain: same `source_hash`, or same reference on the same account;
 * - likely: same account, kind and amount on the same calendar day;
 * - possible: the same within ±1 day.
 * Deleted and merged-away rows are ignored, as is `incoming` itself.
 */
export function findDuplicates<T extends DedupeRow>(
  incoming: DedupeRow,
  existing: readonly T[],
  timeZone = DEFAULT_TIME_ZONE,
): DuplicateMatch<T>[] {
  const out: DuplicateMatch<T>[] = [];
  const ref = norm(incoming.reference);
  for (const t of existing) {
    if (t.deleted_at || t.merged_into_id) continue;
    if (incoming.id && t.id === incoming.id) continue;
    const sameAccount = !incoming.account_id || !t.account_id || incoming.account_id === t.account_id;
    const reasons: DuplicateReason[] = [];
    let strength: DuplicateStrength | null = null;

    if (incoming.source_hash && incoming.source_hash === t.source_hash) {
      reasons.push('same_hash');
      strength = 'certain';
    }
    if (ref && sameAccount && ref === norm(t.reference)) {
      reasons.push('same_reference');
      strength = 'certain';
    }
    const sameMoney = incoming.kind === t.kind && incoming.amount === t.amount;
    const gap = dayGap(incoming.occurred_at, t.occurred_at, timeZone);
    if (sameAccount && sameMoney && gap <= 1) {
      reasons.push('same_amount', gap === 0 ? 'same_day' : 'near_day');
      strength ??= gap === 0 ? 'likely' : 'possible';
    }
    if (!strength) continue;
    if (incoming.account_id && incoming.account_id === t.account_id) reasons.push('same_account');
    if (similarCounterparty(incoming.counterparty_text, t.counterparty_text)) reasons.push('same_counterparty');
    out.push({ existing: t, strength, reasons });
  }
  const at = Date.parse(incoming.occurred_at);
  return out.sort(
    (a, b) =>
      RANK[a.strength] - RANK[b.strength] ||
      Math.abs(Date.parse(a.existing.occurred_at) - at) - Math.abs(Date.parse(b.existing.occurred_at) - at),
  );
}

/** The strongest match, or null. */
export const bestDuplicate = <T extends DedupeRow>(incoming: DedupeRow, existing: readonly T[], timeZone?: string) =>
  findDuplicates(incoming, existing, timeZone)[0] ?? null;

/** Fields the comparison screen (13) lists, in order. */
export const COMPARED_FIELDS = [
  'amount',
  'occurred_at',
  'account_id',
  'counterparty_text',
  'reference',
  'category_id',
] as const;

/** Which compared fields differ, so screen 13 can highlight them. Times compare by minute; a date-only side is not a difference. */
export function differingFields(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  return COMPARED_FIELDS.filter((f) => {
    const [x, y] = [a[f] ?? null, b[f] ?? null];
    if (f === 'occurred_at' && typeof x === 'string' && typeof y === 'string') return x.slice(0, 16) !== y.slice(0, 16);
    if (f === 'counterparty_text') return norm(x as string) !== norm(y as string);
    return x !== y;
  });
}

/** Fields Merge fills on the kept record when they are empty there (TRD §5.3). */
const FILLED_ON_MERGE = [
  'reference',
  'category_id',
  'project_id',
  'contact_id',
  'counterparty_text',
  'counterparty_phone',
  'note',
  'balance_after',
  'source_hash',
] as const;

export interface MergeRow extends DedupeRow {
  id: string;
  created_at?: string | null;
  category_id?: string | null;
  /** Saved as 0 when no fee was recorded. */
  fee?: number | null;
  [key: string]: unknown;
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === '';

/**
 * Merge for an optimistic local update: keeps the earliest-created record, fills its empty fields from the
 * other (so the bank reference and the user's category both survive), takes the other's fee when it has none,
 * and soft-deletes the other with `merged_into_id`. The API's merge result replaces this when it syncs.
 */
export function mergeDuplicate<T extends MergeRow>(
  a: T,
  b: T,
  now = new Date().toISOString(),
): { kept: T; removed: T } {
  const created = (t: T) => Date.parse(t.created_at ?? t.occurred_at);
  const [keep, other] = created(a) <= created(b) ? [a, b] : [b, a];
  const kept = { ...keep };
  for (const f of FILLED_ON_MERGE) {
    if (isEmpty(kept[f]) && !isEmpty(other[f])) (kept as Record<string, unknown>)[f] = other[f];
  }
  // A missing fee is stored as 0, not null, so the empty check above would never fill it.
  if (!kept.fee && other.fee) kept.fee = other.fee;
  const removed = { ...other, deleted_at: now, merged_into_id: keep.id };
  return { kept, removed };
}
