import { makeProvider } from './template';

const BAL = String.raw`Avail\.? Bal:\s*{bal}`;

/** Bank of Kigali account and card alerts. Wording and sender IDs are assumed, not yet checked against real messages: `BK`, `BKBank`, `BankofKigali`. */
export const bk = makeProvider(
  'bk',
  (sender, text) =>
    sender ? /^(bk|bk ?bank|bank ?of ?kigali)$/i.test(sender.trim()) : /^BK\b|\bBK Visa\b|bank of kigali/i.test(text),
  [
    {
      name: 'debit',
      version: 1,
      kind: 'out',
      pattern: String.raw`Your account {last} has been debited {amount} on {date} at {party}\.\s*Ref:\s*{ref}\.\s*${BAL}`,
    },
    {
      name: 'credit',
      version: 1,
      kind: 'in',
      pattern: String.raw`Your account {last} has been credited {amount} on {date} from {party}\.\s*Ref:\s*{ref}\.\s*${BAL}`,
    },
    {
      name: 'card',
      version: 1,
      kind: 'out',
      hint: 'card',
      pattern: String.raw`BK Visa {last}:\s*Purchase of {amount} at {party} on {date}\.\s*${BAL}(?:\.\s*Ref:\s*{ref})?`,
    },
    {
      name: 'atm',
      version: 1,
      kind: 'out',
      hint: 'cash_out',
      pattern: String.raw`Cash withdrawal of {amount} on {date} at {party}\.\s*Acc {last}\.\s*Fee:\s*{fee}\.\s*${BAL}(?:\.\s*Ref:\s*{ref})?`,
    },
    {
      name: 'to_wallet',
      version: 1,
      kind: 'out',
      hint: 'sent',
      transfer_hint: true,
      pattern: String.raw`{amount} transferred from {last} to (?<party>MTN MoMo|Airtel Money) {phone} on {date}\.\s*Ref:\s*{ref}\.\s*Fee:\s*{fee}\.\s*${BAL}`,
    },
    {
      name: 'transfer',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`{amount} transferred from {last} to {party} on {date}\.\s*Ref:\s*{ref}\.(?:\s*Fee:\s*{fee}\.)?\s*${BAL}`,
    },
  ],
);
