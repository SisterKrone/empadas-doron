import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { ApiError, createOrder, errorMessage } from '../../api/client';
import type {
  CreateOrderInput,
  Order,
  OrderProductIdentity,
  Preparation,
  PricedItem,
  Product,
  Shortage,
} from '../../api/types';
import {
  EmptyState,
  LoadingState,
  Notice,
  PageHeader,
} from '../../components/ui';
import type { Navigate } from '../../navigation';
import {
  formatDateTime,
  formatMoney,
  formatPreparation,
  formatProductName,
  formatResponsible,
  MAX_POSTGRES_INTEGER,
  parsePositiveInteger,
} from '../../shared/format';
import { useProductCatalog } from '../products/useProductCatalog';
import {
  reviewDraft,
  scheduledAtInIso,
  type DraftItem,
  type DraftReview,
} from './order-draft';

interface SubmissionError {
  message: string;
  shortages: Shortage[];
}

interface ItemFieldsProps {
  item: DraftItem;
  index: number;
  products: Product[];
  canRemove: boolean;
  onChange: (changes: Partial<Omit<DraftItem, 'id'>>) => void;
  onRemove: () => void;
}

function emptyItem(id: number): DraftItem {
  return { id, productId: null, preparation: 'fried', quantity: '' };
}

function ItemFields({
  item,
  index,
  products,
  canRemove,
  onChange,
  onRemove,
}: ItemFieldsProps): ReactElement {
  const product: Product | undefined = products.find(
    (entry: Product): boolean => entry.id === item.productId,
  );
  const quantity: number | null = parsePositiveInteger(item.quantity);
  const subtotal: number | null =
    product && quantity !== null ? product.priceInCents * quantity : null;

  return (
    <div className="rounded-xl border border-slate-200/90 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Item {index + 1}</span>
        <button
          type="button"
          className="btn btn-ghost !p-2"
          aria-label={`Remover item ${index + 1}`}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(85px,0.6fr)]">
        <div className="field min-w-0">
          <label htmlFor={`product-${item.id}`}>Produto</label>
          <select
            id={`product-${item.id}`}
            className="input w-full"
            required
            value={item.productId ?? ''}
            onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
              onChange({
                productId: event.target.value
                  ? Number(event.target.value)
                  : null,
              })
            }
          >
            <option value="">Selecione</option>
            {item.productId !== null && !product && (
              <option value={item.productId} disabled>
                Produto indisponível #{item.productId}
              </option>
            )}
            {products.map((entry: Product): ReactElement => (
              <option key={entry.id} value={entry.id}>
                {formatProductName(entry.name, entry.size)}
              </option>
            ))}
          </select>
        </div>
        <div className="field min-w-0">
          <label htmlFor={`prep-${item.id}`}>Preparo</label>
          <select
            id={`prep-${item.id}`}
            className="input w-full"
            value={item.preparation}
            onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
              onChange({ preparation: event.target.value as Preparation })
            }
          >
            <option value="fried">Frito</option>
            <option value="frozen">Congelado</option>
          </select>
        </div>
        <div className="field min-w-0">
          <label htmlFor={`qty-${item.id}`}>Quantidade</label>
          <input
            id={`qty-${item.id}`}
            className="input w-full"
            type="number"
            min={1}
            max={MAX_POSTGRES_INTEGER}
            step={1}
            required
            value={item.quantity}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              onChange({ quantity: event.target.value })
            }
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        {product ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span
              className={
                product.stock.available === 0
                  ? 'badge badge-amber'
                  : 'badge badge-green'
              }
            >
              {product.stock.available} disponíveis
            </span>
            <span className="self-center text-slate-500">
              {formatMoney(product.priceInCents)}/un.
            </span>
          </span>
        ) : (
          <span className="text-slate-500">
            Selecione o produto para consultar o saldo.
          </span>
        )}
        <span className="font-semibold">
          {subtotal !== null && Number.isSafeInteger(subtotal)
            ? formatMoney(subtotal)
            : '—'}
        </span>
      </div>
    </div>
  );
}

