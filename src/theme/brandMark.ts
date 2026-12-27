/**
 * Colours of the KunguBook mark (the zigzag K). Fixed in both themes, and only for the logo:
 * buttons, links and selection keep using `brand` from the tokens.
 */
export const brandMark = {
  forest: '#0B3B2E',
  /** Ground behind the mark in dark mode. */
  forestDark: '#072820',
  cream: '#FBF6E9',
  gold: '#E3B23C',
  /** Gold with enough contrast on light grounds. */
  goldDeep: '#A66F08',
} as const;
