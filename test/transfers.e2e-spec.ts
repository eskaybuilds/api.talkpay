import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TRANSACTION_REFERENCE_PATTERN } from '../src/transactions/reference';
import {
  CapturingEmailSender,
  createTestApp,
  freshHandle,
  signedInUser,
} from './support/app';

type Auth = { Authorization: string };
interface Party {
  auth: Auth;
  handle: string;
  walletId: string;
}
interface TransactionBody {
  id: string;
  type: string;
  status: string;
  amountKobo: string;
  feeKobo: string;
  reference: string;
  note: string | null;
  counterparty: { handle: string; displayName: string } | null;
}

// Needs a reachable, migrated Postgres, and NODE_ENV=test so seed funding exists.
describe('P2P transfers (e2e)', () => {
  let app: NestFastifyApplication;
  let dataSource: DataSource;
  const email = new CapturingEmailSender();
  const http = () => request(app.getHttpServer());

  const party = async (displayName = 'Ada Okafor'): Promise<Party> => {
    const auth = await signedInUser(app, email, displayName);
    const handle = freshHandle('p2p');
    const res = await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle })
      .expect(201);
    return { auth, handle, walletId: (res.body as { id: string }).id };
  };

  const seed = (who: Party, amountKobo: string) =>
    http()
      .post('/v1/dev/seed-funding')
      .set(who.auth)
      .send({ amountKobo })
      .expect(201);

  const balance = async (who: Party) =>
    (
      (await http().get('/v1/wallets/me').set(who.auth).expect(200)).body as {
        balanceKobo: string;
      }
    ).balanceKobo;

  const send = (
    from: Party,
    body: Record<string, unknown>,
    key: string | null = randomUUID(),
  ) => {
    const req = http().post('/v1/transfers').set(from.auth);
    if (key !== null) req.set('Idempotency-Key', key);
    return req.send(body);
  };

  const transferRows = async (walletId: string, type: string) =>
    Number(
      (
        await dataSource.query<{ n: string }[]>(
          `SELECT count(*)::text AS n FROM transactions WHERE wallet_id = $1 AND type = $2`,
          [walletId, type],
        )
      )[0].n,
    );

  beforeAll(async () => {
    app = await createTestApp(email);
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('moves money handle to handle: a balanced entry, a row on each side', async () => {
    const ada = await party('Ada Okafor');
    const tomi = await party('Tomi Stores');
    await seed(ada, '500000');

    const res = await send(ada, {
      recipientHandle: `  @${tomi.handle.toUpperCase()} `,
      amountKobo: '200000',
      note: ' for the shoes ',
    }).expect(201);
    const sent = res.body as TransactionBody;
    expect(sent).toMatchObject({
      type: 'transfer_out',
      status: 'succeeded',
      amountKobo: '200000',
      feeKobo: '0',
      note: 'for the shoes',
      counterparty: { handle: tomi.handle, displayName: 'Tomi Stores' },
    });
    expect(sent.reference).toMatch(TRANSACTION_REFERENCE_PATTERN);

    expect(await balance(ada)).toBe('300000');
    expect(await balance(tomi)).toBe('200000');

    const received = (
      await http().get('/v1/transactions').set(tomi.auth).expect(200)
    ).body as { items: TransactionBody[] };
    expect(received.items).toHaveLength(1);
    expect(received.items[0]).toMatchObject({
      type: 'transfer_in',
      amountKobo: '200000',
      note: 'for the shoes',
      counterparty: { handle: ada.handle, displayName: 'Ada Okafor' },
    });

    const lines = await dataSource.query<
      { direction: string; amount_kobo: string; entries: string }[]
    >(
      `SELECT l.direction, l.amount_kobo::text, count(DISTINCT t.id)::text AS entries
         FROM transactions t
         JOIN ledger_lines l ON l.journal_entry_id = t.journal_entry_id
        WHERE t.id = $1
        GROUP BY l.id, l.direction, l.amount_kobo
        ORDER BY l.direction`,
      [sent.id],
    );
    expect(lines.map((l) => [l.direction, l.amount_kobo])).toEqual([
      ['credit', '200000'],
      ['debit', '200000'],
    ]);
  });

  describe('idempotency', () => {
    it('replays a retry: the same body back and no second transfer', async () => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '100000');
      const key = randomUUID();
      const body = { recipientHandle: tomi.handle, amountKobo: '30000' };

      const first = await send(ada, body, key).expect(201);
      const retry = await send(ada, body, key).expect(201);

      expect(retry.body).toEqual(first.body);
      expect(await balance(ada)).toBe('70000');
      expect(await transferRows(ada.walletId, 'transfer_out')).toBe(1);
    });

    it('refuses the same key with a different body and moves nothing', async () => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '100000');
      const key = randomUUID();
      await send(
        ada,
        { recipientHandle: tomi.handle, amountKobo: '100' },
        key,
      ).expect(201);

      const res = await send(
        ada,
        { recipientHandle: tomi.handle, amountKobo: '200' },
        key,
      ).expect(422);
      expect(res.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(await balance(ada)).toBe('99900');
    });

    it('keeps users apart: two people may use the same key', async () => {
      const ada = await party();
      const bola = await party();
      const tomi = await party();
      await seed(ada, '1000');
      await seed(bola, '1000');
      const key = randomUUID();
      await send(
        ada,
        { recipientHandle: tomi.handle, amountKobo: '100' },
        key,
      ).expect(201);
      await send(
        bola,
        { recipientHandle: tomi.handle, amountKobo: '100' },
        key,
      ).expect(201);
      expect(await balance(tomi)).toBe('200');
    });

    it.each([
      [null, 'missing'],
      ['short', 'too short'],
      ['has spaces in it', 'bad characters'],
    ])('requires a valid Idempotency-Key (%s: %s)', async (key, _reason) => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '1000');
      const res = await send(
        ada,
        { recipientHandle: tomi.handle, amountKobo: '100' },
        key,
      ).expect(400);
      expect(res.body.code).toBe('IDEMPOTENCY_KEY_INVALID');
      expect(await balance(ada)).toBe('1000');
    });

    it('does not store a rejection: the same key works after a top-up', async () => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '1000');
      const key = randomUUID();
      const body = { recipientHandle: tomi.handle, amountKobo: '5000' };

      const refused = await send(ada, body, key).expect(400);
      expect(refused.body).toMatchObject({
        code: 'INSUFFICIENT_FUNDS',
        details: { availableKobo: '1000' },
      });

      await seed(ada, '4000');
      await send(ada, body, key).expect(201);
      expect(await balance(ada)).toBe('0');
    });
  });

  describe('rules', () => {
    it('refuses sending to yourself', async () => {
      const ada = await party();
      await seed(ada, '1000');
      const res = await send(ada, {
        recipientHandle: ada.handle,
        amountKobo: '100',
      }).expect(400);
      expect(res.body.code).toBe('SELF_TRANSFER');
    });

    it.each(['no-such-handle-zz', 'Not A Handle!', 'support'])(
      'answers HANDLE_NOT_FOUND for %p',
      async (recipientHandle) => {
        const ada = await party();
        await seed(ada, '1000');
        const res = await send(ada, {
          recipientHandle,
          amountKobo: '100',
        }).expect(404);
        expect(res.body.code).toBe('HANDLE_NOT_FOUND');
      },
    );

    it('allows exactly ₦100,000.00 and refuses one kobo more', async () => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '20000000');

      const over = await send(ada, {
        recipientHandle: tomi.handle,
        amountKobo: '10000001',
      }).expect(400);
      expect(over.body).toMatchObject({
        code: 'AMOUNT_ABOVE_LIMIT',
        details: { maxKobo: '10000000' },
      });
      await send(ada, {
        recipientHandle: tomi.handle,
        amountKobo: '10000000',
      }).expect(201);
      expect(await balance(tomi)).toBe('10000000');
    });

    it.each(['0', '-5', '1.5', '01', 'abc', ''])(
      'refuses the amount %p',
      async (amountKobo) => {
        const ada = await party();
        const tomi = await party();
        await seed(ada, '1000');
        const res = await send(ada, {
          recipientHandle: tomi.handle,
          amountKobo,
        }).expect(400);
        expect(res.body.code).toBe('AMOUNT_INVALID');
      },
    );

    it('answers WALLET_NOT_FOUND for a sender with no wallet', async () => {
      const tomi = await party();
      const auth = await signedInUser(app, email);
      const res = await http()
        .post('/v1/transfers')
        .set(auth)
        .set('Idempotency-Key', randomUUID())
        .send({ recipientHandle: tomi.handle, amountKobo: '100' })
        .expect(404);
      expect(res.body.code).toBe('WALLET_NOT_FOUND');
    });
  });

  describe('concurrency', () => {
    it('50 parallel transfers from one wallet never overdraw it', async () => {
      const ada = await party();
      const recipients = await Promise.all(
        Array.from({ length: 5 }, () => party()),
      );
      await seed(ada, '1000000'); // ₦10,000: room for exactly 20 of ₦500

      const results = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          send(ada, {
            recipientHandle: recipients[i % 5].handle,
            amountKobo: '50000',
          }),
        ),
      );

      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(20);
      expect(
        results.filter(
          (r) => r.status === 400 && r.body.code === 'INSUFFICIENT_FUNDS',
        ),
      ).toHaveLength(30);

      expect(await balance(ada)).toBe('0');
      const received = await Promise.all(recipients.map(balance));
      expect(received.reduce((sum, b) => sum + BigInt(b), 0n)).toBe(1000000n);
      expect(await transferRows(ada.walletId, 'transfer_out')).toBe(20);

      const unbalanced = await dataSource.query<{ id: string }[]>(
        `SELECT e.id
           FROM journal_entries e
           JOIN ledger_lines l ON l.journal_entry_id = e.id
           JOIN transactions t ON t.journal_entry_id = e.id
          WHERE t.wallet_id = $1
          GROUP BY e.id
         HAVING sum(CASE WHEN l.direction = 'debit' THEN l.amount_kobo ELSE 0 END)
             <> sum(CASE WHEN l.direction = 'credit' THEN l.amount_kobo ELSE 0 END)`,
        [ada.walletId],
      );
      expect(unbalanced).toEqual([]);
    });

    it('A→B and B→A at the same time never deadlock', async () => {
      const ada = await party();
      const bola = await party();
      await seed(ada, '1000000');
      await seed(bola, '1000000');

      const results = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          i % 2
            ? send(ada, { recipientHandle: bola.handle, amountKobo: '10000' })
            : send(bola, { recipientHandle: ada.handle, amountKobo: '10000' }),
        ),
      );

      expect(results.map((r) => r.status)).toEqual(Array(50).fill(201));
      expect(await balance(ada)).toBe('1000000');
      expect(await balance(bola)).toBe('1000000');
    });

    it('10 parallel requests with one key move the money once', async () => {
      const ada = await party();
      const tomi = await party();
      await seed(ada, '100000');
      const key = randomUUID();
      const body = { recipientHandle: tomi.handle, amountKobo: '10000' };

      const results = await Promise.all(
        Array.from({ length: 10 }, () => send(ada, body, key)),
      );

      for (const r of results) {
        expect([201, 409]).toContain(r.status);
        if (r.status === 409)
          expect(r.body.code).toBe('IDEMPOTENCY_IN_PROGRESS');
      }
      const references = new Set(
        results
          .filter((r) => r.status === 201)
          .map((r) => (r.body as TransactionBody).reference),
      );
      expect(references.size).toBe(1);
      expect(await balance(ada)).toBe('90000');
      expect(await transferRows(ada.walletId, 'transfer_out')).toBe(1);
    });
  });

  it('the database refuses an overdraft that skips the service', async () => {
    const ada = await party();
    const tomi = await party();
    await seed(ada, '1000');
    const [from, to] = await Promise.all(
      [ada, tomi].map(
        async (p) =>
          (
            await dataSource.query<{ id: string }[]>(
              `SELECT id FROM ledger_accounts WHERE wallet_id = $1`,
              [p.walletId],
            )
          )[0].id,
      ),
    );

    const overdraw = dataSource.transaction(async (manager) => {
      const [entry] = await manager.query<{ id: string }[]>(
        `INSERT INTO journal_entries (reference, kind) VALUES ($1, 'p2p_transfer') RETURNING id`,
        [`raw:${randomUUID()}`],
      );
      await manager.query(
        `INSERT INTO ledger_lines (journal_entry_id, ledger_account_id, direction, amount_kobo)
         VALUES ($1, $2, 'debit', 5000), ($1, $3, 'credit', 5000)`,
        [entry.id, from, to],
      );
    });

    await expect(overdraw).rejects.toMatchObject({
      driverError: { code: '23514' },
    });
    expect(await balance(ada)).toBe('1000');
  });
});
