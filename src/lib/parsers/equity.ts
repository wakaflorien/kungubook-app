import { makeProvider } from './template';

/** Equity Bank Rwanda alerts. Wording and sender IDs are assumed, not yet checked against real messages: `Equity`, `EquityBank`, `Eazzy`. */
export const equity = makeProvider(
  'equity',
  (sender, text) => (sender ? /equity|eazzy/i.test(sender) : /equity/i.test(text)),
  [
    {
      name: 'credit',
      version: 1,
      kind: 'in',
      pattern: String.raw`A/C {last} has been credited with {amount} on {date}\.\s*Narration:\s*{party}\.\s*Ref:\s*{ref}\.\s*Balance:\s*{bal}`,
    },
    {
      name: 'debit',
      version: 1,
      kind: 'out',
      pattern: String.raw`A/C {last} has been debited with {amount} on {date}\.\s*Narration:\s*{party}\.\s*Ref:\s*{ref}\.\s*Balance:\s*{bal}`,
    },
    {
      name: 'card',
      version: 1,
      kind: 'out',
      hint: 'card',
      pattern: String.raw`Card {last} purchase of {amount} at {party} on {date}\.\s*Ref:\s*{ref}\.\s*Avl\.? Bal:\s*{bal}`,
    },
    {
      name: 'atm',
      version: 1,
      kind: 'out',
      hint: 'cash_out',
      pattern: String.raw`Cash withdrawal of {amount} from A/C {last} at {party} on {date}\.\s*Charge:\s*{fee}\.\s*Ref:\s*{ref}\.\s*Balance:\s*{bal}`,
    },
    {
      name: 'to_wallet',
      version: 1,
      kind: 'out',
      hint: 'sent',
      transfer_hint: true,
      pattern: String.raw`{amount} sent from A/C {last} to (?<party>MTN MoMo|Airtel Money) {phone} on {date}\.\s*Charge:\s*{fee}\.\s*Ref:\s*{ref}\.\s*Balance:\s*{bal}`,
    },
  ],
);
