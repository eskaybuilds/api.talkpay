import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import {
  EMAIL_SENDER,
  EmailSender,
} from '../../src/auth/services/email-sender';
import { setupSwagger } from '../../src/common/swagger/swagger';

export class CapturingEmailSender implements EmailSender {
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

// The real app, real Postgres, with only the email sender swapped so tests can read the codes.
export async function createTestApp(
  email: CapturingEmailSender,
): Promise<NestFastifyApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EMAIL_SENDER)
    .useValue(email)
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  configureApp(app);
  setupSwagger(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

export const freshEmail = (): string => `e2e-${randomUUID()}@example.com`;

// A verified, signed-in user; returns the bearer header to send.
export async function signedInUser(
  app: NestFastifyApplication,
  email: CapturingEmailSender,
  displayName = 'Ada Okafor',
): Promise<{ Authorization: string }> {
  const address = freshEmail();
  const http = request(app.getHttpServer());
  await http
    .post('/v1/auth/register')
    .send({ email: address, password: 'correct horse battery', displayName })
    .expect(201);
  const res = await request(app.getHttpServer())
    .post('/v1/auth/verify-email')
    .send({ email: address, code: email.codeFor(address) })
    .expect(200);
  return {
    Authorization: `Bearer ${(res.body as { accessToken: string }).accessToken}`,
  };
}

// Handles are global and permanent, so each test claims unique ones.
export const freshHandle = (prefix = 'e2e'): string =>
  `${prefix}-${randomUUID().slice(0, 8)}`;
