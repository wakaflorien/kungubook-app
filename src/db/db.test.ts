import { http, HttpResponse } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHandlers, createMockDb, createMockServer, kezaOf, seed, type MockDb } from '../../mocks/node';
import { createApiClient, memoryTokenStore, unwrap } from '../api';
import { createAuthService } from '../lib/auth/auth-service';
import { recordReceived } from '../features/capture/received';
import { messageCapture, tidyName } from '../features/capture/useCapture';
import { matchAccount, parseMessage } from '../lib/parsers';
import type { StatementRow } from '../lib/statements/types';
import { MIGRATIONS } from './driver';
import { createRepositories } from './repositories';
import { createLocalStore } from './store';
import { createSyncEngine } from './sync';
import { nodeDriver } from './testing';

const { server, baseUrl } = createMockServer();
let mock: MockDb;
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
// A fresh server database for every test.
beforeEach(() => {
  mock = createMockDb();
  server.resetHandlers(...createHandlers(baseUrl, mock));
});
afterAll(() => server.close());

const MOMO = '0193a1b2-0000-7000-8000-000000000a01';
const BK = '0193a1b2-0000-7000-8000-000000000a03';
const FOOD = seed.categoryId(1);

/** One phone: its own encrypted-cache stand-in (SQLite in memory), API session and sync engine. */
async function device(clock?: { now: Date }) {
  const tokens = memoryTokenStore();
  const api = createApiClient({ baseUrl, appVersion: '0.1.0', platform: 'ios', tokens });
  await createAuthService(api, tokens).signIn(seed.DEMO_EMAIL, seed.DEMO_PASSWORD);
  const store = createLocalStore(nodeDriver(), clock ? { now: () => clock.now } : {});
  const repos = createRepositories(store, {});
  const sync = createSyncEngine({ store, api });
  return { api, store, sync, ...repos };
}

const offline = () => server.use(http.all(`${baseUrl}/sync/*`, () => HttpResponse.error()));
const online = () => server.resetHandlers(...createHandlers(baseUrl, mock));

const serverBalances = async (api: Awaited<ReturnType<typeof device>>['api']) => {
  const list = await unwrap(api.GET('/accounts'));
  return { total: list.total.amount, byId: Object.fromEntries(list.data.map((a) => [a.id, a.balance])) };
};
const localBalances = async (d: Awaited<ReturnType<typeof device>>) => ({
  total: (await d.accounts.total()).amount,
  byId: Object.fromEntries((await d.accounts.list()).map((a) => [a.id, a.balance])),
});

describe('first sync', () => {
  it('downloads accounts, categories and activity, and Home matches the API', async () => {
    const phone = await device();
    expect(await phone.sync.hasSynced()).toBe(false);
    await phone.sync.sync();

    expect(await phone.sync.hasSynced()).toBe(true);
    expect(await localBalances(phone)).toEqual(await serverBalances(phone.api));
    expect((await phone.accounts.total()).amount).toBe(3_480_000);
    expect(await phone.categories.list('out')).toHaveLength(14);
    expect(await phone.categories.list('in')).toHaveLength(4);

    // 8 rows, but the two legs of the BK → MoMo transfer show as one item.
    const items = await phone.transactions.list();
    expect(items).toHaveLength(7);
    const transfer = items.find((i) => i.transfer)!;
    expect([transfer.transfer!.from?.name, transfer.transfer!.to?.name]).toEqual(['BK Current', 'MTN MoMo']);
    expect(items[0]!.txn.counterparty_text).toBe('Kigali Grocers');
    expect(items[0]!.category?.name).toBe('Food & Groceries');
  });
});

