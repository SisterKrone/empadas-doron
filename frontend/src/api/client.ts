import type {
  BatchProductInput,
  CreateOrderInput,
  Order,
  OrderProductIdentity,
  PendingPickup,
  PickupConfirmation,
  Product,
  ProductionEntry,
  Shortage,
  UpdateProductInput,
} from './types';

interface ErrorResponse {
  message?: string | string[];
  shortages?: Shortage[];
  products?: OrderProductIdentity[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly shortages: Shortage[] = [],
    readonly products: OrderProductIdentity[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const baseUrl: string = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
  /\/$/,
  '',
);

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type MutationListener = () => void;

const mutationListeners: Set<MutationListener> = new Set();
let pendingMutations: number = 0;

export function hasPendingMutation(): boolean {
  return pendingMutations > 0;
}

export function subscribeToPendingMutations(
  listener: MutationListener,
): () => void {
  mutationListeners.add(listener);
  return (): void => {
    mutationListeners.delete(listener);
  };
}

function updatePendingMutations(change: 1 | -1): void {
  pendingMutations += change;
  mutationListeners.forEach((listener: MutationListener): void => listener());
}

async function request<T>(
  path: string,
  method: HttpMethod = 'GET',
  body?: object,
): Promise<T> {
  if (method === 'GET') return performRequest<T>(path, method, body);

  updatePendingMutations(1);
  try {
    return await performRequest<T>(path, method, body);
  } finally {
    updatePendingMutations(-1);
  }
}

async function performRequest<T>(
  path: string,
  method: HttpMethod,
  body?: object,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Não foi possível conectar à API. Verifique se o backend está em execução.',
      0,
    );
  }

  if (!response.ok) {
    let details: ErrorResponse = {};
    try {
      details = (await response.json()) ?? {};
    } catch {
      // A resposta pode ser de um proxy indisponível, sem um corpo JSON.
    }
    const message: string = Array.isArray(details.message)
      ? details.message.join(' ')
      : details.message ||
        `Falha na comunicação com a API (${response.status}).`;
    throw new ApiError(
      message,
      response.status,
      Array.isArray(details.shortages) ? details.shortages : [],
      Array.isArray(details.products) ? details.products : [],
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export function listProducts(
  includeInactive: boolean = false,
): Promise<Product[]> {
  return request(
    includeInactive ? '/products?includeInactive=true' : '/products',
  );
}

export function getProduct(id: number): Promise<Product> {
  return request(`/products/${id}`);
}

export function createProducts(input: BatchProductInput): Promise<Product[]> {
  return request('/products/batch', 'POST', input);
}

export function updateProduct(
  id: number,
  input: UpdateProductInput,
): Promise<Product> {
  return request(`/products/${id}`, 'PATCH', input);
}

export function deactivateProduct(id: number): Promise<void> {
  return request(`/products/${id}`, 'DELETE');
}

export function reactivateProduct(id: number): Promise<Product> {
  return request(`/products/${id}/reactivate`, 'PATCH');
}

export function registerProduction(
  id: number,
  quantity: number,
): Promise<ProductionEntry> {
  return request(`/products/${id}/production-entries`, 'POST', { quantity });
}

export function createOrder(input: CreateOrderInput): Promise<Order> {
  return request('/orders', 'POST', input);
}

export function getOrder(id: number): Promise<Order> {
  return request(`/orders/${id}`);
}

export function listPendingPickups(): Promise<PendingPickup[]> {
  return request('/orders/pickups/pending');
}

export function confirmPickup(id: number): Promise<PickupConfirmation> {
  return request(`/orders/${id}/pickup/confirm`, 'POST');
}
