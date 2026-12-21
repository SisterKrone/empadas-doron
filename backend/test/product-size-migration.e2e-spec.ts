import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { initialMigration } from '../src/database/migrations/001-initial';
import { bootstrapManager } from './auth-fixture';

const connectionString: string | undefined = process.env.TEST_DATABASE_URL;
const describeDatabase: typeof describe = connectionString
  ? describe
  : describe.skip;

describeDatabase('Migração do catálogo para tamanhos', () => {
  it('preserva um produto e sua retirada pendente da versão anterior', async (): Promise<void> => {
    const schema: string = `doron_migration_${randomUUID().replaceAll('-', '')}`;
    const admin: Pool = new Pool({ connectionString });
    const pool: Pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
    });
    let app: INestApplication<App> | undefined;
    let schemaCreated: boolean = false;

    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      schemaCreated = true;
      const { rows: selectedSchema } = await pool.query<{
        current_schema: string;
      }>('SELECT current_schema()');
      if (selectedSchema[0]?.current_schema !== schema) {
        throw new Error('Falha ao isolar o esquema da migração de teste.');
      }
      await pool.query(initialMigration);
      await pool.query(
        'CREATE TABLE schema_migrations (version integer PRIMARY KEY)',
      );
      await pool.query('INSERT INTO schema_migrations (version) VALUES (1)');
      await pool.query(`
        INSERT INTO products (name, physical, reserved)
          VALUES ('Empada da versão anterior', 8, 5);
        INSERT INTO product_prices (price_table_id, product_id, price_in_cents)
          VALUES (1, 1, 450);
        INSERT INTO orders (price_table_id, customer_name)
          VALUES (1, 'Cliente fictício');
        INSERT INTO order_items
          (order_id, line_number, product_id, product_name, preparation, quantity, unit_price_in_cents)
          VALUES (1, 1, 1, 'Empada da versão anterior', 'fried', 5, 450);
        INSERT INTO stock_movements (product_id, kind, quantity)
          VALUES (1, 'production', 8);
      `);

      const fixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(Pool)
        .useValue(pool)
        .compile();
      app = fixture.createNestApplication<INestApplication<App>>();
      await app.init();
      const client: request.Agent = await bootstrapManager(app);

      await client
        .get('/products/1')
        .expect(200)
        .expect(({ body }: request.Response): void => {
          expect(body).toMatchObject({
            name: 'Empada da versão anterior',
            size: 'snack',
            priceInCents: 450,
            stock: { physical: 8, reserved: 5, available: 3 },
          });
        });
      await client
        .get('/orders/1')
        .expect(200)
        .expect(({ body }: request.Response): void => {
          expect(body).toMatchObject({
            totalInCents: 2250,
            items: [
              {
                productId: 1,
                productName: 'Empada da versão anterior',
                size: 'snack',
                quantity: 5,
              },
            ],
            pickup: { status: 'pending' },
            registeredBy: null,
          });
        });
      await client
        .get('/products/1/production-entries')
        .expect(200)
        .expect(({ body }: request.Response): void => {
          expect(body).toMatchObject([{ quantity: 8, performedBy: null }]);
        });
      await client
        .post('/orders/1/pickup/confirm')
        .expect(200)
        .expect(({ body }: request.Response): void => {
          expect(body).toMatchObject({
            registeredBy: null,
            pickup: { confirmedBy: { username: 'gerencia-teste' } },
          });
        });
      await client
        .get('/products/1')
        .expect(200)
        .expect(({ body }: request.Response): void => {
          expect(body).toMatchObject({
            stock: { physical: 3, reserved: 0, available: 3 },
          });
        });
      const { rows } = await pool.query<{ version: number }>(
        'SELECT version FROM schema_migrations ORDER BY version',
      );
      expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }]);
    } finally {
      try {
        if (app) await app.close();
        else await pool.end();
      } finally {
        try {
          if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        } finally {
          await admin.end();
        }
      }
    }
  });

  it('recusa nomes duplicados na versão anterior e preserva os produtos e a migração 001', async (): Promise<void> => {
    const schema: string = `doron_migration_${randomUUID().replaceAll('-', '')}`;
    const admin: Pool = new Pool({ connectionString });
    const pool: Pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
    });
    const database: DatabaseService = new DatabaseService(pool);
    let schemaCreated: boolean = false;

    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      schemaCreated = true;
      const { rows: selectedSchema } = await pool.query<{
        current_schema: string;
      }>('SELECT current_schema()');
      if (selectedSchema[0]?.current_schema !== schema) {
        throw new Error('Falha ao isolar o esquema da migração de teste.');
      }
      await pool.query(initialMigration);
      await pool.query(
        'CREATE TABLE schema_migrations (version integer PRIMARY KEY)',
      );
      await pool.query('INSERT INTO schema_migrations (version) VALUES (1)');
      await pool.query(`
        INSERT INTO products (name, active, physical, reserved)
          VALUES ('Empada duplicada', true, 8, 0),
                 ('EMPADA DUPLICADA', false, 5, 0);
        INSERT INTO product_prices (price_table_id, product_id, price_in_cents)
          VALUES (1, 1, 450), (1, 2, 500);
      `);

      await expect(database.initialize()).rejects.toThrow(
        /nome e tamanho duplicados: empada duplicada \(Lanche\)/,
      );

      const { rows: migrations } = await pool.query<{ version: number }>(
        'SELECT version FROM schema_migrations ORDER BY version',
      );
      expect(migrations).toEqual([{ version: 1 }]);
      const { rows: products } = await pool.query<{
        id: number;
        name: string;
        active: boolean;
        physical: number;
        reserved: number;
      }>('SELECT * FROM products ORDER BY id');
      expect(products).toEqual([
        {
          id: 1,
          name: 'Empada duplicada',
          active: true,
          physical: 8,
          reserved: 0,
        },
        {
          id: 2,
          name: 'EMPADA DUPLICADA',
          active: false,
          physical: 5,
          reserved: 0,
        },
      ]);
      const { rows: prices } = await pool.query<{
        price_table_id: number;
        product_id: number;
        price_in_cents: number;
      }>('SELECT * FROM product_prices ORDER BY product_id');
      expect(prices).toEqual([
        { price_table_id: 1, product_id: 1, price_in_cents: 450 },
        { price_table_id: 1, product_id: 2, price_in_cents: 500 },
      ]);
    } finally {
      try {
        await database.onApplicationShutdown();
      } finally {
        try {
          if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        } finally {
          await admin.end();
        }
      }
    }
  });
});
