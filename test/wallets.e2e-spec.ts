import { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import {
  CapturingEmailSender,
  createTestApp,
  freshHandle,
  signedInUser,
} from './support/app';

// Needs a reachable, migrated Postgres.
describe('Wallets and handles (e2e)', () => {
  let app: NestFastifyApplication;
  const email = new CapturingEmailSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp(email);
  });

  afterAll(async () => {
    await app.close();
  });

  it('has no wallet until a handle is claimed, then returns it', async () => {
    const auth = await signedInUser(app, email);
    const missing = await http().get('/v1/wallets/me').set(auth).expect(404);
    expect(missing.body.code).toBe('WALLET_NOT_FOUND');

    const handle = freshHandle('ada');
    const created = await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle: `@${handle.toUpperCase()}` })
      .expect(201);
    expect(created.body).toMatchObject({
      handle,
      displayName: 'Ada Okafor',
      currency: 'NGN',
      status: 'active',
    });

    const mine = await http().get('/v1/wallets/me').set(auth).expect(200);
    expect(mine.body).toEqual(created.body);
  });

  it('allows one wallet per user, and handles are permanent', async () => {
    const auth = await signedInUser(app, email);
    await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle: freshHandle() })
      .expect(201);
    const second = await http()
      .post('/v1/wallets')
      .set(auth)
      .send({ handle: freshHandle() })
      .expect(409);
    expect(second.body.code).toBe('WALLET_EXISTS');
  });

  describe('availability', () => {
    it('reports a free handle as available, normalising @ and capitals', async () => {
      const auth = await signedInUser(app, email);
      const handle = freshHandle('free');
      const res = await http()
        .get('/v1/handles/availability')
        .query({ handle: ` @${handle.toUpperCase()} ` })
        .set(auth)
        .expect(200);
      expect(res.body).toEqual({
        handle,
        status: 'available',
        suggestions: [],
      });
    });

    it('reports a taken handle with up to three free, pre-checked suggestions', async () => {
      const owner = await signedInUser(app, email);
      const handle = freshHandle('taken');
      await http().post('/v1/wallets').set(owner).send({ handle }).expect(201);

      const asker = await signedInUser(app, email, 'Tomi Stores');
      const res = await http()
        .get('/v1/handles/availability')
        .query({ handle })
        .set(asker)
        .expect(200);
      expect(res.body.status).toBe('taken');
      expect(res.body.suggestions.length).toBeGreaterThan(0);
      expect(res.body.suggestions.length).toBeLessThanOrEqual(3);

      for (const suggestion of res.body.suggestions as string[]) {
        const check = await http()
          .get('/v1/handles/availability')
          .query({ handle: suggestion })
          .set(asker)
          .expect(200);
        expect(check.body.status).toBe('available');
      }
    });

    it.each(['ab', 'tomi_stores', 'ada--okafor', '-ada'])(
      'reports %p as invalid',
      async (handle) => {
        const auth = await signedInUser(app, email);
        const res = await http()
          .get('/v1/handles/availability')
          .query({ handle })
          .set(auth)
          .expect(200);
        expect(res.body.status).toBe('invalid');
      },
    );

    it('treats reserved handles as taken and refuses to claim them', async () => {
      const auth = await signedInUser(app, email);
      const res = await http()
        .get('/v1/handles/availability')
        .query({ handle: 'support' })
        .set(auth)
        .expect(200);
      expect(res.body.status).toBe('taken');
      const claim = await http()
        .post('/v1/wallets')
        .set(auth)
        .send({ handle: 'support' })
        .expect(409);
      expect(claim.body.code).toBe('HANDLE_TAKEN');
    });

    it('requires sign-in', async () => {
      await http()
        .get('/v1/handles/availability')
        .query({ handle: 'ada' })
        .expect(401);
    });
  });

  describe('claiming', () => {
    it('rejects an invalid handle with HANDLE_INVALID', async () => {
      const auth = await signedInUser(app, email);
      const res = await http()
        .post('/v1/wallets')
        .set(auth)
        .send({ handle: 'Tomi_Stores!' })
        .expect(400);
      expect(res.body.code).toBe('HANDLE_INVALID');
    });

    it('lets exactly one of two users who claim the same handle at once win', async () => {
      const [first, second] = await Promise.all([
        signedInUser(app, email),
        signedInUser(app, email),
      ]);
      const handle = freshHandle('race');
      const results = await Promise.all([
        http().post('/v1/wallets').set(first).send({ handle }),
        http().post('/v1/wallets').set(second).send({ handle }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.code).toBe(
        'HANDLE_TAKEN',
      );
    });
  });

  describe('looking up a handle', () => {
    it('returns only the handle and display name of whoever owns it', async () => {
      const owner = await signedInUser(app, email, 'Tomi Stores');
      const handle = freshHandle('tomi');
      await http().post('/v1/wallets').set(owner).send({ handle }).expect(201);

      const payer = await signedInUser(app, email);
      const res = await http()
        .get(`/v1/handles/@${handle}`)
        .set(payer)
        .expect(200);
      expect(res.body).toEqual({ handle, displayName: 'Tomi Stores' });
    });

    it('404s a handle nobody has', async () => {
      const auth = await signedInUser(app, email);
      const res = await http()
        .get(`/v1/handles/${freshHandle('nobody')}`)
        .set(auth)
        .expect(404);
      expect(res.body.code).toBe('HANDLE_NOT_FOUND');
    });
  });
});
