import { balanceEffect, dayKey, splitProblem, startOfDay, type Totals } from '../lib/ledger';
import { bestDuplicate, findDuplicates, mergeDuplicate, type DuplicateMatch, type MergeRow } from '../lib/dedupe';
import { sameTransfer, type TransferSide } from '../lib/dedupe/transfer';
import { parseMessage } from '../lib/parsers';
import type { ColumnMapping, StatementRow } from '../lib/statements/types';
import { newId } from '../lib/id';
import type { SqlValue } from './driver';
import { fromColumns, type LocalStore, type StoredRow } from './store';
import type { AccountInput, Acct, Category, SavedAcct, Txn, TxnKind, TxnSource, TxnStatus } from './types';

export type * from './types';

/** The Home total, and how many accounts are in it. */
export interface AccountsTotal {
  amount: number;
  currency: string;
  counted: number;
  /** Accounts that should count but are in a currency with no exchange rate. */
  left_out: number;
}

/** What is in an account that someone wants to remove. A transfer counts once. */
export interface AccountContents {
  activities: number;
  /** Transfers with accounts that still exist. They belong to those accounts too, so deleting this one keeps them. */
  shared: number;
}

/** What `accounts.undoDelete` needs. */
export interface DeletedAccount {
  id: string;
  deleted_at: string;
}

/** Fields a person can set on an income or expense. */
export interface TransactionDraft {
  account_id: string;
  kind: TxnKind;
  amount: number;
  fee?: number;
  occurred_at: string;
  category_id?: string | null;
  counterparty_text?: string;
  note?: string;
  reference?: string;
  status?: TxnStatus;
}

/** What a provider message adds to the transaction saved from it (US-09). */
export interface MessageCapture {
  source: 'paste' | 'shortcut' | 'sms';
  /** Kept in `raw_messages` on this phone only; never on the transaction itself. */
  text: string;
  source_hash: string;
  reference?: string;
  /** Only when the message and the account use the same currency. */
  balance_after?: number;
}

/** What importing a statement row would do (US-10). `review`: it may repeat a saved transaction. */
export type ImportState = 'new' | 'recorded' | 'review';
export interface CheckedRow extends StatementRow {
  state: ImportState;
}

/** A saved transaction that looks like the one being added. */
export interface SimilarTransaction extends DuplicateMatch<Txn> {
  item: TransactionItem;
}

export interface TransferDraft {
  from_account_id: string;
  to_account_id: string;
  amount: number;
  /** Only when the accounts use different currencies. */
  received_amount?: number;
  fee?: number;
  occurred_at: string;
  note?: string;
}

export interface SplitPart {
  amount: number;
  category_id: string;
  note?: string;
}

/** Activity filters (screen 04). Empty lists mean "any". */
export interface TransactionFilter {
  /** Days, `YYYY-MM-DD`, in the user's time zone; `to` is exclusive. */
  from?: string;
  to?: string;
  directions?: readonly ('in' | 'out' | 'transfer')[];
  accountIds?: readonly string[];
  sources?: readonly TxnSource[];
  statuses?: readonly TxnStatus[];
  categoryId?: string;
  q?: string;
  limit?: number;
}

/** One Activity row: a transaction, or both legs of a transfer shown as one. */
export interface TransactionItem {
  txn: Txn;
  category: Category | null;
  account: SavedAcct | null;
  /** Set for transfers: the two legs. */
  transfer: { out: Txn; in: Txn; from: SavedAcct | null; to: SavedAcct | null } | null;
}

export class ValidationError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

const live = <T extends { deleted_at?: string | null }>(r: T | null): r is T => !!r && !r.deleted_at;

