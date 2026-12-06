import { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TRANSACTION_REFERENCE_PATTERN } from '../src/transactions/reference';
import {
  CapturingEmailSender,
  createTestApp,
  freshHandle,
  signedInUser,
} from './support/app';

interface TransactionBody {
  id: string;
  type: string;
  status: string;
  amountKobo: string;
  reference: string;
  counterparty: unknown;
  createdAt: string;
}
interface PageBody {
  items: TransactionBody[];
  nextCursor: string | null;
}

// Needs a reachable, migrated Postgres, and NODE_ENV=test so the dev module is registered.
describe('Seed funding and transactions (e2e)', () => {
  let app: NestFastifyApplication;
  let dataSource: DataSource;
  const email = new CapturingEmailSender();
  const http = () => request(app.getHttpServer());

  const userWithWallet = async () => {
    const auth = await signedInUser(app, email);
    await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle: freshHandle('tx') })
      .expect(201);
    return auth;
  };

  const seed = async (auth: { Authorization: string }, amountKobo: string) =>
    (
      await http()
        .post('/v1/dev/seed-funding')
        .set(auth)
        .send({ amountKobo })
        .expect(201)
    ).body as TransactionBody;

  const list = async (
    auth: { Authorization: string },
    query: Record<string, string | number> = {},
  ) =>
    (await http().get('/v1/transactions').set(auth).query(query).expect(200))
      .body as PageBody;

  beforeAll(async () => {
    app = await createTestApp(email);
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('adds test money: a funding row, a balanced entry and a higher balance', async () => {
    const auth = await userWithWallet();
    const funded = await seed(auth, '500000');
    expect(funded).toMatchObject({
      type: 'funding',
      status: 'succeeded',
      amountKobo: '500000',
      counterparty: null,
    });
    expect(funded.reference).toMatch(TRANSACTION_REFERENCE_PATTERN);

    const mine = await http().get('/v1/wallets/me').set(auth).expect(200);
    expect(mine.body.balanceKobo).toBe('500000');

    const lines: {
      direction: string;
      amount_kobo: string;
      code: string | null;
    }[] = await dataSource.query(
      `SELECT l.direction, l.amount_kobo, a.code
           FROM transactions t
           JOIN journal_entries e ON e.id = t.journal_entry_id
           JOIN ledger_lines l ON l.journal_entry_id = e.id
           JOIN ledger_accounts a ON a.id = l.ledger_account_id
          WHERE t.id = $1 AND e.reference = 'seed:' || t.id::text
          ORDER BY l.direction`,
      [funded.id],
    );
    expect(lines).toEqual([
      { direction: 'credit', amount_kobo: '500000', code: null },
      { direction: 'debit', amount_kobo: '500000', code: 'seed_funding' },
    ]);
  });

  it('accepts exactly the cap and refuses one kobo more', async () => {
    const auth = await userWithWallet();
    await seed(auth, '100000000');
    const over = await http()
      .post('/v1/dev/seed-funding')
      .set(auth)
      .send({ amountKobo: '100000001' })
      .expect(400);
    expect(over.body.code).toBe('AMOUNT_ABOVE_LIMIT');
    expect(over.body.details).toEqual({ maxKobo: '100000000' });
  });

  it.each(['0', '-500', '50.00', '5e5', '007', ''])(
    'refuses the amount %p and moves no money',
    async (amountKobo) => {
      const auth = await userWithWallet();
      const res = await http()
        .post('/v1/dev/seed-funding')
        .set(auth)
        .send({ amountKobo })
        .expect(400);
      expect(res.body.code).toBe('AMOUNT_INVALID');
      expect((await list(auth)).items).toEqual([]);
    },
  );

  it('refuses a JSON number for the amount', async () => {
    const auth = await userWithWallet();
    await http()
      .post('/v1/dev/seed-funding')
      .set(auth)
      .send({ amountKobo: 500000 })
      .expect(400);
  });

  it('needs a wallet to fund or to list', async () => {
    const auth = await signedInUser(app, email);
    const seeded = await http()
      .post('/v1/dev/seed-funding')
      .set(auth)
      .send({ amountKobo: '100' })
      .expect(404);
    expect(seeded.body.code).toBe('WALLET_NOT_FOUND');
    const listed = await http().get('/v1/transactions').set(auth).expect(404);
    expect(listed.body.code).toBe('WALLET_NOT_FOUND');
  });

  it('pages newest first and returns every row exactly once', async () => {
    const auth = await userWithWallet();
    const created: string[] = [];
    for (const amount of ['100', '200', '300', '400', '500']) {
      created.push((await seed(auth, amount)).id);
    }

    const seen: TransactionBody[] = [];
    const pageSizes: number[] = [];
    let cursor: string | null = null;
    do {
      const page: PageBody = await list(
        auth,
        cursor ? { limit: 2, cursor } : { limit: 2 },
      );
      pageSizes.push(page.items.length);
      seen.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);

    expect(pageSizes).toEqual([2, 2, 1]);
    expect(seen.map((t) => t.id)).toEqual([...created].reverse());
    const times = seen.map((t) => t.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('filters by type', async () => {
    const auth = await userWithWallet();
    await seed(auth, '100');
    expect((await list(auth, { type: 'funding' })).items).toHaveLength(1);
    expect((await list(auth, { type: 'transfer_out' })).items).toEqual([]);
    await http()
      .get('/v1/transactions')
      .set(auth)
      .query({ type: 'gift' })
      .expect(400);
  });

  it("never shows another user's transactions", async () => {
    const ada = await userWithWallet();
    const tomi = await userWithWallet();
    const adaTx = await seed(ada, '100');
    await seed(tomi, '200');
    const tomiPage = await list(tomi);
    expect(tomiPage.items).toHaveLength(1);
    expect(tomiPage.items.map((t) => t.id)).not.toContain(adaTx.id);
  });

  it('rejects a cursor it did not issue', async () => {
    const auth = await userWithWallet();
    const res = await http()
      .get('/v1/transactions')
      .set(auth)
      .query({ cursor: 'bm90LWEtY3Vyc29y' })
      .expect(400);
    expect(res.body.code).toBe('CURSOR_INVALID');
  });
});
