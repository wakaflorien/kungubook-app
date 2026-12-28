import { describe, expect, it } from 'vitest';
import { readProfile } from './profile';

describe('readProfile', () => {
  it('is null when there is no book yet', () => {
    expect(readProfile(null)).toBeNull();
  });

  it('keeps the name from an older version and fills in the rest', () => {
    const old = { name: 'Keza Uwase', email: 'keza@example.com' };
    expect(readProfile(old)).toEqual({ name: 'Keza Uwase', country: 'RW', currency: 'RWF', weekStartsOn: 1 });
  });

  it('keeps every choice, including Sunday', () => {
    const saved = { name: 'Keza', country: 'KE', currency: 'KES', weekStartsOn: 0 };
    expect(readProfile(saved)).toEqual(saved);
  });
});