export function createRepositories(store: LocalStore, opts: { timeZone?: () => string; baseCurrency?: () => string }) {
  const tz = () => opts.timeZone?.() ?? 'Africa/Kigali';
  const base = () => opts.baseCurrency?.() ?? 'RWF';

  /** An amount in the main currency, or null when it is in another one. */
  const inBase = (amount: number, currency: string | undefined) => (currency === base() ? amount : null);

  // ------------------------------------------------------------------ accounts
  /** Opening balance plus the confirmed transactions, with the rules of `balanceEffect` (docs/05 §4). */
  async function withBalances(where: string, params: readonly SqlValue[] = []): Promise<Acct[]> {
    const rows = await store.read<{ moved: number }>(
      `SELECT a.*, COALESCE(SUM(CASE t.kind WHEN 'in' THEN t.amount ELSE -(t.amount + t.fee) END), 0) AS moved
       FROM accounts a
       LEFT JOIN transactions t ON t.account_id = a.id AND t.deleted_at IS NULL AND t.status != 'pending_review'
         AND t.split_parent_id IS NULL
       WHERE a.deleted_at IS NULL AND ${where}
       GROUP BY a.id ORDER BY a.sort_order, a.rowid`,
      params,
    );
    return rows.map((r) => {
      const a = fromColumns<SavedAcct>('accounts', r);
      const balance = (a.opening_balance ?? 0) + r.moved;
      return { ...a, balance, balance_base: inBase(balance, a.currency) };
    });
  }

  /** Matches transfers (`t`) whose other half is in another account that still exists. Takes the account's id. */
  const SHARED = `EXISTS (
    SELECT 1 FROM transactions o JOIN accounts oa ON oa.id = o.account_id
    WHERE o.transfer_group_id = t.transfer_group_id AND o.deleted_at IS NULL AND o.account_id != ?
      AND oa.deleted_at IS NULL)`;

  const accounts = {
    async list(): Promise<Acct[]> {
      return withBalances('a.archived = 0');
    },

    /** Accounts removed with their activities kept. They can be brought back. */
    async removed(): Promise<Acct[]> {
      return withBalances('a.archived = 1');
    },

    /** Every account no longer in use, deleted ones included, to recognise messages that still arrive for them. */
    async gone(): Promise<SavedAcct[]> {
      const rows = await store.read<object>('SELECT * FROM accounts WHERE archived = 1 OR deleted_at IS NOT NULL');
      return rows.map((r) => fromColumns<SavedAcct>('accounts', r));
    },

    async get(id: string): Promise<Acct | null> {
      return (await withBalances('a.id = ?', [id]))[0] ?? null;
    },

    /** The Home total: accounts included in the total, in the main currency. */
    async total(): Promise<AccountsTotal> {
      const included = (await accounts.list()).filter((a) => a.include_in_total !== false);
      const known = included.flatMap((a) => (a.balance_base === null ? [] : [a.balance_base]));
      return {
        amount: known.reduce((sum, b) => sum + b, 0),
        currency: base(),
        counted: known.length,
        left_out: included.length - known.length,
      };
    },

    async create(input: AccountInput & { id?: string; name: string; type: Acct['type']; currency: string }) {
      const now = store.now();
      const id = input.id ?? newId();
      const existing = await accounts.list();
      const row = {
        include_in_total: true,
        archived: false,
        sort_order: existing.length,
        // Today where the user is, not in UTC: just after midnight in Kigali it's still yesterday in UTC.
        opening_date: dayKey(now, tz()),
        ...input,
        id,
        name: input.name.trim(),
        opening_balance: input.opening_balance ?? 0,
        last_reported_balance: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      };
      await store.write(() => store.putRow('accounts', row));
      return (await accounts.get(id))!;
    },

    async update(id: string, patch: AccountInput) {
      await store.write(async () => {
        const current = await store.getRow<SavedAcct & StoredRow>('accounts', id);
        if (!live(current)) throw new ValidationError('This account was deleted');
        await saveAccount({ ...current, ...patch, id });
      });
      return (await accounts.get(id))!;
    },

    async contents(id: string): Promise<AccountContents> {
      const [r] = await store.read<AccountContents>(
        `SELECT COUNT(*) AS activities, COALESCE(SUM(${SHARED}), 0) AS shared
         FROM transactions t WHERE t.account_id = ? AND t.deleted_at IS NULL AND t.split_parent_id IS NULL`,
        [id, id],
      );
      return r!;
    },

    /** Takes the account off the list and out of the total. Its activities stay, in Activity and in the reports. */
    archive: (id: string) => accounts.update(id, { archived: true }),
    bringBack: (id: string) => accounts.update(id, { archived: false }),

    /**
     * Deletes the account and its activities. Transfers with accounts that still exist stay whole: without them those
     * balances would change, and half a transfer would count as spending or income.
     * Returns what `undoDelete` needs, or null if it was already deleted.
     */
    async remove(id: string): Promise<DeletedAccount | null> {
      return store.write(async () => {
        const account = await store.getRow<SavedAcct & StoredRow>('accounts', id);
        if (!live(account)) return null;
        const now = store.now();
        // Also the other half of a transfer that was kept only for this account.
        await store.driver.run(
          `UPDATE transactions AS t SET deleted_at = ?, updated_at = ?, version = version + 1
           WHERE t.deleted_at IS NULL AND NOT ${SHARED} AND (t.account_id = ? OR t.transfer_group_id IN (
             SELECT transfer_group_id FROM transactions
             WHERE account_id = ? AND transfer_group_id IS NOT NULL AND deleted_at IS NULL))`,
          [now, now, id, id, id],
        );
        await saveAccount({ ...account, deleted_at: now });
        return { id, deleted_at: now };
      });
    },

    /** Undo for `remove`: brings back the account and exactly the activities deleted with it. */
    async undoDelete({ id, deleted_at }: DeletedAccount) {
      await store.write(async () => {
        const account = await store.getRow<SavedAcct & StoredRow>('accounts', id);
        if (account?.deleted_at !== deleted_at) return;
        await store.driver.run(
          `UPDATE transactions SET deleted_at = NULL, updated_at = ?, version = version + 1
           WHERE deleted_at = ? AND (account_id = ? OR transfer_group_id IN (
             SELECT transfer_group_id FROM transactions
             WHERE account_id = ? AND transfer_group_id IS NOT NULL AND deleted_at = ?))`,
          [store.now(), deleted_at, id, id, deleted_at],
        );
        await saveAccount({ ...account, deleted_at: null });
      });
    },
  };

  /** Writes a changed account. Must run inside `store.write`. */
  const saveAccount = (a: SavedAcct & StoredRow) =>
    store.putRow('accounts', { ...a, updated_at: store.now(), version: (a.version ?? 0) + 1 });

  // ------------------------------------------------------------------ categories
  const categories = {
    async list(direction?: TxnKind): Promise<Category[]> {
      const rows = await store.read<object>(
        `SELECT * FROM categories WHERE deleted_at IS NULL ${direction ? 'AND direction = ?' : ''}
         ORDER BY sort_order, name`,
        direction ? [direction] : [],
      );
      return rows.map((r) => fromColumns<Category>('categories', r));
    },
  };

  // ------------------------------------------------------------------ transactions
  const toTxn = (raw: object): Txn & StoredRow => {
    const t = fromColumns<Txn & StoredRow>('transactions', raw);
    return { ...t, amount_base: inBase(t.amount, t.currency) };
  };

  /** Transactions from a query that selects their columns. */
  const readTxns = async (sql: string, params?: readonly SqlValue[]) =>
    (await store.read<object>(sql, params)).map(toTxn);

  const getTxn = async (id: string) => (await readTxns('SELECT * FROM transactions WHERE id = ?', [id]))[0] ?? null;

  /** An account to record in. A removed one only works for an activity that is already in it (`current`). */
  async function accountOrThrow(id: string, current: readonly string[] = []) {
    const a = await store.getRow<SavedAcct & StoredRow>('accounts', id);
    if (a && current.includes(id)) return a;
    if (!live(a) || a.archived) throw new ValidationError('Choose an account', 'account_id');
    return a;
  }

  function checkAmount(amount: number, field = 'amount') {
    if (!Number.isInteger(amount) || amount < 1) throw new ValidationError('Enter an amount', field);
  }

  /** Writes a transaction, new or changed. Must run inside `store.write`. */
  async function save(t: Txn): Promise<Txn> {
    const row = { ...t, updated_at: store.now(), version: (t.version ?? 0) + 1 };
    await store.putRow('transactions', row as Txn & StoredRow);
    return row;
  }

  const remove = (t: Txn) => save({ ...t, deleted_at: store.now() });

  async function newRow(d: TransactionDraft, extra: Partial<Txn> = {}): Promise<Txn> {
    const account = await accountOrThrow(d.account_id);
    checkAmount(d.amount);
    const now = store.now();
    return {
      id: newId(),
      account_id: d.account_id,
      kind: d.kind,
      amount: d.amount,
      currency: account.currency ?? base(),
      amount_base: inBase(d.amount, account.currency ?? base()),
      fee: d.fee ?? 0,
      occurred_at: d.occurred_at,
      status: d.status ?? 'confirmed',
      source: 'manual',
      category_id: d.category_id ?? null,
      counterparty_text: d.counterparty_text?.trim() || undefined,
      note: d.note?.trim() || undefined,
      reference: d.reference?.trim() || undefined,
      transfer_group_id: null,
      split_parent_id: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 0,
      ...extra,
    };
  }

  const capturedFields = ({ source, source_hash, reference, balance_after }: MessageCapture): Partial<Txn> => ({
    source,
    source_hash,
    ...(reference ? { reference } : {}),
    ...(balance_after !== undefined ? { balance_after } : {}),
  });

  /** Keeps the message text next to its transaction. Must run inside `store.write`. */
  async function saveText(txnId: string, text: string) {
    // Forget the texts of deleted transactions. Not done on delete, so Undo keeps them.
    await store.driver.run(
      'DELETE FROM raw_messages WHERE txn_id NOT IN (SELECT id FROM transactions WHERE deleted_at IS NULL)',
    );
    await store.driver.run('INSERT OR IGNORE INTO raw_messages (txn_id, text, created_at) VALUES (?, ?, ?)', [
      txnId,
      text,
      store.now(),
    ]);
  }

  /**
   * The balance entered when an account was added already includes everything before it. Taking older payments off the
   * opening balance keeps today's balance the same. Must run inside `store.write`.
   */
  async function keepBalances(added: readonly Txn[]) {
    for (const id of new Set(added.map((t) => t.account_id))) {
      const account = await store.getRow<SavedAcct & StoredRow>('accounts', id);
      if (!account?.opening_date) continue;
      const createdAt = account.created_at;
      const since =
        createdAt && dayKey(createdAt, tz()) === account.opening_date
          ? Date.parse(createdAt)
          : Date.parse(startOfDay(account.opening_date, tz()));
      const older = added.filter((t) => t.account_id === id && Date.parse(t.occurred_at) < since);
      const change = older.reduce((sum, t) => sum + (balanceEffect(t)[id] ?? 0), 0);
      if (change) await saveAccount({ ...account, opening_balance: (account.opening_balance ?? 0) - change });
    }
  }

  /** What `sameTransfer` compares: the row, plus the digits in its message. Only this phone has the message text. */
  async function transferSide(t: Pick<Txn, 'account_id' | 'occurred_at' | 'counterparty_text'>, text?: string) {
    const parsed = text ? parseMessage(text) : null;
    const side: TransferSide = {
      occurred_at: t.occurred_at,
      counterparty_text: t.counterparty_text,
      other_phone: parsed?.other_phone,
      other_account: parsed?.other_account,
      account: (await store.getRow<SavedAcct & StoredRow>('accounts', t.account_id)) ?? {},
    };
    return side;
  }

  /** The other half of a move between the user's own accounts, when both came from messages. */
  async function otherLeg(
    t: Pick<Txn, 'account_id' | 'kind' | 'amount' | 'currency' | 'occurred_at' | 'counterparty_text'>,
    text: string,
  ): Promise<Txn | null> {
    const at = Date.parse(t.occurred_at);
    const twoHours = 2 * 3_600_000;
    const rows = await store.read<{ message_text: string | null }>(
      `SELECT t.*, r.text AS message_text FROM transactions t LEFT JOIN raw_messages r ON r.txn_id = t.id
       WHERE t.deleted_at IS NULL AND t.transfer_group_id IS NULL AND t.split_parent_id IS NULL
         AND t.status = 'confirmed' AND t.kind = ? AND t.account_id != ? AND t.occurred_at BETWEEN ? AND ?
         AND t.source_hash IS NOT NULL`,
      [
        t.kind === 'in' ? 'out' : 'in',
        t.account_id,
        new Date(at - twoHours).toISOString(),
        new Date(at + twoHours).toISOString(),
      ],
    );
    const side = await transferSide(t, text);
    const found: Txn[] = [];
    for (const r of rows) {
      const other = toTxn(r);
      if (other.amount !== t.amount || other.currency !== t.currency || other.has_parts) continue;
      const otherSide = await transferSide(other, r.message_text ?? undefined);
      if (t.kind === 'out' ? sameTransfer(side, otherSide) : sameTransfer(otherSide, side)) found.push(other);
    }
    const gap = (x: Txn) => Math.abs(Date.parse(x.occurred_at) - at);
    return found.sort((a, b) => gap(a) - gap(b))[0] ?? null;
  }

  /** Links a row just read from a message to its other half, if that one is saved. Must run inside `store.write`. */
  async function linkOtherLeg(t: Txn, text: string): Promise<Txn> {
    if (t.transfer_group_id || t.has_parts || t.status !== 'confirmed') return t;
    const other = await otherLeg(t, text);
    if (!other) return t;
    // Transfers have no category.
    const linked = { transfer_group_id: newId(), category_id: null };
    await save({ ...other, ...linked });
    return save({ ...t, ...linked });
  }

  async function itemsFor(rows: Txn[]): Promise<TransactionItem[]> {
    const [accts, cats] = await Promise.all([
      store.read<object>('SELECT * FROM accounts'),
      store.read<object>('SELECT * FROM categories'),
    ]);
    const accountById = new Map(accts.map((r) => fromColumns<SavedAcct>('accounts', r)).map((a) => [a.id ?? '', a]));
    const categoryById = new Map(cats.map((r) => fromColumns<Category>('categories', r)).map((c) => [c.id, c]));

    // Both legs of a transfer become one item (placed where the first leg appears).
    const groups = new Map<string, Txn[]>();
    for (const t of rows)
      if (t.transfer_group_id) groups.set(t.transfer_group_id, [...(groups.get(t.transfer_group_id) ?? []), t]);
    const missing = [...groups.entries()].filter(([, legs]) => legs.length < 2).map(([g]) => g);
    if (missing.length) {
      const extra = await readTxns(
        `SELECT * FROM transactions WHERE deleted_at IS NULL AND transfer_group_id IN (${missing.map(() => '?').join(',')})`,
        missing,
      );
      for (const t of extra) {
        const legs = groups.get(t.transfer_group_id!)!;
        if (!legs.some((l) => l.id === t.id)) legs.push(t);
      }
    }

    const seen = new Set<string>();
    const items: TransactionItem[] = [];
    for (const t of rows) {
      const g = t.transfer_group_id;
      if (g) {
        if (seen.has(g)) continue;
        seen.add(g);
        const legs = groups.get(g)!;
        const out = legs.find((l) => l.kind === 'out') ?? t;
        const inn = legs.find((l) => l.kind === 'in') ?? t;
        items.push({
          txn: out,
          category: null,
          account: accountById.get(out.account_id) ?? null,
          transfer: {
            out,
            in: inn,
            from: accountById.get(out.account_id) ?? null,
            to: accountById.get(inn.account_id) ?? null,
          },
        });
      } else {
        items.push({
          txn: t,
          category: (t.category_id && categoryById.get(t.category_id)) || null,
          account: accountById.get(t.account_id) ?? null,
          transfer: null,
        });
      }
    }
    return items;
  }

  function where(f: TransactionFilter, withParts = false): { sql: string; params: SqlValue[] } {
    const clauses = ['t.deleted_at IS NULL', ...(withParts ? [] : ['t.split_parent_id IS NULL'])];
    const params: SqlValue[] = [];
    if (f.from) {
      clauses.push('t.occurred_at >= ?');
      params.push(startOfDay(f.from, tz()));
    }
    if (f.to) {
      clauses.push('t.occurred_at < ?');
      params.push(startOfDay(f.to, tz()));
    }
    if (f.directions?.length) {
      const parts: string[] = [];
      if (f.directions.includes('transfer')) parts.push('t.transfer_group_id IS NOT NULL');
      const kinds = f.directions.filter((d): d is 'in' | 'out' => d !== 'transfer');
      if (kinds.length) {
        parts.push(`(t.transfer_group_id IS NULL AND t.kind IN (${kinds.map(() => '?').join(',')}))`);
        params.push(...kinds);
      }
      clauses.push(`(${parts.join(' OR ')})`);
    }
    if (f.accountIds?.length) {
      clauses.push(`t.account_id IN (${f.accountIds.map(() => '?').join(',')})`);
      params.push(...f.accountIds);
    }
    if (f.sources?.length) {
      clauses.push(`t.source IN (${f.sources.map(() => '?').join(',')})`);
      params.push(...f.sources);
    }
    if (f.statuses?.length) {
      clauses.push(`t.status IN (${f.statuses.map(() => '?').join(',')})`);
      params.push(...f.statuses);
    }
    if (f.categoryId) {
      clauses.push('t.category_id = ?');
      params.push(f.categoryId);
    }
    const q = f.q
      ?.trim()
      .toLowerCase()
      .replace(/[,\s]+/g, ' ');
    if (q) {
      // "18,500" and "18500" both find RWF 18,500.
      const digits = q.replace(/[^\d]/g, '');
      clauses.push(`(t.search LIKE ? OR c.search LIKE ?${digits ? ' OR t.search LIKE ?' : ''})`);
      params.push(`%${q}%`, `%${q}%`, ...(digits ? [`%${digits}%`] : []));
    }
    return { sql: clauses.join(' AND '), params };
  }

  const transactions = {
    /** Activity: newest first, transfers shown once. */
    async list(f: TransactionFilter = {}): Promise<TransactionItem[]> {
      const { sql, params } = where(f);
      const rows = await readTxns(
        `SELECT t.* FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
         WHERE ${sql} ORDER BY t.occurred_at DESC, t.rowid DESC LIMIT ?`,
        [...params, f.limit ?? 1000],
      );
      return itemsFor(rows);
    },

    /** Income and spending for the filter (transfers and pending items excluded; split parts used). */
    async totals(f: TransactionFilter = {}): Promise<Totals & { count: number }> {
      // Parts carry their parent's account, direction, status and date, so the filter applies to them directly.
      const { sql, params } = where(f, true);
      // Added up by SQLite with the rules of `totals` in lib/ledger: a year can hold thousands of rows.
      const counted = `t.status != 'pending_review' AND t.transfer_group_id IS NULL AND NOT t.has_parts AND t.currency = ?`;
      const [r] = await store.read<Totals & { count: number }>(
        `SELECT
           COALESCE(SUM(CASE WHEN ${counted} AND t.kind = 'in' THEN t.amount END), 0) AS income,
           COALESCE(SUM(CASE WHEN ${counted} AND t.kind = 'out' THEN t.amount + t.fee END), 0) AS spending,
           COUNT(DISTINCT CASE WHEN t.split_parent_id IS NULL THEN COALESCE(t.transfer_group_id, t.id) END) AS count
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE ${sql}`,
        [base(), base(), ...params],
      );
      return r!;
    },

    async get(id: string) {
      const t = await getTxn(id);
      if (!live(t)) return null;
      const [item] = await itemsFor([t]);
      const parts = t.has_parts
        ? await itemsFor(
            await readTxns(
              'SELECT * FROM transactions WHERE split_parent_id = ? AND deleted_at IS NULL ORDER BY rowid',
              [id],
            ),
          )
        : [];
      return { ...item!, parts };
    },

    async create(d: TransactionDraft) {
      const row = await newRow(d);
      return store.write(() => save(row));
    },

    /** Saves a transaction read from a message, and keeps the message text on this phone. */
    async createFromMessage(d: TransactionDraft, message: MessageCapture) {
      const row = await newRow(d, capturedFields(message));
      return store.write(async () => {
        const saved = await save(row);
        await saveText(row.id, message.text);
        return linkOtherLeg(saved, message.text);
      });
    },

    /** Whether the other half of this message's transfer is already saved, so saving it will link the two. */
    async hasOtherLeg(d: TransactionDraft, text: string) {
      return !!(await otherLeg(await newRow(d), text));
    },

    /**
     * Undoes a wrong link: the two legs become an expense and an income again. Balances don't change.
     * A leg in a deleted account was only kept for the other one, so it goes.
     */
    async separateTransfer(groupId: string) {
      await store.write(async () => {
        const legs = await readTxns('SELECT * FROM transactions WHERE transfer_group_id = ? AND deleted_at IS NULL', [
          groupId,
        ]);
        for (const t of legs) {
          const account = await store.getRow<SavedAcct & StoredRow>('accounts', t.account_id);
          if (live(account)) await save({ ...t, transfer_group_id: null });
          else await remove(t);
        }
      });
    },

    /** The saved transaction most like this one, if any (US-12). Checked before saving. */
    async findSimilar(
      d: Pick<TransactionDraft, 'account_id' | 'kind' | 'amount' | 'occurred_at' | 'counterparty_text'>,
      message: Pick<MessageCapture, 'source_hash' | 'reference'>,
    ): Promise<SimilarTransaction | null> {
      const at = Date.parse(d.occurred_at);
      const twoDays = 2 * 86_400_000;
      const rows = await readTxns(
        `SELECT * FROM transactions WHERE deleted_at IS NULL AND split_parent_id IS NULL AND (
           (occurred_at >= ? AND occurred_at <= ?)
           OR source_hash = ?
           OR upper(reference) = ?)`,
        [
          new Date(at - twoDays).toISOString(),
          new Date(at + twoDays).toISOString(),
          message.source_hash,
          (message.reference ?? '').trim().toUpperCase() || null,
        ],
      );
      const match = bestDuplicate({ ...d, reference: message.reference, source_hash: message.source_hash }, rows, tz());
      if (!match) return null;
      const [item] = await itemsFor([match.existing]);
      return { ...match, item: item! };
    },

    /**
     * Compares statement rows with what's saved in the account (US-10, US-12). Each saved transaction answers for one
     * row only, so two equal payments on one day aren't both taken for the same one.
     */
    async checkRows(accountId: string, rows: readonly StatementRow[]): Promise<CheckedRow[]> {
      if (!rows.length) return [];
      const times = rows.map((r) => Date.parse(r.occurred_at));
      const twoDays = 2 * 86_400_000;
      const saved = await readTxns(
        `SELECT * FROM transactions WHERE deleted_at IS NULL AND split_parent_id IS NULL AND account_id = ?
         AND occurred_at BETWEEN ? AND ?`,
        [
          accountId,
          new Date(times.reduce((a, b) => Math.min(a, b)) - twoDays).toISOString(),
          new Date(times.reduce((a, b) => Math.max(a, b)) + twoDays).toISOString(),
        ],
      );
      const taken = new Set<string>();
      const states: ImportState[] = rows.map(() => 'new');
      // Certain matches first, so a weaker one never takes the transaction another row belongs to.
      for (const certain of [true, false]) {
        for (const [i, r] of rows.entries()) {
          if (states[i] !== 'new') continue;
          const match = findDuplicates({ ...r, account_id: accountId }, saved, tz()).find(
            // Rows of an earlier import were told apart already.
            (m) => !taken.has(m.existing.id) && (certain ? m.strength === 'certain' : m.existing.source !== 'import'),
          );
          if (!match) continue;
          taken.add(match.existing.id);
          states[i] = certain ? 'recorded' : 'review';
        }
      }
      return rows.map((r, i) => ({ ...r, state: states[i]! }));
    },

    /** Saves statement rows, all or none. Rows to review are pending: they don't count until confirmed. */
    async importRows(accountId: string, rows: readonly CheckedRow[]) {
      const drafts = await Promise.all(
        rows
          .filter((r) => r.state !== 'recorded')
          .map((r) =>
            newRow(
              {
                account_id: accountId,
                kind: r.kind,
                amount: r.amount,
                fee: r.fee,
                occurred_at: r.occurred_at,
                counterparty_text: r.description.slice(0, 120),
                reference: r.reference,
                status: r.state === 'review' ? 'pending_review' : 'confirmed',
              },
              {
                source: 'import',
                source_hash: r.source_hash,
                ...(r.balance_after === undefined ? {} : { balance_after: r.balance_after }),
              },
            ),
          ),
      );
      await store.write(async () => {
        for (const row of drafts) await save(row);
        await keepBalances(drafts);
      });
      return drafts;
    },

    /** Saves payments read from screenshots, all or none. */
    async createFromMessages(items: readonly { draft: TransactionDraft; message: MessageCapture }[]) {
      const rows = await Promise.all(items.map((i) => newRow(i.draft, capturedFields(i.message))));
      await store.write(async () => {
        for (const [i, row] of rows.entries()) {
          const saved = await save(row);
          await saveText(row.id, items[i]!.message.text);
          await linkOtherLeg(saved, items[i]!.message.text);
        }
        await keepBalances(rows);
      });
      return rows;
    },

    /** Whether anything was recorded this way. */
    async hasSource(...sources: TxnSource[]) {
      const rows = await store.read<{ n: number }>(
        `SELECT 1 AS n FROM transactions WHERE deleted_at IS NULL AND source IN (${sources.map(() => '?').join(', ')}) LIMIT 1`,
        sources,
      );
      return rows.length > 0;
    },

    /** Merges a message into a saved transaction instead of adding a second one: fills its gaps, changes nothing else. */
    async mergeMessage(id: string, d: TransactionDraft, message: MessageCapture) {
      return store.write(async () => {
        const before = await getTxn(id);
        if (!live(before)) throw new ValidationError('This transaction was deleted');
        const incoming = await newRow(d, {
          ...capturedFields(message),
          // The saved one is always the one to keep, whatever this phone's clock says.
          created_at: '9999-12-31T00:00:00.000Z',
        });
        // Transfers have no category, and a split's categories are on its parts.
        if (before.transfer_group_id || before.has_parts) incoming.category_id = null;
        if (before.kind !== incoming.kind || before.currency !== incoming.currency) {
          incoming.fee = 0;
          incoming.balance_after = null;
        }
        const { kept } = mergeDuplicate(before as unknown as MergeRow, incoming as unknown as MergeRow, store.now());
        const after = await save(kept as unknown as Txn);
        await saveText(id, message.text);
        return linkOtherLeg(after, message.text);
      });
    },

    /** The message a transaction was read from, or both for a transfer, if they were read on this phone. */
    async messageText(ids: readonly string[]): Promise<string | null> {
      const rows = await store.read<{ text: string }>(
        `SELECT text FROM raw_messages WHERE txn_id IN (${ids.map(() => '?').join(', ')}) ORDER BY created_at, rowid`,
        ids,
      );
      return rows.map((r) => r.text).join('\n\n') || null;
    },

    async update(id: string, patch: Partial<TransactionDraft>) {
      return store.write(async () => {
        const before = await getTxn(id);
        if (!live(before)) throw new ValidationError('This transaction was deleted');
        if (before.transfer_group_id) throw new ValidationError('Edit the transfer instead');
        if (patch.amount !== undefined) checkAmount(patch.amount);
        const account = patch.account_id ? await accountOrThrow(patch.account_id, [before.account_id]) : null;
        const after = await save({
          ...before,
          ...patch,
          ...(account ? { currency: account.currency } : {}),
          counterparty_text: (patch.counterparty_text ?? before.counterparty_text)?.trim() || undefined,
          note: (patch.note ?? before.note)?.trim() || undefined,
        });
        // Parts follow their parent's account, direction and status.
        if (before.has_parts) {
          const parts = await readTxns('SELECT * FROM transactions WHERE split_parent_id = ? AND deleted_at IS NULL', [
            id,
          ]);
          for (const p of parts) {
            await save({ ...p, account_id: after.account_id, kind: after.kind, status: after.status });
          }
        }
        return after;
      });
    },

    /** Moves a pending (review) item into the totals. */
    confirm: (id: string) => transactions.update(id, { status: 'confirmed' }),

    /**
     * Deletes a transaction, both legs of a transfer, or a split parent with its parts.
     * Returns the rows as they were (the item first), for `restore` (Undo).
     */
    async remove(id: string): Promise<Txn[]> {
      return store.write(async () => {
        const t = await getTxn(id);
        if (!live(t)) return [];
        const related = await readTxns(
          `SELECT * FROM transactions WHERE deleted_at IS NULL AND id != ? AND
           ((transfer_group_id IS NOT NULL AND transfer_group_id = ?) OR split_parent_id = ?)`,
          [id, t.transfer_group_id ?? null, id],
        );
        for (const r of related) await remove(r);
        await remove(t);
        return [t, ...related];
      });
    },

    /** Undo for `remove`: puts the rows back as they were. */
    async restore(snapshot: readonly Txn[]) {
      await store.write(async () => {
        for (const s of snapshot) {
          const current = await getTxn(s.id);
          if (current && !current.deleted_at) continue;
          // The same message may have been saved again since. Both stay, and the newer one keeps the mark.
          const again =
            s.source_hash &&
            (await readTxns(
              `SELECT * FROM transactions WHERE source_hash = ? AND account_id = ? AND id != ?
               AND deleted_at IS NULL AND split_parent_id IS NULL`,
              [s.source_hash, s.account_id, s.id],
            ));
          await save({
            ...s,
            ...(again && again.length ? { source_hash: null } : {}),
            version: current?.version ?? s.version,
            deleted_at: null,
          });
        }
      });
    },

    async createTransfer(d: TransferDraft) {
      if (d.from_account_id === d.to_account_id)
        throw new ValidationError('Choose two different accounts', 'to_account_id');
      checkAmount(d.amount);
      const [from, to] = await Promise.all([accountOrThrow(d.from_account_id), accountOrThrow(d.to_account_id)]);
      const received = from.currency === to.currency ? d.amount : (d.received_amount ?? 0);
      checkAmount(received, 'received_amount');
      const group = newId();
      const out = await newRow(
        { account_id: from.id!, kind: 'out', amount: d.amount, fee: d.fee, occurred_at: d.occurred_at, note: d.note },
        { transfer_group_id: group, counterparty_text: to.name },
      );
      const inn = await newRow(
        { account_id: to.id!, kind: 'in', amount: received, occurred_at: d.occurred_at, note: d.note },
        { transfer_group_id: group, counterparty_text: from.name },
      );
      return store.write(async () => ({ group, out: await save(out), in: await save(inn) }));
    },

    /** Edits both legs together (doc 05 §4: legs are never edited one at a time). */
    async updateTransfer(groupId: string, d: TransferDraft) {
      if (d.from_account_id === d.to_account_id)
        throw new ValidationError('Choose two different accounts', 'to_account_id');
      checkAmount(d.amount);
      return store.write(async () => {
        const legs = await readTxns('SELECT * FROM transactions WHERE transfer_group_id = ? AND deleted_at IS NULL', [
          groupId,
        ]);
        const out = legs.find((l) => l.kind === 'out');
        const inn = legs.find((l) => l.kind === 'in');
        if (!out || !inn) throw new ValidationError('This transfer was deleted');
        const current = [out.account_id, inn.account_id];
        const [from, to] = await Promise.all([
          accountOrThrow(d.from_account_id, current),
          accountOrThrow(d.to_account_id, current),
        ]);
        const received = from.currency === to.currency ? d.amount : (d.received_amount ?? 0);
        checkAmount(received, 'received_amount');
        const common = { occurred_at: d.occurred_at, note: d.note?.trim() || undefined };
        await save({
          ...out,
          ...common,
          account_id: from.id!,
          currency: from.currency ?? base(),
          amount: d.amount,
          fee: d.fee ?? 0,
          counterparty_text: to.name,
        });
        await save({
          ...inn,
          ...common,
          account_id: to.id!,
          currency: to.currency ?? base(),
          amount: received,
          counterparty_text: from.name,
        });
      });
    },

    /** Splits across categories. The parent keeps the balance; totals use the parts. Replaces earlier parts. */
    async split(id: string, parts: readonly SplitPart[]) {
      return store.write(async () => {
        const parent = await getTxn(id);
        if (!live(parent)) throw new ValidationError('This transaction was deleted');
        if (parent.transfer_group_id) throw new ValidationError("Transfers can't be split");
        const problem = splitProblem(
          parent.amount,
          parts.map((p) => p.amount),
        );
        if (problem) throw new ValidationError(problem, 'parts');
        if (parts.some((p) => !p.category_id)) throw new ValidationError('Choose a category for each part', 'parts');

        const old = await readTxns('SELECT * FROM transactions WHERE split_parent_id = ? AND deleted_at IS NULL', [id]);
        for (const part of old) await remove(part);

        const now = store.now();
        const created: Txn[] = [];
        for (const p of parts) {
          const part: Txn = {
            ...parent,
            id: newId(),
            amount: p.amount,
            fee: 0,
            category_id: p.category_id,
            note: p.note?.trim() || undefined,
            split_parent_id: id,
            has_parts: false,
            created_at: now,
            updated_at: now,
            deleted_at: null,
            version: 0,
          };
          created.push(await save(part));
        }
        await save({ ...parent, has_parts: true });
        return created;
      });
    },
  };

  // ------------------------------------------------------------------ statement columns
  const columnsKey = (header: readonly string[]) => `statement_columns:${header.join('|').toLowerCase()}`;
  const statementColumns = {
    /** The columns and account chosen last time for a file with this header (US-10). */
    async get(header: readonly string[]) {
      const json = await store.getMeta(columnsKey(header));
      return json ? (JSON.parse(json) as { map: ColumnMapping; account_id: string }) : null;
    },
    remember: (header: readonly string[], map: ColumnMapping, accountId: string) =>
      store.write(() => store.setMeta(columnsKey(header), JSON.stringify({ map, account_id: accountId })), false),
  };

  return { accounts, categories, transactions, statementColumns };
}

export type Repositories = ReturnType<typeof createRepositories>;
