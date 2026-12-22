/**
 * Fixture messages for every parser template (TRD §5.1). CI keeps 100% of them passing.
 * Add a fixture before changing a template, and one for every new real-world format.
 * UNVERIFIED: the wording is a best guess at each provider's layout, not copied from real SMS. Replace these with real
 * messages before relying on a template. Names, numbers and references are made up; real messages must be redacted (with consent) before they go here.
 * Times in `expect` are UTC: the messages are Kigali time (UTC+2).
 */
import type { ParsedTxn } from '../types';

export interface Fixture {
  name: string;
  sender?: string;
  text: string;
  /** Null when the message must not parse. */
  expect: (Partial<ParsedTxn> & { parser: string }) | null;
}

export const NOW = new Date('2026-11-19T10:00:00.000Z');

export const mtnMomoFixtures: Fixture[] = [
  {
    name: 'received from a masked number',
    sender: 'M-Money',
    text: 'You have received 30000 RWF from ALINE UMUTONI (*********021) on your mobile money account at 2026-11-15 18:05:12. Message from sender: . Your new balance:145000 RWF. Financial Transaction Id: 7712093451.',
    expect: {
      parser: 'mtn_momo.received@1',
      kind: 'in',
      amount: 30_000,
      currency: 'RWF',
      counterparty_text: 'ALINE UMUTONI',
      occurred_at: '2026-11-15T16:05:12.000Z',
      balance_after: 145_000,
      reference: '7712093451',
      counterparty_phone: undefined,
    },
  },
  {
    name: 'received from a full number',
    sender: 'M-Money',
    text: 'You have received 5,000 RWF from JEAN PAUL HABIMANA (250788123456) on your mobile money account at 2026-11-14 07:30:00. Message from sender: lunch. Your new balance:412,400 RWF. Financial Transaction Id: 7712000111.',
    expect: {
      parser: 'mtn_momo.received@1',
      kind: 'in',
      amount: 5_000,
      counterparty_text: 'JEAN PAUL HABIMANA',
      counterparty_phone: '+250788123456',
      balance_after: 412_400,
      reference: '7712000111',
    },
  },
  {
    name: 'received from a bank',
    sender: 'MoMo',
    text: 'You have received 200000 RWF from BANK OF KIGALI (250780000000) on your mobile money account at 2026-11-12 12:00:41. Message from sender: . Your new balance:407400 RWF. Financial Transaction Id: 7711987654.',
    expect: {
      parser: 'mtn_momo.received@1',
      kind: 'in',
      amount: 200_000,
      counterparty_text: 'BANK OF KIGALI',
      occurred_at: '2026-11-12T10:00:41.000Z',
    },
  },
  {
    name: 'received with no reference, pasted without a sender',
    text: 'You have received 1500 RWF from MUKAMANA GRACE (*********332) on your mobile money account at 2026-11-10 21:14:09. Your new balance:9500 RWF.',
    expect: {
      parser: 'mtn_momo.received@1',
      kind: 'in',
      amount: 1_500,
      balance_after: 9_500,
      reference: undefined,
      provider: 'mtn_momo',
    },
  },
  {
    name: 'MoMo Pay merchant payment',
    sender: 'M-Money',
    text: 'TxId:73190538412*S*Your payment of 18,500 RWF to KIGALI GROCERS 102030 has been completed at 2026-11-19 11:42:10. Balance: 393,900 RWF. Fee was 0 RWF. Kanda *182*16# wishyure ukoresheje MoMo Pay.',
    expect: {
      parser: 'mtn_momo.merchant@1',
      kind: 'out',
      amount: 18_500,
      fee: 0,
      counterparty_text: 'KIGALI GROCERS',
      merchant_code: '102030',
      reference: '73190538412',
      balance_after: 393_900,
      occurred_at: '2026-11-19T09:42:10.000Z',
      hint: 'merchant',
    },
  },
  {
    name: 'merchant payment with "Your new balance"',
    sender: 'M-Money',
    text: 'TxId:73190538500*S*Your payment of 15,000 RWF to CANAL PLUS RWANDA 090909 has been completed at 2026-11-17 07:02:55. Your new balance: 378,900 RWF. Fee was 0 RWF.',
    expect: {
      parser: 'mtn_momo.merchant@1',
      amount: 15_000,
      counterparty_text: 'CANAL PLUS RWANDA',
      merchant_code: '090909',
      balance_after: 378_900,
    },
  },
  {
    name: 'merchant payment, newer layout with the id at the end',
    sender: 'M-Money',
    text: 'Your payment of 2,500 RWF to CAFE NEO 445566 has been completed at 2026-11-08 09:12:00. Your new balance: 54,800 RWF. Fee was 0 RWF. Financial Transaction Id: 73190531111.',
    expect: {
      parser: 'mtn_momo.merchant@2',
      kind: 'out',
      amount: 2_500,
      counterparty_text: 'CAFE NEO',
      merchant_code: '445566',
      reference: '73190531111',
      balance_after: 54_800,
    },
  },
  {
    name: 'merchant payment copied with line breaks',
    text: 'TxId:73190538413*S*Your payment of\n 4,200 RWF to SIMBA SUPERMARKET 200300\nhas been completed at 2026-11-18 19:05:00. Balance: 389,700 RWF. Fee was 0 RWF.',
    expect: {
      parser: 'mtn_momo.merchant@1',
      amount: 4_200,
      counterparty_text: 'SIMBA SUPERMARKET',
      occurred_at: '2026-11-18T17:05:00.000Z',
    },
  },
  {
    name: 'sent to a person, with the sender wallet number',
    sender: 'M-Money',
    text: '*165*S*10,000 RWF transferred to JEAN BOSCO (250788123456) from 36541122 at 2026-11-14 09:30:00 . Fee was: 100 RWF. New balance: 402,300 RWF. Kanda *182*16# ukoreshe MoMo Pay.',
    expect: {
      parser: 'mtn_momo.sent@1',
      kind: 'out',
      amount: 10_000,
      fee: 100,
      counterparty_text: 'JEAN BOSCO',
      counterparty_phone: '+250788123456',
      balance_after: 402_300,
      reference: undefined,
    },
  },
  {
    name: 'sent to a person, with a transaction id',
    sender: 'M-Money',
    text: '*165*S*25,000 RWF transferred to UWASE DIANE (250789654321) at 2026-11-11 18:45:12 . Fee was: 250 RWF. New balance: 120,750 RWF. Financial Transaction Id: 7711555444.',
    expect: {
      parser: 'mtn_momo.sent@1',
      amount: 25_000,
      fee: 250,
      reference: '7711555444',
      counterparty_phone: '+250789654321',
    },
  },
  {
    name: 'cash-out at an agent',
    sender: 'M-Money',
    text: 'You have via agent: Agent Kimironko (250788000111), withdrawn 20,000 RWF from your mobile money account: 078xxx214 at 2026-11-13 16:40:02 and you can now collect your money in cash. Your new balance: 382,300 RWF. Fee paid: 500 RWF. Financial Transaction Id: 7711000222.',
    expect: {
      parser: 'mtn_momo.cash_out@1',
      kind: 'out',
      amount: 20_000,
      fee: 500,
      counterparty_text: 'Agent Kimironko',
      counterparty_phone: '+250788000111',
      reference: '7711000222',
      hint: 'cash_out',
    },
  },
  {
    name: 'airtime for a number',
    sender: 'M-Money',
    text: '*162*TxId:7712345678*S*You have bought 1,000 RWF of airtime for 250788123214 at 2026-11-12 08:15:30. Your new balance: 401,300 RWF.',
    expect: {
      parser: 'mtn_momo.airtime@1',
      kind: 'out',
      amount: 1_000,
      counterparty_text: 'MTN airtime',
      counterparty_phone: '+250788123214',
      reference: '7712345678',
      hint: 'airtime',
    },
  },
  {
    name: 'airtime for yourself',
    sender: '182',
    text: '*162*TxId:7712349999*S*You have bought 5,000 RWF of airtime at 2026-11-16 10:00:00. Your new balance: 396,300 RWF.',
    expect: { parser: 'mtn_momo.airtime@1', amount: 5_000, counterparty_text: 'MTN airtime', balance_after: 396_300 },
  },
];

