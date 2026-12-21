import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import { PackagePlus, RefreshCw, Search } from 'lucide-react';
import { errorMessage, getProduct, registerProduction } from '../../api/client';
import type { Product, ProductionEntry } from '../../api/types';
import { Notice, PageHeader } from '../../components/ui';
import {
  formatDateTime,
  formatProductName,
  formatResponsible,
  parsePositiveInteger,
} from '../../shared/format';
import { useProductCatalog } from '../products/useProductCatalog';
import { StockBalances } from './StockBalances';
import { ProductionHistory } from './ProductionHistory';

export function StockPage(): ReactElement {
  const { products, loading, error, refresh } = useProductCatalog();
  const [consultedProduct, setConsultedProduct] = useState<Product | null>(
    null,
  );
  const consultedId = useRef<number | null>(null);
  const [lookupId, setLookupId] = useState<string>('');
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [productionError, setProductionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [historyRevision, setHistoryRevision] = useState<number>(0);
  const visibleProducts: Product[] =
    consultedProduct &&
    !products.some(
      (product: Product): boolean => product.id === consultedProduct.id,
    )
      ? [...products, consultedProduct]
      : products;
  const selected: Product | undefined = visibleProducts.find(
    (product: Product): boolean => String(product.id) === selectedId,
  );
  const busy: boolean = searching || saving;

  async function fetchProduct(id: number, select: boolean): Promise<void> {
    consultedId.current = id;
    setConsultedProduct(null);
    setSearching(true);
    setSearchError(null);
    try {
      const product: Product = await getProduct(id);
      setConsultedProduct(product);
      if (select) {
        setSelectedId(String(product.id));
        refresh();
      }
    } catch (failure: unknown) {
      setConsultedProduct(null);
      setSearchError(errorMessage(failure));
    } finally {
      setSearching(false);
    }
  }

  function findProduct(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) {
      return;
    }
    const id: number | null = parsePositiveInteger(lookupId);
    if (id === null) {
      setSearchError('Informe um ID de produto válido.');
      return;
    }
    setProductionError(null);
    void fetchProduct(id, true);
  }

  function refreshBalances(): void {
    refresh();
    setHistoryRevision((revision: number): number => revision + 1);
    if (consultedId.current !== null) {
      void fetchProduct(consultedId.current, false);
    }
  }

  async function produce(): Promise<void> {
    if (busy || loading) {
      return;
    }
    setProductionError(null);
    setSuccess(null);
    if (!selected) {
      setProductionError('Selecione o produto recebido.');
      return;
    }
    const amount: number | null = parsePositiveInteger(quantity);
    if (amount === null) {
      setProductionError('Informe uma quantidade inteira e maior que zero.');
      return;
    }

    setSaving(true);
    try {
      const entry: ProductionEntry = await registerProduction(
        selected.id,
        amount,
      );
      setSuccess(
        `Entrada de ${entry.quantity} un. registrada para ${formatProductName(selected.name, selected.size)} em ${formatDateTime(entry.occurredAt)} por ${formatResponsible(entry.performedBy)}.`,
      );
      setQuantity('');
      refreshBalances();
    } catch (failure: unknown) {
      setProductionError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  function submitProduction(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void produce();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Estoque"
        description="Acompanhe os saldos por tamanho e registre novas entradas de produção."
        actions={
          <button
            className="btn btn-secondary"
            type="button"
            onClick={refreshBalances}
            disabled={busy || loading}
          >
            <RefreshCw size={17} aria-hidden="true" /> Atualizar saldos
          </button>
        }
      />
      {success && <Notice kind="success" message={success} />}
      {error && (
        <Notice
          kind="error"
          message={`Não foi possível atualizar os saldos. ${error}`}
        />
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.49fr)]">
        <div className="space-y-6">
          <StockBalances
            products={visibleProducts}
            activeProducts={products}
            loading={loading}
            error={error}
            refreshDisabled={busy}
            onRefresh={refreshBalances}
          />
          <ProductionHistory product={selected} revision={historyRevision} />
        </div>
        <div className="space-y-5">
          <section className="panel" aria-labelledby="production-title">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <PackagePlus
                  size={21}
                  aria-hidden="true"
                  className="text-emerald-800"
                />
                <h2 id="production-title" className="text-lg font-semibold">
                  Entrada de produção
                </h2>
              </div>
              <p className="mt-1 text-sm text-stone-500">
                Adicione unidades produzidas ao estoque do tamanho selecionado.
              </p>
            </div>
            <form className="space-y-4 p-5" onSubmit={submitProduction}>
              <div className="field">
                <label htmlFor="production-product">Produto</label>
                <select
                  id="production-product"
                  className="input w-full"
                  value={selected ? selectedId : ''}
                  required
                  disabled={busy || loading}
                  onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                    setSelectedId(event.target.value)
                  }
                >
                  <option value="">Selecione um produto</option>
                  {visibleProducts.map((product: Product): ReactElement => (
                    <option key={product.id} value={product.id}>
                      {formatProductName(product.name, product.size)} (#
                      {product.id}){!product.active ? ' – desativado' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selected && !loading && !busy && (
                <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">
                  Estoque físico atual{' '}
                  <strong className="font-semibold text-stone-800">
                    {selected.stock.physical} un.
                  </strong>
                </p>
              )}
              <div className="field">
                <label htmlFor="production-quantity">Quantidade</label>
                <input
                  id="production-quantity"
                  className="input w-full"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={quantity}
                  onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                    setQuantity(event.target.value)
                  }
                  required
                  disabled={busy}
                />
              </div>
              {productionError && (
                <Notice kind="error" message={productionError} />
              )}
              <button
                type="submit"
                className="btn btn-primary w-full"
                disabled={busy || loading || !selected}
              >
                <PackagePlus size={18} aria-hidden="true" />{' '}
                {saving ? 'Registrando...' : 'Registrar entrada'}
              </button>
            </form>
          </section>
          <section className="panel" aria-labelledby="lookup-title">
            <div className="panel-header">
              <h2 id="lookup-title" className="text-lg font-semibold">
                Consultar pelo ID
              </h2>
              <p className="mt-1 text-sm text-stone-500">
                Localize também produtos desativados para consultar o saldo ou
                registrar produção.
              </p>
            </div>
            <form className="space-y-3 p-5" onSubmit={findProduct}>
              <div className="field">
                <label htmlFor="stock-product-id">ID do produto</label>
                <input
                  id="stock-product-id"
                  className="input w-full"
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 12"
                  value={lookupId}
                  onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                    setLookupId(event.target.value)
                  }
                  required
                  disabled={busy}
                />
              </div>
              <button
                type="submit"
                className="btn btn-secondary w-full"
                disabled={busy}
              >
                <Search size={17} aria-hidden="true" />{' '}
                {searching ? 'Consultando...' : 'Consultar'}
              </button>
              {searchError && <Notice kind="error" message={searchError} />}
              {consultedProduct && !searching && (
                <p className="text-sm text-stone-600" role="status">
                  {formatProductName(
                    consultedProduct.name,
                    consultedProduct.size,
                  )}{' '}
                  · #{consultedProduct.id}{' '}
                  <span
                    className={`badge ${consultedProduct.active ? 'badge-green' : 'badge-amber'}`}
                  >
                    {consultedProduct.active ? 'Ativo' : 'Desativado'}
                  </span>
                </p>
              )}
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
