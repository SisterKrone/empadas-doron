import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { currentPriceTableIdSql, Database } from './database';
import { idInput, integerInput, objectInput, textInput } from './request-input';
import { availableStock } from './stock';

type Preparation = 'fried' | 'frozen';

interface OrderedItem {
  productId: number;
  preparation: Preparation;
  quantity: number;
}

interface PricedItem extends OrderedItem {
  productName: string;
  unitPriceInCents: number;
  subtotalInCents: number;
}

interface Order {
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
  preparation: Preparation;
  quantity: number;
  unit_price_in_cents: number;
}

interface ProductStock {
  id: number;
  name: string;
  active: boolean;
  physical: number;
  reserved: number;
}

interface ProductPriceRow {
  product_id: number;
  price_in_cents: number;
  name: string;
}

interface Shortage {
  productId: number;
  productName: string;
  requested: number;
  available: number;
  missing: number;
}

function parseItems(value: unknown): OrderedItem[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new BadRequestException('Informe pelo menos um item.');
  }
  return value.map((element: unknown, index: number): OrderedItem => {
    const field: string = `items[${index}]`;
    const item: Record<string, unknown> = objectInput(element, field);
    const preparation: unknown = item.preparation;
    if (preparation !== 'fried' && preparation !== 'frozen') {
      throw new BadRequestException(
        `${field}.preparation deve ser fried ou frozen.`,
      );
    }
    return {
      productId: integerInput(item.productId, `${field}.productId`, 1),
      preparation,
      quantity: integerInput(item.quantity, `${field}.quantity`, 1),
    };
  });
}

function parseSchedule(value: unknown): Date | null {
  if (value === undefined || value === null) {
    return null;
  }
  const timestamp: string = textInput(value, 'scheduledAt');
  const format: RegExp =
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  const parsed: Date = new Date(timestamp);
  const day: string = timestamp.slice(0, 10);
  const calendarDay: Date = new Date(`${day}T00:00:00Z`);
  if (
    !format.test(timestamp) ||
    !Number.isFinite(parsed.getTime()) ||
    !Number.isFinite(calendarDay.getTime()) ||
    calendarDay.toISOString().slice(0, 10) !== day ||
    day.startsWith('0000-')
  ) {
    throw new BadRequestException(
      'scheduledAt deve conter data, hora e fuso em ISO 8601.',
    );
  }
  return parsed;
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

@Controller('orders')
export class OrdersController {
  constructor(private readonly database: Database) {}

  @Post()
  async register(@Body() body: unknown): Promise<Order> {
    const input: Record<string, unknown> = objectInput(body, 'O pedido');
    const items: OrderedItem[] = parseItems(input.items);
    const scheduledAt: Date | null = parseSchedule(input.scheduledAt);
    const customerName: string | null =
      input.customerName === undefined || input.customerName === null
        ? null
        : textInput(input.customerName, 'customerName');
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
          `SELECT id, name, active, physical, reserved
        FROM products WHERE id = ANY($1::integer[]) ORDER BY id FOR NO KEY UPDATE`,
          [productIds],
        );

        const foundIds: Set<number> = new Set(
          products.map((product: ProductStock): number => product.id),
        );
        const missingIds: number[] = productIds.filter(
          (id: number): boolean => !foundIds.has(id),
        );
        if (missingIds.length > 0) {
          throw new NotFoundException({
            message: 'Produto não encontrado.',
            productIds: missingIds,
          });
        }
        const inactiveIds: number[] = products
          .filter((product: ProductStock): boolean => !product.active)
          .map((product: ProductStock): number => product.id);
        if (inactiveIds.length > 0) {
          throw new ConflictException({
            message: 'Produto inativo.',
            productIds: inactiveIds,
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
        const pricedItems: PricedItem[] = items.map(
          (item: OrderedItem): PricedItem => {
            const price: ProductPriceRow | undefined = priceByProduct.get(
              item.productId,
            );
            if (!price) {
              throw new Error(
                `Price table ${priceTableId} is missing product ${item.productId}.`,
              );
            }
            return {
              ...item,
              productName: price.name,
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
          (order_id, line_number, product_id, product_name, preparation, quantity, unit_price_in_cents)
          VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              order.id,
              index + 1,
              item.productId,
              item.productName,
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

  @Get(':orderId')
  async get(@Param('orderId') value: string): Promise<Order> {
    const id: number = idInput(value, 'orderId');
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

  @Post(':orderId/pickup/confirm')
  @HttpCode(200)
  async confirm(
    @Param('orderId') value: string,
  ): Promise<Order & { message: string }> {
    const id: number = idInput(value, 'orderId');
    return this.database.transaction(
      async (client: PoolClient): Promise<Order & { message: string }> => {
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
