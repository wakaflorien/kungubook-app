import { describe, expect, it } from 'vitest';
import { BAND_HEIGHT, bandPaths, coverBands, lozengePath } from './pattern';

describe('cover pattern', () => {
  it('mirrors the bands around the centre line', () => {
    const bands = coverBands(400, 200);
    const down = bands.find((b) => b.key === 'down-0')!;
    const up = bands.find((b) => b.key === 'up-0')!;
    expect(down.top - 200).toBe(200 - (up.top + BAND_HEIGHT));
    expect(down.tone).toBe(up.tone);
  });

  it('covers the whole height and nothing outside it', () => {
    const bands = coverBands(896, 178);
    expect(Math.max(...bands.map((b) => b.top + BAND_HEIGHT))).toBeGreaterThanOrEqual(896);
    expect(bands.every((b) => b.top < 896 && b.top + BAND_HEIGHT > 0)).toBe(true);
  });

  it('draws both facets inside the band', () => {
    for (const down of [true, false]) {
      for (const path of bandPaths(390, down)) {
        const ys = [...path.matchAll(/[ML][-\d.]+ ([-\d.]+)/g)].map((m) => Number(m[1]));
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...ys)).toBeLessThanOrEqual(BAND_HEIGHT);
      }
    }
    expect(lozengePath(390)).not.toContain('NaN');
  });
});
