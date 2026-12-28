import { describe, expect, it } from 'vitest';
import { recordReceived } from '../features/capture/received';
import { messageCapture, tidyName } from '../features/capture/useCapture';
import { totals } from '../lib/ledger';
import { matchAccount, parseMessage } from '../lib/parsers';
import type { StatementRow } from '../lib/statements/types';
import { MIGRATIONS, migrate, type SqlDriver } from './driver';
import { createRepositories, type Txn } from './repositories';
import * as seed from './sampleLedger';
import { createLocalStore } from './store';
import { databaseBeforeLocalBalances, nodeDriver } from './testing';

const MOMO = '0193a1b2-0000-7000-8000-000000000a01';
const BK = '0193a1b2-0000-7000-8000-000000000a03';
const FOOD = seed.categoryId(1);

function open(driver: SqlDriver, clock?: { now: Date }) {
  const store = createLocalStore(driver, clock ? { now: () => clock.now } : {});
  return { store, ...createRepositories(store, {}) };
}

/** Keza's phone, upgraded from the version that synced with the server. */
const device = async (clock?: { now: Date }) =>
  open(
    await databaseBeforeLocalBalances({
      accounts: seed.accounts as never,
      categories: seed.categories as never,
      transactions: seed.transactions as never,
    }),
    clock,
  );

const localBalances = async (d: Awaited<ReturnType<typeof device>>) => ({
  total: (await d.accounts.total()).amount,
  byId: Object.fromEntries((await d.accounts.list()).map((a) => [a.id, a.balance])),
});

describe('upgrading from the version that synced', () => {
  it('keeps every balance, payment and category, and stops the queue', async () => {
    const d = await device();
    expect((await localBalances(d)).byId).toEqual(Object.fromEntries(seed.accounts.map((a) => [a.id, a.balance])));
    expect((await d.accounts.total()).amount).toBe(3_480_000);
    expect(await d.categories.list()).toHaveLength(seed.categories.length);

    // 8 rows, but the two legs of the BK → MoMo transfer show as one item.
    const items = await d.transactions.list();
    expect(items).toHaveLength(7);
    const transfer = items.find((i) => i.transfer)!;
    expect([transfer.transfer!.from?.name, transfer.transfer!.to?.name]).toEqual(['BK Current', 'MTN MoMo']);
    expect(items[0]!.txn.counterparty_text).toBe('Kigali Grocers');
    expect(items[0]!.category?.name).toBe('Food & Groceries');

    expect(await d.store.read(`SELECT name FROM sqlite_master WHERE name IN ('outbox', 'sync_conflicts')`)).toEqual([]);
    expect(await d.store.getMeta('sync.cursor')).toBeNull();
    expect(await d.store.getMeta('kept')).toBe('yes');
  });

  it('counts changes that were still waiting to be sent, once', async () => {
    const account = { ...seed.accounts[0]!, opening_balance: 100_000, balance: 90_000 };
    const row = (id: string, over: object) => ({
      id,
      account_id: MOMO,
      kind: 'out',
      amount: 10_000,
      fee: 0,
      currency: 'RWF',
      status: 'confirmed',
      source: 'manual',
      occurred_at: '2026-11-18T08:00:00.000Z',
      ...over,
    });
    const d = open(
      await databaseBeforeLocalBalances({
        accounts: [account as never],
        transactions: [
          row('sent', {}),
          row('waiting', { amount: 2_000, fee: 20 }),
          row('split', { amount: 3_000, has_parts: true }),
          row('part-1', { amount: 1_000, split_parent_id: 'split' }),
          row('part-2', { amount: 2_000, split_parent_id: 'split' }),
          row('review', { status: 'pending_review' }),
          row('deleted', { deleted_at: '2026-11-18T09:00:00.000Z' }),
        ],
        waiting: [{ [MOMO]: -2_020 }, { [MOMO]: -3_000 }],
      }),
    );
    const saved = (await d.accounts.get(MOMO))!;
    expect(saved.balance).toBe(90_000 - 2_020 - 3_000);
    // Its payments explain all of it, so the opening balance stays as it was entered.
    expect(saved.opening_balance).toBe(100_000);
  });

  it('keeps the texts of messages, and upgrades the first version too', async () => {
    const driver = await databaseBeforeLocalBalances({
      accounts: seed.accounts as never,
      transactions: seed.transactions as never,
    });
    const id = seed.transactions[2]!.id!;
    await driver.run('INSERT INTO raw_messages (txn_id, text, created_at) VALUES (?, ?, ?)', [id, 'Hello', '2026']);
    expect(await open(driver).transactions.messageText([id])).toBe('Hello');

    const first = nodeDriver();
    await first.exec(`${MIGRATIONS[0]} PRAGMA user_version = 1;`);
    expect(await open(first).store.read('SELECT * FROM raw_messages')).toEqual([]);
  });

  it('leaves the book untouched when it fails, and can try again', async () => {
    const driver = await databaseBeforeLocalBalances({ accounts: seed.accounts as never });
    let fail = true;
    const flaky: SqlDriver = {
      ...driver,
      exec: async (sql) => {
        if (fail && sql.includes('DROP TABLE outbox')) {
          await driver.exec('UPDATE accounts SET json = 1');
          throw new Error('disk full');
        }
        return driver.exec(sql);
      },
    };
    const store = createLocalStore(flaky);
    await expect(store.init()).rejects.toThrow('disk full');
    expect(await driver.get('PRAGMA user_version')).toEqual({ user_version: 2 });
    expect(await driver.get('SELECT COUNT(*) AS n FROM accounts WHERE json = 1')).toEqual({ n: 0 });

    fail = false;
    expect((await createRepositories(store, {}).accounts.total()).amount).toBe(3_480_000);
  });

  it('runs once', async () => {
    const d = await device();
    const before = await localBalances(d);
    await migrate(d.store.driver);
    expect(await localBalances(d)).toEqual(before);
  });
});

