import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import type { CreateProductionEntryDto } from './dto/create-production-entry.dto';
import type { CreateProductDto } from './dto/create-product.dto';
import type { UpdateProductDto } from './dto/update-product.dto';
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

  async create({ name, priceInCents }: CreateProductDto): Promise<Product> {
    return this.database.transaction(
      async (client: PoolClient): Promise<Product> => {
        const product: { id: number } = (
          await client.query<{ id: number }>(
            'INSERT INTO products (name) VALUES ($1) RETURNING id',
            [name],
          )
        ).rows[0];
        await this.priceTables.publishPrice(client, product.id, priceInCents);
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

  async get(id: number): Promise<Product> {
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND p.id = $1`,
      [id],
    );
    return presentProduct(rows[0]);
  }

  async update(
    id: number,
    { name, priceInCents }: UpdateProductDto,
  ): Promise<Product> {
    return this.database.transaction(
      async (client: PoolClient): Promise<Product> => {
        await lockProduct(client, id);
        if (name !== undefined) {
          await client.query('UPDATE products SET name = $2 WHERE id = $1', [
            id,
            name,
          ]);
        }
        if (priceInCents !== undefined) {
          await this.priceTables.publishPrice(client, id, priceInCents);
        }
        return this.read(client, id);
      },
    );
  }

  async remove(id: number): Promise<void> {
    const { rowCount } = await this.database.query(
      'UPDATE products SET active = FALSE WHERE id = $1',
      [id],
    );
    if (rowCount === 0) {
      throw new NotFoundException('Produto não encontrado.');
    }
  }

  async produce(
    id: number,
    { quantity }: CreateProductionEntryDto,
  ): Promise<ProductionEntry> {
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
