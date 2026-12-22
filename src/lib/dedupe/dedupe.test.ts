import { describe, expect, it } from 'vitest';
import { airtelMoneyFixtures, NOW } from '../parsers/__fixtures__';
import { parseMessage } from '../parsers';
import {
  bestDuplicate,
  differingFields,
  findDuplicates,
  mergeDuplicate,
  similarCounterparty,
  type MergeRow,
} from './index';

const row = (over: Partial<MergeRow> & { id: string }): MergeRow => ({
  account_id: 'bk',
  kind: 'out',
  amount: 42_500,
  occurred_at: '2026-11-17T06:15:00.000Z',
  ...over,
});

describe('findDuplicates', () => {
  it('is certain on the same source hash, even before an account is picked', () => {
    const [m] = findDuplicates({ ...row({ id: 'n' }), account_id: null, source_hash: 'h1' }, [
      row({ id: 'e', source_hash: 'h1', amount: 1 }),
    ]);
    expect(m).toMatchObject({ strength: 'certain', reasons: expect.arrayContaining(['same_hash']) });
  });

  it('is certain on the same reference in the same account, ignoring case', () => {
    const [m] = findDuplicates(row({ id: 'n', reference: 'ft26321zq8k' }), [
      row({ id: 'e', reference: 'FT26321ZQ8K' }),
    ]);
    expect(m?.strength).toBe('certain');
    expect(m?.reasons).toEqual(expect.arrayContaining(['same_reference', 'same_amount', 'same_day', 'same_account']));
  });

  it('ignores a matching reference in another account', () => {
    expect(
      findDuplicates(row({ id: 'n', reference: 'R1', amount: 1 }), [
        row({ id: 'e', account_id: 'momo', reference: 'R1' }),
      ]),
    ).toEqual([]);
  });

  it('is likely on the same Kigali calendar day, possible within a day', () => {
    // 23:30 Kigali on the 16th is 21:30Z; 00:30 Kigali on the 17th is 22:30Z: one day apart in Kigali.
    const incoming = row({ id: 'n', occurred_at: '2026-11-16T21:30:00.000Z' });
    const out = findDuplicates(incoming, [
      row({ id: 'next-day', occurred_at: '2026-11-16T22:30:00.000Z' }),
      row({ id: 'same-day', occurred_at: '2026-11-16T06:00:00.000Z' }),
      row({ id: 'too-far', occurred_at: '2026-11-18T22:30:00.000Z' }),
    ]);
    expect(out.map((m) => [m.existing.id, m.strength])).toEqual([
      ['same-day', 'likely'],
      ['next-day', 'possible'],
    ]);
  });

  it('needs the same kind, amount and account', () => {
    const incoming = row({ id: 'n' });
    expect(
      findDuplicates(incoming, [
        row({ id: 'a', kind: 'in' }),
        row({ id: 'b', amount: 42_501 }),
        row({ id: 'c', account_id: 'momo' }),
      ]),
    ).toEqual([]);
  });

  it('skips deleted and merged rows and the row itself', () => {
    const incoming = row({ id: 'n' });
    expect(
      findDuplicates(incoming, [
        row({ id: 'n' }),
        row({ id: 'd', deleted_at: NOW.toISOString() }),
        row({ id: 'm', merged_into_id: 'x' }),
      ]),
    ).toEqual([]);
  });

  it('notes a similar counterparty', () => {
    const [m] = findDuplicates(row({ id: 'n', counterparty_text: 'SIMBA SUPERMARKET KG' }), [
      row({ id: 'e', counterparty_text: 'POS SIMBA SUPERMKT' }),
    ]);
    expect(m?.reasons).toContain('same_counterparty');
  });

  it('shows Compare for a pasted SMS that matches a recorded row (M3 done-check)', () => {
    const parsed = parseMessage(airtelMoneyFixtures[0]!.text, { now: NOW })!;
    const recorded = [
      {
        id: 'sms-1',
        account_id: 'airtel',
        kind: 'in' as const,
        amount: 30_000,
        occurred_at: '2026-11-15T16:05:00.000Z',
        counterparty_text: 'Aline Umutoni',
      },
      {
        id: 'other',
        account_id: 'airtel',
        kind: 'in' as const,
        amount: 5_000,
        occurred_at: '2026-11-14T08:21:00.000Z',
      },
    ];
    const match = bestDuplicate({ ...parsed, account_id: 'airtel' }, recorded);
    expect(match).toMatchObject({ existing: { id: 'sms-1' }, strength: 'likely' });
    expect(match!.reasons).toContain('same_counterparty');
  });
});