describe('offline changes', () => {
  it('saves offline, then shows on a second phone after reconnecting, with matching balances', async () => {
    const a = await device();
    const b = await device();
    await a.sync.sync();
    await b.sync.sync();

    offline();
    const txn = await a.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 18_500,
      occurred_at: '2026-11-18T08:00:00Z',
      category_id: FOOD,
      counterparty_text: 'Simba Supermarket',
    });
    // The balance moves straight away, before any sync.
    expect((await a.accounts.get(MOMO))!.balance).toBe(412_400 - 18_500);
    await expect(a.sync.sync()).rejects.toMatchObject({ code: 'network' });
    expect(a.sync.status).toMatchObject({ phase: 'offline', unsynced: 1 });

    online();
    await a.sync.sync();
    expect(a.sync.status).toMatchObject({ phase: 'idle', unsynced: 0 });
    await b.sync.sync();

    expect((await b.transactions.get(txn.id))?.txn.counterparty_text).toBe('Simba Supermarket');
    const api = await serverBalances(a.api);
    expect(api.byId[MOMO]).toBe(412_400 - 18_500);
    expect(await localBalances(a)).toEqual(api);
    expect(await localBalances(b)).toEqual(api);
  });

  it('sends nothing for a row created and deleted before it synced', async () => {
    const a = await device();
    await a.sync.sync();
    const t = await a.transactions.create({
      account_id: MOMO,
      kind: 'in',
      amount: 1_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    await a.transactions.update(t.id, { amount: 2_000 });
    expect((await a.store.counts()).unsynced).toBe(1);
    await a.transactions.remove(t.id);
    expect((await a.store.counts()).unsynced).toBe(0);
    expect((await a.accounts.get(MOMO))!.balance).toBe(412_400);
  });

  it('edits and deletes, keeping local and server balances equal', async () => {
    const a = await device();
    await a.sync.sync();
    const t = await a.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 10_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    await a.sync.sync();
    await a.transactions.update(t.id, { amount: 12_000, account_id: BK });
    expect((await localBalances(a)).byId).toMatchObject({ [MOMO]: 412_400, [BK]: 1_240_000 - 12_000 });
    await a.sync.sync();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));

    await a.transactions.remove(t.id);
    await a.sync.sync();
    expect((await serverBalances(a.api)).total).toBe(3_480_000);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
    expect(await a.transactions.get(t.id)).toBeNull();
  });
});

