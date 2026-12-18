import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { PriceTables } from '../product/price-tables';
import type { ProductSize } from '../product/product-size';
import { availableStock } from '../product/stock';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { OrderItemDto } from './dto/order-item.dto';
import type { Preparation } from './preparation';

interface ProductIdentity {
  productId: number;
  productName: string;
  size: ProductSize;
}

interface OrderItemSnapshot extends ProductIdentity {
  preparation: Preparation;
  quantity: number;
}

interface PricedItem extends OrderItemSnapshot {
  unitPriceInCents: number;
  subtotalInCents: number;
}

export interface PendingPickup {
  orderId: number;
  customerName: string | null;
  createdAt: Date;
  scheduledAt: Date | null;
  items: OrderItemSnapshot[];
}

export interface Order {
  id: number;
  customerName: string | null;
  createdAt: Date;
  priceTableId: number;
  items: PricedItem[];
  totalInCents: number;
  pickup: {
    status: 'pending' | 'confirmed';
    scheduledAt: Date | null;
    confirmedAt: Date | null;
  };
}

export interface PickupConfirmation extends Order {
  message: string;
}

interface OrderRow {
  id: number;
  customer_name: string | null;
  created_at: Date;
  price_table_id: number;
  scheduled_at: Date | null;
  confirmed_at: Date | null;
}

interface OrderItemRow {
  product_id: number;
  product_name: string;
  product_size: ProductSize;
  preparation: Preparation;
  quantity: number;
  unit_price_in_cents: number;
}

interface ProductStock {
  id: number;
  name: string;
  size: ProductSize;
  active: boolean;
  physical: number;
  reserved: number;
}

interface Shortage extends ProductIdentity {
  requested: number;
  available: number;
  missing: number;
}

