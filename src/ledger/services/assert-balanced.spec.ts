import { LedgerDirection } from '../entities/ledger-line.entity';
import { UnbalancedEntryError } from '../ledger.errors';
import { assertBalanced, LedgerLineInput } from './assert-balanced';

const debit = (accountId: string, amountKobo: bigint): LedgerLineInput => ({
  accountId,
  direction: LedgerDirection.DEBIT,
  amountKobo,
});
const credit = (accountId: string, amountKobo: bigint): LedgerLineInput => ({
  accountId,
  direction: LedgerDirection.CREDIT,
  amountKobo,
});

describe('assertBalanced', () => {
  it('accepts a simple transfer', () => {
    expect(() =>
      assertBalanced([debit('a', 500000n), credit('b', 500000n)]),
    ).not.toThrow();
  });

  it('accepts a split entry whose sides sum equally', () => {
    expect(() =>
      assertBalanced([debit('a', 700n), credit('b', 500n), credit('c', 200n)]),
    ).not.toThrow();
  });

  it('keeps exact sums beyond Number.MAX_SAFE_INTEGER', () => {
    const big = 9007199254740993n;
    expect(() =>
      assertBalanced([debit('a', big), credit('b', big)]),
    ).not.toThrow();
    expect(() =>
      assertBalanced([debit('a', big), credit('b', big - 1n)]),
    ).toThrow(UnbalancedEntryError);
  });

  it.each<[string, LedgerLineInput[]]>([
    ['no lines', []],
    ['one line', [debit('a', 100n)]],
    ['unequal sides', [debit('a', 100n), credit('b', 99n)]],
    ['a zero amount', [debit('a', 0n), credit('b', 0n)]],
    ['a negative amount', [debit('a', -100n), credit('b', -100n)]],
    ['the same account on both sides', [debit('a', 100n), credit('a', 100n)]],
    [
      'a number instead of a bigint',
      [
        {
          accountId: 'a',
          direction: LedgerDirection.DEBIT,
          amountKobo: 100 as unknown as bigint,
        },
        credit('b', 100n),
      ],
    ],
    [
      'an unknown direction',
      [
        {
          accountId: 'a',
          direction: 'sideways' as LedgerDirection,
          amountKobo: 100n,
        },
        credit('b', 100n),
      ],
    ],
  ])('rejects %s', (_label, lines) => {
    expect(() => assertBalanced(lines)).toThrow(UnbalancedEntryError);
  });
});
