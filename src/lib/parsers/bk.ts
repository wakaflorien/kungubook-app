import { makeProvider } from './template';

const BAL = String.raw`Avail\.? Bal:\s*{bal}`;
const FR_REF = String.raw`R[ée]f\s*:\s*{ref} le {date}\.\s*Description de la transaction\s*:`;
const FR_END = String.raw`\.\s*Frais de transaction\s*:\s*{fee}\.\s*Frais de notification\s*:\s*{fee2}\.\s*Solde disponible\s*:\s*{bal}`;

/**
 * Bank of Kigali account and card alerts. Senders `BKeBANK` and `BK BANK` and the first four templates follow messages
 * seen in December 2026 (the bank sends both for one eKash transfer, with the same reference). The rest are assumed.
 */
export const bk = makeProvider(
  'bk',
  (sender, text) =>
    sender
      ? /^(bk|bk ?e?-?bank|bank ?of ?kigali)$/i.test(sender.trim())
      : /^BK\b|\bBK Visa\b|\bBK ?: ?\+?250|bank of kigali/i.test(text),
  [
    // Only a completed transfer moved money.
    {
      name: 'ekash',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`TRANSFER - EKASH Beneficiary:\s*{party} Credited account:\s*{phone} Debited account:\s*\d*?(?<last>\d{4}) Amount:\s*{amount} Transaction Charge:\s*{fee} Event #:\s*{ref} Status:\s*COMPLETED Date:\s*{date}\S* .*?Available Balance:\s*{bal}`,
    },
    // No name here: it comes from the English message when the two are merged.
    {
      name: 'ekash_fr',
      version: 1,
      kind: 'out',
      hint: 'sent',
      pattern: String.raw`votre compte {last} a [ée]t[ée] d[ée]bit[ée] de {amount}\.\s*${FR_REF}\s*EKASH[^.]*${FR_END}`,
    },
    {
      name: 'debit_fr',
      version: 1,
      kind: 'out',
      pattern: String.raw`votre compte {last} a [ée]t[ée] d[ée]bit[ée] de {amount}\.\s*${FR_REF}\s*{party}${FR_END}`,
    },
    {
      name: 'credit_fr',
      version: 1,
      kind: 'in',
      pattern: String.raw`votre compte {last} a [ée]t[ée] cr[ée]dit[ée] de {amount}\.\s*${FR_REF}\s*{party}${FR_END}`,
    },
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
