import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { apiError, ApiErrorCode } from '../../common/errors/api-error';
import {
  VERIFICATION_CODE_MAX_ATTEMPTS,
  VERIFICATION_CODE_TTL_MS,
} from '../auth.constants';
import { EmailVerificationCodesRepository } from '../repositories/email-verification-codes.repository';
import { EMAIL_SENDER, EmailSender } from './email-sender';
import { generateVerificationCode, hashesMatch, sha256Hex } from './secrets';

type CodeCheck =
  { ok: true } | { ok: false; error: ApiErrorCode; attemptsRemaining?: number };

@Injectable()
export class VerificationCodeService {
  constructor(
    private readonly codes: EmailVerificationCodesRepository,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
  ) {}

  // Replaces any earlier code, so only the newest email works.
  async issue(
    userId: string,
    email: string,
    manager?: EntityManager,
  ): Promise<Date> {
    const code = generateVerificationCode();
    const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MS);
    await this.codes.replaceActive(userId, sha256Hex(code), expiresAt, manager);
    await this.emailSender.sendVerificationCode(email, code);
    return expiresAt;
  }

  // Records a failed attempt even though the caller will reject the request, so the count must commit:
  // callers run this in a transaction and throw the returned error only after it commits.
  async check(
    userId: string,
    code: string,
    manager: EntityManager,
  ): Promise<CodeCheck> {
    const active = await this.codes.findActiveForUpdate(userId, manager);
    if (!active) return { ok: false, error: ApiErrorCode.CODE_EXPIRED };
    if (active.failedAttempts >= VERIFICATION_CODE_MAX_ATTEMPTS) {
      return { ok: false, error: ApiErrorCode.CODE_ATTEMPTS_EXCEEDED };
    }
    if (active.expiresAt <= new Date())
      return { ok: false, error: ApiErrorCode.CODE_EXPIRED };

    if (!hashesMatch(active.codeHash, sha256Hex(code))) {
      await this.codes.recordFailedAttempt(active.id, manager);
      const attemptsRemaining =
        VERIFICATION_CODE_MAX_ATTEMPTS - active.failedAttempts - 1;
      return attemptsRemaining > 0
        ? { ok: false, error: ApiErrorCode.CODE_INVALID, attemptsRemaining }
        : { ok: false, error: ApiErrorCode.CODE_ATTEMPTS_EXCEEDED };
    }

    await this.codes.markConsumed(active.id, manager);
    return { ok: true };
  }

  static toHttpError(check: Exclude<CodeCheck, { ok: true }>) {
    const messages: Partial<Record<ApiErrorCode, string>> = {
      [ApiErrorCode.CODE_INVALID]: 'That code is not right.',
      [ApiErrorCode.CODE_EXPIRED]: 'That code has expired. Ask for a new one.',
      [ApiErrorCode.CODE_ATTEMPTS_EXCEEDED]:
        'Too many wrong codes. Ask for a new one.',
    };
    return apiError(
      HttpStatus.BAD_REQUEST,
      check.error,
      messages[check.error] ?? 'Code rejected.',
      check.attemptsRemaining === undefined
        ? undefined
        : { attemptsRemaining: check.attemptsRemaining },
    );
  }
}
