/**
 * Categorization rules (TRD §5.4, US-13). Rules run in priority order (lower first) and the first match wins.
 * Matching is a case- and accent-insensitive "contains" on the counterparty, the merchant code, the sender and the
 * note, with optional direction and account filters. Used for the rule editor's match preview (61) and to
 * suggest categories in Review; the API applies the same rules when it creates or imports a row.
 */

export interface RuleLike {
  id: string;
  priority?: number | null;
  match_text: string;
  /** `transfer` matches transfer legs and rows the parser flagged as transfers. */
  match_kind?: 'in' | 'out' | 'transfer' | null;
  match_account_id?: string | null;
  set_category_id?: string | null;
  set_project_id?: string | null;
  set_contact_id?: string | null;
  auto_confirm?: boolean | null;
  deleted_at?: string | null;
  created_at?: string | null;
}

export interface RuleTarget {
  kind: 'in' | 'out';
  account_id: string | null;
  counterparty_text?: string | null;
  merchant_code?: string | null;
  sender?: string | null;
  note?: string | null;
  transfer_group_id?: string | null;
  transfer_hint?: boolean | null;
}

/** Lower-case, no accents, single spaces. */
export function foldText(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function ruleMatches(rule: RuleLike, t: RuleTarget): boolean {
  if (rule.deleted_at) return false;
  const needle = foldText(rule.match_text);
  if (needle.length < 2) return false;
  if (rule.match_account_id && rule.match_account_id !== t.account_id) return false;
  if (rule.match_kind) {
    const isTransfer = Boolean(t.transfer_group_id || t.transfer_hint);
    if (rule.match_kind === 'transfer' ? !isTransfer : rule.match_kind !== t.kind) return false;
  }
  return [t.counterparty_text, t.merchant_code, t.sender, t.note].some((h) => foldText(h).includes(needle));
}

/** Rules in the order they run: priority, then oldest first so ties stay stable. */
export function orderRules<R extends RuleLike>(rules: readonly R[]): R[] {
  return rules
    .filter((r) => !r.deleted_at)
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        (a.r.priority ?? 100) - (b.r.priority ?? 100) ||
        (a.r.created_at ?? '').localeCompare(b.r.created_at ?? '') ||
        a.i - b.i,
    )
    .map(({ r }) => r);
}

export function firstMatchingRule<R extends RuleLike>(rules: readonly R[], t: RuleTarget): R | null {
  return orderRules(rules).find((r) => ruleMatches(r, t)) ?? null;
}

export interface RulePatch {
  rule_id: string;
  category_id?: string;
  project_id?: string;
  contact_id?: string;
  status?: 'confirmed';
}

/**
 * What the first matching rule changes. `auto_confirm` confirms the row only when it ends up with a category
 * and has no open duplicate (US-11, US-13).
 */
export function applyRules(
  rules: readonly RuleLike[],
  t: RuleTarget & { category_id?: string | null },
  opts: { hasOpenDuplicate?: boolean } = {},
): RulePatch | null {
  const rule = firstMatchingRule(rules, t);
  if (!rule) return null;
  const patch: RulePatch = { rule_id: rule.id };
  if (rule.set_category_id) patch.category_id = rule.set_category_id;
  if (rule.set_project_id) patch.project_id = rule.set_project_id;
  if (rule.set_contact_id) patch.contact_id = rule.set_contact_id;
  const hasCategory = Boolean(patch.category_id ?? t.category_id);
  if (rule.auto_confirm && hasCategory && !opts.hasOpenDuplicate) patch.status = 'confirmed';
  return patch;
}

/** The rule editor's live preview: rows the draft rule would match (the caller picks the period, e.g. this month). */
export function previewRule<T extends RuleTarget>(
  rule: RuleLike,
  rows: readonly T[],
  limit = 20,
): { count: number; sample: T[] } {
  const hits = rows.filter((r) => ruleMatches(rule, r));
  return { count: hits.length, sample: hits.slice(0, limit) };
}