describe('upgrading to real columns', () => {
  /** A database as part of the version before: calculated balances, rows still JSON (schema step 3). */
  const jsonRows = async (rows: Parameters<typeof databaseBeforeLocalBalances>[0]) => {
    const driver = await databaseBeforeLocalBalances(rows);
    await driver.exec(`${MIGRATIONS[2]} PRAGMA user_version = 3;`);
    return driver;
  };
  const row = (id: string, over: object = {}) => ({
    id,
    account_id: MOMO,
    kind: 'out',
    amount: 10_000,
    fee: 0,
    currency: 'RWF',
    status: 'confirmed',
    source: 'manual',
    occurred_at: '2026-11-18T08:00:00.000Z',
    ...over,
  });

  it('keeps every row, in order, with every field', async () => {
    const full = row('full', {
      fee: 100,
      category_id: FOOD,
      contact_id: 'contact',
      project_id: 'project',
      counterparty_text: 'École du Rwanda',
      note: "It's 50% off",
      reference: 'REF-1',
      balance_after: -500,
      source_hash: 'hash',
      transfer_group_id: null,
      split_parent_id: null,
      has_parts: true,
      import_id: 'import',
      rule_id: 'rule',
      merged_into_id: null,
      created_at: '2026-11-18T08:00:01.000Z',
      updated_at: '2026-11-18T08:00:02.000Z',
      deleted_at: null,
      version: 7,
    });
    const driver = await jsonRows({
      accounts: [
        ...seed.accounts,
        { id: 'closed', type: 'card', name: 'Closed', currency: 'USD', archived: true, include_in_total: false },
        { id: 'gone', type: 'cash', name: 'Gone', currency: 'RWF', deleted_at: '2026-11-01T00:00:00.000Z' },
      ] as never,
      categories: seed.categories as never,
      transactions: [
        full,
        row('part', { ...full, id: 'part', split_parent_id: 'full', has_parts: false }),
        row('deleted', { deleted_at: '2026-11-18T09:00:00.000Z' }),
        ...(seed.transactions as never[]),
      ],
    });
    const saved = async (table: string) =>
      (await driver.all<{ json: string }>(`SELECT json FROM ${table} ORDER BY rowid`)).map(
        (r) => JSON.parse(r.json) as Record<string, unknown> & { id: string },
      );
    const before = {
      accounts: await saved('accounts'),
      categories: await saved('categories'),
      transactions: await saved('transactions'),
    };

    const { store, transactions } = open(driver);
    for (const table of ['accounts', 'categories', 'transactions'] as const) {
      const ids = (await store.read<{ id: string }>(`SELECT id FROM ${table} ORDER BY rowid`)).map((r) => r.id);
      expect(ids).toEqual(before[table].map((r) => r.id));
      for (const old of before[table]) {
        // Worked out when it is read: `amount_base` from the amount, `pending_count` from the rows waiting.
        const { amount_base: _a, pending_count: _p, ...fields } = old;
        expect(await store.getRow(table, old.id)).toMatchObject(fields);
      }
    }
    expect((await transactions.list({ q: 'école' })).map((i) => i.txn.id)).toEqual(['full']);
    expect(await driver.all(`SELECT name FROM sqlite_master WHERE name LIKE 'old_%'`)).toEqual([]);
    expect(await driver.all('PRAGMA foreign_key_check')).toEqual([]);
    expect(await driver.all('SELECT * FROM sync_outbox')).toEqual([]);
  });

  it('keeps payments whose account or category is missing, and a message saved twice', async () => {
    const d = open(
      await jsonRows({
        accounts: seed.accounts as never,
        categories: seed.categories as never,
        transactions: [
          row('no-account', { account_id: 'missing' }),
          row('no-category', { category_id: 'missing' }),
          row('first', { source_hash: 'same' }),
          row('second', { source_hash: 'same' }),
        ],
      }),
    );
    expect((await d.transactions.list()).map((i) => i.txn.id).sort()).toEqual([
      'first',
      'no-account',
      'no-category',
      'second',
    ]);
    expect((await d.transactions.get('no-category'))!.category).toBeNull();
    expect((await d.transactions.get('first'))!.txn.source_hash).toBe('same');
    expect((await d.transactions.get('second'))!.txn.source_hash).toBeNull();
    // The stand-in account isn't listed and isn't in the total.
    expect((await d.accounts.list()).map((a) => a.id)).not.toContain('missing');
    expect((await d.accounts.total()).amount).toBe(3_480_000);
  });
});

