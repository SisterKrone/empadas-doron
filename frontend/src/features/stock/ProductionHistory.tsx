import { useEffect, useState, type ReactElement } from 'react';
import { errorMessage, listProductionEntries } from '../../api/client';
import type { Product, ProductionEntry } from '../../api/types';
import { EmptyState, LoadingState, Notice } from '../../components/ui';
import {
  formatDateTime,
  formatProductName,
  formatResponsible,
} from '../../shared/format';

interface ProductionHistoryProps {
  product: Product | undefined;
  revision: number;
}

export function ProductionHistory({
  product,
  revision,
}: ProductionHistoryProps): ReactElement {
  const [entries, setEntries] = useState<ProductionEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<number>(0);
  const productId: number | undefined = product?.id;

  useEffect((): (() => void) => {
    let active: boolean = true;
    setEntries([]);
    setError(null);
    setLoading(productId !== undefined);
    async function load(): Promise<void> {
      if (productId === undefined) return;
      try {
        const result: ProductionEntry[] =
          await listProductionEntries(productId);
        if (active) setEntries(result);
      } catch (cause: unknown) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return (): void => {
      active = false;
    };
  }, [productId, revision, retry]);

  return (
    <section className="panel" aria-labelledby="production-history-title">
      <div className="panel-header">
        <h2 id="production-history-title">Histórico de produção</h2>
        <p className="mt-1 text-sm text-stone-600">
          {product
            ? formatProductName(product.name, product.size)
            : 'Escolha um produto no formulário de entrada.'}
        </p>
      </div>
      {!product ? (
        <EmptyState
          title="Selecione um produto"
          description="Consulte as entradas registradas e os responsáveis pela produção."
        />
      ) : loading ? (
        <LoadingState label="Consultando entradas..." />
      ) : error ? (
        <div className="p-4">
          <Notice kind="error" message={error} />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={(): void => setRetry((value: number): number => value + 1)}
          >
            Tentar novamente
          </button>
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          title="Nenhuma entrada registrada"
          description="As próximas entradas desse produto aparecerão aqui."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Data e hora</th>
                <th scope="col">Quantidade</th>
                <th scope="col">Responsável</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry: ProductionEntry): ReactElement => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.occurredAt)}</td>
                  <td>{entry.quantity} un.</td>
                  <td>{formatResponsible(entry.performedBy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
