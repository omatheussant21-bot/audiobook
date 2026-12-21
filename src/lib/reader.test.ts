import { describe, expect, it } from 'vitest';
import { calculateProgress, countWords, formatDuration } from './reader';

describe('reader helpers', () => {
  it('counts words while ignoring repeated whitespace', () => {
    expect(countWords('Uma leitura\n  em silêncio.')).toBe(4);
    expect(countWords('   ')).toBe(0);
  });

  it('estimates a readable duration without reporting zero minutes', () => {
    expect(formatDuration(0)).toBe('1 min');
    expect(formatDuration(290)).toBe('2 min');
    expect(formatDuration(9000)).toBe('1h 2min');
  });

  it('reports overall progress across chapters and clamps invalid paragraph positions', () => {
    expect(calculateProgress([2, 2], 0, 0)).toBe(25);
    expect(calculateProgress([2, 2], 1, 0)).toBe(75);
    expect(calculateProgress([2, 0], 1, 10)).toBe(100);
    expect(calculateProgress([], 0, 0)).toBe(0);
  });
});