describe('undo delete', () => {
  const serverRow = (id: string) => kezaOf(mock).transactions.find((t) => t.id === id);

  it('restores a synced row: the pending delete merges away, so the balance effect is 0', async () => {
    const a = await device();
    await a.sync.sync();
    const t = await a.transactions.create({
      account_id: MOMO,
      kind: 'out',
      amount: 10_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    await a.sync.sync();
    const before = await localBalances(a);

    const snapshot = await a.transactions.remove(t.id);
    expect(snapshot.map((r) => r.id)).toEqual([t.id]);
    expect((await a.accounts.get(MOMO))!.balance).toBe(before.byId[MOMO]! + 10_000);
    await a.transactions.restore(snapshot);

    expect((await a.transactions.get(t.id))?.txn.deleted_at).toBeNull();
    const outbox = await a.store.outbox(['pending']);
    expect(outbox).toMatchObject([{ row_id: t.id, op: 'upsert', effect: {}, is_new: false }]);
    expect(await a.store.pendingEffects()).toEqual({});
    expect(await localBalances(a)).toEqual(before);

    await a.sync.sync();
    expect(serverRow(t.id)?.deleted_at).toBeNull();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
  });

  it('restores a row deleted before it ever synced, as a new row', async () => {
    const a = await device();
    await a.sync.sync();
    const t = await a.transactions.create({
      account_id: MOMO,
      kind: 'in',
      amount: 1_000,
      occurred_at: '2026-11-18T08:00:00Z',
    });
    const snapshot = await a.transactions.remove(t.id);
    expect((await a.store.counts()).unsynced).toBe(0);
    await a.transactions.restore(snapshot);

    expect(await a.transactions.get(t.id)).not.toBeNull();
    expect(await a.store.outbox(['pending'])).toMatchObject([
      { row_id: t.id, op: 'upsert', effect: { [MOMO]: 1_000 }, is_new: true },
    ]);
    expect((await a.accounts.get(MOMO))!.balance).toBe(412_400 + 1_000);

    await a.sync.sync();
    expect(serverRow(t.id)?.deleted_at).toBeNull();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
  });

  it('restores both legs of a transfer, also after the delete was pushed', async () => {
    const a = await device();
    await a.sync.sync();
    const { out } = await a.transactions.createTransfer({
      from_account_id: BK,
      to_account_id: MOMO,
      amount: 50_000,
      occurred_at: '2026-11-18T09:00:00Z',
    });
    await a.sync.sync();
    const before = await localBalances(a);
    const legs = (await a.transactions.list({ directions: ['transfer'] })).find((i) => i.transfer?.out.id === out.id)!;

    // Undo before the delete is sent: both legs merge to a no-op.
    let snapshot = await a.transactions.remove(out.id);
    expect(snapshot.map((r) => r.id).sort()).toEqual([legs.transfer!.out.id, legs.transfer!.in.id].sort());
    await a.transactions.restore(snapshot);
    expect((await a.store.outbox(['pending'])).map((e) => [e.op, e.effect])).toEqual([
      ['upsert', {}],
      ['upsert', {}],
    ]);
    expect(await a.store.pendingEffects()).toEqual({});
    expect(await localBalances(a)).toEqual(before);
    await a.sync.sync();

    // Undo after the delete reached the server: the upsert brings the rows back there too.
    snapshot = await a.transactions.remove(out.id);
    await a.sync.sync();
    expect(serverRow(out.id)?.deleted_at).toBeTruthy();
    await a.transactions.restore(snapshot);
    await a.sync.sync();
    expect(snapshot.map((r) => serverRow(r.id)?.deleted_at)).toEqual([null, null]);
    expect(await localBalances(a)).toEqual(before);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
  });
});

describe('transfers', () => {
  it('moves money between accounts without changing income or spending', async () => {
    const a = await device();
    await a.sync.sync();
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

    await a.sync.sync();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
    const legs = kezaOf(mock).transactions.filter((t) => t.transfer_group_id === group);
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
    await a.sync.sync();
    expect(kezaOf(mock).transactions.filter((t) => t.transfer_group_id === group && !t.deleted_at)).toHaveLength(0);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
    expect((await serverBalances(a.api)).total).toBe(3_480_000);
  });

  it('server: deleting one leg of a transfer deletes both, so no money appears', async () => {
    const a = await device();
    await a.sync.sync();
    const { out } = await a.transactions.createTransfer({
      from_account_id: BK,
      to_account_id: MOMO,
      amount: 50_000,
      occurred_at: '2026-11-18T09:00:00Z',
    });
    await a.sync.sync();
    // Another client sends a delete for the out leg only.
    await unwrap(
      a.api.POST('/sync/push', {
        body: {
          changes: [
            {
              table: 'transactions',
              op: 'delete',
              row: { id: out.id, version: 1, client_updated_at: new Date().toISOString() },
            },
          ],
        },
      }),
    );
    expect(
      kezaOf(mock).transactions.filter((t) => t.transfer_group_id === out.transfer_group_id && !t.deleted_at),
    ).toHaveLength(0);
    expect((await serverBalances(a.api)).total).toBe(3_480_000);
    await a.sync.sync();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
    expect((await a.transactions.list({ directions: ['transfer'] })).map((i) => i.txn.counterparty_text)).toEqual([
      'MTN MoMo',
    ]); // only the seeded transfer is left
  });

  it('refuses a transfer to the same account', async () => {
    const a = await device();
    await a.sync.sync();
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
    await a.sync.sync();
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

    await a.sync.sync();
    expect(kezaOf(mock).transactions.find((t) => t.id === parent.id)?.has_parts).toBe(true);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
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

  it('saves offline, syncs the details and never sends the text', async () => {
    const a = await device();
    await a.sync.sync();
    offline();
    const { draft, message } = await read(a, NEW);
    expect(await a.transactions.findSimilar(draft, message)).toBeNull();
    const saved = await a.transactions.createFromMessage(draft, message);
    expect((await a.accounts.get(MOMO))!.balance).toBe(412_400 + 45_000);
    expect(await a.transactions.messageText([saved.id])).toBe(NEW);

    // Nothing waiting to be sent carries the message.
    const queued = JSON.stringify(await a.store.outbox(['pending']));
    expect(queued).toContain(message.source_hash);
    expect(queued).not.toContain('Message from sender');
    expect(queued).not.toContain('250788123456');

    online();
    await a.sync.sync();
    const b = await device();
    await b.sync.sync();
    expect((await b.transactions.get(saved.id))!.txn).toMatchObject({
      source: 'paste',
      status: 'confirmed',
      amount: 45_000,
      counterparty_text: 'Jean Paul Habimana',
      reference: '7712000111',
      balance_after: 457_400,
    });
    expect(await b.transactions.messageText([saved.id])).toBeNull();
    // Syncing back doesn't lose it on the phone it was pasted on.
    expect(await a.transactions.messageText([saved.id])).toBe(NEW);
  });

  it('recognises a message that was already pasted, even with the details changed', async () => {
    const a = await device();
    await a.sync.sync();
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
    await a.sync.sync();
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
    await a.sync.sync();
    expect(a.sync.status.rejected).toBe(0);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
  });

  it('keeps the text through Undo, and forgets it once the transaction stays deleted', async () => {
    const a = await device();
    await a.sync.sync();
    const first = await read(a, NEW);
    const saved = await a.transactions.createFromMessage(first.draft, first.message);
    await a.transactions.restore(await a.transactions.remove(saved.id));
    expect(await a.transactions.messageText([saved.id])).toBe(NEW);

    await a.transactions.remove(saved.id);
    const second = await read(a, ALINE);
    await a.transactions.createFromMessage(second.draft, second.message);
    expect(await a.transactions.messageText([saved.id])).toBeNull();
  });

  it('upgrades a database made by the previous version', async () => {
    const driver = nodeDriver();
    await driver.exec(`${MIGRATIONS[0]} PRAGMA user_version = 1;`);
    const store = createLocalStore(driver);
    expect(await store.read('SELECT * FROM raw_messages')).toEqual([]);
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
    await a.sync.sync();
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

    await a.sync.sync();
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
  });

  it("leaves today's balance alone when the payments are older than the account", async () => {
    const a = await device({ now: new Date('2026-11-20T09:00:00.000Z') });
    await a.sync.sync();
    const acct = await a.accounts.create({ name: 'New bank', type: 'bank', currency: 'RWF', opening_balance: 50_000 });
    const rows = [
      row({ source_hash: hash(1) }),
      row({ source_hash: hash(2), occurred_at: '2026-11-20T10:00:00.000Z' }),
    ];
    await a.transactions.importRows(acct.id, await a.transactions.checkRows(acct.id, rows));
    expect((await a.accounts.get(acct.id))!.balance).toBe(50_000 - 7_700);
    await a.sync.sync();
    expect((await a.accounts.get(acct.id))!.balance).toBe(50_000 - 7_700);
    expect(await localBalances(a)).toEqual(await serverBalances(a.api));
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
    await d.sync.sync();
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
    await d.sync.sync();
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

  it('syncs as one transfer, and separating it syncs too', async () => {
    const d = await ready();
    await d.receive(outEn());
    await d.sync.sync();
    await d.receive(into());
    await d.sync.sync();
    expect(d.sync.status.rejected).toBe(0);
    const other = await device();
    await other.sync.sync();
    const [item] = await other.transactions.list({ directions: ['transfer'], from: '2026-11-18' });
    expect([item!.transfer!.from!.id, item!.transfer!.to!.id]).toEqual([BK, MOMO]);
    expect(await localBalances(other)).toEqual(await serverBalances(d.api));

    const balances = await localBalances(d);
    await d.transactions.separateTransfer(item!.txn.transfer_group_id!);
    await d.sync.sync();
    await other.sync.sync();
    expect(await other.transactions.list({ directions: ['transfer'], from: '2026-11-18' })).toEqual([]);
    expect(await localBalances(d)).toEqual(balances);
    expect(await localBalances(other)).toEqual(balances);
    expect((await other.transactions.totals()).spending).toBe(d.before.totals.spending + 2_020);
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

describe('new accounts', () => {
  it("opens an account on the user's day, not the UTC day", async () => {
    // 01:13 on 23 December in Kigali is still 22 December in UTC.
    const a = await device({ now: new Date('2026-12-22T23:13:00Z') });
    await a.accounts.create({ name: 'Cash box', type: 'cash', currency: 'RWF', opening_balance: 20_000 });
    const saved = (await a.accounts.list()).find((x) => x.name === 'Cash box');
    expect(saved?.opening_date).toBe('2026-12-23');
  });
});

describe('conflicts', () => {
  it('keeps the later edit (last write wins) and logs the losing copy', async () => {
    const clockA = { now: new Date('2026-11-18T10:00:00Z') };
    const clockB = { now: new Date('2026-11-18T10:00:00Z') };
    const a = await device(clockA);
    const b = await device(clockB);
    await a.sync.sync();
    await b.sync.sync();
    const id = '0193a1b2-0000-7000-8000-000000000b02'; // SP Nyarutarama

    clockB.now = new Date('2026-11-18T10:05:00Z');
    await b.transactions.update(id, { note: 'Fuel, from B (later)' });
    clockA.now = new Date('2026-11-18T10:01:00Z');
    await a.transactions.update(id, { note: 'Fuel, from A (earlier)' });

    await b.sync.sync();
    await a.sync.sync(); // A's version is stale and its edit older: the server keeps B's.
    expect((await a.transactions.get(id))?.txn.note).toBe('Fuel, from B (later)');
    expect(await a.store.read('SELECT * FROM sync_conflicts')).toHaveLength(1);
    expect(kezaOf(mock).transactions.find((t) => t.id === id)?.note).toBe('Fuel, from B (later)');
  });

  it('marks a change the server refuses, and keeps it for a retry', async () => {
    const a = await device();
    await a.sync.sync();
    await a.transactions.create({ account_id: MOMO, kind: 'out', amount: 1_000, occurred_at: '2026-11-18T08:00:00Z' });
    // The account was deleted on another phone in the meantime.
    Object.assign(
      kezaOf(mock).accounts.find((x) => x.id === MOMO)!,
      { deleted_at: '2026-11-18T07:00:00Z' },
    );
    await a.sync.sync();
    expect(a.sync.status).toMatchObject({ rejected: 1, unsynced: 0 });
    await a.sync.retryRejected();
    expect((await a.store.counts()).unsynced).toBe(1);
  });
});

describe('activity filters and search', () => {
  it('filters by direction, account, status and search text', async () => {
    const a = await device();
    await a.sync.sync();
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
    await a.sync.sync();
    const t = await a.transactions.totals({ from: '2026-11-01', to: '2026-12-01' });
    expect(t).toEqual({ income: 650_000 + 30_000, spending: 22_000 + 14_000 + 5_000, count: 7 });
  });
});