describe('a new book', () => {
  it('starts with the standard categories and works with no server', async () => {
    const driver = nodeDriver();
    const d = open(driver);
    expect(await d.categories.list('out')).toHaveLength(14);
    expect(await d.categories.list('in')).toHaveLength(6);
    expect(await d.accounts.total()).toEqual({ amount: 0, currency: 'RWF', counted: 0, left_out: 0 });

    const cash = await d.accounts.create({ name: 'Cash', type: 'cash', currency: 'RWF', opening_balance: 20_000 });
    expect(cash.balance).toBe(20_000);
    await d.transactions.create({
      account_id: cash.id,
      kind: 'out',
      amount: 1_500,
      fee: 100,
      occurred_at: '2026-11-18T08:00:00Z',
      category_id: (await d.categories.list('out'))[0]!.id,
    });
    expect((await d.accounts.total()).amount).toBe(18_400);

    // Opened again: the same book, and no second set of categories.
    const again = open(driver);
    expect(await again.categories.list()).toHaveLength(20);
    expect((await again.accounts.get(cash.id))!.balance).toBe(18_400);
  });

  it('moves the balance when the opening balance is corrected', async () => {
    const d = await device();
    const { opening_balance = 0 } = (await d.accounts.get(MOMO))!;
    const saved = await d.accounts.update(MOMO, { opening_balance: opening_balance + 600 });
    expect(saved.balance).toBe(413_000);
    expect(saved.version).toBe(15);
  });

  it('leaves money in another currency out of the totals until there is a rate', async () => {
    const d = await device();
    const before = await d.transactions.totals();
    const usd = await d.accounts.create({ name: 'Dollars', type: 'cash', currency: 'USD', opening_balance: 50_000 });
    await d.transactions.create({
      account_id: usd.id,
      kind: 'out',
      amount: 1_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    expect(await d.accounts.get(usd.id)).toMatchObject({ balance: 49_000, balance_base: null });
    expect(await d.accounts.total()).toEqual({ amount: 3_480_000, currency: 'RWF', counted: 5, left_out: 1 });
    expect(await d.transactions.totals()).toEqual({ ...before, count: before.count + 1 });
  });
});

describe('editing, deleting and undo', () => {
  it('follows edits, a move to another account, and a delete', async () => {
    const d = await device();
    const t = await d.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 10_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    expect((await d.accounts.get(MOMO))!.balance).toBe(402_400);
    const edited = await d.transactions.update(t.id, { amount: 12_000, account_id: BK });
    expect(edited.version).toBe(2);
    expect((await localBalances(d)).byId).toMatchObject({ [MOMO]: 412_400, [BK]: 1_240_000 - 12_000 });
    await d.transactions.remove(t.id);
    expect((await localBalances(d)).total).toBe(3_480_000);
    expect(await d.transactions.get(t.id)).toBeNull();
  });

  it('restores a payment, and both legs of a transfer, with the same balances', async () => {
    const d = await device();
    const t = await d.transactions.create({
      account_id: MOMO,
      kind: 'in',
      amount: 1_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    const { out, in: inn } = await d.transactions.createTransfer({
      from_account_id: BK,
      to_account_id: MOMO,
      amount: 50_000,
      occurred_at: '2026-11-18T09:00:00Z',
    });
    const before = await localBalances(d);
    for (const [id, rows] of [
      [t.id, [t.id]],
      [inn.id, [inn.id, out.id]],
    ] as const) {
      const snapshot = await d.transactions.remove(id);
      expect(snapshot.map((r) => r.id)).toEqual(rows);
      expect(await localBalances(d)).not.toEqual(before);
      await d.transactions.restore(snapshot);
      expect(await localBalances(d)).toEqual(before);
      expect((await d.transactions.get(id))?.txn.deleted_at).toBeNull();
      // Twice changes nothing.
      await d.transactions.restore(snapshot);
      expect(await localBalances(d)).toEqual(before);
    }
  });
});

describe('transfers', () => {
  it('moves money between accounts without changing income or spending', async () => {
    const a = await device();
    const month = { from: '2026-11-01', to: '2026-12-01' };
    const before = await a.transactions.totals(month);

    const { group } = await a.transactions.createTransfer({
      from_account_id: BK,
      to_account_id: MOMO,
      amount: 50_000,
      fee: 500,
      occurred_at: '2026-11-18T09:00:00Z',
    });
    const after = await a.transactions.totals(month);
    expect([after.income, after.spending]).toEqual([before.income, before.spending]);
    expect((await localBalances(a)).byId).toMatchObject({ [BK]: 1_240_000 - 50_500, [MOMO]: 412_400 + 50_000 });
    const readLegs = () =>
      a.store.read<Txn>(
        'SELECT * FROM transactions WHERE transfer_group_id = ? AND deleted_at IS NULL ORDER BY kind DESC',
        [group],
      );
    const legs = await readLegs();
    expect(legs.map((l) => [l.kind, l.amount, l.fee])).toEqual([
      ['out', 50_000, 500],
      ['in', 50_000, 0],
    ]);

    // Edited and deleted as a pair.
    await a.transactions.updateTransfer(group, {
      from_account_id: BK,
      to_account_id: MOMO,
      amount: 60_000,
      occurred_at: '2026-11-18T09:00:00Z',
    });
    await a.transactions.remove(legs[1]!.id!);
    expect(await readLegs()).toHaveLength(0);
    expect((await localBalances(a)).total).toBe(3_480_000);
  });

  it('refuses a transfer to the same account', async () => {
    const a = await device();
    await expect(
      a.transactions.createTransfer({
        from_account_id: BK,
        to_account_id: BK,
        amount: 1,
        occurred_at: '2026-11-18T09:00:00Z',
      }),
    ).rejects.toThrow(/two different accounts/);
  });
});

describe('splits', () => {
  it('splits across categories: balance from the parent, totals from the parts', async () => {
    const a = await device();
    const parent = await a.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 30_000,
      occurred_at: '2026-11-18T08:00:00Z',
      category_id: FOOD,
    });
    await expect(a.transactions.split(parent.id, [{ amount: 30_000, category_id: FOOD }])).rejects.toThrow(
      /at least two/,
    );
    await expect(
      a.transactions.split(parent.id, [
        { amount: 20_000, category_id: FOOD },
        { amount: 5_000, category_id: seed.categoryId(5) },
      ]),
    ).rejects.toThrow(/less than/);

    const before = await a.transactions.totals({ from: '2026-11-18', to: '2026-11-19' });
    await a.transactions.split(parent.id, [
      { amount: 20_000, category_id: FOOD },
      { amount: 10_000, category_id: seed.categoryId(5) },
    ]);
    const detail = await a.transactions.get(parent.id);
    expect(detail?.parts.map((p) => [p.txn.amount, p.category?.name])).toEqual([
      [20_000, 'Food & Groceries'],
      [10_000, 'Household'],
    ]);
    expect(await a.transactions.totals({ from: '2026-11-18', to: '2026-11-19' })).toEqual(before);
    expect(await a.transactions.totals({ from: '2026-11-18', to: '2026-11-19', categoryId: FOOD })).toMatchObject({
      spending: 20_000,
    });
    expect((await a.accounts.get(MOMO))!.balance).toBe(412_400 - 30_000);
    expect(detail?.txn.has_parts).toBe(true);
  });
});

describe('pasting a message', () => {
  const NEW =
    'You have received 45000 RWF from JEAN PAUL HABIMANA (250788123456) on your mobile money account at 2026-11-18 07:30:00. Message from sender: lunch. Your new balance:457400 RWF. Financial Transaction Id: 7712000111.';
  // The same payment as the seeded "Aline Umutoni" one, in Airtel's words.
  const ALINE =
    'You have received RWF 30,000 from ALINE UMUTONI (0788****21) on 15/11/2026 18:05. New balance: RWF 145,000. Ref: 7712093451';

  async function read(d: Awaited<ReturnType<typeof device>>, text: string) {
    const parsed = parseMessage(text)!;
    const account = matchAccount(parsed, await d.accounts.list())!;
    const draft = {
      account_id: account.id,
      kind: parsed.kind,
      amount: parsed.amount,
      fee: parsed.fee,
      occurred_at: parsed.occurred_at,
      category_id: null as string | null,
      counterparty_text: tidyName(parsed.counterparty_text),
    };
    return { draft, message: messageCapture({ text, parsed }, account.currency!) };
  }

  it('recognises a message that was already pasted, even with the details changed', async () => {
    const a = await device();
    const { draft, message } = await read(a, NEW);
    const saved = await a.transactions.createFromMessage(draft, message);
    const again = await a.transactions.findSimilar(
      { ...draft, amount: 1, occurred_at: '2026-01-01T00:00:00.000Z' },
      message,
    );
    expect(again).toMatchObject({ strength: 'certain', existing: { id: saved.id } });
  });

  it('merges into the saved payment: one row, same balance, gaps filled', async () => {
    const a = await device();
    const before = await localBalances(a);
    const count = (await a.transactions.list()).length;
    const { draft, message } = await read(a, ALINE);
    const match = (await a.transactions.findSimilar(draft, message))!;
    expect(match.item.txn.counterparty_text).toBe('Aline Umutoni');

    const merged = await a.transactions.mergeMessage(match.existing.id, draft, message);
    expect(merged).toMatchObject({
      id: match.existing.id,
      category_id: match.existing.category_id,
      source: match.existing.source,
      created_at: match.existing.created_at,
      balance_after: 145_000,
    });
    expect(await a.transactions.list()).toHaveLength(count);
    expect(await localBalances(a)).toEqual(before);
    expect(await a.transactions.messageText([merged.id])).toBe(ALINE);
  });

  it('keeps the text through Undo, and forgets it once the transaction stays deleted', async () => {
    const a = await device();
    const first = await read(a, NEW);
    const saved = await a.transactions.createFromMessage(first.draft, first.message);
    await a.transactions.restore(await a.transactions.remove(saved.id));
    expect(await a.transactions.messageText([saved.id])).toBe(NEW);

    await a.transactions.remove(saved.id);
    const second = await read(a, ALINE);
    await a.transactions.createFromMessage(second.draft, second.message);
    expect(await a.transactions.messageText([saved.id])).toBeNull();
  });

  it('undoes a delete after the same message was saved again, keeping both', async () => {
    const a = await device();
    const draft = { account_id: MOMO, kind: 'out' as const, amount: 700, occurred_at: '2026-11-18T09:00:00.000Z' };
    const message = { source: 'paste' as const, text: 'Paid 700', source_hash: 'message-1' };
    const first = await a.transactions.createFromMessage(draft, message);
    const removed = await a.transactions.remove(first.id);
    const second = await a.transactions.createFromMessage(draft, message);
    await a.transactions.restore(removed);
    expect((await a.transactions.get(first.id))!.txn.source_hash).toBeNull();
    expect((await a.transactions.get(second.id))!.txn.source_hash).toBe('message-1');
    // The database itself refuses to save one message twice.
    await expect(a.transactions.createFromMessage(draft, message)).rejects.toThrow(/UNIQUE/);
  });

  it('tidies names written in capitals', () => {
    expect(tidyName('ALINE UMUTONI')).toBe('Aline Umutoni');
    expect(tidyName('MTN RWANDA LTD')).toBe('MTN Rwanda LTD');
    expect(tidyName('Simba Supermarket')).toBe('Simba Supermarket');
    expect(tidyName('NETFLIX.COM')).toBe('Netflix.com');
    expect(tidyName(undefined)).toBe('');
  });
});

describe('importing a statement', () => {
  const row = (over: Partial<StatementRow> & { source_hash: string }): StatementRow => ({
    kind: 'out',
    amount: 7_700,
    fee: 0,
    occurred_at: '2026-11-10T10:00:00.000Z',
    description: 'Shop',
    ...over,
  });
  const hash = (n: number) => String(n).padStart(64, '0');

  it('adds rows once, skips what is recorded, and holds back possible repeats', async () => {
    const a = await device();
    await a.transactions.create({
      account_id: BK,
      kind: 'out',
      amount: 9_900,
      occurred_at: '2026-11-10T08:00:00.000Z',
    });
    const before = (await a.accounts.get(BK))!.balance;
    const rows = [
      row({ source_hash: hash(1) }),
      // The same amount twice in one day: two payments.
      row({ source_hash: hash(2) }),
      row({ source_hash: hash(3), amount: 9_900 }),
      row({ source_hash: hash(4), amount: 9_900 }),
    ];
    const checked = await a.transactions.checkRows(BK, rows);
    expect(checked.map((r) => r.state)).toEqual(['new', 'new', 'review', 'new']);
    expect(await a.transactions.importRows(BK, checked)).toHaveLength(4);
    // The one to review doesn't count yet.
    expect((await a.accounts.get(BK))!.balance).toBe(before - 7_700 * 2 - 9_900);

    const again = await a.transactions.checkRows(BK, rows);
    expect(again.map((r) => r.state)).toEqual(['recorded', 'recorded', 'recorded', 'recorded']);
    expect(await a.transactions.importRows(BK, again)).toHaveLength(0);
  });

  it("leaves today's balance alone when the payments are older than the account", async () => {
    const a = await device({ now: new Date('2026-11-20T09:00:00.000Z') });
    const acct = await a.accounts.create({ name: 'New bank', type: 'bank', currency: 'RWF', opening_balance: 50_000 });
    const rows = [
      row({ source_hash: hash(1) }),
      row({ source_hash: hash(2), occurred_at: '2026-11-20T10:00:00.000Z' }),
    ];
    await a.transactions.importRows(acct.id, await a.transactions.checkRows(acct.id, rows));
    expect((await a.accounts.get(acct.id))!.balance).toBe(50_000 - 7_700);
    expect((await a.accounts.get(acct.id))!.balance).toBe(50_000 - 7_700);
  });

  it('remembers the columns and account for the same kind of file', async () => {
    const a = await device();
    expect(await a.statementColumns.get(['Date', 'Out'])).toBeNull();
    await a.statementColumns.remember(['Date', 'Out'], { date: 0, out: 1 }, 'acc');
    expect(await a.statementColumns.get(['date', 'out'])).toEqual({ map: { date: 0, out: 1 }, account_id: 'acc' });
  });
});

describe('recording received messages', () => {
  const BK_EN =
    'TRANSFER - EKASH Beneficiary: Aline Umutoni Credited account: 0788123456 Debited account: 100000005521 Amount:RWF 2000.00 Transaction Charge:RWF 20 Event #:FTCM26353AAAAAA1 Status: COMPLETED Date: 2026-11-18 21:16:15.212 Channel:MOBILE Available Balance:RWF 1,237,980 For enquiry call BK:250788143000/4455';
  const BK_FR =
    'Cher/Chère MUTONI KEZA, votre compte ********5521 a été débité de RWF2,000. Réf : FTCM26353AAAAAA1 le 18-11-2026 21:16:16. Description de la transaction : EKASH P2P-NEW APP. Frais de transaction : RWF20. Frais de notification : RWF0. Solde disponible : RWF1,237,980. Pour toute demande d information, appelez BK : 250788143000';
  const sent = (name: string, time: string, balance: string) =>
    `*165*S*1500 RWF transferred to ${name} (250788123456) at 2026-11-18 ${time} .Fee: 100RWF.Balance: ${balance}RWF.Dial *182*1*3# and send money abroad *EN#`;

  const ready = async () => {
    const d = await device();
    const receive = (text: string) =>
      recordReceived(d, { text, source: 'shortcut', receivedAt: new Date('2026-11-18T19:17:00Z') });
    return { ...d, receive };
  };

  it("records BK's two alerts for one transfer once, with the name, whichever comes first", async () => {
    for (const [first, second] of [
      [BK_EN, BK_FR],
      [BK_FR, BK_EN],
    ] as const) {
      const d = await ready();
      const before = (await d.accounts.total()).amount;
      const one = await d.receive(first);
      const two = await d.receive(second);
      expect(one.result).toBe('added');
      expect(two).toEqual({ result: 'merged', id: one.result === 'added' ? one.id : '' });
      const [item] = await d.transactions.list({ q: 'Aline', directions: ['out'] });
      expect(item!.txn).toMatchObject({ source: 'shortcut', status: 'confirmed', amount: 2_000, fee: 20 });
      expect((await d.accounts.total()).amount).toBe(before - 2_020);
    }
  });

  it('records equal amounts to two people on the same day as two payments', async () => {
    const d = await ready();
    expect((await d.receive(sent('Jean MUGABO', '09:53:06', '410800'))).result).toBe('added');
    expect((await d.receive(sent('Alexis KEZA', '19:34:12', '409200'))).result).toBe('added');
    expect((await d.accounts.get(MOMO))!.balance).toBe(412_400 - 3_200);
  });

  it('does not record the same message twice', async () => {
    const d = await ready();
    await d.receive(sent('Jean MUGABO', '09:53:06', '410800'));
    expect((await d.receive(sent('Jean MUGABO', '09:53:06', '410800'))).result).toBe('merged');
    expect((await d.accounts.get(MOMO))!.balance).toBe(412_400 - 1_600);
  });

  it('holds a payment that may already have been added by hand, without counting it', async () => {
    const d = await ready();
    await d.transactions.create({ account_id: MOMO, kind: 'out', amount: 1_500, occurred_at: '2026-11-18T08:00:00Z' });
    expect((await d.receive(sent('Jean MUGABO', '09:53:06', '410800'))).result).toBe('review');
    expect((await d.accounts.get(MOMO))!.balance).toBe(412_400 - 1_500);
  });

  it('waits for a check when the layout or the account is unknown, and ignores the rest', async () => {
    const d = await ready();
    const unknown = 'SACCO: you paid RWF 5,000 to Umoja Shop on 18/11/2026 10:00. Ref: SC12345678';
    expect((await d.receive(unknown)).result).toBe('waiting');
    expect((await d.receive(BK_EN.replace('5521 ', '9999 ').replace('BK:', 'us:'))).result).not.toBe('ignored');
    expect((await d.receive("Y'ello! Need a loan? Get up to 50,000 RWF today.")).result).toBe('ignored');
    expect((await d.receive('Can you send me 5000 RWF?')).result).toBe('ignored');
    expect((await d.receive('Your code is 123456')).result).toBe('ignored');
  });
});

describe('moving money between own accounts', () => {
  const at = '2026-11-18 21:16';
  // The seeded MoMo account ends in 214 and the BK account in 5521.
  const outEn = (phone = '0788123214', name = 'Mutoni Keza') =>
    `TRANSFER - EKASH Beneficiary: ${name} Credited account: ${phone} Debited account: 100000005521 Amount:RWF 2000.00 Transaction Charge:RWF 20 Event #:FTCM26353AAAAAA1 Status: COMPLETED Date: ${at}:15.212 Channel:MOBILE Available Balance:RWF 1,237,980 For enquiry call BK:250788143000/4455`;
  const outFr =
    'Cher/Chère MUTONI KEZA, votre compte ********5521 a été débité de RWF2,000. Réf : FTCM26353AAAAAA1 le 18-11-2026 21:16:16. Description de la transaction : EKASH P2P-NEW APP. Frais de transaction : RWF20. Frais de notification : RWF0. Solde disponible : RWF1,237,980. Pour toute demande d information, appelez BK : 250788143000';
  const into = (account = 'XXXXXXXXX521', name = 'MUTONI KEZA', time = `${at}:33`) =>
    `You have received 2000 RWF from ${name} (*********915) on your mobile money account at ${time}. Message from Sender:${name},AcctId:${account},FSP:Bank of Kigali. Your new balance:414400 RWF. Financial Transaction Id: 32600000006`;

  const ready = async () => {
    const d = await device();
    const before = { totals: await d.transactions.totals(), total: (await d.accounts.total()).amount };
    const receive = (text: string) =>
      recordReceived(d, { text, source: 'shortcut', receivedAt: new Date('2026-11-18T19:17:00Z') });
    const transfers = async () => (await d.transactions.list({ directions: ['transfer'], from: '2026-11-18' })).length;
    return { ...d, before, receive, transfers };
  };
  const orders = (xs: string[]): string[][] =>
    xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));

  it('becomes one transfer, not spending and income, in whatever order the messages arrive', async () => {
    for (const messages of [...orders([outEn(), outFr, into()]), ...orders([outEn(), into()])]) {
      const d = await ready();
      for (const m of messages) expect((await d.receive(m)).result).not.toBe('waiting');
      expect(await d.transfers()).toBe(1);
      const now = await d.transactions.totals();
      expect([now.income, now.spending]).toEqual([d.before.totals.income, d.before.totals.spending]);
      // Both balances moved, and only the fee is gone.
      expect((await d.accounts.get(MOMO))!.balance).toBe(412_400 + 2_000);
      expect((await d.accounts.get(BK))!.balance).toBe(1_240_000 - 2_020);
      expect((await d.accounts.total()).amount).toBe(d.before.total - 20);
    }
  });

  it('shows both messages on the transfer', async () => {
    const d = await ready();
    await d.receive(outEn());
    await d.receive(into());
    const [item] = await d.transactions.list({ directions: ['transfer'], from: '2026-11-18' });
    const text = await d.transactions.messageText([item!.transfer!.out.id, item!.transfer!.in.id]);
    expect(text).toContain('TRANSFER - EKASH');
    expect(text).toContain('You have received');
  });

  it('keeps equal amounts apart when they are different payments', async () => {
    for (const [out, inn] of [
      // Sent to someone else's phone.
      [outEn('0788999888', 'Jean Mugabo'), into('XXXXXXXXX777', 'GRACE UWASE')],
      [outEn('0788999888'), into()],
      // Received from someone else's bank account.
      [outEn(), into('XXXXXXXXX777')],
      // The same day, hours apart.
      [outEn(), into(undefined, undefined, '2026-11-18 23:40:00')],
    ] as const) {
      const d = await ready();
      await d.receive(out);
      await d.receive(inn);
      expect(await d.transfers()).toBe(0);
      expect((await d.transactions.totals()).spending).toBe(d.before.totals.spending + 2_020);
    }
  });

  it('goes by the name when an account has no digits saved, but only within minutes', async () => {
    const plain = into().replace(/,AcctId:.*?FSP:Bank of Kigali/, '');
    for (const [message, linked] of [
      [plain, 1],
      [plain.replace(`${at}:33`, '2026-11-18 21:40:00'), 0],
      [plain.replaceAll('MUTONI KEZA', 'GRACE UWASE'), 0],
    ] as const) {
      const d = await ready();
      await d.accounts.update(MOMO, { number_last: undefined });
      await d.receive(outEn());
      await d.receive(message);
      expect(await d.transfers()).toBe(linked);
    }
  });

  it("holds a bank's own-wallet alert until the wallet's message arrives, then links them", async () => {
    const d = await ready();
    const toWallet =
      'BK: RWF 2,000 transferred from ****5521 to MTN MoMo 0788****214 on 18-Nov-2026 21:16. Ref: FT26316MM09. Fee: RWF 20. Avail. Bal: RWF 1,237,980.';
    expect((await d.receive(toWallet)).result).toBe('waiting');
    await d.receive(into());
    expect((await d.receive(toWallet)).result).toBe('added');
    expect(await d.transfers()).toBe(1);
    // The same alert again changes nothing.
    expect((await d.receive(toWallet)).result).toBe('merged');
    expect((await d.accounts.get(BK))!.balance).toBe(1_240_000 - 2_020);
  });
});

