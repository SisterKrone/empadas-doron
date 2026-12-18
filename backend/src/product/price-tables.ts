import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export const currentPriceTableIdSql: string =
  'SELECT max(id) AS id FROM price_tables';

interface ProductPriceRow {
  product_id: number;
  price_in_cents: number;
  name: string;
}

interface CurrentProductPrices {
  priceTableId: number;
  priceByProduct: Map<number, ProductPriceRow>;
}

export interface ProductPriceChange {
  productId: number;
  priceInCents: number;
}

@Injectable()
export class PriceTables {
  async publishPrices(
    client: PoolClient,
    changes: ProductPriceChange[],
  ): Promise<void> {
    const productIds: number[] = changes.map(
      (change: ProductPriceChange): number => change.productId,
    );
    const prices: number[] = changes.map(
      (change: ProductPriceChange): number => change.priceInCents,
    );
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
      WHERE price_table_id = $2 AND product_id <> ALL($3::integer[])`,
      [revision.id, previous.id, productIds],
    );
    await client.query(
      `INSERT INTO product_prices (price_table_id, product_id, price_in_cents)
      SELECT $1, product_id, price_in_cents
      FROM unnest($2::integer[], $3::integer[]) AS changed(product_id, price_in_cents)`,
      [revision.id, productIds, prices],
    );
  }

  async readCurrentProductPrices(
    client: PoolClient,
    productIds: number[],
  ): Promise<CurrentProductPrices> {
    const { rows: tables } = await client.query<{ id: number }>(
      currentPriceTableIdSql,
    );
    const priceTableId: number = tables[0].id;
    const { rows: prices } = await client.query<ProductPriceRow>(
      `
        SELECT prices.product_id, prices.price_in_cents, products.name FROM product_prices prices
        JOIN products ON products.id = prices.product_id
        WHERE prices.price_table_id = $1 AND prices.product_id = ANY($2::integer[])`,
      [priceTableId, productIds],
    );
    const priceByProduct: Map<number, ProductPriceRow> = new Map(
      prices.map((price: ProductPriceRow): [number, ProductPriceRow] => [
        price.product_id,
        price,
      ]),
    );
    return { priceTableId, priceByProduct };
  }
}
