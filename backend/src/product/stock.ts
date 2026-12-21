import { NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { integerInput } from '../request-input';
import type { ProductSize } from './product-size';
import { userIdentitySql, type UserIdentity } from '../user/user';

export function availableStock(physical: number, reserved: number): number {
  return physical - reserved;
}

export interface ProductionEntry {
  id: number;
  productId: number;
  quantity: number;
  occurredAt: Date;
  performedBy: UserIdentity | null;
}

export interface LockedProduct {
  physical: number;
  size: ProductSize;
}

export async function registerProduction(
  client: PoolClient,
  id: number,
  quantity: number,
  actor: UserIdentity,
): Promise<ProductionEntry> {
  const product: LockedProduct = await lockProduct(client, id);
  integerInput(product.physical + quantity, 'Saldo físico resultante', 0);
  await client.query(
    'UPDATE products SET physical = physical + $2 WHERE id = $1',
    [id, quantity],
  );
  const { rows } = await client.query<{ id: number; occurred_at: Date }>(
    `INSERT INTO stock_movements
        (product_id, kind, quantity, performed_by) VALUES ($1, 'production', $2, $3) RETURNING id, occurred_at`,
    [id, quantity, actor.id],
  );
  return {
    id: rows[0].id,
    productId: id,
    quantity,
    occurredAt: rows[0].occurred_at,
    performedBy: actor,
  };
}

export async function readProductionEntries(
  client: PoolClient,
  id: number,
): Promise<ProductionEntry[]> {
  const { rows } = await client.query<ProductionEntry>(
    `SELECT m.id, m.product_id AS "productId", m.quantity, m.occurred_at AS "occurredAt",
       ${userIdentitySql} AS "performedBy"
     FROM stock_movements m LEFT JOIN users u ON u.id = m.performed_by
     WHERE m.product_id = $1 AND m.kind = 'production'
     ORDER BY m.occurred_at DESC, m.id DESC`,
    [id],
  );
  return rows;
}

export async function lockProduct(
  client: PoolClient,
  id: number,
): Promise<LockedProduct> {
  // Product updates keep the ID stable, so price revisions can still reference it.
  const { rows } = await client.query<LockedProduct>(
    'SELECT physical, size FROM products WHERE id = $1 FOR NO KEY UPDATE',
    [id],
  );
  if (!rows[0]) {
    throw new NotFoundException('Produto não encontrado.');
  }
  return rows[0];
}
