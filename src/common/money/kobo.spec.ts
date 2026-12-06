import { parsePositiveKobo } from './kobo';

describe('parsePositiveKobo', () => {
  it.each([
    ['1', 1n],
    ['500000', 500000n],
    ['9223372036854775807', 9223372036854775807n],
  ])('reads %p', (input, expected) => {
    expect(parsePositiveKobo(input)).toBe(expected);
  });

  it.each([
    ['0'],
    ['-100'],
    ['007'],
    ['50.00'],
    ['5e5'],
    [' 500'],
    [''],
    ['9223372036854775808'],
    [500000],
    [null],
    [undefined],
  ])('rejects %p', (input) => {
    expect(parsePositiveKobo(input)).toBeNull();
  });
});
