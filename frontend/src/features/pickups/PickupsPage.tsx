import {
  useEffect,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import {
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Clock3,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { errorMessage, listPendingPickups } from '../../api/client';
import type {
  OrderItemSnapshot,
  PendingPickup,
  PickupConfirmation,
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
  formatPreparation,
  formatProductName,
  formatResponsible,
} from '../../shared/format';
import { PickupDetailsDialog } from './PickupDetailsDialog';

interface PickupsPageProps {
  navigate: Navigate;
}

export function PickupsPage({ navigate }: PickupsPageProps): ReactElement {
  const [pickups, setPickups] = useState<PendingPickup[] | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [revision, setRevision] = useState<number>(0);
  const [search, setSearch] = useState<string>('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);

  useEffect((): (() => void) => {
    let active: boolean = true;

    async function loadQueue(): Promise<void> {
      try {
        const queue: PendingPickup[] = await listPendingPickups();
        if (active) setPickups(queue);
      } catch (cause: unknown) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadQueue();
    return (): void => {
      active = false;
    };
  }, [revision]);

  function refreshQueue(): void {
    setError(null);
    setLoading(true);
    setRevision((current: number): number => current + 1);
  }

  function handleConfirmation(confirmation: PickupConfirmation): void {
    setPickups(
      (current: PendingPickup[] | null): PendingPickup[] | null =>
        current?.filter(
          (pickup: PendingPickup): boolean =>
            pickup.orderId !== confirmation.id,
        ) ?? null,
    );
    setSelectedOrderId(null);
    const scheduledAt: string = formatDateTime(confirmation.pickup.scheduledAt);
    const confirmedAt: string = confirmation.pickup.confirmedAt
      ? formatDateTime(confirmation.pickup.confirmedAt)
      : 'Não informado';
    setSuccess(
      `${confirmation.message} · Pedido #${confirmation.id} · Previsão de retirada: ${scheduledAt} · Horário efetivo: ${confirmedAt} · Confirmado por: ${formatResponsible(confirmation.pickup.confirmedBy)}`,
    );
    refreshQueue();
  }

  function closeDetails(alreadyConfirmed: boolean): void {
    setSelectedOrderId(null);
    if (alreadyConfirmed) refreshQueue();
  }

  const term: string = search.trim().toLocaleLowerCase('pt-BR');
  const visiblePickups: PendingPickup[] = (pickups ?? []).filter(
    (pickup: PendingPickup): boolean => {
      const searchableText: string = [
        `#${pickup.orderId}`,
        pickup.customerName ?? 'Cliente não informado',
        ...pickup.items.map((item: OrderItemSnapshot): string =>
          formatProductName(item.productName, item.size),
        ),
      ]
        .join(' ')
        .toLocaleLowerCase('pt-BR');

      return searchableText.includes(term);
    },
  );
  const scheduledCount: number =
    pickups?.filter(
      (pickup: PendingPickup): boolean => pickup.scheduledAt !== null,
    ).length ?? 0;

  return (
    <>
      <PageHeader
        title="Retiradas pendentes"
        description="Acompanhe os pedidos reservados e registre a entrega ao cliente."
        actions={
          <>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={loading}
              onClick={refreshQueue}
            >
              <RefreshCw aria-hidden="true" size={16} /> Atualizar fila
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={(): void => navigate('new-order')}
            >
              <Plus aria-hidden="true" size={18} /> Novo pedido
            </button>
          </>
        }
      />

      {success && <Notice kind="success" message={success} />}
      {error && <Notice kind="error" message={error} />}

      {pickups !== null && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <div className="panel flex items-center gap-3 p-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">
              <ClipboardList size={21} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Aguardando retirada</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                {pickups.length}
              </p>
            </div>
          </div>
          <div className="panel flex items-center gap-3 p-4">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">
              <CalendarClock size={21} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Com previsão</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                {scheduledCount}
              </p>
            </div>
          </div>
          <div className="panel flex items-center gap-3 p-4">
            <div className="rounded-xl bg-amber-50 p-3 text-amber-800">
              <Clock3 size={21} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Sem previsão</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                {pickups.length - scheduledCount}
              </p>
            </div>
          </div>
        </div>
      )}

      <section
        className="panel"
        aria-labelledby="queue-title"
        aria-busy={loading}
      >
        <div className="panel-header flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="queue-title" className="text-lg font-semibold">
              Fila de retiradas
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Por horário previsto, das mais próximas às sem previsão.
            </p>
          </div>
          <label className="relative w-full sm:w-auto sm:min-w-64">
            <span className="sr-only">Buscar retiradas</span>
            <Search
              aria-hidden="true"
              size={17}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
            />
            <input
              type="search"
              className="input w-full !pl-10"
              placeholder="Pedido, cliente ou produto"
              value={search}
              onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                setSearch(event.target.value)
              }
            />
          </label>
        </div>

        {loading && <LoadingState label="Carregando retiradas pendentes…" />}
        {!loading && pickups === null && (
          <EmptyState
            title="Não foi possível carregar a fila"
            description="Tente atualizar para consultar as retiradas."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={refreshQueue}
              >
                Tentar novamente
              </button>
            }
          />
        )}
        {!loading && pickups?.length === 0 && (
          <EmptyState
            title="Nenhuma retirada pendente"
            description="Novos pedidos entram nesta fila após a reserva do estoque."
            action={
              <button
                className="btn btn-primary"
                type="button"
                onClick={(): void => navigate('new-order')}
              >
                Registrar pedido
              </button>
            }
          />
        )}
        {!loading &&
          pickups !== null &&
          pickups.length > 0 &&
          visiblePickups.length === 0 && (
            <EmptyState
              title="Nenhuma retirada encontrada"
              description="Experimente buscar pelo número do pedido, cliente ou produto."
              action={
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={(): void => setSearch('')}
                >
                  Limpar busca
                </button>
              }
            />
          )}
        {!loading && visiblePickups.length > 0 && (
          <div className="table-wrap">
            <table className="data-table w-full">
              <thead>
                <tr>
                  <th scope="col">Pedido</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Previsão de retirada</th>
                  <th scope="col">Itens reservados</th>
                  <th scope="col">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiblePickups.map((pickup: PendingPickup): ReactElement => (
                  <tr key={pickup.orderId}>
                    <td>
                      <p className="font-semibold">#{pickup.orderId}</p>
                      <p className="mt-1 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(pickup.createdAt)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Por: {formatResponsible(pickup.registeredBy)}
                      </p>
                    </td>
                    <td className="font-medium">
                      {pickup.customerName ?? 'Cliente não informado'}
                    </td>
                    <td>
                      {pickup.scheduledAt ? (
                        <span className="font-medium whitespace-nowrap">
                          {formatDateTime(pickup.scheduledAt)}
                        </span>
                      ) : (
                        <span className="badge badge-amber">Sem previsão</span>
                      )}
                    </td>
                    <td>
                      <ul className="space-y-1.5 min-w-32">
                        {pickup.items.map(
                          (
                            item: OrderItemSnapshot,
                            index: number,
                          ): ReactElement => (
                            <li
                              key={`${item.productId}-${item.preparation}-${index}`}
                              className="text-sm"
                            >
                              <span className="font-medium">
                                {item.quantity} ×{' '}
                                {formatProductName(item.productName, item.size)}
                              </span>
                              <span className="block text-xs text-slate-500">
                                {formatPreparation(item.preparation)}
                              </span>
                            </li>
                          ),
                        )}
                      </ul>
                    </td>
                    <td className="text-right">
                      <button
                        className="btn btn-secondary whitespace-nowrap"
                        type="button"
                        aria-label={`Ver pedido #${pickup.orderId}`}
                        onClick={(): void => {
                          setSuccess(null);
                          setSelectedOrderId(pickup.orderId);
                        }}
                      >
                        Ver pedido <ChevronRight aria-hidden="true" size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedOrderId !== null && (
        <PickupDetailsDialog
          key={selectedOrderId}
          orderId={selectedOrderId}
          onClose={closeDetails}
          onConfirmed={handleConfirmation}
        />
      )}
    </>
  );
}
