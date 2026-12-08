import { NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { integerInput } from '../request-input';

export function availableStock(physical: number, reserved: number): number {
  return physical - reserved;
}

export interface ProductionEntry {
  id: number;
  productId: number;
  quantity: number;
  occurredAt: Date;
}

export async function registerProduction(
  client: PoolClient,
  id: number,
  quantity: number,
): Promise<ProductionEntry> {
  const product: { physical: number } = await lockProduct(client, id);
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
}

export async function lockProduct(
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