export const airtelMoneyFixtures: Fixture[] = [
  {
    name: 'received (design screen 14)',
    text: 'You have received RWF 30,000 from ALINE UMUTONI (0788****21) on 15/11/2026 18:05. New balance: RWF 145,000. Ref: 7712093451',
    expect: {
      parser: 'airtel_money.received@1',
      provider: 'airtel_money',
      kind: 'in',
      amount: 30_000,
      counterparty_text: 'ALINE UMUTONI',
      counterparty_phone: undefined,
      occurred_at: '2026-11-15T16:05:00.000Z',
      balance_after: 145_000,
      reference: '7712093451',
      date_guessed: false,
    },
  },
  {
    name: 'received from a masked number (missed SMS on screen 76)',
    sender: 'AirtelMoney',
    text: 'You have received RWF 5,000 from KAYITESI ANGE (0722***410) on 14/11/2026 10:21. New balance: RWF 150,000. Ref: AM261114001',
    expect: { parser: 'airtel_money.received@1', amount: 5_000, balance_after: 150_000, reference: 'AM261114001' },
  },
  {
    name: 'received in FRW with seconds',
    sender: 'Airtel',
    text: 'You have received FRW 7,500 from NIYONZIMA PAUL (0722****555) on 05/11/2026 11:11:11. New balance: FRW 114,520. Ref: AM261105009',
    expect: {
      parser: 'airtel_money.received@1',
      amount: 7_500,
      currency: 'RWF',
      occurred_at: '2026-11-05T09:11:11.000Z',
      balance_after: 114_520,
    },
  },
  {
    name: 'sent to a masked number',
    sender: 'AirtelMoney',
    text: 'You have sent RWF 10,000 to JEAN BOSCO (0788****456) on 13/11/2026 09:30. Fee: RWF 100. New balance: RWF 115,000. Ref: AM261113002',
    expect: {
      parser: 'airtel_money.sent@1',
      kind: 'out',
      amount: 10_000,
      fee: 100,
      counterparty_text: 'JEAN BOSCO',
      balance_after: 115_000,
    },
  },
  {
    name: 'sent to a full number',
    sender: 'AirtelMoney',
    text: 'You have sent RWF 2,000 to ISHIMWE ERIC (0733456789) on 12/11/2026 20:05. Fee: RWF 20. New balance: RWF 125,100. Ref: AM261112003',
    expect: { parser: 'airtel_money.sent@1', amount: 2_000, fee: 20, counterparty_phone: '+250733456789' },
  },
  {
    name: 'paid a merchant, with a fee line',
    sender: 'AirtelMoney',
    text: 'You have paid RWF 3,500 to CAFE NEO (Merchant 445566) on 11/11/2026 13:02. Fee: RWF 0. New balance: RWF 127,120. Ref: AM261111004',
    expect: {
      parser: 'airtel_money.merchant@1',
      kind: 'out',
      amount: 3_500,
      fee: 0,
      counterparty_text: 'CAFE NEO',
      merchant_code: '445566',
    },
  },
  {
    name: 'paid a merchant, no fee line',
    sender: 'AirtelMoney',
    text: 'You have paid RWF 12,000 to KIGALI HEIGHTS PHARMACY (Merchant 778899) on 10/11/2026 17:45. New balance: RWF 130,620. Ref: AM261110005',
    expect: {
      parser: 'airtel_money.merchant@1',
      amount: 12_000,
      counterparty_text: 'KIGALI HEIGHTS PHARMACY',
      merchant_code: '778899',
      balance_after: 130_620,
    },
  },
  {
    name: 'cash-out at an agent',
    sender: 'AirtelMoney',
    text: 'You have withdrawn RWF 20,000 from agent KIMIRONKO SHOP (0733****111) on 09/11/2026 08:10. Fee: RWF 400. New balance: RWF 142,620. Ref: AM261109006',
    expect: {
      parser: 'airtel_money.cash_out@1',
      kind: 'out',
      amount: 20_000,
      fee: 400,
      counterparty_text: 'KIMIRONKO SHOP',
      hint: 'cash_out',
    },
  },
  {
    name: 'cash-in at an agent',
    sender: 'AirtelMoney',
    text: 'You have deposited RWF 50,000 via agent REMERA AGENT (0733222111) on 08/11/2026 15:00. New balance: RWF 163,020. Ref: AM261108007',
    expect: {
      parser: 'airtel_money.cash_in@1',
      kind: 'in',
      amount: 50_000,
      counterparty_phone: '+250733222111',
      hint: 'cash_in',
    },
  },
  {
    name: 'airtime for a number',
    sender: 'AirtelMoney',
    text: 'You have bought airtime of RWF 1,000 for 0733****908 on 07/11/2026 07:15. New balance: RWF 113,020. Ref: AM261107008',
    expect: {
      parser: 'airtel_money.airtime@1',
      kind: 'out',
      amount: 1_000,
      counterparty_text: 'Airtel airtime',
      reference: 'AM261107008',
    },
  },
  {
    name: 'airtime, no reference',
    sender: 'AirtelMoney',
    text: 'You have bought airtime of RWF 500 on 06/11/2026 22:40. New balance: RWF 114,020.',
    expect: {
      parser: 'airtel_money.airtime@1',
      amount: 500,
      reference: undefined,
      occurred_at: '2026-11-06T20:40:00.000Z',
    },
  },
];

