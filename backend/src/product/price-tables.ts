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

@Injectable()
export class PriceTables {
  async publishPrice(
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
