/**
 * Finds the payment messages in the text read from a screenshot (US-09). Pure TypeScript, no React Native imports.
 */
import { parseMessage, type ParsedTxn } from '../parsers';
import type { Word } from '../statements/types';

export interface ScreenshotMessage {
  text: string;
  parsed: ParsedTxn;
}

/** Joins the lines of each message bubble: same left edge, and no more space between them than within a paragraph. */
export function bubbles(lines: readonly Word[]): string[] {
  const groups: Word[][] = [];
  for (const line of [...lines].sort((a, b) => a.page - b.page || a.y - b.y)) {
    const home = groups.findLast((g) => {
      const last = g.at(-1)!;
      return (
        last.page === line.page &&
        Math.abs(last.x - line.x) < 0.04 &&
        line.y - (last.y + last.h) < Math.min(last.h, line.h) * 0.9
      );
    });
    if (home) home.push(line);
    else groups.push([line]);
  }
  // Text that wraps after a hyphen or an asterisk has no space there. The S between asterisks is easy to misread.
  return groups.map((g) =>
    g
      .reduce((text, l) => (/(?:\w-|\*)$/.test(text) ? text + l.text : `${text} ${l.text}`), '')
      .replace(/\*\s?[S5$]\s?\*\s*/gi, '*S*')
      .trim(),
  );
}

/** A payment says what is left, or has a reference; an offer or a chat only mentions an amount. */
const looksPaid = (p: ParsedTxn) => p.provider !== 'other' || p.balance_after !== undefined || !!p.reference;

const samePayment = (a: ParsedTxn, b: ParsedTxn) =>
  a.source_hash === b.source_hash ||
  (a.kind === b.kind &&
    a.amount === b.amount &&
    (a.reference && b.reference
      ? a.reference === b.reference
      : !a.date_guessed && !b.date_guessed && a.occurred_at === b.occurred_at));

/** Every payment in the screenshots, once each, even when two screenshots overlap. */
export function readScreenshots(images: readonly (readonly Word[])[], now = new Date()): ScreenshotMessage[] {
  const found: ScreenshotMessage[] = [];
  for (const text of images.flatMap(bubbles)) {
    const parsed = parseMessage(text, { now });
    if (!parsed || !looksPaid(parsed) || found.some((f) => samePayment(f.parsed, parsed))) continue;
    found.push({ text, parsed });
  }
  return found;
}
