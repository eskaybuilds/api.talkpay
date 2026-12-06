import { ApiProperty } from '@nestjs/swagger';
import {
  TransactionStatus,
  TransactionType,
} from '../entities/transaction.entity';

export class CounterpartyDto {
  @ApiProperty({ example: 'tomi-stores' })
  handle: string;

  @ApiProperty({ example: 'Tomi Stores' })
  displayName: string;
}

export class TransactionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: TransactionType, enumName: 'TransactionType' })
  type: TransactionType;

  @ApiProperty({ enum: TransactionStatus, enumName: 'TransactionStatus' })
  status: TransactionStatus;

  @ApiProperty({
    example: '500000',
    pattern: '^\\d+$',
    description:
      'Kobo as a string of digits, always positive; `type` says which way it moved',
  })
  amountKobo: string;

  @ApiProperty({ example: '0', pattern: '^\\d+$' })
  feeKobo: string;

  @ApiProperty({ example: 'TP-8F2K-91QD' })
  reference: string;

  @ApiProperty({ type: String, nullable: true, example: 'for the shoes' })
  note: string | null;

  @ApiProperty({ type: CounterpartyDto, nullable: true })
  counterparty: CounterpartyDto | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class TransactionPageDto {
  @ApiProperty({ type: [TransactionDto], description: 'Newest first' })
  items: TransactionDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Pass as `cursor` for the next page; null when there are no more',
  })
  nextCursor: string | null;
}
