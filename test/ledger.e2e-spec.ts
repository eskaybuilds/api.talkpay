import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, QueryFailedError } from 'typeorm';
import { JournalEntryKind } from '../src/ledger/entities/journal-entry.entity';
import {
  LedgerAccount,
  SystemAccountCode,
} from '../src/ledger/entities/ledger-account.entity';
import { LedgerDirection } from '../src/ledger/entities/ledger-line.entity';
import { DuplicateJournalReferenceError } from '../src/ledger/ledger.errors';
import { LedgerRepository } from '../src/ledger/repositories/ledger.repository';
import { LedgerService } from '../src/ledger/services/ledger.service';
import {
  CapturingEmailSender,
  createTestApp,
  freshHandle,
  signedInUser,
} from './support/app';

const CHECK_VIOLATION = '23514';
const RESTRICT_VIOLATION = '23001';

const pgCode = (error: unknown): string | undefined =>
  error instanceof QueryFailedError
    ? (error.driverError as { code?: string }).code
    : undefined;

// Needs a reachable, migrated Postgres. The database is shared with other suites, so system-account
// balances are compared before and after rather than against absolute values.
describe('Ledger (e2e)', () => {
  let app: NestFastifyApplication;
  let dataSource: DataSource;
  let ledger: LedgerService;
  let accounts: LedgerRepository;
  let seed: LedgerAccount;
  const email = new CapturingEmailSender();
  const http = () => request(app.getHttpServer());

  const claimWallet = async () => {
    const auth = await signedInUser(app, email);
    const res = await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle: freshHandle('ledger') })
      .expect(201);
    const walletId = (res.body as { id: string }).id;
    const account = await accounts.findWalletAccount(walletId);
    if (!account) throw new Error('claim did not open a ledger account');
    return { auth, account, body: res.body as { balanceKobo: string } };
  };

  const seedInto = (
    account: LedgerAccount,
    amountKobo: bigint,
    reference = `test:${randomUUID()}`,
  ) =>
    dataSource.transaction((manager) =>
      ledger.post(manager, {
        reference,
        kind: JournalEntryKind.SEED_FUNDING,
        lines: [
          { accountId: seed.id, direction: LedgerDirection.DEBIT, amountKobo },
          {
            accountId: account.id,
            direction: LedgerDirection.CREDIT,
            amountKobo,
          },
        ],
      }),
    );

  beforeAll(async () => {
    app = await createTestApp(email);
    dataSource = app.get(DataSource);
    ledger = app.get(LedgerService);
    accounts = app.get(LedgerRepository);
    const found = await accounts.findSystemAccount(
      SystemAccountCode.SEED_FUNDING,
    );
    if (!found) throw new Error('seed_funding account missing; run migrations');
    seed = found;
  });

  afterAll(async () => {
    await app.close();
  });

  it('opens a ledger account with the wallet, starting at zero', async () => {
    const { auth, account, body } = await claimWallet();
    expect(body.balanceKobo).toBe('0');
    expect(account.normalBalance).toBe('credit');
    const mine = await http().get('/v1/wallets/me').set(auth).expect(200);
    expect(mine.body.balanceKobo).toBe('0');
  });

  it('posts a balanced entry and derives both balances from the lines', async () => {
    const { auth, account } = await claimWallet();
    const seedBefore = await ledger.balanceOf(seed);

    await seedInto(account, 500000n);

    const mine = await http().get('/v1/wallets/me').set(auth).expect(200);
    expect(mine.body.balanceKobo).toBe('500000');
    expect(await ledger.balanceOf(seed)).toBe(seedBefore + 500000n);
  });

  it('refuses a second entry with the same reference and leaves the balance alone', async () => {
    const { account } = await claimWallet();
    const reference = `test:${randomUUID()}`;
    await seedInto(account, 100n, reference);

    await expect(seedInto(account, 100n, reference)).rejects.toThrow(
      DuplicateJournalReferenceError,
    );
    expect(await ledger.balanceOf(account)).toBe(100n);
  });

  it('rejects an unbalanced entry at commit, even from raw SQL that skips the service', async () => {
    const { account } = await claimWallet();
    const attempt = dataSource.transaction(async (manager) => {
      const [{ id }] = await manager.query<{ id: string }[]>(
        `INSERT INTO journal_entries (reference, kind) VALUES ($1, 'seed_funding') RETURNING id`,
        [`test:${randomUUID()}`],
      );
      await manager.query(
        `INSERT INTO ledger_lines (journal_entry_id, ledger_account_id, direction, amount_kobo)
         VALUES ($1, $2, 'debit', 1000), ($1, $3, 'credit', 999)`,
        [id, seed.id, account.id],
      );
    });

    await expect(attempt).rejects.toThrow(/unbalanced/);
    await attempt.catch((error: unknown) =>
      expect(pgCode(error)).toBe(CHECK_VIOLATION),
    );
    expect(await ledger.balanceOf(account)).toBe(0n);
  });

  it('rejects an entry with no lines at commit', async () => {
    const attempt = dataSource.query(
      `INSERT INTO journal_entries (reference, kind) VALUES ($1, 'seed_funding')`,
      [`test:${randomUUID()}`],
    );
    await expect(attempt).rejects.toThrow(/unbalanced/);
  });

  it('rejects a zero amount through the CHECK constraint', async () => {
    const { account } = await claimWallet();
    const attempt = dataSource.transaction(async (manager) => {
      const [{ id }] = await manager.query<{ id: string }[]>(
        `INSERT INTO journal_entries (reference, kind) VALUES ($1, 'seed_funding') RETURNING id`,
        [`test:${randomUUID()}`],
      );
      await manager.query(
        `INSERT INTO ledger_lines (journal_entry_id, ledger_account_id, direction, amount_kobo)
         VALUES ($1, $2, 'debit', 0), ($1, $3, 'credit', 0)`,
        [id, seed.id, account.id],
      );
    });
    await expect(attempt).rejects.toBeInstanceOf(QueryFailedError);
    await attempt.catch((error: unknown) =>
      expect(pgCode(error)).toBe(CHECK_VIOLATION),
    );
  });

  it.each([
    [
      'UPDATE ledger_lines',
      `UPDATE ledger_lines SET amount_kobo = amount_kobo + 1 WHERE journal_entry_id = $1`,
    ],
    [
      'DELETE ledger_lines',
      `DELETE FROM ledger_lines WHERE journal_entry_id = $1`,
    ],
    [
      'UPDATE journal_entries',
      `UPDATE journal_entries SET kind = 'p2p_transfer' WHERE id = $1`,
    ],
    ['DELETE journal_entries', `DELETE FROM journal_entries WHERE id = $1`],
  ])('keeps the ledger append-only: %s is refused', async (_label, sql) => {
    const { account } = await claimWallet();
    const entry = await seedInto(account, 100n);

    const attempt = dataSource.query(sql, [entry.id]);
    await expect(attempt).rejects.toThrow(/append-only/);
    await attempt.catch((error: unknown) =>
      expect(pgCode(error)).toBe(RESTRICT_VIOLATION),
    );
    expect(await ledger.balanceOf(account)).toBe(100n);
  });

  it('refuses TRUNCATE on the ledger tables', async () => {
    await expect(dataSource.query('TRUNCATE ledger_lines')).rejects.toThrow(
      /append-only/,
    );
  });
});
