/**
 * Geometry of the book cover: zigzag bands mirrored around a centre line, in the spirit of imigongo.
 * Pure numbers and SVG path strings, so it can be unit-tested. Distances are for a 390-wide cover.
 */
export const COVER_WIDTH = 390;
const HALF_PERIOD = 65;
const AMPLITUDE = 42;
const THICKNESS = 20;
const FIRST = 16;
const STEP = 36;
/** Facets overlap a little, so no hairline shows between them. */
const OVERLAP = 0.4;

export const BAND_HEIGHT = AMPLITUDE + THICKNESS;

/** The two flat facets of one zigzag band, drawn in a box BAND_HEIGHT tall. `down`: peaks point down. */
export function bandPaths(width: number, down: boolean): [string, string] {
  const facets: [string, string] = ['', ''];
  for (let i = 0, x = -HALF_PERIOD; x < width; i += 1, x += HALF_PERIOD) {
    const from = (i % 2 === 1) === down ? AMPLITUDE : 0;
    const to = AMPLITUDE - from;
    const end = x + HALF_PERIOD + OVERLAP;
    facets[(i % 2) as 0 | 1] += `M${x} ${from}L${end} ${to}L${end} ${to + THICKNESS}L${x} ${from + THICKNESS}Z`;
  }
  return facets;
}

/** Diamonds along the centre line, in a box LOZENGE_HEIGHT tall. */
export const LOZENGE_HEIGHT = 52;
export function lozengePath(width: number): string {
  let d = '';
  for (let x = 0; x <= width + 36; x += HALF_PERIOD * 2) d += `M${x} 0L${x + 36} 26L${x} 52L${x - 36} 26Z`;
  return d;
}

export type BandTone = 'pale' | 'quiet' | 'emerald';
const TONES: BandTone[] = [
  'pale',
  'quiet',
  'emerald',
  'quiet',
  'quiet',
  'pale',
  'quiet',
  'emerald',
  'quiet',
  'quiet',
  'pale',
  'quiet',
  'quiet',
  'emerald',
  'quiet',
];

export interface Band {
  key: string;
  /** Distance from the centre line in bands: 0 is the innermost. */
  order: number;
  down: boolean;
  top: number;
  tone: BandTone;
}

/** Every band that touches a cover `height` tall whose centre line sits at `centre`. */
export function coverBands(height: number, centre: number): Band[] {
  const bands: Band[] = [];
  const reach = Math.max(centre, height - centre);
  for (let order = 0; FIRST + order * STEP < reach; order += 1) {
    const d = FIRST + order * STEP;
    const tone = TONES[order % TONES.length]!;
    bands.push({ key: `down-${order}`, order, down: true, top: centre + d, tone });
    bands.push({ key: `up-${order}`, order, down: false, top: centre - d - BAND_HEIGHT, tone });
  }
  return bands.filter((b) => b.top < height && b.top + BAND_HEIGHT > 0);
}
