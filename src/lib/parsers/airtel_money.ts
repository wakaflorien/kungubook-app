import { makeProvider } from './template';

const TAIL = String.raw`New balance:\s*{bal}\.?(?:\s*Ref:\s*{ref})?`;

/** Airtel Money Rwanda. Wording and sender IDs are assumed, not yet checked against real messages: `AirtelMoney`, `Airtel`. */
export const airtelMoney = makeProvider(
  'airtel_money',
  (sender, text) => (sender ? /airtel/i.test(sender) : /airtel/i.test(text)),
  [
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
