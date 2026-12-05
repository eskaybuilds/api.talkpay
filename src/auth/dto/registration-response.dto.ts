import { ApiProperty } from '@nestjs/swagger';

export class RegistrationResponseDto {
  @ApiProperty({ example: 'ada@example.com' })
  email: string;

  @ApiProperty({
    format: 'date-time',
    description: 'When the emailed code stops working',
  })
  codeExpiresAt: string;
}
