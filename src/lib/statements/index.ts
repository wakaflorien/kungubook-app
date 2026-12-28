/**
 * Statement files read on the phone (TRD §5.2). Pure TypeScript, no React Native imports.
 * CSV and Excel files and PDFs all become a `Table`; `guessColumns` and `readRows` do the rest.
 */
export { readCsv } from './csv';
export { readXlsx } from './xlsx';
export { tableFromWords } from './pdf';
export { findHeader, guessColumns, isUsable } from './columns';
export { readRows, type ReadRows } from './rows';
export * from './types';
