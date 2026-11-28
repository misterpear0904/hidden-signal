import { describe, it, expect } from 'vitest';
import { missileElapsedSeconds } from './motion';

describe('missile interpolation on the server timeline', () => {
  it('holds staggered waves and begins counting at deployment', () => {
    expect(missileElapsedSeconds(1000, 1300, 1100)).toBe(0);
    expect(missileElapsedSeconds(1000, 1300, 1300)).toBe(0);
    expect(missileElapsedSeconds(1000, 1300, 1500)).toBe(0.2);
  });

  it('does not double-count flight already included in a later snapshot', () => {
    expect(missileElapsedSeconds(1500, 1300, 1750)).toBe(0.25);
    expect(missileElapsedSeconds(1500, undefined, 1750)).toBe(0.25);
  });

  it('bounds stale or future snapshots', () => {
    expect(missileElapsedSeconds(2000, 1300, 1900)).toBe(0);
    expect(missileElapsedSeconds(1000, 1300, 30_000)).toBe(12);
  });
});
