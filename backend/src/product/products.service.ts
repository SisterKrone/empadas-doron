import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import {
  idInput,
  integerInput,
  objectInput,
  textInput,
} from '../request-input';
import { currentPriceTableIdSql, PriceTables } from './price-tables';
import {
  availableStock,
  lockProduct,
  registerProduction,
  type ProductionEntry,
} from './stock';

interface ProductRow {
  id: number;
  name: string;
  active: boolean;
  physical: number;
  reserved: number;
  price_in_cents: number;
}

export interface Product {
  id: number;
  name: string;
  active: boolean;
  priceInCents: number;
  stock: { physical: number; reserved: number; available: number };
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

@Injectable()
export class ProductsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly priceTables: PriceTables,
  ) {}

  async create(body: unknown): Promise<Product> {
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
        await this.priceTables.publishPrice(client, product.id, price);
        return this.read(client, product.id);
      },
    );
  }

  async list(): Promise<Product[]> {
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND p.active ORDER BY p.id`,
    );
    return rows.map(presentProduct);
  }

  async get(value: string): Promise<Product> {
    const id: number = idInput(value, 'productId');
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND p.id = $1`,
      [id],
    );
    return presentProduct(rows[0]);
  }

  async update(value: string, body: unknown): Promise<Product> {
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
        await lockProduct(client, id);
        if (name !== null) {
          await client.query('UPDATE products SET name = $2 WHERE id = $1', [
            id,
            name,
          ]);
        }
        if (price !== null) {
          await this.priceTables.publishPrice(client, id, price);
        }
        return this.read(client, id);
      },
    );
  }

  async remove(value: string): Promise<void> {
    const id: number = idInput(value, 'productId');
    const { rowCount } = await this.database.query(
      'UPDATE products SET active = FALSE WHERE id = $1',
      [id],
    );
    if (rowCount === 0) {
      throw new NotFoundException('Produto não encontrado.');
    }
  }

  async produce(value: string, body: unknown): Promise<ProductionEntry> {
    const id: number = idInput(value, 'productId');
    const input: Record<string, unknown> = objectInput(body, 'A entrada');
    const quantity: number = integerInput(input.quantity, 'quantity', 1);
    return this.database.transaction(
      (client: PoolClient): Promise<ProductionEntry> =>
        registerProduction(client, id, quantity),
    );
  }

  private async read(client: PoolClient, id: number): Promise<Product> {
    const { rows } = await client.query<ProductRow>(
      `${currentProducts} AND p.id = $1`,
      [id],
    );
    return presentProduct(rows[0]);
  }
}