describe('removing an account', () => {
  const AIRTEL = seed.accounts[1]!.id;
  const CASH = seed.accounts[4]!.id;
  const NOVEMBER = { from: '2026-11-01', to: '2026-12-01' };
  const liveRows = (d: Awaited<ReturnType<typeof device>>) =>
    d.store.read<Txn>('SELECT * FROM transactions WHERE deleted_at IS NULL ORDER BY id');
  const without = (balances: Record<string, number>, id: string) =>
    Object.fromEntries(Object.entries(balances).filter(([k]) => k !== id));

  it('keeps its activities and the reports, and brings it back as it was', async () => {
    const d = await device();
    const [before, sums, rows] = [await localBalances(d), await d.transactions.totals(NOVEMBER), await liveRows(d)];

    await d.accounts.archive(MOMO);
    const after = await localBalances(d);
    expect(after.byId).toEqual(without(before.byId, MOMO));
    expect(after.total).toBe(before.total - before.byId[MOMO]!);
    expect((await d.accounts.removed()).map((a) => a.id)).toEqual([MOMO]);
    expect(await d.transactions.totals(NOVEMBER)).toEqual(sums);
    expect(await liveRows(d)).toEqual(rows);
    expect((await d.transactions.list({ accountIds: [MOMO] }))[0]!.account?.name).toBe('MTN MoMo');

    await d.accounts.bringBack(MOMO);
    expect(await localBalances(d)).toEqual(before);
    expect(await d.accounts.removed()).toEqual([]);
  });

  it('deletes its activities but keeps transfers whole, so other balances and the reports stay right', async () => {
    const d = await device();
    const split = await d.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 3_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    await d.transactions.split(split.id, [
      { amount: 1_000, category_id: FOOD },
      { amount: 2_000, category_id: seed.categoryId(5) },
    ]);
    const others = await d.transactions.totals({
      ...NOVEMBER,
      accountIds: seed.accounts.map((a) => a.id).filter((a) => a !== MOMO),
    });
    const [before, rows] = [await localBalances(d), await liveRows(d)];
    const contents = await d.accounts.contents(MOMO);
    expect(contents.shared).toBe(1);
    expect(contents.activities).toBe((await d.transactions.list({ accountIds: [MOMO] })).length);

    const deleted = (await d.accounts.remove(MOMO))!;
    expect((await localBalances(d)).byId).toEqual(without(before.byId, MOMO));
    expect(await d.accounts.get(MOMO)).toBeNull();
    const left = await d.transactions.list({ accountIds: [MOMO] });
    expect(left).toHaveLength(1);
    expect([left[0]!.transfer!.from?.name, left[0]!.transfer!.to?.name]).toEqual(['BK Current', 'MTN MoMo']);
    // The transfer still isn't spending, and the split's parts went with it.
    const sums = await d.transactions.totals(NOVEMBER);
    expect([sums.income, sums.spending]).toEqual([others.income, others.spending]);
    expect(await d.accounts.remove(MOMO)).toBeNull();

    await d.accounts.undoDelete(deleted);
    expect(await localBalances(d)).toEqual(before);
    const plain = (list: Txn[]) => list.map(({ version: _v, updated_at: _u, ...r }) => r);
    expect(plain(await liveRows(d))).toEqual(plain(rows));
  });

  it('does not bring back activities that were deleted before the account', async () => {
    const d = await device();
    const t = await d.transactions.create({
      account_id: CASH,
      kind: 'out',
      amount: 10,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    await d.transactions.remove(t.id);
    await new Promise((r) => setTimeout(r, 5));
    await d.accounts.undoDelete((await d.accounts.remove(CASH))!);
    expect(await d.transactions.get(t.id)).toBeNull();
  });

  it('deletes a kept transfer once the other account is deleted too, and Undo restores both halves', async () => {
    const d = await device();
    await d.accounts.remove(MOMO);
    const before = await localBalances(d);
    const deleted = (await d.accounts.remove(BK))!;
    expect(await d.transactions.list({ accountIds: [MOMO, BK] })).toEqual([]);
    await d.accounts.undoDelete(deleted);
    expect(await localBalances(d)).toEqual(before);
    expect(
      (await d.transactions.list({ accountIds: [BK], directions: ['transfer'] }))[0]!.transfer!.in.account_id,
    ).toBe(MOMO);
  });

  it('works for the only account, and for one with nothing in it', async () => {
    const d = open(nodeDriver());
    const only = await d.accounts.create({ type: 'cash', name: 'Cash', currency: 'RWF', opening_balance: 500 });
    expect(await d.accounts.contents(only.id)).toEqual({ activities: 0, shared: 0 });
    await d.accounts.remove(only.id);
    expect(await d.accounts.list()).toEqual([]);
    expect(await d.accounts.total()).toMatchObject({ amount: 0, counted: 0 });
  });

  it('takes no new activities, but lets saved ones be edited', async () => {
    const d = await device();
    const occurred_at = '2026-11-18T08:00:00Z';
    const mine = await d.transactions.create({ account_id: MOMO, kind: 'out', amount: 100, occurred_at });
    const { group } = await d.transactions.createTransfer({
      from_account_id: BK,
      to_account_id: AIRTEL,
      amount: 100,
      occurred_at,
    });
    await d.accounts.archive(MOMO);
    await d.accounts.remove(AIRTEL);
    for (const account_id of [MOMO, AIRTEL]) {
      await expect(d.transactions.create({ account_id, kind: 'out', amount: 1, occurred_at })).rejects.toThrow(
        /Choose an account/,
      );
    }
    await d.transactions.update(mine.id, { account_id: MOMO, amount: 200 });
    const before = (await d.accounts.get(BK))!.balance;
    await d.transactions.updateTransfer(group, {
      from_account_id: BK,
      to_account_id: AIRTEL,
      amount: 150,
      occurred_at,
    });
    expect((await d.accounts.get(BK))!.balance).toBe(before - 50);
    // Separating it leaves only the half in the account that still exists.
    await d.transactions.separateTransfer(group);
    expect(await d.transactions.list({ accountIds: [AIRTEL] })).toEqual([]);
    expect((await d.accounts.get(BK))!.balance).toBe(before - 50);
  });

  it('ignores its messages, and never puts them in another account', async () => {
    const text =
      'Cher/Chère MUTONI KEZA, votre compte ********5521 a été débité de RWF2,000. Réf : FTCM26353AAAAAA1 le 18-11-2026 21:16:16. Description de la transaction : EKASH P2P-NEW APP. Frais de transaction : RWF20. Frais de notification : RWF0. Solde disponible : RWF1,237,980. Pour toute demande d information, appelez BK : 250788143000';
    const receive = (d: Awaited<ReturnType<typeof device>>) =>
      recordReceived(d, { text, source: 'sms', receivedAt: new Date('2026-11-18T19:17:00Z') });
    for (const how of ['archive', 'remove'] as const) {
      const d = await device();
      await d.accounts[how](BK);
      // Another account at the same bank.
      const other = await d.accounts.create({
        type: 'bank',
        name: 'BK Savings',
        provider: 'bk',
        number_last: '9999',
        currency: 'RWF',
      });
      const rows = await liveRows(d);
      expect((await receive(d)).result).toBe('ignored');
      expect(await liveRows(d)).toEqual(rows);
      expect((await d.accounts.get(other.id))!.balance).toBe(0);
      // The same account, added again.
      const again = await d.accounts.create({
        type: 'bank',
        name: 'BK',
        provider: 'bk',
        number_last: '5521',
        currency: 'RWF',
      });
      const recorded = await receive(d);
      expect(recorded.result).toBe('added');
      expect((await d.accounts.get(again.id))!.balance).toBe(-2_020);
    }
  });
});

describe('new accounts', () => {
  it("opens an account on the user's day, not the UTC day", async () => {
    // 01:13 on 23 December in Kigali is still 22 December in UTC.
    const a = await device({ now: new Date('2026-12-22T23:13:00Z') });
    await a.accounts.create({ name: 'Cash box', type: 'cash', currency: 'RWF', opening_balance: 20_000 });
    const saved = (await a.accounts.list()).find((x) => x.name === 'Cash box');
    expect(saved?.opening_date).toBe('2026-12-23');
  });
});

describe('activity filters and search', () => {
  it('adds up the same totals as the shared ledger rules', async () => {
    const a = await device();
    await a.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 900,
      fee: 20,
      occurred_at: '2026-11-18T09:00:00.000Z',
    });
    const usd = await a.accounts.create({ name: 'Dollars', type: 'bank', currency: 'USD' });
    await a.transactions.create({ account_id: usd.id, kind: 'in', amount: 5, occurred_at: '2026-11-18T09:00:00.000Z' });
    const whole = await a.transactions.create({
      account_id: BK,
      kind: 'out',
      amount: 300,
      occurred_at: '2026-11-18T09:00:00.000Z',
    });
    await a.transactions.split(whole.id, [
      { amount: 100, category_id: FOOD },
      { amount: 200, category_id: seed.categoryId(2) },
    ]);
    const rows = await a.store.read<Txn>(
      `SELECT *, CASE currency WHEN 'RWF' THEN amount END AS amount_base FROM transactions WHERE deleted_at IS NULL`,
    );
    const { income, spending } = await a.transactions.totals();
    expect({ income, spending }).toEqual(totals(rows));
    // Part of a split, found by its category.
    expect((await a.transactions.totals({ categoryId: FOOD })).spending).toBe(100);
  });

  it('filters by direction, account, status and search text', async () => {
    const a = await device();
    const names = async (f: Parameters<typeof a.transactions.list>[0]) =>
      (await a.transactions.list(f)).map((i) => i.txn.counterparty_text);

    expect(await names({ directions: ['transfer'] })).toEqual(['MTN MoMo']);
    expect(await names({ directions: ['in'] })).toEqual(['Inyange Industries', 'Aline Umutoni']);
    expect(await names({ statuses: ['pending_review'] })).toEqual(['Kigali Grocers']);
    expect(await names({ accountIds: [MOMO], directions: ['out'] })).toEqual(['Kigali Grocers', 'MTN Airtime']);
    expect(await names({ q: 'kigali' })).toEqual(['Kigali Grocers']);
    expect(await names({ q: '18,500' })).toEqual(['Kigali Grocers']);
    expect(await names({ q: 'eating' })).toEqual(['Java House']); // by category name
    expect(await names({ sources: ['sms'] })).toEqual(['Aline Umutoni', 'MTN Airtime']);
    expect(await names({ from: '2026-11-16', to: '2026-11-17' })).toEqual(['Inyange Industries', 'SP Nyarutarama']);
  });

  it('totals the month: pending items and the transfer stay out', async () => {
    const a = await device();
    const t = await a.transactions.totals({ from: '2026-11-01', to: '2026-12-01' });
    expect(t).toEqual({ income: 650_000 + 30_000, spending: 22_000 + 14_000 + 5_000, count: 7 });
  });
});
