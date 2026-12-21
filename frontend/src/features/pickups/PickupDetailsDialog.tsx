import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { CheckCircle2, PackageCheck, X } from 'lucide-react';
import { confirmPickup, errorMessage, getOrder } from '../../api/client';
import type { Order, PickupConfirmation, PricedItem } from '../../api/types';
import { LoadingState, Notice } from '../../components/ui';
import {
  formatDateTime,
  formatMoney,
  formatPreparation,
  formatProductName,
  formatResponsible,
} from '../../shared/format';

interface PickupDetailsDialogProps {
  orderId: number;
  onClose: (alreadyConfirmed: boolean) => void;
  onConfirmed: (confirmation: PickupConfirmation) => void;
}

export function PickupDetailsDialog({
  orderId,
  onClose,
  onConfirmed,
}: PickupDetailsDialogProps): ReactElement {
  const dialog: RefObject<HTMLDialogElement | null> =
    useRef<HTMLDialogElement>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState<number>(0);
  const [awaitingConfirmation, setAwaitingConfirmation] =
    useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);

  useEffect((): (() => void) => {
    const element: HTMLDialogElement | null = dialog.current;
    element?.showModal();
    return (): void => {
      element?.close();
    };
  }, []);

  useEffect((): (() => void) => {
    let active: boolean = true;

    async function loadOrder(): Promise<void> {
      try {
        const result: Order = await getOrder(orderId);
        if (active) setOrder(result);
      } catch (cause: unknown) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadOrder();
    return (): void => {
      active = false;
    };
  }, [orderId, revision]);

  function retry(): void {
    setError(null);
    setLoading(true);
    setRevision((current: number): number => current + 1);
  }

  function close(): void {
    if (!confirming) onClose(order?.pickup.status === 'confirmed');
  }

  async function handleConfirmation(): Promise<void> {
    setConfirming(true);
    setError(null);
    try {
      const confirmation: PickupConfirmation = await confirmPickup(orderId);
      onConfirmed(confirmation);
    } catch (cause: unknown) {
      setError(errorMessage(cause));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="pickup-detail-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/45"
      onCancel={(event: SyntheticEvent<HTMLDialogElement>): void => {
        event.preventDefault();
        close();
      }}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
        <div>
          <p className="text-sm font-medium text-slate-600">
            Detalhes da retirada
          </p>
          <h2
            id="pickup-detail-title"
            className="mt-0.5 text-2xl font-semibold"
          >
            Pedido #{orderId}
          </h2>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          aria-label="Fechar detalhes"
          onClick={close}
          disabled={confirming}
        >
          <X aria-hidden="true" size={21} />
        </button>
      </div>

      <div aria-busy={loading || confirming} className="space-y-5 p-5 sm:p-6">
        {error && order === null && <Notice kind="error" message={error} />}
        {loading && <LoadingState label="Carregando pedido…" />}
        {!loading && order === null && (
          <button className="btn btn-secondary" type="button" onClick={retry}>
            Tentar novamente
          </button>
        )}
        {order && (
          <>
            <dl className="grid gap-x-4 gap-y-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-600">Cliente</dt>
                <dd className="mt-1 font-medium">
                  {order.customerName ?? 'Cliente não informado'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">Situação</dt>
                <dd className="mt-1">
                  {order.pickup.status === 'pending' ? (
                    <span className="badge badge-amber">
                      Aguardando retirada
                    </span>
                  ) : (
                    <span className="badge badge-green">
                      <CheckCircle2 aria-hidden="true" size={14} /> Retirada
                      confirmada
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">Previsão de retirada</dt>
                <dd className="mt-1 font-medium">
                  {formatDateTime(order.pickup.scheduledAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">Registrado em</dt>
                <dd className="mt-1 font-medium">
                  {formatDateTime(order.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">Registrado por</dt>
                <dd className="mt-1 font-medium">
                  {formatResponsible(order.registeredBy)}
                </dd>
              </div>
              {order.pickup.confirmedAt && (
                <>
                  <div>
                    <dt className="text-slate-600">Retirada confirmada em</dt>
                    <dd className="mt-1 font-medium">
                      {formatDateTime(order.pickup.confirmedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-600">Confirmado por</dt>
                    <dd className="mt-1 font-medium">
                      {formatResponsible(order.pickup.confirmedBy)}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            <section aria-label="Itens do pedido">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="font-semibold">Itens do pedido</h3>
                <span className="text-sm text-slate-600">Preço registrado</span>
              </div>
              <ul className="divide-y divide-slate-200 border-y border-slate-200">
                {order.items.map(
                  (item: PricedItem, index: number): ReactElement => (
                    <li
                      key={`${item.productId}-${item.preparation}-${index}`}
                      className="flex items-start justify-between gap-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium">
                          {item.quantity} ×{' '}
                          {formatProductName(item.productName, item.size)}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {formatPreparation(item.preparation)} ·{' '}
                          {formatMoney(item.unitPriceInCents)}/un.
                        </p>
                      </div>
                      <p className="shrink-0 font-medium tabular-nums">
                        {formatMoney(item.subtotalInCents)}
                      </p>
                    </li>
                  ),
                )}
              </ul>
              <div className="mt-3 flex items-center justify-between font-semibold">
                <p>Total do pedido</p>
                <p className="text-xl tabular-nums text-emerald-800">
                  {formatMoney(order.totalInCents)}
                </p>
              </div>
            </section>

            {awaitingConfirmation && (
              <Notice
                kind="info"
                message="Confirme apenas após entregar todos os itens ao cliente. A confirmação encerra a reserva e efetua a baixa física do estoque."
              />
            )}
            {error && <Notice kind="error" message={error} />}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-4 sm:px-6">
        <p role="status" className="sr-only">
          {confirming &&
            'Confirmando a entrega. Aguarde a conclusão da operação.'}
        </p>
        {order?.pickup.status === 'pending' && awaitingConfirmation ? (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={(): void => setAwaitingConfirmation(false)}
              disabled={confirming}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={(): void => {
                void handleConfirmation();
              }}
              disabled={confirming}
            >
              <PackageCheck aria-hidden="true" size={18} />{' '}
              {confirming ? 'Confirmando…' : 'Confirmar entrega'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={close}>
              Fechar
            </button>
            {order?.pickup.status === 'pending' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={(): void => setAwaitingConfirmation(true)}
              >
                <PackageCheck aria-hidden="true" size={18} /> Confirmar retirada
              </button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
