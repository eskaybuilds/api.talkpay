import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthContext } from '../auth/interfaces/auth-context';
import { ApiErrorDto } from '../common/errors/api-error';
import { ListTransactionsQueryDto } from './dto/list-transactions.dto';
import { TransactionPageDto } from './dto/transaction.dto';
import { GetTransactionsUsecase } from './usecases/getTransactions.usecase';

@ApiTags('transactions')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@UseGuards(JwtAuthGuard)
@Controller({ path: 'transactions', version: '1' })
export class TransactionsController {
  constructor(private readonly getTransactions: GetTransactionsUsecase) {}

  @Get()
  @ApiOkResponse({ type: TransactionPageDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'CURSOR_INVALID' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'WALLET_NOT_FOUND' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() query: ListTransactionsQueryDto,
  ): Promise<TransactionPageDto> {
    return this.getTransactions.execute(auth, query);
  }
}
