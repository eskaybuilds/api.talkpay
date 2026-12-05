import { EntityManager } from 'typeorm';
import { ApiErrorCode } from '../../common/errors/api-error';
import { EmailVerificationCode } from '../entities/email-verification-code.entity';
import { EmailVerificationCodesRepository } from '../repositories/email-verification-codes.repository';
import { sha256Hex } from './secrets';
import { VerificationCodeService } from './verification-code.service';

const manager = {} as EntityManager;

const activeCode = (
  overrides: Partial<EmailVerificationCode> = {},
): EmailVerificationCode => ({
  id: 'code-1',
  userId: 'user-1',
  codeHash: sha256Hex('123456'),
  failedAttempts: 0,
  expiresAt: new Date(Date.now() + 60_000),
  consumedAt: null,
  createdAt: new Date(),
  ...overrides,
});

describe('VerificationCodeService', () => {
  let current: EmailVerificationCode | null;
  let repo: Record<
    | 'findActiveForUpdate'
    | 'recordFailedAttempt'
    | 'markConsumed'
    | 'replaceActive',
    jest.Mock
  >;
  let sender: { sendVerificationCode: jest.Mock };
  let service: VerificationCodeService;

  beforeEach(() => {
    current = activeCode();
    repo = {
      findActiveForUpdate: jest.fn(() => Promise.resolve(current)),
      recordFailedAttempt: jest.fn(() => Promise.resolve()),
      markConsumed: jest.fn(() => Promise.resolve()),
      replaceActive: jest.fn(() => Promise.resolve()),
    };
    sender = { sendVerificationCode: jest.fn(() => Promise.resolve()) };
    service = new VerificationCodeService(
      repo as unknown as EmailVerificationCodesRepository,
      sender,
    );
  });

  it('accepts the right code and consumes it', async () => {
    await expect(service.check('user-1', '123456', manager)).resolves.toEqual({
      ok: true,
    });
    expect(repo.markConsumed).toHaveBeenCalledWith('code-1', manager);
    expect(repo.recordFailedAttempt).not.toHaveBeenCalled();
  });

  it('counts a wrong code and says how many tries are left', async () => {
    await expect(service.check('user-1', '000000', manager)).resolves.toEqual({
      ok: false,
      error: ApiErrorCode.CODE_INVALID,
      attemptsRemaining: 2,
    });
    expect(repo.recordFailedAttempt).toHaveBeenCalledWith('code-1', manager);
  });

  it('turns the third wrong code into attempts-exceeded', async () => {
    current = activeCode({ failedAttempts: 2 });
    await expect(service.check('user-1', '000000', manager)).resolves.toEqual({
      ok: false,
      error: ApiErrorCode.CODE_ATTEMPTS_EXCEEDED,
    });
  });

  it('refuses even the right code once the tries are used up', async () => {
    current = activeCode({ failedAttempts: 3 });
    await expect(
      service.check('user-1', '123456', manager),
    ).resolves.toMatchObject({
      error: ApiErrorCode.CODE_ATTEMPTS_EXCEEDED,
    });
    expect(repo.markConsumed).not.toHaveBeenCalled();
  });

  it('refuses an expired code and a missing one as expired', async () => {
    current = activeCode({ expiresAt: new Date(Date.now() - 1) });
    await expect(
      service.check('user-1', '123456', manager),
    ).resolves.toMatchObject({ error: ApiErrorCode.CODE_EXPIRED });
    current = null;
    await expect(
      service.check('user-1', '123456', manager),
    ).resolves.toMatchObject({ error: ApiErrorCode.CODE_EXPIRED });
  });

  it('emails the plain code but stores only its hash', async () => {
    await service.issue('user-1', 'ada@example.com');
    const code = sender.sendVerificationCode.mock.calls[0][1];
    expect(code).toMatch(/^\d{6}$/);
    expect(repo.replaceActive).toHaveBeenCalledWith(
      'user-1',
      sha256Hex(code),
      expect.any(Date),
      undefined,
    );
  });
});
