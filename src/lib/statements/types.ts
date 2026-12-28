/** A piece of text and where it sits, as fractions of the page from its top-left corner. */
export interface Word {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

/** A file as rows of cells. Rows can have different lengths. */
export type Table = string[][];

/** The columns a statement can have. Out and in can be the same column, when its sign gives the direction. */
export const STATEMENT_FIELDS = ['date', 'description', 'out', 'in', 'reference', 'fee', 'balance'] as const;
export type StatementField = (typeof STATEMENT_FIELDS)[number];

/** Which column (0-based) holds each field. */
export type ColumnMapping = Partial<Record<StatementField, number>>;

export interface StatementRow {
  kind: 'in' | 'out';
  /** Integer minor units, like every amount in the app. */
  amount: number;
  fee: number;
  /** ISO instant in UTC. */
  occurred_at: string;
  description: string;
  reference?: string;
  balance_after?: number;
  /** The same row always gets the same one, so importing a file twice adds nothing. */
  source_hash: string;
}
