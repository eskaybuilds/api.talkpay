import { TransactionDto } from '../dto/transaction.dto';
import { Transaction } from '../entities/transaction.entity';

// Expects counterpartyWallet.user to be loaded when there is a counterparty.
export const toTransactionDto = (transaction: Transaction): TransactionDto => {
  const counterparty = transaction.counterpartyWallet;
  return {
    id: transaction.id,
    type: transaction.type,
    status: transaction.status,
    amountKobo: transaction.amountKobo,
    feeKobo: transaction.feeKobo,
    reference: transaction.reference,
    note: transaction.note,
    counterparty: counterparty
      ? {
          handle: counterparty.handle,
          displayName: counterparty.user?.displayName ?? '',
        }
      : null,
    createdAt: transaction.createdAt.toISOString(),
  };
};
