import type {
  OrderItemInput,
  Preparation,
  Product,
  Shortage,
} from '../../api/types';
import { parsePositiveInteger } from '../../shared/format';

export interface DraftItem {
  id: number;
  productId: number | null;
  preparation: Preparation;
  quantity: string;
}

export interface DraftReview {
  items: OrderItemInput[];
  units: number;
  totalInCents: number | null;
  shortages: Shortage[];
  validationError: string | null;
}

export function reviewDraft(
  items: readonly DraftItem[],
  products: readonly Product[],
): DraftReview {
  const validItems: OrderItemInput[] = [];
  const requestedByProduct: Map<number, number> = new Map();
  let totalInCents: number = 0;
  let units: number = 0;
  let validationError: string | null = null;

  for (const [index, item] of items.entries()) {
    const product: Product | undefined = products.find(
      (entry: Product): boolean => entry.id === item.productId && entry.active,
    );
    if (!product) {
      validationError ??= `Selecione um produto no item ${index + 1}.`;
      continue;
    }

    const quantity: number | null = parsePositiveInteger(item.quantity);
    if (quantity === null) {
      validationError ??= `Informe uma quantidade inteira e positiva no item ${index + 1}.`;
      continue;
    }

    validItems.push({
      productId: product.id,
      preparation: item.preparation,
      quantity,
    });
    requestedByProduct.set(
      product.id,
      (requestedByProduct.get(product.id) ?? 0) + quantity,
    );
    totalInCents += quantity * product.priceInCents;
    units += quantity;
  }

  const shortages: Shortage[] = [];
  for (const product of products) {
    const requested: number = requestedByProduct.get(product.id) ?? 0;
    if (requested > product.stock.available) {
      shortages.push({
        productId: product.id,
        productName: product.name,
        size: product.size,
        requested,
        available: product.stock.available,
        missing: requested - product.stock.available,
      });
    }
  }

  return {
    items: validItems,
    units,
    totalInCents: Number.isSafeInteger(totalInCents) ? totalInCents : null,
    shortages,
    validationError:
      items.length === 0 ? 'Informe pelo menos um item.' : validationError,
  };
}

export function scheduledAtInIso(value: string): string | null {
  if (value === '') {
    return null;
  }

  const date: Date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error('Informe uma previsão de retirada válida.');
  }

  const iso: string = date.toISOString();
  if (
    value.startsWith('0000-') ||
    !/^\d{4}-/.test(iso) ||
    iso.startsWith('0000-')
  ) {
    throw new Error('Informe uma previsão de retirada válida.');
  }

  return iso;
}
