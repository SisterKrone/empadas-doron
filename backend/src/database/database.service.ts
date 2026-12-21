import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

import { initialMigration } from './migrations/001-initial';
import { productSizeMigration } from './migrations/002-product-size';
import { usersMigration } from './migrations/003-users';

const migrations: readonly { version: number; sql: string }[] = [
  { version: 1, sql: initialMigration },
  { version: 2, sql: productSizeMigration },
  { version: 3, sql: usersMigration },
];

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger: Logger = new Logger(DatabaseService.name);
  private migration: Promise<void> | undefined;

  constructor(private readonly pool: Pool) {
    pool.on('error', (error: Error): void => {
      this.logger.error(
        'Conexão ociosa com PostgreSQL interrompida.',
        error.stack,
      );
    });
  }

  async initialize(): Promise<void> {
    this.migration ??= this.migrate();
    try {
      await this.migration;
    } catch (error: unknown) {
      this.migration = undefined;
      throw error;
    }
  }

  async query<Row extends QueryResultRow>(
    statement: string,
    values: unknown[] = [],
  ): Promise<QueryResult<Row>> {
    await this.initialize();
    return this.pool.query<Row>(statement, values);
  }

  async transaction<Result>(
    operation: (client: PoolClient) => Promise<Result>,
  ): Promise<Result> {
    await this.initialize();
    return this.inTransaction(operation);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }

  private async migrate(): Promise<void> {
    await this.inTransaction(async (client: PoolClient): Promise<void> => {
      await client.query('SELECT pg_advisory_xact_lock(972701)');
      await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        version integer PRIMARY KEY
      )`);
      for (const { version, sql } of migrations) {
        const result: QueryResult = await client.query(
          'SELECT version FROM schema_migrations WHERE version = $1',
          [version],
        );
        if (result.rowCount === 0) {
          await client.query(sql);
          await client.query(
            'INSERT INTO schema_migrations (version) VALUES ($1)',
            [version],
          );
        }
      }
    });
  }

  private async inTransaction<Result>(
    operation: (client: PoolClient) => Promise<Result>,
  ): Promise<Result> {
    const client: PoolClient = await this.pool.connect();
    let releaseError: Error | undefined;
    try {
      await client.query('BEGIN');
      const result: Result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error: unknown) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError: unknown) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('ROLLBACK falhou');
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  }
}
