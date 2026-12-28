import { describe, expect, it } from 'vitest';
import type { Word } from '../statements/types';
import { bubbles, readScreenshots } from './index';

/** Bubbles as the phone reads them: lines 0.024 apart, with more space between bubbles. */
const thread = (...messages: string[][]): Word[] => {
  let y = 0.1;
  return messages.flatMap((lines) => {
    y += 0.03;
    return lines.map((text) => ({ text, x: 0.08, y: (y += 0.024), w: 0.7, h: 0.018, page: 0 }));
  });
};

const RECEIVED = [
  'You have received 30000 RWF from ALINE',
  'UMUTONI (*********021) on your mobile',
  'money account at 2026-11-',
  '15 18:05:12. Your new balance:145000 RWF.',
  'Financial Transaction Id: 7712093451.',
];
const SENT = [
  '*165*S*5000 RWF transferred to JEAN',
  'HABIMANA (250788123456) at 2026-11-16',
  '09:12:44 . Fee: 100 RWF. Balance: 139900',
  'RWF.',
];

describe('screenshots', () => {
  it('puts wrapped lines back together, one message per bubble', () => {
    expect(bubbles(thread(['Today 14:02'], RECEIVED, SENT))).toHaveLength(3);
    expect(bubbles(thread(RECEIVED))[0]).toContain('2026-11-15 18:05:12');
  });

  it('finds every payment and leaves out chats and offers', () => {
    const found = readScreenshots([
      thread(RECEIVED, ['Win 5,000 RWF today! Dial *456#'], SENT, ['I owe you 2000 RWF for lunch']),
    ]);
    expect(found.map((f) => [f.parsed.kind, f.parsed.amount, f.parsed.date_guessed])).toEqual([
      ['in', 30_000, false],
      ['out', 5_000, false],
    ]);
  });

  it('knows a layout whose code is at the end of a line or misread', () => {
    const rest = [
      'Your payment of 4500 RWF to SIMBA',
      'SUPERMARKET 123456 was completed at',
      '2026-11-16 12:20:01. Balance: 135400',
      'RWF. Fee 0 RWF.',
    ];
    for (const start of ['TxId:7712099999*S*', 'TxId:7712099999*5*', 'TxId:7712099999*$*'])
      expect(readScreenshots([thread([start, ...rest])])[0]?.parsed).toMatchObject({
        parser: 'mtn_momo.merchant@3',
        counterparty_text: 'SIMBA SUPERMARKET',
        reference: '7712099999',
      });
  });

  it('counts a payment in two overlapping screenshots once', () => {
    expect(readScreenshots([thread(RECEIVED, SENT), thread(SENT, RECEIVED)])).toHaveLength(2);
  });

  it('finds nothing in an empty picture', () => {
    expect(readScreenshots([[]])).toEqual([]);
  });
});
