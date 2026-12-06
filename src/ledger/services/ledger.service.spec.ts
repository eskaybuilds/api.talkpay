import { EntityManager, QueryFailedError } from 'typeorm';
import { JournalEntryKind } from '../entities/journal-entry.entity';
import {
  LedgerAccount,
  NormalBalance,
} from '../entities/ledger-account.entity';
import { LedgerDirection } from '../entities/ledger-line.entity';
import {
  DuplicateJournalReferenceError,
  UnbalancedEntryError,
} from '../ledger.errors';
import { LedgerRepository } from '../repositories/ledger.repository';
import { LedgerService } from './ledger.service';

describe('LedgerService', () => {
  const manager = {} as EntityManager;
  let repo: Record<
    'insertEntry' | 'insertLines' | 'netCreditsKobo' | 'createWalletAccount',
    jest.Mock
  >;
  let service: LedgerService;

  const lines = [
    { accountId: 'a', direction: LedgerDirection.DEBIT, amountKobo: 100n },
    { accountId: 'b', direction: LedgerDirection.CREDIT, amountKobo: 100n },
  ];

  beforeEach(() => {
    repo = {
      insertEntry: jest.fn().mockResolvedValue({ id: 'entry-1' }),
      insertLines: jest.fn().mockResolvedValue(undefined),
      netCreditsKobo: jest.fn(),
      createWalletAccount: jest.fn(),
    };
    service = new LedgerService(repo as unknown as LedgerRepository);
  });

  it('writes nothing when the entry does not balance', async () => {
    await expect(
      service.post(manager, {
        reference: 'r1',
        kind: JournalEntryKind.P2P_TRANSFER,
        lines: [lines[0]],
      }),
    ).rejects.toThrow(UnbalancedEntryError);
    expect(repo.insertEntry).not.toHaveBeenCalled();
  });

  it('inserts the entry, then its lines against the entry id', async () => {
    await service.post(manager, {
      reference: 'r1',
      kind: JournalEntryKind.P2P_TRANSFER,
      lines,
    });
    expect(repo.insertEntry).toHaveBeenCalledWith(
      'r1',
      JournalEntryKind.P2P_TRANSFER,
      manager,
    );
    expect(repo.insertLines).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          journalEntryId: 'entry-1',
          ledgerAccountId: 'a',
          amountKobo: 100n,
        }),
        expect.objectContaining({
          journalEntryId: 'entry-1',
          ledgerAccountId: 'b',
          amountKobo: 100n,
        }),
      ],
      manager,
    );
  });

  it('turns a duplicate reference into a typed error', async () => {
    const duplicate = new QueryFailedError('INSERT', [], {
      code: '23505',
      constraint: 'UQ_journal_entries_reference',
    } as unknown as Error);
    repo.insertEntry.mockRejectedValue(duplicate);
    await expect(
      service.post(manager, {
        reference: 'r1',
        kind: JournalEntryKind.P2P_TRANSFER,
        lines,
      }),
    ).rejects.toThrow(DuplicateJournalReferenceError);
    expect(repo.insertLines).not.toHaveBeenCalled();
  });

  it('reads a credit-normal balance as credits minus debits, and a debit-normal one the other way', async () => {
    repo.netCreditsKobo.mockResolvedValue(-250n);
    const wallet = {
      id: 'w',
      normalBalance: NormalBalance.CREDIT,
    } as LedgerAccount;
    const seed = {
      id: 's',
      normalBalance: NormalBalance.DEBIT,
    } as LedgerAccount;
    await expect(service.balanceOf(wallet)).resolves.toBe(-250n);
    await expect(service.balanceOf(seed)).resolves.toBe(250n);
  });
});