export const bkFixtures: Fixture[] = [
  {
    name: 'card payment at a shop (design screen 13)',
    sender: 'BK',
    text: 'BK: Your account ****5521 has been debited RWF 42,500 on 17-Nov-2026 08:15 at POS SIMBA SUPERMKT. Ref: FT26321ZQ8K. Avail. Bal: RWF 1,197,500.',
    expect: {
      parser: 'bk.debit@1',
      provider: 'bk',
      kind: 'out',
      amount: 42_500,
      number_last: '5521',
      counterparty_text: 'POS SIMBA SUPERMKT',
      reference: 'FT26321ZQ8K',
      occurred_at: '2026-11-17T06:15:00.000Z',
      balance_after: 1_197_500,
    },
  },
  {
    name: 'loan installment debit',
    sender: 'BK',
    text: 'BK: Your account ****5521 has been debited RWF 152,500 on 18-Nov-2026 06:00 at LOAN REPAYMENT 0042. Ref: FT26322LN19. Avail. Bal: RWF 1,087,500.',
    expect: {
      parser: 'bk.debit@1',
      amount: 152_500,
      counterparty_text: 'LOAN REPAYMENT 0042',
      reference: 'FT26322LN19',
    },
  },
  {
    name: 'salary credit',
    sender: 'BK',
    text: 'BK: Your account ****5521 has been credited RWF 850,000 on 25-Oct-2026 09:00 from SALARY ACME LTD. Ref: FT26298AB12. Avail. Bal: RWF 2,090,000.',
    expect: {
      parser: 'bk.credit@1',
      kind: 'in',
      amount: 850_000,
      counterparty_text: 'SALARY ACME LTD',
      occurred_at: '2026-10-25T07:00:00.000Z',
      balance_after: 2_090_000,
    },
  },
  {
    name: 'credit with a short date',
    sender: 'BKBank',
    text: 'BK: Your account ****5521 has been credited RWF 60,000 on 3 Nov 26 16:45 from MOBILE MONEY DEPOSIT. Ref: FT26307DP55. Avail. Bal: RWF 1,320,000.',
    expect: {
      parser: 'bk.credit@1',
      amount: 60_000,
      occurred_at: '2026-11-03T14:45:00.000Z',
      counterparty_text: 'MOBILE MONEY DEPOSIT',
    },
  },
  {
    name: 'Visa debit card purchase',
    sender: 'BK',
    text: 'BK Visa ****4409: Purchase of RWF 15,000 at CANAL+ RWANDA on 17-Nov-2026 07:02. Avail. Bal: RWF 1,225,000. Ref: FT26321AA01',
    expect: {
      parser: 'bk.card@1',
      kind: 'out',
      amount: 15_000,
      number_last: '4409',
      counterparty_text: 'CANAL+ RWANDA',
      reference: 'FT26321AA01',
      hint: 'card',
    },
  },
  {
    name: 'Visa purchase with no reference',
    sender: 'BK',
    text: 'BK Visa ****4409: Purchase of RWF 8,900 at JAVA HOUSE KIGALI on 15-Nov-2026 12:30. Avail. Bal: RWF 1,240,000.',
    expect: { parser: 'bk.card@1', amount: 8_900, reference: undefined, balance_after: 1_240_000 },
  },
  {
    name: 'Visa purchase in dollars, balance in francs',
    sender: 'BK',
    text: 'BK Visa ****4409: Purchase of USD 12.99 at NETFLIX.COM on 01-Nov-2026 03:00. Avail. Bal: RWF 1,300,000. Ref: FT26305NF01',
    expect: {
      parser: 'bk.card@1',
      amount: 1_299,
      currency: 'USD',
      counterparty_text: 'NETFLIX.COM',
      balance_after: 1_300_000,
    },
  },
  {
    name: 'ATM withdrawal',
    sender: 'BK',
    text: 'BK: Cash withdrawal of RWF 100,000 on 10-Nov-2026 17:20 at ATM KCT. Acc ****5521. Fee: RWF 500. Avail. Bal: RWF 1,140,000. Ref: FT26314ATM9',
    expect: {
      parser: 'bk.atm@1',
      kind: 'out',
      amount: 100_000,
      fee: 500,
      number_last: '5521',
      counterparty_text: 'ATM KCT',
      hint: 'cash_out',
    },
  },
  {
    name: 'transfer to an MTN MoMo wallet',
    sender: 'BK',
    text: 'BK: RWF 200,000 transferred from ****5521 to MTN MoMo 0788****214 on 12-Nov-2026 12:00. Ref: FT26316MM02. Fee: RWF 250. Avail. Bal: RWF 1,240,500.',
    expect: {
      parser: 'bk.to_wallet@1',
      kind: 'out',
      amount: 200_000,
      fee: 250,
      counterparty_text: 'MTN MoMo',
      transfer_hint: true,
    },
  },
  {
    name: 'transfer to another bank with a fee',
    sender: 'BK',
    text: 'BK: RWF 75,000 transferred from ****5521 to MUGISHA ALAIN I&M BANK on 09-Nov-2026 10:05. Ref: FT26313TR44. Fee: RWF 500. Avail. Bal: RWF 1,165,000.',
    expect: {
      parser: 'bk.transfer@1',
      amount: 75_000,
      fee: 500,
      counterparty_text: 'MUGISHA ALAIN I&M BANK',
      transfer_hint: undefined,
    },
  },
  {
    name: 'transfer with no fee',
    sender: 'BK',
    text: 'BK: RWF 30,000 transferred from ****5521 to UWIMANA CLAIRE on 05-Nov-2026 14:00. Ref: FT26309TR10. Avail. Bal: RWF 1,290,000.',
    expect: { parser: 'bk.transfer@1', amount: 30_000, fee: 0, counterparty_text: 'UWIMANA CLAIRE' },
  },
];

