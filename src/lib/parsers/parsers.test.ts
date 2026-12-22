import { describe, expect, it } from 'vitest';
import { genericFixtures, NOW, providerFixtures, type Fixture } from './__fixtures__';
import {
  matchAccount,
  normalizePhone,
  parseMessage,
  parseProviderDate,
  PROVIDER_PARSERS,
  sourceHash,
  toParsedMessage,
} from './index';

/** Array item that must exist (the fixture lists are fixed). */
function at<T>(list: readonly T[], i: number): T {
  const v = list[i];
  if (v === undefined) throw new Error(`No item ${i}`);
  return v;
}

const run = (f: Fixture) => parseMessage(f.text, { sender: f.sender, now: NOW });

/** Like toMatchObject, but `undefined` in the expectation means the field must be absent. */
function expectFields(parsed: object | null, exp: Record<string, unknown>) {
  const defined = Object.fromEntries(Object.entries(exp).filter(([, v]) => v !== undefined));
  expect(parsed).toMatchObject(defined);
  for (const [k, v] of Object.entries(exp)) {
    if (v === undefined) expect((parsed as Record<string, unknown>)[k], k).toBeUndefined();
  }
}

describe.each(Object.entries(providerFixtures))('%s fixtures', (provider, fixtures) => {
  it.each(fixtures.map((f) => [f.name, f] as const))('%s', (_, f) => {
    const parsed = run(f);
    expect(parsed).not.toBeNull();
    expectFields(parsed, { provider, ...f.expect });
  });
});

describe('generic fixtures', () => {
  it.each(genericFixtures.map((f) => [f.name, f] as const))('%s', (_, f) => {
    const parsed = run(f);
    if (f.expect === null) expect(parsed).toBeNull();
    else expectFields(parsed, f.expect);
  });
});

describe('fixture coverage', () => {
  const all = Object.values(providerFixtures).flat();

  it('has at least 40 provider fixtures (M3 done-check)', () => {
    expect(all.length).toBeGreaterThanOrEqual(40);
  });

  it('has a fixture for every template', () => {
    const covered = new Set(all.map((f) => f.expect?.parser));
    for (const p of PROVIDER_PARSERS as readonly ((typeof PROVIDER_PARSERS)[number] & {
      templates: { name: string; version: number }[];
    })[]) {
      for (const t of p.templates)
        expect(covered, `${p.provider}.${t.name}@${t.version}`).toContain(`${p.provider}.${t.name}@${t.version}`);
    }
  });

  it('parses the same with or without the sender ID', () => {
    for (const f of all) expect(parseMessage(f.text, { now: NOW })?.parser, f.name).toBe(f.expect?.parser);
  });
});

describe('parseMessage', () => {
  it('returns null for empty text', () => {
    expect(parseMessage('   ')).toBeNull();
  });

  it('never puts the raw text in the result', () => {
    const f = at(providerFixtures.mtn_momo, 0);
    const parsed = run(f)!;
    expect(JSON.stringify(parsed)).not.toContain('Message from sender');
    const body = toParsedMessage(parsed, { id: 'id-1', source: 'paste', account_id: null });
    expect(JSON.stringify(body)).not.toContain('mobile money account');
    expect(body).toMatchObject({
      source: 'paste',
      source_hash: parsed.source_hash,
      parser: 'mtn_momo.received@1',
      amount: 30_000,
    });
    expect(body.source_hash).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('sourceHash', () => {
  it('ignores differences in spacing and line breaks', () => {
    expect(sourceHash('Paid  RWF 1,000\nto X ')).toBe(sourceHash('Paid RWF 1,000 to X'));
  });

  it('differs for different messages', () => {
    expect(sourceHash('Paid RWF 1,000 to X')).not.toBe(sourceHash('Paid RWF 1,001 to X'));
  });
});

describe('parseProviderDate', () => {
  it('reads Kigali time into UTC', () => {
    expect(parseProviderDate('2026-11-15 18:05:12')).toBe('2026-11-15T16:05:12.000Z');
    expect(parseProviderDate('15/11/2026 18:05')).toBe('2026-11-15T16:05:00.000Z');
    expect(parseProviderDate('17-Nov-2026 08:15')).toBe('2026-11-17T06:15:00.000Z');
    expect(parseProviderDate('3 Nov 26 at 16:45')).toBe('2026-11-03T14:45:00.000Z');
  });

  it('reads a date with no time as local noon', () => {
    expect(parseProviderDate('16/11/2026')).toBe('2026-11-16T10:00:00.000Z');
  });

  it('crosses midnight into the previous UTC day', () => {
    expect(parseProviderDate('2026-11-01 01:30')).toBe('2026-10-31T23:30:00.000Z');
  });

  it('rejects impossible dates', () => {
    expect(parseProviderDate('31/02/2026 10:00')).toBeNull();
    expect(parseProviderDate('2026-13-01')).toBeNull();
    expect(parseProviderDate('yesterday')).toBeNull();
  });
});

describe('normalizePhone', () => {
  it('formats full Rwandan numbers as E.164', () => {
    expect(normalizePhone('250788123456')).toBe('+250788123456');
    expect(normalizePhone('0788123456')).toBe('+250788123456');
    expect(normalizePhone('788123456')).toBe('+250788123456');
  });

  it('drops masked numbers', () => {
    expect(normalizePhone('0788****21')).toBeUndefined();
    expect(normalizePhone('*********021')).toBeUndefined();
  });
});

describe('matchAccount', () => {
  const accounts = [
    { id: 'momo', provider: 'mtn_momo', number_last: '214' },
    { id: 'airtel', provider: 'airtel_money', number_last: '908' },
    { id: 'bk', provider: 'bk', number_last: '5521' },
    { id: 'bk-visa', provider: 'bk', number_last: '4409' },
    { id: 'equity', provider: 'equity', number_last: '0377' },
  ];
  const parse = (text: string) => parseMessage(text, { now: NOW })!;

  it('matches by provider and last digits', () => {
    expect(matchAccount(parse(at(providerFixtures.bk, 0).text), accounts)?.id).toBe('bk');
    expect(matchAccount(parse(at(providerFixtures.bk, 4).text), accounts)?.id).toBe('bk-visa');
    expect(matchAccount(parse(at(providerFixtures.equity, 0).text), accounts)?.id).toBe('equity');
  });

  it('falls back to the only account of the provider', () => {
    expect(matchAccount(parse(at(providerFixtures.mtn_momo, 0).text), accounts)?.id).toBe('momo');
    expect(matchAccount(parse(at(providerFixtures.airtel_money, 0).text), accounts)?.id).toBe('airtel');
  });

  it('leaves the choice to the user when unsure', () => {
    expect(matchAccount(parse(at(genericFixtures, 0).text), accounts)).toBeNull();
    const twoMomo = [...accounts, { id: 'momo-2', provider: 'mtn_momo', number_last: '555' }];
    expect(matchAccount(parse(at(providerFixtures.mtn_momo, 0).text), twoMomo)).toBeNull();
  });

  it('skips archived accounts', () => {
    expect(
      matchAccount(parse(at(providerFixtures.mtn_momo, 0).text), [{ ...at(accounts, 0), archived: true }]),
    ).toBeNull();
  });
});
