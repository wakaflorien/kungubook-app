import { requireOptionalNativeModule } from 'expo';
import type { Word } from '../../src/lib/statements/types';

interface TextReader {
  /** The lines of text in an image, each with its position. */
  readImage(uri: string): Promise<Word[]>;
  /** Android only: the name of a picked file, whose address holds only an ID. */
  fileName?(uri: string): Promise<string | null>;
  /** The words of a PDF. `locked` when it needs a password, or a different one. */
  readPdf(uri: string, password: string | null): Promise<{ locked: boolean; words: Word[] }>;
}

/** Null in Expo Go, which doesn't include this module. */
export const textReader = requireOptionalNativeModule<TextReader>('TextReader');