export const equityFixtures: Fixture[] = [
  {
    name: 'interest credit with no time',
    sender: 'Equity',
    text: 'Equity Bank: Dear Customer, your A/C ****0377 has been credited with RWF 1,250.00 on 16/11/2026. Narration: INTEREST CREDIT. Ref: EQ2611160001. Balance: RWF 1,620,000.00',
    expect: {
      parser: 'equity.credit@1',
      provider: 'equity',
      kind: 'in',
      amount: 1_250,
      number_last: '0377',
      counterparty_text: 'INTEREST CREDIT',
      occurred_at: '2026-11-16T10:00:00.000Z',
      balance_after: 1_620_000,
      date_guessed: false,
    },
  },
  {
    name: 'transfer in from BK',
    sender: 'Equity',
    text: 'Equity Bank: Dear Customer, your A/C ****0377 has been credited with RWF 300,000.00 on 02/11/2026 09:15. Narration: TRANSFER FROM BK 5521. Ref: EQ2611020044. Balance: RWF 1,618,750.00',
    expect: {
      parser: 'equity.credit@1',
      amount: 300_000,
      counterparty_text: 'TRANSFER FROM BK 5521',
      occurred_at: '2026-11-02T07:15:00.000Z',
    },
  },
  {
    name: 'refund credit copied with line breaks',
    sender: 'EquityBank',
    text: 'Equity Bank:\nDear Customer, your A/C ****0377 has been credited with RWF 5,000.00 on 01/11/2026 12:00.\nNarration: REFUND KIGALI GROCERS.\nRef: EQ2611010003.\nBalance: RWF 1,191,600.00',
    expect: {
      parser: 'equity.credit@1',
      amount: 5_000,
      counterparty_text: 'REFUND KIGALI GROCERS',
      reference: 'EQ2611010003',
    },
  },
  {
    name: 'standing order debit',
    sender: 'Equity',
    text: 'Equity Bank: Dear Customer, your A/C ****0377 has been debited with RWF 50,000.00 on 10/11/2026 14:22. Narration: STANDING ORDER RENT. Ref: EQ2611100012. Balance: RWF 1,568,750.00',
    expect: {
      parser: 'equity.debit@1',
      kind: 'out',
      amount: 50_000,
      counterparty_text: 'STANDING ORDER RENT',
      balance_after: 1_568_750,
    },
  },
  {
    name: 'debit with dots in the narration',
    sender: 'Equity',
    text: 'Equity Bank: Dear Customer, your A/C ****0377 has been debited with RWF 120,000.00 on 03/11/2026 08:00. Narration: SCHOOL FEES G.S. KIMIRONKO. Ref: EQ2611030007. Balance: RWF 1,498,750.00',
    expect: {
      parser: 'equity.debit@1',
      amount: 120_000,
      counterparty_text: 'SCHOOL FEES G.S. KIMIRONKO',
      reference: 'EQ2611030007',
    },
  },
  {
    name: 'card purchase',
    sender: 'Equity',
    text: 'Equity: Card ****1122 purchase of RWF 12,300.00 at KIGALI HEIGHTS on 08/11/2026 19:40. Ref: EQC2611080301. Avl Bal: RWF 1,556,450.00',
    expect: {
      parser: 'equity.card@1',
      kind: 'out',
      amount: 12_300,
      number_last: '1122',
      counterparty_text: 'KIGALI HEIGHTS',
      hint: 'card',
    },
  },
  {
    name: 'card purchase in dollars',
    sender: 'Equity',
    text: 'Equity: Card ****1122 purchase of USD 25.00 at AMAZON WEB SERVICES on 04/11/2026 02:10. Ref: EQC2611040022. Avl Bal: RWF 1,486,450.00',
    expect: {
      parser: 'equity.card@1',
      amount: 2_500,
      currency: 'USD',
      balance_after: 1_486_450,
      occurred_at: '2026-11-04T00:10:00.000Z',
    },
  },
  {
    name: 'ATM withdrawal with a charge',
    sender: 'Equity',
    text: 'Equity Bank: Cash withdrawal of RWF 50,000.00 from A/C ****0377 at ATM REMERA on 09/11/2026 10:10. Charge: RWF 300.00. Ref: EQ2611090088. Balance: RWF 1,518,450.00',
    expect: {
      parser: 'equity.atm@1',
      kind: 'out',
      amount: 50_000,
      fee: 300,
      counterparty_text: 'ATM REMERA',
      hint: 'cash_out',
    },
  },
  {
    name: 'sent to an MTN MoMo wallet',
    sender: 'Equity',
    text: 'Equity Bank: RWF 40,000.00 sent from A/C ****0377 to MTN MoMo 0788****214 on 06/11/2026 18:30. Charge: RWF 200.00. Ref: EQ2611060099. Balance: RWF 1,478,250.00',
    expect: {
      parser: 'equity.to_wallet@1',
      kind: 'out',
      amount: 40_000,
      fee: 200,
      counterparty_text: 'MTN MoMo',
      transfer_hint: true,
    },
  },
  {
    name: 'sent to an Airtel number',
    sender: 'Equity',
    text: 'Equity Bank: RWF 15,000.00 sent from A/C ****0377 to Airtel Money 0733456908 on 07/11/2026 08:05. Charge: RWF 100.00. Ref: EQ2611070101. Balance: RWF 1,463,150.00',
    expect: {
      parser: 'equity.to_wallet@1',
      amount: 15_000,
      counterparty_text: 'Airtel Money',
      counterparty_phone: '+250733456908',
    },
  },
];

