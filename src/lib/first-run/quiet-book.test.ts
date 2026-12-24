import { describe, expect, it } from 'vitest';
import { isQuietBook, quietEmail, typedName } from './quiet-book';

describe('quiet book', () => {
  it('recognises only its own accounts', () => {
    expect(isQuietBook(quietEmail('0190-a'))).toBe(true);
    expect(isQuietBook('keza@example.com')).toBe(false);
    expect(isQuietBook(undefined)).toBe(false);
  });

  it('leaves the name blank when it was made from the email', () => {
    expect(typedName('0190-a', quietEmail('0190-a'))).toBe('');
    expect(typedName('Keza Uwase', 'keza@example.com')).toBe('Keza Uwase');
    expect(typedName(undefined, undefined)).toBe('');
  });
});
