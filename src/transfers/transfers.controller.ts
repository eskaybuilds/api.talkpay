import { Body, Controller, Headers, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthContext } from '../auth/interfaces/auth-context';
import { ApiErrorDto } from '../common/errors/api-error';
import { TransactionDto } from '../transactions/dto/transaction.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { PerformTransferUsecase } from './usecases/performTransfer.usecase';

@ApiTags('transfers')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@UseGuards(JwtAuthGuard)
@Controller({ path: 'transfers', version: '1' })
export class TransfersController {
  constructor(private readonly transfer: PerformTransferUsecase) {}

  @Post()
  @ApiOperation({
    summary: 'Send money to another TalkPay handle',
    description:
      'A retry with the same Idempotency-Key and body returns the first result and moves no more money.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      '8–64 of A–Z a–z 0–9 - _; one per user action (a UUID), reused on every retry of it',
  })
  @ApiCreatedResponse({
    type: TransactionDto,
    description: "The sender's transfer_out row",
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'IDEMPOTENCY_KEY_INVALID · AMOUNT_INVALID · AMOUNT_ABOVE_LIMIT · SELF_TRANSFER · INSUFFICIENT_FUNDS',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'WALLET_NOT_FOUND · HANDLE_NOT_FOUND',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'IDEMPOTENCY_IN_PROGRESS',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'IDEMPOTENCY_KEY_REUSED',
  })
  create(
    @CurrentAuth() auth: AuthContext,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateTransferDto,
  ): Promise<TransactionDto> {
    return this.transfer.execute(auth, idempotencyKey, dto);
  }
}
