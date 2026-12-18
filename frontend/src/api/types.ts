export interface Stock {
  physical: number;
  reserved: number;
  available: number;
}

export type ProductSize = 'party' | 'snack';

export interface Product {
  id: number;
  name: string;
  size: ProductSize;
  active: boolean;
  priceInCents: number;
  stock: Stock;
}

export interface ProductInput {
  name: string;
  size: ProductSize;
  priceInCents: number;
}

export type UpdateProductInput = Partial<
  Pick<ProductInput, 'name' | 'priceInCents'>
>;

export interface BatchProductInput {
  name: string;
  variants: Pick<ProductInput, 'size' | 'priceInCents'>[];
}

export interface ProductionEntry {
  id: number;
  productId: number;
  quantity: number;
  occurredAt: string;
}

export type Preparation = 'fried' | 'frozen';

export interface OrderItemInput {
  productId: number;
  preparation: Preparation;
  quantity: number;
}

export interface CreateOrderInput {
  items: OrderItemInput[];
  customerName?: string | null;
  scheduledAt?: string | null;
}

export interface OrderItemSnapshot extends OrderItemInput {
  productName: string;
  size: ProductSize;
}

export interface PricedItem extends OrderItemSnapshot {
  unitPriceInCents: number;
  subtotalInCents: number;
}

export interface Order {
  id: number;
  customerName: string | null;
  createdAt: string;
  priceTableId: number;
  items: PricedItem[];
  totalInCents: number;
  pickup: {
    status: 'pending' | 'confirmed';
    scheduledAt: string | null;
    confirmedAt: string | null;
  };
}

export interface PendingPickup {
  orderId: number;
  customerName: string | null;
  createdAt: string;
  scheduledAt: string | null;
  items: OrderItemSnapshot[];
}

export interface PickupConfirmation extends Order {
  message: string;
}

export interface Shortage {
  productId: number;
  productName: string;
  size: ProductSize;
  requested: number;
  available: number;
  missing: number;
}

export type OrderProductIdentity = Pick<
  Shortage,
  'productId' | 'productName' | 'size'
>;
