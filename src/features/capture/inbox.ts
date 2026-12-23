import { Directory, File, Paths } from 'expo-file-system';
import type { ReceivedMessage } from './received';

/**
 * Where the phone's automation leaves messages, one JSON file each. The "Record message" action writes here
 * (native/ios/RecordMessageIntent.swift), often while the app is closed or locked. Private to the app and never synced.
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
      const raw = JSON.parse(await file.text()) as { text?: unknown; received_at?: unknown };
      const receivedAt = new Date(String(raw.received_at));
      if (typeof raw.text !== 'string' || Number.isNaN(receivedAt.getTime())) throw new Error('Unreadable');
      out.push({ id: file.name, text: raw.text, source: 'shortcut', receivedAt });
    } catch {
      // The action writes files whole, so a broken one will never become readable.
      file.delete();
    }
  }
  return out.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
}

export function removeFromInbox(id: string) {
  const file = new File(folder(), id);
  if (file.exists) file.delete();
}

/** Signing out removes messages that haven't been recorded, like the rest of the data on this phone. */
export function clearInbox() {
  const dir = folder();
  if (dir.exists) dir.delete();
}
