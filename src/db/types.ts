/** The ledger's rows as the app uses them. The tables are in `driver.ts` and their columns in `store.ts`. */

export type AccountType = 'mobile_money' | 'bank' | 'card' | 'cash';
export type Provider = 'mtn_momo' | 'airtel_money' | 'bk' | 'equity' | 'im_bank' | 'cash' | 'other';
export type TxnKind = 'in' | 'out';
export type TxnStatus = 'pending_review' | 'confirmed';
export type TxnSource = 'manual' | 'paste' | 'sms' | 'shortcut' | 'import' | 'email' | 'adjustment' | 'loan';

interface RowMeta {
  id: string;
  created_at?: string;
  updated_at?: string;
  /** Set on a deleted row, which stays so that Undo works. */
  deleted_at?: string | null;
  /** Goes up on each change. */
  version?: number;
}

/** What a person can set on an account. Money is in minor units. */
export interface AccountInput {
  type?: AccountType;
  name?: string;
  provider?: Provider;
  /** Last digits, used to match messages. */
  number_last?: string;
  currency?: string;
  opening_balance?: number;
  /** `YYYY-MM-DD` */
  opening_date?: string;
  include_in_total?: boolean;
  /** For a card, the bank account it draws from. */
  linked_account_id?: string | null;
  sort_order?: number;
  archived?: boolean;
}

/** An account as saved. Its balance isn't: it is worked out from the transactions. */
export interface SavedAcct extends AccountInput, RowMeta {
  /** From the latest provider message or statement. */
  last_reported_balance?: number | null;
  last_reported_at?: string | null;
}

export interface Acct extends SavedAcct {
  balance: number;
  /** In the main currency. Null while there is no exchange rate for it, and then it isn't in the total. */
  balance_base: number | null;
}

export interface Category extends RowMeta {
  name?: string;
  direction?: TxnKind;
  /** Material Symbols Rounded name. */
  icon?: string;
  sort_order?: number;
  /** One of the categories every book starts with. */
  is_system: boolean;
}

export interface Txn extends RowMeta {
  account_id: string;
  kind: TxnKind;
  /** Always positive; the direction comes from `kind`. */
  amount: number;
  currency: string;
  /** In the main currency. Null while there is no exchange rate for it (rates arrive in M6): it can't be added up. */
  amount_base: number | null;
  fee: number;
  occurred_at: string;
  status: TxnStatus;
  source: TxnSource;
  category_id?: string | null;
  contact_id?: string | null;
  project_id?: string | null;
  counterparty_text?: string;
  note?: string;
  reference?: string;
  /** As reported by the provider. */
  balance_after?: number | null;
  source_hash?: string | null;
  /** Set on both legs of a transfer. */
  transfer_group_id?: string | null;
  split_parent_id?: string | null;
  has_parts?: boolean;
  import_id?: string | null;
  rule_id?: string | null;
  merged_into_id?: string | null;
}
