import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ApiErrorCode {
  UNAUTHENTICATED = 'UNAUTHENTICATED',
  EMAIL_IN_USE = 'EMAIL_IN_USE',
  EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED',
  EMAIL_ALREADY_VERIFIED = 'EMAIL_ALREADY_VERIFIED',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  CODE_INVALID = 'CODE_INVALID',
  CODE_EXPIRED = 'CODE_EXPIRED',
  CODE_ATTEMPTS_EXCEEDED = 'CODE_ATTEMPTS_EXCEEDED',
  INVALID_REFRESH_TOKEN = 'INVALID_REFRESH_TOKEN',
  REFRESH_TOKEN_REUSED = 'REFRESH_TOKEN_REUSED',
  SESSION_NOT_FOUND = 'SESSION_NOT_FOUND',
  WALLET_EXISTS = 'WALLET_EXISTS',
  WALLET_NOT_FOUND = 'WALLET_NOT_FOUND',
  HANDLE_TAKEN = 'HANDLE_TAKEN',
  HANDLE_INVALID = 'HANDLE_INVALID',
  HANDLE_NOT_FOUND = 'HANDLE_NOT_FOUND',
  AMOUNT_INVALID = 'AMOUNT_INVALID',
  AMOUNT_ABOVE_LIMIT = 'AMOUNT_ABOVE_LIMIT',
  CURSOR_INVALID = 'CURSOR_INVALID',
  SELF_TRANSFER = 'SELF_TRANSFER',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  IDEMPOTENCY_KEY_INVALID = 'IDEMPOTENCY_KEY_INVALID',
  IDEMPOTENCY_KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED',
  IDEMPOTENCY_IN_PROGRESS = 'IDEMPOTENCY_IN_PROGRESS',
}

export class ApiErrorDto {
  @ApiProperty({ example: 401 })
  statusCode: number;

  @ApiProperty({ enum: ApiErrorCode, enumName: 'ApiErrorCode' })
  code: ApiErrorCode;

  @ApiProperty({ example: 'Email or password is incorrect.' })
  message: string;

  @ApiPropertyOptional({
    type: Object,
    description: 'Extra fields for this code, e.g. attemptsRemaining',
  })
  details?: Record<string, unknown>;
}

// The app switches on `code`; `message` is for logs and developers, not for display.
export const apiError = (
  status: HttpStatus,
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
): HttpException => {
  const body: ApiErrorDto = {
    statusCode: status,
    code,
    message,
    ...(details && { details }),
  };
  return new HttpException(body, status);
};
