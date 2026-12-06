import {
  handleSuggestionCandidates,
  isReservedHandle,
  isValidHandle,
  normaliseHandle,
} from './handles';

describe('handles', () => {
  it.each(['ada', 'ada-okafor', 'tomi-stores-ng', 'a1b', 'x'.repeat(30)])(
    'accepts %p',
    (handle) => expect(isValidHandle(handle)).toBe(true),
  );

  it.each([
    ['ad', 'too short'],
    ['x'.repeat(31), 'too long'],
    ['Ada', 'capitals'],
    ['tomi_stores', 'underscore'],
    ['-ada', 'leading hyphen'],
    ['ada-', 'trailing hyphen'],
    ['ada--okafor', 'doubled hyphen'],
    ['ada okafor', 'space'],
    ['@ada', 'the @ itself'],
  ])('rejects %p (%s)', (handle) => expect(isValidHandle(handle)).toBe(false));

  it('normalises what a user might paste', () => {
    expect(normaliseHandle('  @Ada-Okafor ')).toBe('ada-okafor');
  });

  it('reserves handles that could impersonate TalkPay or support', () => {
    expect(isReservedHandle('support')).toBe(true);
    expect(isReservedHandle('ada')).toBe(false);
  });

  it('suggests the design’s variants when @ada is taken by Ada Okafor', () => {
    const candidates = handleSuggestionCandidates('ada', 'Ada Okafor');
    expect(candidates.slice(0, 4)).toEqual([
      'ada-okafor',
      'ada-okafor-ng',
      'adaokafor',
      'ada-o',
    ]);
    expect(candidates).not.toContain('ada');
  });

  it('only ever suggests valid, unreserved, unique handles', () => {
    for (const [requested, name] of [
      ['support', 'Support Team'],
      ['Tomi_Stores', 'Tọ́mí Stores!!'],
      ['x'.repeat(30), 'A'.repeat(40)],
      ['ab', 'Al'],
    ]) {
      const candidates = handleSuggestionCandidates(requested, name);
      expect(new Set(candidates).size).toBe(candidates.length);
      for (const handle of candidates) {
        expect(isValidHandle(handle)).toBe(true);
        expect(isReservedHandle(handle)).toBe(false);
      }
    }
  });
});
