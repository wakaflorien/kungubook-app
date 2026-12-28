import { File } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { textReader } from '../../../modules/text-reader';
import type { Acct, MessageCapture, Repositories, TransactionDraft } from '../../db/repositories';
import { isForRemoved, matchAccount } from '../../lib/parsers';
import { readScreenshots, type ScreenshotMessage } from '../../lib/screenshots';
import { forget } from '../import/files';
import { messageCapture, tidyName, type ReadMessage } from './useCapture';

/** Expo Go doesn't include the text reader. */
export const canReadScreenshots = textReader !== null;

/** Lets the person choose screenshots and reads their payments. Null when they close the picker. */
export async function pickScreenshots(): Promise<ScreenshotMessage[] | null> {
  // The system's own picker: the app only sees the pictures chosen, so it needs no photo permission.
  const picked = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 10,
  });
  if (picked.canceled) return null;
  const images = [];
  try {
    for (const a of picked.assets) images.push(await textReader!.readImage(a.uri));
  } finally {
    for (const a of picked.assets) forget(new File(a.uri));
  }
  return readScreenshots(images);
}

export type ScreenshotPayment = {
  read: ReadMessage;
  account: Acct | null;
} & (
  | { state: 'new'; draft: TransactionDraft; message: MessageCapture }
  | { state: 'recorded' }
  /** An unknown layout or account, no date, or a similar payment: the person checks it on the form. */
  | { state: 'check' }
);

/** Known layouts with their date. The date can't be guessed: a screenshot may be weeks old. */
const SURE = 0.9;

/** Compares what was read with the saved transactions. */
export async function checkScreenshots(repos: Repositories, found: readonly ReadMessage[]) {
  const [accounts, gone] = await Promise.all([repos.accounts.list(), repos.accounts.gone()]);
  return Promise.all(
    found.map(async (read): Promise<ScreenshotPayment> => {
      const { parsed } = read;
      const account = isForRemoved(parsed, accounts, gone) ? null : matchAccount(parsed, accounts);
      if (!account) return { read, account, state: 'check' };
      const draft: TransactionDraft = {
        account_id: account.id,
        kind: parsed.kind,
        amount: parsed.amount,
        fee: parsed.fee,
        occurred_at: parsed.occurred_at,
        category_id: null,
        counterparty_text: tidyName(parsed.counterparty_text),
      };
      const message = messageCapture(read, account.currency ?? 'RWF');
      const match = await repos.transactions.findSimilar(draft, message);
      if (match?.strength === 'certain') return { read, account, state: 'recorded' };
      // Two messages with different references are two payments.
      const differs = !!parsed.reference && !!match?.existing.reference;
      if (
        (match && !differs) ||
        parsed.confidence < SURE ||
        account.currency !== parsed.currency ||
        parsed.transfer_hint
      )
        return { read, account, state: 'check' };
      return { read, account, state: 'new', draft, message };
    }),
  );
}
