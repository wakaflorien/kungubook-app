import { newId } from '../lib/id';
import type { SqlDriver } from './driver';

/** The categories every new book starts with (docs/05 §6): 14 for money out, 6 for money in. */
export const DEFAULT_CATEGORIES: readonly { name: string; direction: 'in' | 'out'; icon: string }[] = [
  { name: 'Food & Groceries', direction: 'out', icon: 'shopping_basket' },
  { name: 'Transport', direction: 'out', icon: 'two_wheeler' },
  { name: 'Eating out', direction: 'out', icon: 'restaurant' },
  { name: 'Utilities', direction: 'out', icon: 'bolt' },
  { name: 'Household', direction: 'out', icon: 'chair' },
  { name: 'Rent', direction: 'out', icon: 'home' },
  { name: 'Airtime & data', direction: 'out', icon: 'phone_iphone' },
  { name: 'School fees', direction: 'out', icon: 'school' },
  { name: 'Health', direction: 'out', icon: 'local_hospital' },
  { name: 'Clothing', direction: 'out', icon: 'checkroom' },
  { name: 'Gifts & family', direction: 'out', icon: 'family_restroom' },
  { name: 'Fees & charges', direction: 'out', icon: 'receipt' },
  { name: 'Loan repayment', direction: 'out', icon: 'handshake' },
  { name: 'Other', direction: 'out', icon: 'more_horiz' },
  { name: 'Salary', direction: 'in', icon: 'payments' },
  { name: 'Business income', direction: 'in', icon: 'work' },
  { name: 'Loan repayment', direction: 'in', icon: 'handshake' },
  { name: 'Interest', direction: 'in', icon: 'percent' },
  { name: 'Gifts', direction: 'in', icon: 'redeem' },
  { name: 'Other', direction: 'in', icon: 'more_horiz' },
];

/** Adds them to a book that has none. One that already has categories, even deleted ones, keeps its own. */
export async function addDefaultCategories(driver: SqlDriver, at: string) {
  const row = await driver.get<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
  if (row?.n) return;
  const values = DEFAULT_CATEGORIES.map((c, i) => [
    newId(),
    c.direction,
    c.name,
    c.icon,
    1,
    i,
    c.name.toLowerCase(),
    at,
    at,
  ]);
  // One statement, so a book never ends up with half of them.
  await driver.run(
    `INSERT INTO categories (id, direction, name, icon, is_system, sort_order, search, created_at, updated_at)
     VALUES ${values.map((v) => `(${v.map(() => '?').join(', ')})`).join(', ')}`,
    values.flat(),
  );
}
