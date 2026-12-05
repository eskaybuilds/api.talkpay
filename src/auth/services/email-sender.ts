import { Injectable } from '@nestjs/common';
import { LoggerService } from '@app/logger';

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

export interface EmailSender {
  sendVerificationCode(to: string, code: string): Promise<void>;
}

// No email provider is chosen yet (ADR: rotate-refresh-tokens-in-families-and-hash-every-secret).
// Locally the code is read from the API log; e2e tests swap in a capturing sender.
@Injectable()
export class LoggingEmailSender implements EmailSender {
  constructor(private readonly logger: LoggerService) {}

  sendVerificationCode(to: string, code: string): Promise<void> {
    this.logger.info({
      channel: 'auth',
      context: LoggingEmailSender.name,
      message: `Verification code for ${to}: ${code} (logged because no email provider is configured)`,
    });
    return Promise.resolve();
  }
}
