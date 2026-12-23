import { makeProvider } from './template';

const TAIL = String.raw`New balance:\s*{bal}\.?(?:\s*Ref:\s*{ref})?`;

/** Airtel references can have dots: `PP261206.0812.H12345`. */
const REF = String.raw`(?<ref>[A-Z0-9][A-Z0-9.-]{4,23})`;

/**
 * Airtel Money Rwanda. Sender `AirtelMoney` and the first templates follow masked samples another app published
 * (https://github.com/joshwambere/Expense-Manager/pull/29); not yet checked against a message of our own.
 * These messages carry no date.
 */
export const airtelMoney = makeProvider(
  'airtel_money',
  (sender, text) => (sender ? /airtel/i.test(sender) : /airtel|NEW BAL(?:ANCE)?\s*is\s*Rwf/i.test(text)),
  [
    {
      name: 'sent',
      version: 2,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`TXN ID\s*${REF}\s*\*S\*\s*Money successfully sent to {party} {phone}\s*in [^.]*\.\s*(?:Amount|Amt)\s*{amount}\.\s*CHARGES\s*{fee}\.\s*Your NEW BAL(?:ANCE)? is\s*{bal}`,
    },
    {
      name: 'received',
      version: 2,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`(?:TXN ID\s*${REF}\s*\*R\*\s*)?You have received {amount} from {party} {phone}(?: in [^.]*?)?\s*\.\s*Your NEW BALANCE\s*is\s*{bal}`,
    },
    {
      name: 'merchant',
      version: 2,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`TXN ID\s*\(?${REF}\)?\s*\*S\*\s*Transaction of {amount} to {party}(?: bought via [^.]*?)? - \S+ successful\.\s*Your NEW BALANCE\s*is\s*{bal}`,
    },
    {
      name: 'bundle',
      version: 1,
      kind: 'out',
      hint: 'airtime',
      party: 'Airtel bundle',
      pattern: String.raw`TXN ID\s*${REF}\s*\*S\*?\s*Your NEW BALANCE\s*is\s*{bal}\.\s*Purchase of Bundle of {amount} successful`,
    },
    // Everything below is a guess.
    {
      name: 'received',
      version: 1,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have received {amount} from {party} \({phone}\) on {date}\.\s*${TAIL}`,
    },
    {
      name: 'sent',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`You have sent {amount} to {party} \({phone}\) on {date}\.\s*Fee:\s*{fee}\.\s*${TAIL}`,
    },
    {
      name: 'merchant',
      version: 1,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`You have paid {amount} to {party} \(Merchant {code}\) on {date}\.(?:\s*Fee:\s*{fee}\.)?\s*${TAIL}`,
    },
    {
      name: 'cash_out',
      version: 1,
      kind: 'out',
      hint: 'cash_out',
      pattern: String.raw`You have withdrawn {amount} from agent {party} \({phone}\) on {date}\.\s*Fee:\s*{fee}\.\s*${TAIL}`,
    },
    {
      name: 'cash_in',
      version: 1,
      kind: 'in',
      hint: 'cash_in',
      pattern: String.raw`You have deposited {amount} via agent {party} \({phone}\) on {date}\.\s*${TAIL}`,
    },
    {
      name: 'airtime',
      version: 1,
      kind: 'out',
      hint: 'airtime',
      party: 'Airtel airtime',
      pattern: String.raw`You have bought airtime of {amount}(?: for {phone})? on {date}\.\s*${TAIL}`,
    },
  ],
);