describe('differingFields (screen 13)', () => {
  it('highlights the name, reference and category, not the same-minute date', () => {
    const email = {
      amount: 42_500,
      occurred_at: '2026-11-17T06:15:00.000Z',
      account_id: 'bk',
      counterparty_text: 'SIMBA SUPERMARKET KG',
      reference: null,
      category_id: 'food',
    };
    const imported = {
      amount: 42_500,
      occurred_at: '2026-11-17T06:15:42.000Z',
      account_id: 'bk',
      counterparty_text: 'POS SIMBA SUPERMKT',
      reference: 'FT26321ZQ8K',
      category_id: null,
    };
    expect(differingFields(email, imported)).toEqual(['counterparty_text', 'reference', 'category_id']);
  });
});

describe('mergeDuplicate', () => {
  it('keeps the bank reference and the user category (M3 done-check)', () => {
    const imported = row({
      id: 'imported',
      created_at: '2026-11-17T09:00:00.000Z',
      counterparty_text: 'POS SIMBA SUPERMKT',
      reference: 'FT26321ZQ8K',
      category_id: null,
    });
    const email = row({
      id: 'email',
      created_at: '2026-11-17T10:00:00.000Z',
      counterparty_text: 'SIMBA SUPERMARKET KG',
      reference: null,
      category_id: 'food',
    });
    const { kept, removed } = mergeDuplicate(email, imported, NOW.toISOString());
    expect(kept).toMatchObject({
      id: 'imported',
      reference: 'FT26321ZQ8K',
      category_id: 'food',
      counterparty_text: 'POS SIMBA SUPERMKT',
    });
    expect(removed).toMatchObject({ id: 'email', merged_into_id: 'imported', deleted_at: NOW.toISOString() });
  });

  it.each([0, null, undefined])('carries the fee over when the kept record has %s', (fee) => {
    const typed = row({ id: 'typed', created_at: '2026-11-01T00:00:00.000Z', fee });
    const sms = row({ id: 'sms', created_at: '2026-11-02T00:00:00.000Z', fee: 250 });
    expect(mergeDuplicate(typed, sms).kept).toMatchObject({ id: 'typed', amount: 42_500, fee: 250 });
  });

  it("keeps the kept record's own fee", () => {
    const a = row({ id: 'a', created_at: '2026-11-01T00:00:00.000Z', fee: 100 });
    for (const fee of [0, 250]) {
      const b = row({ id: 'b', created_at: '2026-11-02T00:00:00.000Z', fee });
      expect(mergeDuplicate(a, b).kept.fee).toBe(100);
    }
  });

  it("never overwrites the kept record's own fields", () => {
    const a = row({ id: 'a', created_at: '2026-11-01T00:00:00.000Z', category_id: 'rent', reference: 'A' });
    const b = row({ id: 'b', created_at: '2026-11-02T00:00:00.000Z', category_id: 'food', reference: 'B' });
    expect(mergeDuplicate(b, a).kept).toMatchObject({ id: 'a', category_id: 'rent', reference: 'A' });
  });
});

describe('similarCounterparty', () => {
  it('needs a shared word of three or more characters', () => {
    expect(similarCounterparty('Aline Umutoni', 'ALINE UMUTONI')).toBe(true);
    expect(similarCounterparty('KG', 'KG')).toBe(false);
    expect(similarCounterparty(null, 'X')).toBe(false);
  });
});
