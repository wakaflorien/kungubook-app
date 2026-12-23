import { makeProvider } from './template';

/**
 * MTN Mobile Money Rwanda. Sender `M-Money` and the templates marked "real" follow messages seen in December 2026.
 * The others, and the senders `MTN` and `182`, are still assumed.
 */
export const mtnMomo = makeProvider(
  'mtn_momo',
  (sender, text) =>
    sender
      ? /^(m-?money|mo-?mo|mtn(?: ?momo)?|182)$/i.test(sender.trim())
      : /\*182\*|\*16[245]\*|mobile money account|\bTxId:|\bFT Id:|^TransactionId:/i.test(text),
  [
    // Real.
    {
      name: 'merchant',
      version: 3,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`TxId:\s*{ref}\*S\*Your payment of {amount} to {party} {code} was completed at {date}\.\s*Balance:\s*{bal}\.\s*Fee:?\s*{fee}`,
    },
    // Real: a bill or service paid with a token.
    {
      name: 'bill',
      version: 1,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`TxId:\s*{ref}\*S\*Your payment of {amount} to {party} with token\b.{0,60}? was completed at {date}\.\s*Fee:?\s*{fee}\s*\.\s*Balance:\s*{bal}`,
    },
    // Real: a company takes the payment (online checkout, bundles).
    {
      name: 'debit',
      version: 1,
      kind: 'out',
      hint: 'merchant',
      pattern: String.raw`\*164\*S\*.*?A transaction of {amount} by {party} was completed at {date}\.\s*Balance:\s*{bal}\s*\.\s*Fee:?\s*{fee}\s*\.\s*FT Id:\s*{ref}`,
    },
    // Real: MoMo to a bank account. The time carries milliseconds and an offset.
    {
      name: 'to_bank',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`TransactionId:\s*{ref} Your payment of {amount} to {party} at [^.]*?\bBANK\b[^.]*? with token and ET Id:\s*SUCCESSFUL at {date}\S*?\.\s*Fee:\s*{fee}\s*\.\s*Balance:?\s*{bal}`,
    },
    // Real. No reference in this one.
    {
      name: 'sent',
      version: 2,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`\*165\*S\*{amount} transferred to {party} \({phone}\) at {date}\s*\.\s*Fee:\s*{fee}\s*\.\s*Balance:\s*{bal}`,
    },
    // Real.
    {
      name: 'received',
      version: 2,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have received {amount} from {party} \({phone}\) at {date}\s*\.\s*Balance:\s*{bal}\s*\.\s*FT Id:\s*{ref}`,
    },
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
    // Real, including when the money comes from a bank: then it shows the end of the sender's account number.
    {
      name: 'received',
      version: 1,
      kind: 'in',
      hint: 'received',
      pattern: String.raw`You have received {amount} from {party} \({phone}\) on your mobile money account at {date}\.(?:.*?AcctId:\s*{other},\s*FSP:)?.*?new balance:\s*{bal}(?:.*?Transaction Id:\s*{ref})?`,
    },
  ],
);
