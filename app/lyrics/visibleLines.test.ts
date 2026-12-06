import { describe, expect, it } from 'vitest';
import { getVisibleLineRange } from './visibleLines';

describe('getVisibleLineRange', () => {
  it('centers the selected number of lines around the current line', () => {
    expect(getVisibleLineRange(4, 10, 1)).toEqual({ start: 4, end: 5 });
    expect(getVisibleLineRange(4, 10, 2)).toEqual({ start: 4, end: 6 });
    expect(getVisibleLineRange(4, 10, 3)).toEqual({ start: 3, end: 6 });
    expect(getVisibleLineRange(4, 10, 4)).toEqual({ start: 3, end: 7 });
    expect(getVisibleLineRange(4, 10, 5)).toEqual({ start: 2, end: 7 });
  });

  it('handles the beginning, end, and playback before the first line', () => {
    expect(getVisibleLineRange(-1, 10, 5)).toEqual({ start: 0, end: 3 });
    expect(getVisibleLineRange(9, 10, 5)).toEqual({ start: 7, end: 10 });
    expect(getVisibleLineRange(0, 1, 5)).toEqual({ start: 0, end: 1 });
    expect(getVisibleLineRange(-1, 10, 2)).toEqual({ start: 0, end: 2 });
    expect(getVisibleLineRange(9, 10, 4)).toEqual({ start: 8, end: 10 });
  });
});