function Shortages({
  shortages,
}: {
  shortages: readonly Shortage[];
}): ReactElement {
  return (
    <ul className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      {shortages.map((shortage: Shortage): ReactElement => (
        <li key={shortage.productId}>
          <p className="font-semibold">
            {formatProductName(shortage.productName, shortage.size)}
          </p>
          <p>
            Solicitado: {shortage.requested} · Disponível: {shortage.available}{' '}
            · <strong>Faltam: {shortage.missing}</strong>
          </p>
        </li>
      ))}
    </ul>
  );
}

function RegisteredOrder({
  order,
  navigate,
  onReset,
}: {
  order: Order;
  navigate: Navigate;
  onReset: () => void;
}): ReactElement {
  return (
    <section
      className="panel mx-auto max-w-3xl p-5 sm:p-7"
      aria-label="Pedido registrado"
    >
      <div className="mb-5 flex items-start gap-4">
        <div className="rounded-full bg-emerald-100 p-3 text-emerald-800">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>
        <div role="status">
          <h2 className="text-xl font-semibold">
            Pedido #{order.id} registrado com sucesso.
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Os produtos foram reservados e a retirada ficou pendente.
          </p>
        </div>
      </div>

      <div className="mb-5 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
        <div>
          <span className="block text-sm text-slate-500">Cliente</span>
          <span className="font-semibold">
            {order.customerName ?? 'Não informado'}
          </span>
        </div>
        <div>
          <span className="block text-sm text-slate-500">Registrado por</span>
          <span className="font-semibold">
            {formatResponsible(order.registeredBy)}
          </span>
        </div>
        <div>
          <span className="block text-sm text-slate-500">
            Previsão de retirada
          </span>
          <span className="font-semibold">
            {formatDateTime(order.pickup.scheduledAt)}
          </span>
        </div>
      </div>

      <ul className="divide-y divide-slate-200">
        {order.items.map((item: PricedItem, index: number): ReactElement => (
          <li key={index} className="flex justify-between gap-4 py-3 text-sm">
            <div>
              <p className="font-semibold">
                {formatProductName(item.productName, item.size)}
              </p>
              <p className="text-slate-500">
                {item.quantity} × {formatMoney(item.unitPriceInCents)} ·{' '}
                {formatPreparation(item.preparation)}
              </p>
            </div>
            <span className="font-semibold">
              {formatMoney(item.subtotalInCents)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-slate-200 py-4 text-lg font-semibold">
        <span>Total registrado</span>
        <span>{formatMoney(order.totalInCents)}</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-3">
        <button
          className="btn btn-primary"
          type="button"
          onClick={(): void => navigate('pickups')}
        >
          <ClipboardList size={18} aria-hidden="true" />
          Ir para retiradas
        </button>
        <button className="btn btn-secondary" type="button" onClick={onReset}>
          <Plus size={18} aria-hidden="true" />
          Novo pedido
        </button>
      </div>
    </section>
  );
}

export function NewOrderPage({
  navigate,
}: {
  navigate: Navigate;
}): ReactElement {
  const {
    products: catalog,
    loading: catalogLoading,
    error: catalogError,
    refresh: refreshCatalog,
  } = useProductCatalog();
  const products: Product[] = catalog.filter(
    (product: Product): boolean => product.active,
  );
  const [customerName, setCustomerName] = useState<string>('');
  const [scheduledAt, setScheduledAt] = useState<string>('');
  const [items, setItems] = useState<DraftItem[]>([emptyItem(0)]);
  const nextItemId = useRef<number>(1);
  const [saving, setSaving] = useState<boolean>(false);
  const [submissionError, setSubmissionError] =
    useState<SubmissionError | null>(null);
  const [registered, setRegistered] = useState<Order | null>(null);

  const draft: DraftReview = reviewDraft(items, products);
  const hasDraft: boolean =
    customerName.length > 0 ||
    scheduledAt !== '' ||
    items.length > 1 ||
    items.some(
      (item: DraftItem): boolean =>
        item.productId !== null ||
        item.quantity !== '' ||
        item.preparation !== 'fried',
    );
  const showForm: boolean =
    products.length > 0 || submissionError !== null || hasDraft;

  function updateItem(
    id: number,
    changes: Partial<Omit<DraftItem, 'id'>>,
  ): void {
    setItems((previous: DraftItem[]): DraftItem[] =>
      previous.map((item: DraftItem): DraftItem =>
        item.id === id ? { ...item, ...changes } : item,
      ),
    );
    setSubmissionError(null);
  }

  function addItem(): void {
    const item: DraftItem = emptyItem(nextItemId.current++);
    setItems((previous: DraftItem[]): DraftItem[] => [...previous, item]);
    setSubmissionError(null);
  }

  function removeItem(id: number): void {
    setItems((previous: DraftItem[]): DraftItem[] =>
      previous.filter((item: DraftItem): boolean => item.id !== id),
    );
    setSubmissionError(null);
  }

  function resetForm(): void {
    setCustomerName('');
    setScheduledAt('');
    setItems([emptyItem(nextItemId.current++)]);
    setSubmissionError(null);
    setRegistered(null);
    refreshCatalog();
  }

  async function register(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving || catalogLoading || catalogError) return;

    if (draft.validationError) {
      setSubmissionError({ message: draft.validationError, shortages: [] });
      return;
    }

    const scheduleInput: Element | RadioNodeList | null =
      event.currentTarget.elements.namedItem('scheduledAt');
    if (
      scheduleInput instanceof HTMLInputElement &&
      scheduleInput.validity.badInput
    ) {
      setSubmissionError({
        message: 'Informe uma previsão de retirada válida.',
        shortages: [],
      });
      return;
    }

    let input: CreateOrderInput;
    try {
      input = {
        customerName: customerName.trim() || null,
        scheduledAt: scheduledAtInIso(scheduledAt),
        items: draft.items,
      };
    } catch (error: unknown) {
      setSubmissionError({ message: errorMessage(error), shortages: [] });
      return;
    }

    setSaving(true);
    setSubmissionError(null);
    try {
      const order: Order = await createOrder(input);
      setRegistered(order);
    } catch (error: unknown) {
      const shortages: Shortage[] =
        error instanceof ApiError ? error.shortages : [];
      const inactiveProducts: OrderProductIdentity[] =
        error instanceof ApiError ? error.products : [];
      const names: string = inactiveProducts
        .map((product: OrderProductIdentity): string =>
          formatProductName(product.productName, product.size),
        )
        .join(', ');
      setSubmissionError({
        message: names
          ? `${errorMessage(error)} ${names}`
          : errorMessage(error),
        shortages,
      });
      if (
        error instanceof ApiError &&
        (error.status === 409 || error.status === 404)
      )
        refreshCatalog();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Novo pedido"
        description="Selecione os produtos, informe as quantidades e registre a reserva para retirada."
        actions={
          !registered && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={refreshCatalog}
              disabled={catalogLoading || saving}
            >
              <RefreshCw size={17} aria-hidden="true" />{' '}
              {catalogLoading ? 'Atualizando…' : 'Atualizar catálogo'}
            </button>
          )
        }
      />

      {registered ? (
        <RegisteredOrder
          order={registered}
          navigate={navigate}
          onReset={resetForm}
        />
      ) : (
        <>
          {catalogError && <Notice kind="error" message={catalogError} />}
          {catalogLoading && products.length === 0 && (
            <LoadingState label="Carregando catálogo…" />
          )}
          {!catalogLoading &&
            !catalogError &&
            products.length === 0 &&
            showForm && (
              <Notice
                kind="info"
                message="O catálogo está sem produtos ativos. Atualize o catálogo para continuar o pedido quando houver produtos disponíveis."
              />
            )}
          {!catalogLoading &&
            !catalogError &&
            products.length === 0 &&
            !showForm && (
              <EmptyState
                title="Nenhum produto ativo"
                description="Cadastre um produto no catálogo para começar a registrar pedidos."
                action={
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={(): void => navigate('products')}
                  >
                    Cadastrar produtos
                  </button>
                }
              />
            )}

          {showForm && (
            <form
              noValidate
              onSubmit={(event: FormEvent<HTMLFormElement>): void => {
                void register(event);
              }}
              className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"
            >
              <fieldset
                disabled={saving}
                className="m-0 min-w-0 space-y-5 border-0 p-0"
              >
                <section className="panel p-5 sm:p-6">
                  <h2 className="mb-4 text-lg font-semibold">
                    Dados da retirada
                  </h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="field min-w-0">
                      <label htmlFor="customer-name">Cliente</label>
                      <input
                        id="customer-name"
                        className="input w-full"
                        value={customerName}
                        placeholder="Nome do cliente (opcional)"
                        onChange={(
                          event: ChangeEvent<HTMLInputElement>,
                        ): void => {
                          setCustomerName(event.target.value);
                          setSubmissionError(null);
                        }}
                      />
                    </div>
                    <div className="field min-w-0">
                      <label htmlFor="scheduled-at">Previsão de retirada</label>
                      <input
                        id="scheduled-at"
                        name="scheduledAt"
                        className="input w-full"
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(
                          event: ChangeEvent<HTMLInputElement>,
                        ): void => {
                          setScheduledAt(event.target.value);
                          setSubmissionError(null);
                        }}
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        Opcional. Horário local.
                      </p>
                    </div>
                  </div>
                </section>

                <section className="panel p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">Itens do pedido</h2>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={addItem}
                    >
                      <Plus size={17} aria-hidden="true" />
                      Adicionar item
                    </button>
                  </div>
                  <div className="space-y-3">
                    {items.map(
                      (item: DraftItem, index: number): ReactElement => (
                        <ItemFields
                          key={item.id}
                          item={item}
                          index={index}
                          products={products}
                          canRemove={items.length > 1}
                          onChange={(
                            changes: Partial<Omit<DraftItem, 'id'>>,
                          ): void => updateItem(item.id, changes)}
                          onRemove={(): void => removeItem(item.id)}
                        />
                      ),
                    )}
                  </div>
                </section>
              </fieldset>

              <aside className="panel p-5 sm:p-6 xl:sticky xl:top-6">
                <div className="mb-5 flex items-center gap-3">
                  <div className="rounded-lg bg-emerald-50 p-2 text-emerald-800">
                    <ShoppingBag size={20} aria-hidden="true" />
                  </div>
                  <h2 className="text-lg font-semibold">Resumo do pedido</h2>
                </div>
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Itens preenchidos</dt>
                    <dd className="font-semibold">{draft.items.length}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Quantidade total</dt>
                    <dd className="font-semibold">{draft.units} un.</dd>
                  </div>
                </dl>
                <div className="my-5 border-y border-slate-200 py-4">
                  <p className="text-sm text-slate-600">Total estimado</p>
                  <p className="mt-1 break-words text-3xl font-semibold tracking-tight">
                    {draft.totalInCents === null
                      ? '—'
                      : formatMoney(draft.totalInCents)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    O preço e a disponibilidade são conferidos no momento do
                    registro.
                  </p>
                </div>

                {submissionError && (
                  <div className="mb-4">
                    <Notice kind="error" message={submissionError.message} />
                    {submissionError.shortages.length > 0 && (
                      <>
                        <p className="mt-2 text-sm text-slate-600">
                          Nenhum item foi reservado nesta tentativa.
                        </p>
                        <Shortages shortages={submissionError.shortages} />
                      </>
                    )}
                  </div>
                )}

                {!submissionError?.shortages.length &&
                  draft.shortages.length > 0 && (
                    <div className="mb-4" role="status">
                      <p className="text-sm font-semibold text-amber-900">
                        O saldo do catálogo indica falta de estoque.
                      </p>
                      <Shortages shortages={draft.shortages} />
                    </div>
                  )}

                <button
                  type="submit"
                  className="btn btn-primary w-full justify-between"
                  disabled={
                    saving ||
                    catalogLoading ||
                    Boolean(catalogError) ||
                    products.length === 0
                  }
                >
                  {saving ? 'Registrando…' : 'Registrar pedido'}
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  O estoque é comprometido somente quando todos os itens são
                  registrados com sucesso.
                </p>
              </aside>
            </form>
          )}
        </>
      )}
    </>
  );
}
