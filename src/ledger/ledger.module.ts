import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JournalEntry } from './entities/journal-entry.entity';
import { LedgerAccount } from './entities/ledger-account.entity';
import { LedgerLine } from './entities/ledger-line.entity';
import { LedgerRepository } from './repositories/ledger.repository';
import { LedgerService } from './services/ledger.service';

// No controller: money only moves through use cases in other domains (seed funding, transfers).
@Module({
  imports: [
    TypeOrmModule.forFeature([LedgerAccount, JournalEntry, LedgerLine]),
  ],
  providers: [LedgerRepository, LedgerService],
  exports: [LedgerRepository, LedgerService],
})
export class LedgerModule {}
