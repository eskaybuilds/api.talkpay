import {
  newTransactionReference,
  TRANSACTION_REFERENCE_PATTERN,
} from './reference';

describe('newTransactionReference', () => {
  it('matches the design format with no ambiguous letters', () => {
    for (let i = 0; i < 500; i++) {
      const reference = newTransactionReference();
      expect(reference).toMatch(TRANSACTION_REFERENCE_PATTERN);
      expect(reference.slice(3)).not.toMatch(/[ILOU]/);
    }
  });

  it('does not repeat across a few thousand draws', () => {
    const seen = new Set(
      Array.from({ length: 5000 }, () => newTransactionReference()),
    );
    expect(seen.size).toBe(5000);
  });
});