export const genericFixtures: Fixture[] = [
  {
    name: 'unknown bank debit',
    sender: 'IMBank',
    text: 'Your I&M Bank account ***7788 was debited with RWF 25,000 on 14/11/2026 at UMUBANO HOTEL. Ref IM88123. Balance RWF 300,000',
    expect: {
      parser: 'generic@1',
      provider: 'other',
      kind: 'out',
      amount: 25_000,
      counterparty_text: 'UMUBANO HOTEL',
      reference: 'IM88123',
      balance_after: 300_000,
      occurred_at: '2026-11-14T10:00:00.000Z',
      confidence: 0.6,
    },
  },
  {
    name: 'incoming payment in dollars',
    text: 'Payment received: USD 120.00 from UPWORK ESCROW on 2026-11-03 14:00. Ref: UPW99881',
    expect: {
      parser: 'generic@1',
      kind: 'in',
      amount: 12_000,
      currency: 'USD',
      counterparty_text: 'UPWORK ESCROW',
      occurred_at: '2026-11-03T12:00:00.000Z',
    },
  },
  {
    name: 'no date uses the time it was read',
    text: 'You paid RWF 4,000 to MOTO TAXI',
    expect: {
      parser: 'generic@1',
      kind: 'out',
      amount: 4_000,
      counterparty_text: 'MOTO TAXI',
      occurred_at: NOW.toISOString(),
      date_guessed: true,
    },
  },
  {
    name: 'direction unclear',
    text: 'Transaction of RWF 9,000 on 01-Nov-2026 10:00. Ref: X12345',
    expect: { parser: 'generic@1', kind: 'out', amount: 9_000, reference: 'X12345', confidence: 0.4 },
  },
  {
    name: 'one-time code is not a transaction',
    text: 'Your verification code is 123456. Do not share it.',
    expect: null,
  },
];

export const providerFixtures = {
  mtn_momo: mtnMomoFixtures,
  airtel_money: airtelMoneyFixtures,
  bk: bkFixtures,
  equity: equityFixtures,
};
