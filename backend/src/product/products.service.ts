import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseError, type PoolClient } from 'pg';
import type { SessionIdentity } from '../auth/access';
import { authorizedWrite } from '../auth/authorized-write';
import { DatabaseService } from '../database/database.service';
import type { UserIdentity } from '../user/user';
import type { CreateProductionEntryDto } from './dto/create-production-entry.dto';
import type {
  CreateProductDto,
  ProductVariantDto,
} from './dto/create-product.dto';
import type { CreateProductsBatchDto } from './dto/create-products-batch.dto';
import type { ListProductsDto } from './dto/list-products.dto';
import type { UpdateProductDto } from './dto/update-product.dto';
import {
  currentPriceTableIdSql,
  PriceTables,
  type ProductPriceChange,
} from './price-tables';
import { productSizeLabel, type ProductSize } from './product-size';
import {
  availableStock,
  lockProduct,
  readProductionEntries,
  registerProduction,
  type LockedProduct,
  type ProductionEntry,
} from './stock';

interface ProductRow {
  id: number;
  name: string;
  size: ProductSize;
  active: boolean;
  physical: number;
  reserved: number;
  price_in_cents: number;
}

export interface Product {
  id: number;
  name: string;
  size: ProductSize;
  active: boolean;
  priceInCents: number;
  stock: { physical: number; reserved: number; available: number };
}

const currentProducts: string = `
  SELECT p.id, p.name, p.size, p.active, p.physical, p.reserved, prices.price_in_cents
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
    size: row.size,
    active: row.active,
    priceInCents: row.price_in_cents,
    stock: {
      physical: row.physical,
      reserved: row.reserved,
      available: availableStock(row.physical, row.reserved),
    },
  };
}

function rethrowProductWriteError(
  error: unknown,
  name: string,
  size: ProductSize,
): never {
  if (!(error instanceof DatabaseError)) {
    throw error;
  }
  if (
    error.code === '23505' &&
    error.constraint === 'products_name_size_unique'
  ) {
    throw new ConflictException(
      `Já existe um produto com o nome ${name} no tamanho ${productSizeLabel(size)}.`,
    );
  }
  if (error.code === '54000') {
    throw new BadRequestException('O nome do produto é longo demais.');
  }
  throw error;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly priceTables: PriceTables,
  ) {}

  async create(
    { name, size, priceInCents }: CreateProductDto,
    session: SessionIdentity,
  ): Promise<Product> {
    const [product]: Product[] = await this.createBatch(
      {
        name,
        variants: [{ size, priceInCents }],
      },
      session,
    );
    return product;
  }

  async createBatch(
    { name, variants }: CreateProductsBatchDto,
    session: SessionIdentity,
  ): Promise<Product[]> {
    return authorizedWrite(
      this.database,
      session,
      async (client: PoolClient): Promise<Product[]> => {
        const created: ProductPriceChange[] = [];
        // A ordem de inserção é a mesma para cadastros concorrentes do mesmo produto.
        const sortedVariants: ProductVariantDto[] = [...variants].sort(
          (left: ProductVariantDto, right: ProductVariantDto): number =>
            left.size.localeCompare(right.size),
        );
        for (const variant of sortedVariants) {
          try {
            const { rows } = await client.query<{ id: number }>(
              'INSERT INTO products (name, size) VALUES ($1, $2) RETURNING id',
              [name, variant.size],
            );
            created.push({
              productId: rows[0].id,
              priceInCents: variant.priceInCents,
            });
          } catch (error: unknown) {
            rethrowProductWriteError(error, name, variant.size);
          }
        }

        await this.priceTables.publishPrices(client, created);
        const { rows } = await client.query<ProductRow>(
          `${currentProducts} AND p.id = ANY($1::integer[]) ORDER BY p.id`,
          [
            created.map(
              (variant: ProductPriceChange): number => variant.productId,
            ),
          ],
        );
        return rows.map(presentProduct);
      },
    );
  }

  async list(
    { includeInactive }: ListProductsDto = { includeInactive: false },
  ): Promise<Product[]> {
    const { rows } = await this.database.query<ProductRow>(
      `${currentProducts} AND ($1::boolean OR p.active) ORDER BY p.id`,
      [includeInactive],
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
    session: SessionIdentity,
  ): Promise<Product> {
    return authorizedWrite(
      this.database,
      session,
      async (client: PoolClient): Promise<Product> => {
        const product: LockedProduct = await lockProduct(client, id);
        if (name !== undefined) {
          try {
            await client.query('UPDATE products SET name = $2 WHERE id = $1', [
              id,
              name,
            ]);
          } catch (error: unknown) {
            rethrowProductWriteError(error, name, product.size);
          }
        }
        if (priceInCents !== undefined) {
          await this.priceTables.publishPrices(client, [
            { productId: id, priceInCents },
          ]);
        }
        return this.read(client, id);
      },
    );
  }

  async remove(id: number, session: SessionIdentity): Promise<void> {
    return authorizedWrite(
      this.database,
      session,
      async (client: PoolClient): Promise<void> => {
        const { rowCount } = await client.query(
          'UPDATE products SET active = FALSE WHERE id = $1',
          [id],
        );
        if (rowCount === 0) {
          throw new NotFoundException('Produto não encontrado.');
        }
      },
    );
  }

  async reactivate(id: number, session: SessionIdentity): Promise<Product> {
    return authorizedWrite(
      this.database,
      session,
      async (client: PoolClient): Promise<Product> => {
        const { rowCount } = await client.query(
          'UPDATE products SET active = TRUE WHERE id = $1',
          [id],
        );
        if (rowCount === 0) {
          throw new NotFoundException('Produto não encontrado.');
        }
        return this.read(client, id);
      },
    );
  }

  async produce(
    id: number,
    { quantity }: CreateProductionEntryDto,
    session: SessionIdentity,
  ): Promise<ProductionEntry> {
    return authorizedWrite(
      this.database,
      session,
      (client: PoolClient, actor: UserIdentity): Promise<ProductionEntry> =>
        registerProduction(client, id, quantity, actor),
    );
  }

  async listProduction(id: number): Promise<ProductionEntry[]> {
    return this.database.transaction(
      async (client: PoolClient): Promise<ProductionEntry[]> => {
        await this.read(client, id);
        return readProductionEntries(client, id);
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
}
