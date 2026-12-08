import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { currentPriceTableIdSql, Database } from './database';
import { idInput, integerInput, objectInput, textInput } from './request-input';
import { availableStock } from './stock';

interface ProductRow {
  id: number;
  name: string;
  active: boolean;
  physical: number;
  reserved: number;
  price_in_cents: number;
}

interface Product {
  id: number;
  name: string;
  active: boolean;
  priceInCents: number;
  stock: { physical: number; reserved: number; available: number };
}

interface ProductionEntry {
  id: number;
  productId: number;
  quantity: number;
  occurredAt: Date;
}

const currentProducts: string = `
  SELECT p.id, p.name, p.active, p.physical, p.reserved, prices.price_in_cents
  FROM products p
  JOIN product_prices prices ON prices.product_id = p.id
  WHERE prices.price_table_id = (${currentPriceTableIdSql})
`;

function presentProduct(row: ProductRow | undefined): Product {
  if (!row) {
    throw new NotFoundException('Produto não encontrado.');
  }
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    priceInCents: row.price_in_cents,
    stock: {
      physical: row.physical,
      reserved: row.reserved,
      available: availableStock(row.physical, row.reserved),
    },
  };
}

async function publishPrice(
  client: PoolClient,
  productId: number,
  price: number,
): Promise<void> {
  await client.query('LOCK TABLE price_tables IN SHARE ROW EXCLUSIVE MODE');
  const previous: { id: number } = (
    await client.query<{ id: number }>(currentPriceTableIdSql)
  ).rows[0];
  const revision: { id: number } = (
    await client.query<{ id: number }>(
      'INSERT INTO price_tables DEFAULT VALUES RETURNING id',
    )
  ).rows[0];
  await client.query(
    `INSERT INTO product_prices (price_table_id, product_id, price_in_cents)
    SELECT $1, product_id, price_in_cents FROM product_prices
    WHERE price_table_id = $2 AND product_id <> $3`,
    [revision.id, previous.id, productId],
  );
  await client.query(
    `INSERT INTO product_prices (price_table_id, product_id, price_in_cents)
    VALUES ($1, $2, $3)`,
    [revision.id, productId, price],
  );
}

@Controller('products')
export class ProductsController {
  constructor(private readonly database: Database) {}

  @Post()
  async create(@Body() body: unknown): Promise<Product> {
    const input: Record<string, unknown> = objectInput(body, 'O produto');
    const name: string = textInput(input.name, 'name');
    const price: number = integerInput(input.priceInCents, 'priceInCents', 0);
    return this.database.transaction(
      async (client: PoolClient): Promise<Product> => {
        const product: { id: number } = (
          await client.query<{ id: number }>(
            'INSERT INTO products (name) VALUES ($1) RETURNING id',
            [name],
          )
        ).rows[0];
        await publishPrice(client, product.id, price);
        return this.read(client, product.id);
      },
    );
  }

  @Get()
  async list(): Promise<Product[]> {
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND p.active ORDER BY p.id`,
    );
    return rows.map(presentProduct);
  }

  @Get(':productId')
  async get(@Param('productId') value: string): Promise<Product> {
    const id: number = idInput(value, 'productId');
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND p.id = $1`,
      [id],
    );
    return presentProduct(rows[0]);
  }

  @Patch(':productId')
  async update(
    @Param('productId') value: string,
    @Body() body: unknown,
  ): Promise<Product> {
    const id: number = idInput(value, 'productId');
    const input: Record<string, unknown> = objectInput(body, 'O produto');
    const name: string | null =
      input.name === undefined ? null : textInput(input.name, 'name');
    const price: number | null =
      input.priceInCents === undefined
        ? null
        : integerInput(input.priceInCents, 'priceInCents', 0);
    if (name === null && price === null) {
      throw new BadRequestException('Informe name ou priceInCents.');
    }

    return this.database.transaction(
      async (client: PoolClient): Promise<Product> => {
        await this.lockProduct(client, id);
        if (name !== null) {
          await client.query('UPDATE products SET name = $2 WHERE id = $1', [
            id,
            name,
          ]);
        }
        if (price !== null) {
          await publishPrice(client, id, price);
        }
        return this.read(client, id);
      },
    );
  }

  @Delete(':productId')
  @HttpCode(204)
  async remove(@Param('productId') value: string): Promise<void> {
    const id: number = idInput(value, 'productId');
    const { rowCount } = await this.database.query(
      'UPDATE products SET active = FALSE WHERE id = $1',
      [id],
    );
    if (rowCount === 0) {
      throw new NotFoundException('Produto não encontrado.');
    }
  }

  @Post(':productId/production-entries')
  async produce(
    @Param('productId') value: string,
    @Body() body: unknown,
  ): Promise<ProductionEntry> {
    const id: number = idInput(value, 'productId');
    const input: Record<string, unknown> = objectInput(body, 'A entrada');
    const quantity: number = integerInput(input.quantity, 'quantity', 1);
    return this.database.transaction(
      async (client: PoolClient): Promise<ProductionEntry> => {
        const product: { physical: number } = await this.lockProduct(
          client,
          id,
        );
        integerInput(product.physical + quantity, 'Saldo físico resultante', 0);
        await client.query(
          'UPDATE products SET physical = physical + $2 WHERE id = $1',
          [id, quantity],
        );
        const { rows } = await client.query<{ id: number; occurred_at: Date }>(
          `INSERT INTO stock_movements
        (product_id, kind, quantity) VALUES ($1, 'production', $2) RETURNING id, occurred_at`,
          [id, quantity],
        );
        return {
          id: rows[0].id,
          productId: id,
          quantity,
          occurredAt: rows[0].occurred_at,
        };
      },
    );
  }

  private async read(client: PoolClient, id: number): Promise<Product> {
    const { rows } = await client.query<ProductRow>(
      `${currentProducts} AND p.id = $1`,
      [id],
    );
    return presentProduct(rows[0]);
  }

  private async lockProduct(
    client: PoolClient,
    id: number,
  ): Promise<{ physical: number }> {
    // Product updates keep the ID stable, so price revisions can still reference it.
    const { rows } = await client.query<{ physical: number }>(
      'SELECT physical FROM products WHERE id = $1 FOR NO KEY UPDATE',
      [id],
    );
    if (!rows[0]) {
      throw new NotFoundException('Produto não encontrado.');
    }
    return rows[0];
  }
}
