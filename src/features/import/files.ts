import { File, Paths } from 'expo-file-system';
import { textReader } from '../../../modules/text-reader';
import { readCsv, readXlsx, tableFromWords, type Table } from '../../lib/statements';

export const MAX_FILE = 10 * 1024 * 1024;

/** Something the person can fix; the message is shown as it is. */
export class FileProblem extends Error {}

export interface PickedFile {
  name: string;
  file: File;
}

/** The pickers hand over copies. Nothing is kept once they've been read. */
export function forget(file: File) {
  try {
    if (file.uri.startsWith(Paths.cache.uri) && file.exists) file.delete();
  } catch {
    // The system clears its cache too.
  }
}

/** Opens the system's file list. Null when the person closes it. */
export async function pickStatement(): Promise<PickedFile | null> {
  // Phones disagree on the type of a CSV file, so any file can be picked and is checked when it's read.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled) return null;
  const file = picked.result;
  const name = await textReader?.fileName?.(file.uri).catch(() => null);
  return { name: name || file.name, file };
}

const startsWith = (bytes: Uint8Array, ...values: number[]) => values.every((v, i) => bytes[i] === v);

/** Reads a statement into rows of cells. `locked` when a PDF needs a password, or a different one. */
export async function readStatement({ file }: PickedFile, password?: string): Promise<Table | 'locked'> {
  if ((file.size ?? 0) > MAX_FILE) throw new FileProblem('This file is larger than 10 MB. Export a shorter period.');
  const bytes = await file.bytes();
  if (!bytes.length) throw new FileProblem('This file is empty.');

  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46)) {
    if (!textReader) throw new FileProblem("Expo Go can't read PDFs. Use a CSV or Excel file, or the installed app.");
    const pdf = await textReader.readPdf(file.uri, password ?? null);
    if (pdf.locked) return 'locked';
    if (!pdf.words.length)
      throw new FileProblem('This PDF is a picture, so its text can’t be read. Ask for a CSV or Excel file.');
    const table = tableFromWords(pdf.words);
    if (!table) throw new FileProblem("We couldn't find a list of transactions in this PDF. Try a CSV or Excel file.");
    return table;
  }
  // The old .xls format, and Excel files with a password.
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0))
    throw new FileProblem(
      'This is an older or locked Excel file. Save it as .xlsx or CSV without a password, then try again.',
    );
  if (startsWith(bytes, 0x50, 0x4b)) {
    try {
      return readXlsx(bytes);
    } catch {
      throw new FileProblem("We couldn't open this Excel file. Save it as CSV and try again.");
    }
  }
  if (bytes.subarray(0, 1_000).includes(0)) throw new FileProblem('Choose a CSV, Excel or PDF file.');
  return readCsv(new TextDecoder().decode(bytes));
}
