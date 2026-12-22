import { describe, expect, it } from 'vitest';
import {
  applyRules,
  firstMatchingRule,
  foldText,
  orderRules,
  previewRule,
  ruleMatches,
  type RuleLike,
  type RuleTarget,
} from './index';

const grocers: RuleTarget = {
  kind: 'out',
  account_id: 'momo',
  counterparty_text: 'KIGALI GROCERS',
  merchant_code: '102030',
};
const rule = (over: Partial<RuleLike> & { id: string }): RuleLike => ({ match_text: 'grocers', ...over });

describe('ruleMatches', () => {
  it('is a case- and accent-insensitive contains', () => {
    expect(ruleMatches(rule({ id: 'r' }), grocers)).toBe(true);
    expect(ruleMatches(rule({ id: 'r', match_text: 'Café' }), { ...grocers, counterparty_text: 'CAFE NEO' })).toBe(
      true,
    );
    expect(foldText('  Crème   Brûlée ')).toBe('creme brulee');
  });

  it('looks at the merchant code, sender and note too', () => {
    expect(ruleMatches(rule({ id: 'r', match_text: '102030' }), grocers)).toBe(true);
    expect(ruleMatches(rule({ id: 'r', match_text: 'm-money' }), { ...grocers, sender: 'M-Money' })).toBe(true);
    expect(ruleMatches(rule({ id: 'r', match_text: 'rent' }), { ...grocers, note: 'November rent' })).toBe(true);
  });

  it('applies the direction and account filters', () => {
    expect(ruleMatches(rule({ id: 'r', match_kind: 'in' }), grocers)).toBe(false);
    expect(ruleMatches(rule({ id: 'r', match_kind: 'out', match_account_id: 'momo' }), grocers)).toBe(true);
    expect(ruleMatches(rule({ id: 'r', match_account_id: 'bk' }), grocers)).toBe(false);
  });

  it('matches transfers by leg or parser hint', () => {
    const r = rule({ id: 'r', match_text: 'momo', match_kind: 'transfer' });
    expect(ruleMatches(r, { kind: 'out', account_id: 'bk', counterparty_text: 'MTN MoMo', transfer_hint: true })).toBe(
      true,
    );
    expect(
      ruleMatches(r, { kind: 'out', account_id: 'bk', counterparty_text: 'MTN MoMo', transfer_group_id: 'g' }),
    ).toBe(true);
    expect(ruleMatches(r, { kind: 'out', account_id: 'bk', counterparty_text: 'MTN MoMo' })).toBe(false);
  });

  it('ignores deleted rules and one-letter text', () => {
    expect(ruleMatches(rule({ id: 'r', deleted_at: '2026-11-01T00:00:00Z' }), grocers)).toBe(false);
    expect(ruleMatches(rule({ id: 'r', match_text: 'k' }), grocers)).toBe(false);
  });
});

describe('ordering', () => {
  it('runs lower priority first, then the oldest', () => {
    const rules = [
      rule({ id: 'late', priority: 100, created_at: '2026-11-02' }),
      rule({ id: 'early', priority: 100, created_at: '2026-11-01' }),
      rule({ id: 'urgent', priority: 10, match_text: 'kigali' }),
    ];
    expect(orderRules(rules).map((r) => r.id)).toEqual(['urgent', 'early', 'late']);
    expect(firstMatchingRule(rules, grocers)?.id).toBe('urgent');
  });
});

describe('applyRules', () => {
  const food = rule({ id: 'food', set_category_id: 'groceries', set_contact_id: 'c1', auto_confirm: true });

  it('sets category, project and contact from the first match', () => {
    expect(applyRules([rule({ id: 'p', set_project_id: 'shop', set_category_id: 'materials' })], grocers)).toEqual({
      rule_id: 'p',
      category_id: 'materials',
      project_id: 'shop',
    });
  });

  it('auto-confirms only with a category and no open duplicate', () => {
    expect(applyRules([food], grocers)?.status).toBe('confirmed');
    expect(applyRules([food], grocers, { hasOpenDuplicate: true })?.status).toBeUndefined();
    expect(applyRules([rule({ id: 'no-cat', auto_confirm: true })], grocers)?.status).toBeUndefined();
  });

  it('returns null when nothing matches', () => {
    expect(applyRules([rule({ id: 'x', match_text: 'canal' })], grocers)).toBeNull();
  });
});

describe('previewRule', () => {
  it('counts every match and samples up to the limit', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ ...grocers, note: String(i) }));
    const out = previewRule(rule({ id: 'r' }), [...rows, { ...grocers, counterparty_text: 'CANAL+' }]);
    expect(out.count).toBe(25);
    expect(out.sample).toHaveLength(20);
  });
});
