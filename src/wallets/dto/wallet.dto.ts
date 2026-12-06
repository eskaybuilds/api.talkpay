import { ApiProperty } from '@nestjs/swagger';
import { WalletStatus } from '../entities/wallet.entity';

export class WalletDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    example: 'ada-okafor',
    description: 'Without the @; permanent once claimed',
  })
  handle: string;

  @ApiProperty({ example: 'Ada Okafor' })
  displayName: string;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({ enum: WalletStatus, enumName: 'WalletStatus' })
  status: WalletStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}
