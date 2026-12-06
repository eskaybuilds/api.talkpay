import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class SeedFundingDto {
  @ApiProperty({
    example: '500000',
    pattern: '^[1-9]\\d*$',
    description:
      'Kobo as a string of digits (₦5,000.00 is "500000"); at most ₦1,000,000.00 per call',
  })
  @IsString()
  @MaxLength(19)
  amountKobo: string;
}
