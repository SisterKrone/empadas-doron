import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

export const currentPriceTableIdSql: string =
  'SELECT max(id) AS id FROM price_tables';

const initialMigration: string = `
  CREATE TABLE products (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    physical integer NOT NULL DEFAULT 0 CHECK (physical >= 0),
    reserved integer NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND physical)
  );

  CREATE TABLE price_tables (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY
  );
  INSERT INTO price_tables DEFAULT VALUES;

  CREATE TABLE product_prices (
    price_table_id integer NOT NULL REFERENCES price_tables(id),
    product_id integer NOT NULL REFERENCES products(id),
    price_in_cents integer NOT NULL CHECK (price_in_cents >= 0),
    PRIMARY KEY (price_table_id, product_id)
  );

  CREATE TABLE orders (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    price_table_id integer NOT NULL REFERENCES price_tables(id),
    customer_name text,
    created_at timestamptz NOT NULL DEFAULT now(),
    scheduled_at timestamptz,
    confirmed_at timestamptz
  );

  CREATE TABLE order_items (
    order_id integer NOT NULL REFERENCES orders(id),
    line_number integer NOT NULL,
    product_id integer NOT NULL REFERENCES products(id),
    product_name text NOT NULL,
    preparation text NOT NULL CHECK (preparation IN ('fried', 'frozen')),
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price_in_cents integer NOT NULL CHECK (unit_price_in_cents >= 0),
    PRIMARY KEY (order_id, line_number)
  );

  CREATE TABLE stock_movements (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id),
    order_id integer REFERENCES orders(id),
    kind text NOT NULL CHECK (kind IN ('production', 'pickup')),
    quantity integer NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((kind = 'production' AND quantity > 0 AND order_id IS NULL)
        OR (kind = 'pickup' AND quantity < 0 AND order_id IS NOT NULL)),
    UNIQUE (order_id, product_id)
  );
`;

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly logger: Logger = new Logger(Database.name);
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
      const result: QueryResult = await client.query(
        'SELECT version FROM schema_migrations WHERE version = 1',
      );
      if (result.rowCount === 0) {
        await client.query(initialMigration);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES (1)',
        );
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
