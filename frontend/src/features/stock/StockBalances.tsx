import { useState, type ChangeEvent, type ReactElement } from 'react';
import { Box, CheckCircle2, ClipboardList } from 'lucide-react';
import type { Product, ProductSize, Stock } from '../../api/types';
import { EmptyState, LoadingState } from '../../components/ui';
import { formatProductName } from '../../shared/format';

interface StockBalancesProps {
  products: readonly Product[];
  activeProducts: readonly Product[];
  loading: boolean;
  error: string | null;
  refreshDisabled: boolean;
  onRefresh: () => void;
}

const integerFormat: Intl.NumberFormat = new Intl.NumberFormat('pt-BR');

function StockRow({ product }: { product: Product }): ReactElement {
  return (
    <tr>
      <th scope="row" className="text-left">
        <div className="font-semibold">
          {formatProductName(product.name, product.size)}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-stone-500">
          <span>#{product.id}</span>
          {!product.active && (
            <span className="badge badge-amber">Desativado</span>
          )}
        </div>
      </th>
      <td className="tabular-nums">
        {integerFormat.format(product.stock.physical)}
      </td>
      <td className="tabular-nums">
        {integerFormat.format(product.stock.reserved)}
      </td>
      <td className="tabular-nums font-semibold text-emerald-800">
        {integerFormat.format(product.stock.available)}
      </td>
    </tr>
  );
}

export function StockBalances({
  products,
  activeProducts,
  loading,
  error,
  refreshDisabled,
  onRefresh,
}: StockBalancesProps): ReactElement {
  const [size, setSize] = useState<ProductSize | 'all'>('all');
  const filtered: readonly Product[] =
    size === 'all'
      ? products
      : products.filter((product: Product): boolean => product.size === size);
  const totals: Stock = activeProducts.reduce(
    (result: Stock, product: Product): Stock => ({
      physical: result.physical + product.stock.physical,
      reserved: result.reserved + product.stock.reserved,
      available: result.available + product.stock.available,
    }),
    { physical: 0, reserved: 0, available: 0 },
  );
  const showTotals: boolean = !loading && !error;

  return (
    <div className="space-y-6">
      <section aria-label="Totais de estoque dos produtos ativos">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-600">
            Totais dos produtos ativos
          </h2>
          <span className="text-xs text-stone-500">Unidades</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <article className="panel p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-stone-600">
              <Box size={18} className="text-stone-500" aria-hidden="true" />{' '}
              Estoque físico
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
              {showTotals ? integerFormat.format(totals.physical) : '—'}
            </p>
            <p className="mt-1 text-xs text-stone-500">Unidades em mãos</p>
          </article>
          <article className="panel p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-stone-600">
              <ClipboardList
                size={18}
                className="text-amber-700"
                aria-hidden="true"
              />{' '}
              Reservado
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
              {showTotals ? integerFormat.format(totals.reserved) : '—'}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Em retiradas pendentes
            </p>
          </article>
          <article className="panel p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-stone-600">
              <CheckCircle2
                size={18}
                className="text-emerald-800"
                aria-hidden="true"
              />{' '}
              Disponível
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-emerald-800 tabular-nums">
              {showTotals ? integerFormat.format(totals.available) : '—'}
            </p>
            <p className="mt-1 text-xs text-stone-500">Livre para pedidos</p>
          </article>
        </div>
      </section>
      <section className="panel" aria-labelledby="stock-table-title">
        <div className="panel-header flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="stock-table-title" className="text-lg font-semibold">
              Saldo por produto
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Os preparos frito e congelado do mesmo tamanho compartilham o
              saldo.
            </p>
          </div>
          <label className="field min-w-32">
            Tamanho
            <select
              className="input"
              value={size}
              onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                setSize(event.target.value as ProductSize | 'all')
              }
            >
              <option value="all">Todos</option>
              <option value="party">Festa</option>
              <option value="snack">Lanche</option>
            </select>
          </label>
        </div>
        {loading ? (
          <LoadingState label="Carregando saldos..." />
        ) : filtered.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Produto</th>
                  <th scope="col">Físico (un.)</th>
                  <th scope="col">Reservado (un.)</th>
                  <th scope="col">Disponível (un.)</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product: Product): ReactElement => (
                  <StockRow key={product.id} product={product} />
                ))}
              </tbody>
            </table>
          </div>
        ) : error ? (
          <EmptyState
            title="Saldos indisponíveis"
            description="Tente consultar os produtos novamente."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onRefresh}
                disabled={refreshDisabled}
              >
                Tentar novamente
              </button>
            }
          />
        ) : size !== 'all' && products.length > 0 ? (
          <EmptyState
            title="Nenhum produto neste tamanho"
            description="Selecione todos os tamanhos para consultar os demais saldos."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={(): void => setSize('all')}
              >
                Mostrar todos os tamanhos
              </button>
            }
          />
        ) : (
          <EmptyState
            title="Nenhum produto ativo"
            description="Cadastre produtos no catálogo ou consulte um produto pelo ID."
          />
        )}
      </section>
    </div>
  );
}
