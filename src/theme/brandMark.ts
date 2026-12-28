import mark from './brandMark.json';

/** Shape of the KunguBook mark (the zigzag K). The JSON is written by `pnpm brand`; edit design/brand/mark.json. */
export const { viewBox, letter, ridge, splashSize } = mark;

/**
 * Its colours. Fixed in both themes, and only for the logo: buttons, links and selection keep using
 * `brand` from the tokens. `forestDark` is the ground in dark mode, `goldDeep` the gold for light grounds.
 */
export const brandMark = mark.colors;
