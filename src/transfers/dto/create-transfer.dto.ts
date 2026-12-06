import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export const TRANSFER_NOTE_MAX_LENGTH = 140;

export class CreateTransferDto {
  @ApiProperty({
    example: 'tomi-stores',
    description:
      'The recipient; a leading @, spaces and capitals are tolerated',
  })
  @IsString()
  @MaxLength(64)
  recipientHandle: string;

  @ApiProperty({
    example: '500000',
    pattern: '^[1-9]\\d*$',
    description:
      'Kobo as a string of digits (₦5,000.00 is "500000"); at most ₦100,000.00 in test mode',
  })
  @IsString()
  @MaxLength(19)
  amountKobo: string;

  @ApiPropertyOptional({
    example: 'for the shoes',
    maxLength: TRANSFER_NOTE_MAX_LENGTH,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(TRANSFER_NOTE_MAX_LENGTH)
  note?: string | null;
}
