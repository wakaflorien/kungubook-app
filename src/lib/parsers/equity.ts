import { makeProvider } from './template';

/** Account or card number, often masked; keeps the last four digits. */
const ACCOUNT = String.raw`[\d*•xX]*?(?<last>\d{4})`;

/**
 * Equity Bank Rwanda alerts. Sender `EQUITYBANK` and the first templates follow masked samples other customers
 * published (https://github.com/joshwambere/Expense-Manager/issues/19); not yet checked against a message of our own.
 * "You have been debited with" is left out on purpose: it repeats a payment another message already reported.
 */
const EQUITY_TEXT =
  /equity|successfully sent (?:to|from) .* CAT\b|\bAuth (?:Reversal )?for card\b|You have just received .* on eKash|paid from account .* was successful|withdraw charges|been credited with .* ref .* On:|Cash deposit to account/i;

export const equity = makeProvider(
  'equity',
  (sender, text) => (sender ? /equity|eazzy/i.test(sender) : EQUITY_TEXT.test(text)),
  [
    {
      name: 'to_wallet',
      version: 2,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`{amount} was successfully sent to {party} {phone}\s*\.\s*MTN Ref\.\s*[\w-]+\.\s*Ref\.\s*{ref} on {date} CAT\.\s*Charges\s*{fee}`,
    },
    {
      name: 'sent',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`{amount} has been successfully sent to {party} {phone}\s*\.\s*Ref\.\s*{ref} on {date} CAT\.\s*Balance:\s*{bal}\s*(?:Transaction charge|Charges)\s*{fee},\s*SMS alert charge\s*{fee2}`,
    },
    {
      name: 'own_accounts',
      version: 1,
      kind: 'out',
      hint: 'sent',
      transfer_hint: true,
      pattern: String.raw`{amount} has been successfully sent from ${ACCOUNT} to [\d*•xX]{4,}\s*\.\s*Ref\.\s*{ref} on {date} CAT\.\s*Charges\s*{fee}`,
    },
    {
      name: 'card_auth',
      version: 1,
      kind: 'out',
      hint: 'card',
      pattern: String.raw`Auth for card ${ACCOUNT} Date:\s*{date}\s*Amt:\s*{amount} Details:\s*{party}\s*\.\s*Customer Care`,
    },
    {
      name: 'card_reversal',
      version: 1,
      kind: 'in',
      hint: 'card',
      pattern: String.raw`Auth Reversal for card ${ACCOUNT} Date:\s*{date}\s*Amt:\s*{amount} Details:\s*{party}\s*\.\s*Customer Care`,
    },
    {
      name: 'paid',
      version: 1,
      kind: 'out',
      pattern: String.raw`{amount} paid from account ${ACCOUNT} was successful\.\s*Charge\s*{fee}\s*Ref\.\s*{ref} on {date}`,
    },
    {
      name: 'withdrawn',
      version: 1,
      kind: 'out',
      hint: 'cash_out',
      pattern: String.raw`you have withdrawn {amount} withdraw charges\s*{fee}\s*ref\s*{ref} from {party} On:\s*{date}\s*balance\s*{bal}`,
    },
    {
      name: 'received',
      version: 1,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have received {amount} from {party} [\d*•xX]{4,} to your Equity account ${ACCOUNT}\s*\.\s*Ref\.\s*{ref} on {date} CAT`,
    },
    // The time in this one is UTC, so the time the message arrived is used instead.
    {
      name: 'ekash_received',
      version: 1,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have just received {amount} from {party} {phone},\s*REF\s*{ref} \S+ on eKash`,
    },
    {
      name: 'ekash_received',
      version: 2,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have just received {amount} {phone},\s*REF\s*{ref} {date} on eKash\.\s*Your new balance is\s*{bal}`,
    },
    {
      name: 'credited',
      version: 1,
      kind: 'in',
      pattern: String.raw`You have been credited with {amount}\s*ref\s*{ref} On:\s*{date}\s*balance\s*{bal}`,
    },
    {
      name: 'cash_deposit',
      version: 1,
      kind: 'in',
      hint: 'cash_in',
      pattern: String.raw`Cash deposit to account ${ACCOUNT} of amount {amount} successfull?y completed,\s*with RefNo\s*{ref}`,
    },
    // Everything below is a guess.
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