function orderTotal(items: PricedItem[]): number {
  const total: number = items.reduce(
    (sum: number, item: PricedItem): number => sum + item.subtotalInCents,
    0,
  );
  if (!Number.isSafeInteger(total)) {
    throw new BadRequestException('Total do pedido excede o valor permitido.');
  }
  return total;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly priceTables: PriceTables,
  ) {}

  async register({
    items,
    scheduledAt,
    customerName,
  }: CreateOrderDto): Promise<Order> {
    const quantities: Map<number, number> = new Map<number, number>();
    for (const item of items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }

    return this.database.transaction(
      async (client: PoolClient): Promise<Order> => {
        const productIds: number[] = [...quantities.keys()];
        const { rows: products } = await client.query<ProductStock>(
          `SELECT id, name, size, active, physical, reserved
        FROM products WHERE id = ANY($1::integer[]) ORDER BY id FOR NO KEY UPDATE`,
          [productIds],
        );

        const productsById: Map<number, ProductStock> = new Map(
          products.map((product: ProductStock): [number, ProductStock] => [
            product.id,
            product,
          ]),
        );
        const missingIds: number[] = productIds.filter(
          (id: number): boolean => !productsById.has(id),
        );
        if (missingIds.length > 0) {
          throw new NotFoundException({
            message: 'Produto não encontrado.',
            productIds: missingIds,
          });
        }
        const inactiveProducts: ProductIdentity[] = products
          .filter((product: ProductStock): boolean => !product.active)
          .map(({ id, name, size }: ProductStock): ProductIdentity => ({
            productId: id,
            productName: name,
            size,
          }));
        if (inactiveProducts.length > 0) {
          throw new ConflictException({
            message: 'Produto inativo.',
            productIds: inactiveProducts.map(
              ({ productId }: ProductIdentity): number => productId,
            ),
            products: inactiveProducts,
          });
        }

        const shortages: Shortage[] = [];
        for (const product of products) {
          const requested: number = quantities.get(product.id)!;
          const available: number = availableStock(
            product.physical,
            product.reserved,
          );
          if (requested > available) {
            shortages.push({
              productId: product.id,
              productName: product.name,
              size: product.size,
              requested,
              available,
              missing: requested - available,
            });
          }
        }
        if (shortages.length > 0) {
          throw new ConflictException({
            message: 'Estoque insuficiente.',
            shortages,
          });
        }

        const { priceTableId, priceByProduct } =
          await this.priceTables.readCurrentProductPrices(client, productIds);
        const pricedItems: PricedItem[] = items.map(
          (item: OrderItemDto): PricedItem => {
            const product: ProductStock | undefined = productsById.get(
              item.productId,
            );
            const price = priceByProduct.get(item.productId);
            if (!product || !price) {
              throw new Error(
                `Could not resolve product ${item.productId} in price table ${priceTableId}.`,
              );
            }
            return {
              productId: item.productId,
              preparation: item.preparation,
              quantity: item.quantity,
              productName: price.name,
              size: product.size,
              unitPriceInCents: price.price_in_cents,
              subtotalInCents: item.quantity * price.price_in_cents,
            };
          },
        );
        const totalInCents: number = orderTotal(pricedItems);
        const { rows: orders } = await client.query<OrderRow>(
          `INSERT INTO orders (price_table_id, customer_name, scheduled_at)
        VALUES ($1, $2, $3) RETURNING *`,
          [priceTableId, customerName, scheduledAt],
        );
        const order: OrderRow = orders[0];

        for (const [index, item] of pricedItems.entries()) {
          await client.query(
            `INSERT INTO order_items
          (order_id, line_number, product_id, product_name, product_size, preparation, quantity, unit_price_in_cents)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              order.id,
              index + 1,
              item.productId,
              item.productName,
              item.size,
              item.preparation,
              item.quantity,
              item.unitPriceInCents,
            ],
          );
        }
        for (const [id, quantity] of quantities) {
          await client.query(
            'UPDATE products SET reserved = reserved + $2 WHERE id = $1',
            [id, quantity],
          );
        }
        return this.present(order, pricedItems, totalInCents);
      },
    );
  }

  async listPendingPickups(): Promise<PendingPickup[]> {
    const { rows } = await this.database.query<PendingPickup>(`
      SELECT o.id AS "orderId", o.customer_name AS "customerName",
        o.created_at AS "createdAt", o.scheduled_at AS "scheduledAt",
        COALESCE(
          jsonb_agg(jsonb_build_object(
            'productId', i.product_id,
            'productName', i.product_name,
            'size', i.product_size,
            'preparation', i.preparation,
            'quantity', i.quantity
          ) ORDER BY i.line_number) FILTER (WHERE i.order_id IS NOT NULL),
          '[]'::jsonb
        ) AS items
      FROM orders o
      LEFT JOIN order_items i ON i.order_id = o.id
      WHERE o.confirmed_at IS NULL
      GROUP BY o.id
      ORDER BY o.scheduled_at ASC NULLS LAST, o.created_at ASC, o.id ASC
    `);
    return rows;
  }

  async get(id: number): Promise<Order> {
    return this.database.transaction(
      async (client: PoolClient): Promise<Order> => {
        const { rows } = await client.query<OrderRow>(
          'SELECT * FROM orders WHERE id = $1',
          [id],
        );
        if (!rows[0]) {
          throw new NotFoundException('Pedido não encontrado.');
        }
        return this.read(client, rows[0]);
      },
    );
  }

  async confirm(id: number): Promise<PickupConfirmation> {
    return this.database.transaction(
      async (client: PoolClient): Promise<PickupConfirmation> => {
        const { rows } = await client.query<OrderRow>(
          'SELECT * FROM orders WHERE id = $1 FOR UPDATE',
          [id],
        );
        const order: OrderRow | undefined = rows[0];
        if (!order) {
          throw new NotFoundException('Pedido não encontrado.');
        }
        if (order.confirmed_at !== null) {
          return {
            ...(await this.read(client, order)),
            message: 'Retirada já confirmada',
          };
        }

        await client.query(
          `SELECT id FROM products WHERE id IN
        (SELECT product_id FROM order_items WHERE order_id = $1) ORDER BY id FOR NO KEY UPDATE`,
          [id],
        );
        const { rows: confirmed } = await client.query<OrderRow>(
          `UPDATE orders SET confirmed_at = clock_timestamp()
        WHERE id = $1 RETURNING *`,
          [id],
        );
        await client.query(
          `WITH picked AS (
          SELECT product_id, sum(quantity)::integer AS quantity FROM order_items WHERE order_id = $1 GROUP BY product_id
        ), updated AS (
          UPDATE products p SET physical = p.physical - picked.quantity, reserved = p.reserved - picked.quantity
          FROM picked WHERE p.id = picked.product_id RETURNING p.id, picked.quantity
        )
        INSERT INTO stock_movements (order_id, product_id, kind, quantity, occurred_at)
        SELECT $1, updated.id, 'pickup', -updated.quantity, orders.confirmed_at
        FROM updated JOIN orders ON orders.id = $1`,
          [id],
        );
        return {
          ...(await this.read(client, confirmed[0])),
          message: 'Retirada confirmada',
        };
      },
    );
  }

  private async read(client: PoolClient, order: OrderRow): Promise<Order> {
    const { rows } = await client.query<OrderItemRow>(
      'SELECT * FROM order_items WHERE order_id = $1 ORDER BY line_number',
      [order.id],
    );
    const items: PricedItem[] = rows.map((row: OrderItemRow): PricedItem => ({
      productId: row.product_id,
      productName: row.product_name,
      size: row.product_size,
      preparation: row.preparation,
      quantity: row.quantity,
      unitPriceInCents: row.unit_price_in_cents,
      subtotalInCents: row.quantity * row.unit_price_in_cents,
    }));
    return this.present(order, items, orderTotal(items));
  }

  private present(
    row: OrderRow,
    items: PricedItem[],
    totalInCents: number,
  ): Order {
    return {
      id: row.id,
      priceTableId: row.price_table_id,
      customerName: row.customer_name,
      createdAt: row.created_at,
      items,
      totalInCents,
      pickup: {
        status: row.confirmed_at === null ? 'pending' : 'confirmed',
        scheduledAt: row.scheduled_at,
        confirmedAt: row.confirmed_at,
      },
    };
  }
}
