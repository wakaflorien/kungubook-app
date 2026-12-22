import { makeProvider } from './template';

/** MTN Mobile Money Rwanda. Wording and sender IDs are assumed, not yet checked against real messages: `M-Money`, `MoMo`, `MTN`, `182`. */
export const mtnMomo = makeProvider(
  'mtn_momo',
  (sender, text) =>
    sender
      ? /^(m-?money|mo-?mo|mtn(?: ?momo)?|182)$/i.test(sender.trim())
      : /\*182\*|\*16[25]\*|mobile money account|\bTxId:/i.test(text),
  [
    {
      name: 'merchant',
      version: 1,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`TxId:\s*{ref}\*S\*Your payment of {amount} to {party} {code} has been completed at {date}\.\s*(?:Your new )?Balance:\s*{bal}\.(?:\s*Fee was:?\s*{fee})?`,
    },
    {
      name: 'merchant',
      version: 2,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`Your payment of {amount} to {party} {code} has been completed at {date}\..*?Balance:\s*{bal}.*?Fee was:?\s*{fee}(?:.*?Transaction Id:\s*{ref})?`,
    },
    {
      name: 'airtime',
      version: 1,
      kind: 'out',
      hint: 'airtime',
      party: 'MTN airtime',
      pattern: String.raw`TxId:\s*{ref}\*S\*You have bought {amount} of airtime(?: for {phone})? at {date}.*?new balance:\s*{bal}`,
    },
    {
      name: 'cash_out',
      version: 1,
      kind: 'out',
      hint: 'cash_out',
      pattern: String.raw`via agent:\s*{party} \({phone}\),\s*withdrawn {amount} from your mobile money account:?\s*\S+ at {date}.*?new balance:\s*{bal}\.\s*Fee paid:\s*{fee}(?:.*?Transaction Id:\s*{ref})?`,
    },
    {
      name: 'sent',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`\*165\*S\*{amount} transferred to {party} \({phone}\) (?:from \S+ )?at {date}\s*\.?\s*Fee was:?\s*{fee}\.\s*New balance:\s*{bal}(?:.*?Transaction Id:\s*{ref})?`,
    },
    {
      name: 'received',
      version: 1,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have received {amount} from {party} \({phone}\) on your mobile money account at {date}\..*?new balance:\s*{bal}(?:.*?Transaction Id:\s*{ref})?`,
    },
  ],
);
