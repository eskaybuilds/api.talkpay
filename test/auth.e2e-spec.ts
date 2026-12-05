import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { EMAIL_SENDER, EmailSender } from '../src/auth/services/email-sender';
import { setupSwagger } from '../src/common/swagger/swagger';

// Needs a reachable, migrated Postgres. Each test uses fresh emails, so runs don't collide.
class CapturingEmailSender implements EmailSender {
  private readonly codes = new Map<string, string>();

  sendVerificationCode(to: string, code: string): Promise<void> {
    this.codes.set(to, code);
    return Promise.resolve();
  }

  codeFor(email: string): string {
    const code = this.codes.get(email);
    if (!code) throw new Error(`No code sent to ${email}`);
    return code;
  }
}

describe('Auth (e2e)', () => {
  let app: NestFastifyApplication;
  const email = new CapturingEmailSender();
  const password = 'correct horse battery';

  const http = () => request(app.getHttpServer());
  const freshEmail = () => `e2e-${randomUUID()}@example.com`;
  const wrongCodeFor = (code: string) =>
    code === '000000' ? '111111' : '000000';

  const signUpAndVerify = async (address = freshEmail()) => {
    await http()
      .post('/v1/auth/register')
      .send({ email: address, password, displayName: 'Ada Okafor' })
      .expect(201);
    const res = await http()
      .post('/v1/auth/verify-email')
      .send({
        email: address,
        code: email.codeFor(address),
        deviceName: 'First phone',
        deviceType: 'ios',
      })
      .expect(200);
    return {
      address,
      tokens: res.body as {
        accessToken: string;
        refreshToken: string;
        sessionId: string;
      },
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_SENDER)
      .useValue(email)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    setupSwagger(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('sign-up and email verification', () => {
    it('signs up, rejects a wrong code with tries left, then verifies and signs in', async () => {
      const address = freshEmail();
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: address.toUpperCase(),
          password,
          displayName: '  Ada Okafor  ',
        })
        .expect(201);
      expect(res.body.email).toBe(address);

      const code = email.codeFor(address);
      const wrong = await http()
        .post('/v1/auth/verify-email')
        .send({ email: address, code: wrongCodeFor(code) })
        .expect(400);
      expect(wrong.body).toMatchObject({
        code: 'CODE_INVALID',
        details: { attemptsRemaining: 2 },
      });

      const verified = await http()
        .post('/v1/auth/verify-email')
        .send({ email: address, code })
        .expect(200);
      expect(verified.body).toMatchObject({
        accessTokenExpiresIn: 900,
        sessionId: expect.any(String),
      });
      expect(verified.body.refreshToken).toMatch(
        /^[0-9a-f-]{36}\.[A-Za-z0-9_-]+$/,
      );
    });

    it('locks the code after three wrong tries, and a resent code works', async () => {
      const address = freshEmail();
      await http()
        .post('/v1/auth/register')
        .send({ email: address, password, displayName: 'Ada' })
        .expect(201);
      const wrong = wrongCodeFor(email.codeFor(address));

      for (const remaining of [2, 1]) {
        const res = await http()
          .post('/v1/auth/verify-email')
          .send({ email: address, code: wrong })
          .expect(400);
        expect(res.body).toMatchObject({
          code: 'CODE_INVALID',
          details: { attemptsRemaining: remaining },
        });
      }
      const third = await http()
        .post('/v1/auth/verify-email')
        .send({ email: address, code: wrong })
        .expect(400);
      expect(third.body.code).toBe('CODE_ATTEMPTS_EXCEEDED');
      const lockedOut = await http()
        .post('/v1/auth/verify-email')
        .send({ email: address, code: email.codeFor(address) })
        .expect(400);
      expect(lockedOut.body.code).toBe('CODE_ATTEMPTS_EXCEEDED');

      await http()
        .post('/v1/auth/resend-code')
        .send({ email: address })
        .expect(204);
      await http()
        .post('/v1/auth/verify-email')
        .send({ email: address, code: email.codeFor(address) })
        .expect(200);
    });

    it('refuses to sign up an email that is already verified', async () => {
      const { address } = await signUpAndVerify();
      const res = await http()
        .post('/v1/auth/register')
        .send({ email: address, password, displayName: 'X' })
        .expect(409);
      expect(res.body.code).toBe('EMAIL_IN_USE');
    });

    it('answers resend-code the same way for unknown emails', async () => {
      await http()
        .post('/v1/auth/resend-code')
        .send({ email: freshEmail() })
        .expect(204);
    });
  });

  describe('login', () => {
    it('logs in with the right password and refuses a wrong one or an unknown email alike', async () => {
      const { address } = await signUpAndVerify();
      await http()
        .post('/v1/auth/login')
        .send({ email: address, password })
        .expect(200);

      const wrong = await http()
        .post('/v1/auth/login')
        .send({ email: address, password: 'not the password' })
        .expect(401);
      const unknown = await http()
        .post('/v1/auth/login')
        .send({ email: freshEmail(), password })
        .expect(401);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('tells an unverified account to verify first', async () => {
      const address = freshEmail();
      await http()
        .post('/v1/auth/register')
        .send({ email: address, password, displayName: 'Ada' })
        .expect(201);
      const res = await http()
        .post('/v1/auth/login')
        .send({ email: address, password })
        .expect(403);
      expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    });
  });

  describe('refresh tokens', () => {
    it('rotates: the new refresh token works and the access token reaches a guarded route', async () => {
      const { tokens } = await signUpAndVerify();
      const rotated = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(200);
      expect(rotated.body.refreshToken).not.toBe(tokens.refreshToken);

      await http()
        .get('/v1/auth/sessions')
        .set('Authorization', `Bearer ${rotated.body.accessToken}`)
        .expect(200);
      await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(200);
    });

    it('treats reuse of a rotated token as theft and signs out the whole family', async () => {
      const { tokens } = await signUpAndVerify();
      const rotated = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(200);

      const reuse = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(401);
      expect(reuse.body.code).toBe('REFRESH_TOKEN_REUSED');

      // The legitimate holder's newer tokens are revoked too: both parties must sign in again.
      const after = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(401);
      expect(after.body.code).toBe('INVALID_REFRESH_TOKEN');
      const guarded = await http()
        .get('/v1/auth/sessions')
        .set('Authorization', `Bearer ${rotated.body.accessToken}`)
        .expect(401);
      expect(guarded.body.code).toBe('UNAUTHENTICATED');
    });

    it('lets exactly one of two simultaneous refreshes with the same token succeed', async () => {
      const { tokens } = await signUpAndVerify();
      const results = await Promise.all([
        http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken }),
        http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(results.find((r) => r.status === 401)?.body.code).toBe(
        'REFRESH_TOKEN_REUSED',
      );
    });

    it('rejects a malformed or made-up refresh token', async () => {
      for (const refreshToken of [
        'nonsense',
        `${randomUUID()}.made-up-secret`,
      ]) {
        const res = await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken })
          .expect(401);
        expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
      }
    });
  });

  describe('sessions and logout', () => {
    it('lists sessions, revokes the others, and never reveals someone else’s session', async () => {
      const { address, tokens: first } = await signUpAndVerify();
      const second = await http()
        .post('/v1/auth/login')
        .send({
          email: address,
          password,
          deviceName: 'Tablet',
          deviceType: 'android',
        })
        .expect(200);
      const auth = { Authorization: `Bearer ${second.body.accessToken}` };

      const listed = await http()
        .get('/v1/auth/sessions')
        .set(auth)
        .expect(200);
      const sessions = listed.body as {
        current: boolean;
        deviceName: string;
      }[];
      expect(sessions).toHaveLength(2);
      expect(sessions.find((s) => s.current)).toMatchObject({
        deviceName: 'Tablet',
      });

      const stranger = await signUpAndVerify();
      const foreign = await http()
        .delete(`/v1/auth/sessions/${stranger.tokens.sessionId}`)
        .set(auth)
        .expect(404);
      expect(foreign.body.code).toBe('SESSION_NOT_FOUND');

      await http()
        .post('/v1/auth/sessions/revoke-others')
        .set(auth)
        .expect(204);
      await http()
        .get('/v1/auth/sessions')
        .set('Authorization', `Bearer ${first.accessToken}`)
        .expect(401);
      const remaining = await http()
        .get('/v1/auth/sessions')
        .set(auth)
        .expect(200);
      expect(remaining.body).toHaveLength(1);
    });

    it('logs out: the access token stops working immediately', async () => {
      const { tokens } = await signUpAndVerify();
      const auth = { Authorization: `Bearer ${tokens.accessToken}` };
      await http().post('/v1/auth/logout').set(auth).expect(204);
      await http().get('/v1/auth/sessions').set(auth).expect(401);
      await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(401);
    });

    it('rejects a guarded route without a bearer token', async () => {
      const res = await http().get('/v1/auth/sessions').expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    });
  });

  it('documents the auth routes and their error codes in the OpenAPI spec', async () => {
    const res = await http().get('/docs/openapi.json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/v1/auth/register',
        '/v1/auth/verify-email',
        '/v1/auth/login',
        '/v1/auth/refresh',
        '/v1/auth/sessions',
      ]),
    );
    expect(res.body.components.schemas.ApiErrorCode.enum).toContain(
      'REFRESH_TOKEN_REUSED',
    );
  });
});
