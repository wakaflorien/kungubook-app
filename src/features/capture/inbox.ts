import { Directory, File, Paths } from 'expo-file-system';
import type { ReceivedMessage } from './received';

/**
 * Where received messages wait, one JSON file each, often written while the app is closed or locked: on iPhone by the
 * "Record message" action (native/ios/RecordMessageIntent.swift), on Android by the SMS receiver
 * (native/android/PaymentSmsReceiver.kt). Private to the app and never synced.
 */
const folder = () => new Directory(Paths.document, 'message-inbox');

export interface InboxMessage extends ReceivedMessage {
  /** File name. */
  id: string;
}

export async function readInbox(): Promise<InboxMessage[]> {
  const dir = folder();
  if (!dir.exists) return [];
  const out: InboxMessage[] = [];
  for (const file of dir.list()) {
    if (!(file instanceof File) || !file.name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(await file.text()) as { text?: unknown; received_at?: unknown; source?: unknown };
      const receivedAt = new Date(String(raw.received_at));
      if (typeof raw.text !== 'string' || Number.isNaN(receivedAt.getTime())) throw new Error('Unreadable');
      out.push({ id: file.name, text: raw.text, source: raw.source === 'sms' ? 'sms' : 'shortcut', receivedAt });
    } catch {
      // Files are written whole, so a broken one will never become readable.
      file.delete();
    }
  }
  return out.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
}

export function removeFromInbox(id: string) {
  const file = new File(folder(), id);
  if (file.exists) file.delete();
}

/** Android: the SMS receiver only keeps messages while the folder exists, so the folder is the on/off switch. */
export const inboxIsOpen = () => folder().exists;
export const openInbox = () => folder().create({ intermediates: true, idempotent: true });

/** Turns recording off on Android. Signing out removes messages that haven't been recorded, like the rest of the data on this phone. */
export function clearInbox() {
  const dir = folder();
  if (dir.exists) dir.delete();
}
