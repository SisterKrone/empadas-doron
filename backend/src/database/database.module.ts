import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { DatabaseService } from './database.service';

@Module({
  providers: [
    DatabaseService,
    { provide: Pool, useFactory: (): Pool => new Pool() },
  ],
  exports: [DatabaseService],
})
export class DatabaseModule {}
