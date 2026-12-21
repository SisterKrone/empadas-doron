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
  User,
  UserRole,
  UserWithTemporaryPassword,
} from './types';

interface ErrorResponse {
  message?: string | string[];
  code?: string;
  shortages?: Shortage[];
  products?: OrderProductIdentity[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly shortages: Shortage[] = [],
    readonly products: OrderProductIdentity[] = [],
    readonly code?: string,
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
export type SessionProblem = 'expired' | 'password-change-required';
type SessionListener = (problem: SessionProblem) => void;

const mutationListeners: Set<MutationListener> = new Set();
let pendingMutations: number = 0;
const sessionListeners: Set<SessionListener> = new Set();
let sessionGeneration: number = 0;
let expectedUserId: number | null = null;

export function clearExpectedUser(): void {
  expectedUserId = null;
  sessionGeneration += 1;
}

function sessionChangedError(): ApiError {
  return new ApiError(
    'A sessão foi alterada. Entre novamente para continuar.',
    401,
    [],
    [],
    'SESSION_CHANGED',
  );
}

function reportSessionProblem(problem: SessionProblem): void {
  if (problem === 'expired') clearExpectedUser();
  else sessionGeneration += 1;
  sessionListeners.forEach((listener: SessionListener): void => listener(problem));
}

function bindExpectedUser(user: User, generation: number): User {
  // A resposta deve pertencer à mesma tentativa de autenticação desta aba.
  if (generation !== sessionGeneration) throw sessionChangedError();
  if (expectedUserId !== null && expectedUserId !== user.id) {
    reportSessionProblem('expired');
    throw sessionChangedError();
  }
  expectedUserId = user.id;
  return user;
}

export function subscribeToSessionProblems(
  listener: SessionListener,
): () => void {
  sessionListeners.add(listener);
  return (): void => {
    sessionListeners.delete(listener);
  };
}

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
  const generation: number = sessionGeneration;
  const headers: Headers = new Headers();
  if (body) headers.set('Content-Type', 'application/json');
  if (method !== 'GET') headers.set('X-Doron-Request', '1');
  if (path !== '/auth/login') {
    if (expectedUserId !== null) {
      headers.set('X-Doron-User-Id', String(expectedUserId));
    } else if (path !== '/auth/me') {
      // Uma tela que perdeu a identidade não deve usar o cookie de outra aba.
      reportSessionProblem('expired');
      throw sessionChangedError();
    }
  }
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      credentials: 'same-origin',
      headers,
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
    const sessionProblem: SessionProblem | null =
      response.status === 401
        ? 'expired'
        : response.status === 403 && details.code === 'PASSWORD_CHANGE_REQUIRED'
          ? 'password-change-required'
          : null;
    if (
      sessionProblem &&
      generation === sessionGeneration &&
      path !== '/auth/login' &&
      (details.code === 'SESSION_CHANGED' ||
        (path !== '/auth/change-password' &&
          (path !== '/auth/me' || expectedUserId !== null)))
    ) {
      reportSessionProblem(sessionProblem);
    }
    throw new ApiError(
      message,
      response.status,
      Array.isArray(details.shortages) ? details.shortages : [],
      Array.isArray(details.products) ? details.products : [],
      details.code,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<User> {
  clearExpectedUser();
  const generation: number = sessionGeneration;
  const user: User = await request('/auth/login', 'POST', {
    username,
    password,
  });
  return bindExpectedUser(user, generation);
}

export async function getCurrentUser(): Promise<User> {
  const generation: number = sessionGeneration;
  const user: User = await request('/auth/me');
  return bindExpectedUser(user, generation);
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<User> {
  sessionGeneration += 1;
  const generation: number = sessionGeneration;
  const user: User = await request('/auth/change-password', 'POST', {
    currentPassword,
    newPassword,
  });
  const currentUser: User = bindExpectedUser(user, generation);
  sessionGeneration += 1;
  return currentUser;
}

export async function logout(): Promise<void> {
  sessionGeneration += 1;
  await request<void>('/auth/logout', 'POST');
  clearExpectedUser();
}

export function listUsers(): Promise<User[]> {
  return request('/users');
}

export function createUser(
  username: string,
  role: UserRole,
): Promise<UserWithTemporaryPassword> {
  return request('/users', 'POST', { username, role });
}

export function updateUserRole(id: number, role: UserRole): Promise<User> {
  return request(`/users/${id}`, 'PATCH', { role });
}

export function deactivateUser(id: number): Promise<User> {
  return request(`/users/${id}/deactivate`, 'PATCH');
}

export function reactivateUser(id: number): Promise<User> {
  return request(`/users/${id}/reactivate`, 'PATCH');
}

export function resetUserPassword(
  id: number,
): Promise<UserWithTemporaryPassword> {
  // Uma redefinição da própria senha revoga a sessão na mesma operação.
  // Respostas antigas não podem fechar o diálogo que mostra a nova credencial.
  sessionGeneration += 1;
  return request(`/users/${id}/reset-password`, 'POST');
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

export function listProductionEntries(id: number): Promise<ProductionEntry[]> {
  return request(`/products/${id}/production-entries`);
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
