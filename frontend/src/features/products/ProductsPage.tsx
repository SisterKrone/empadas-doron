import { useState, type ChangeEvent, type ReactElement } from 'react';
import {
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  createProducts,
  deactivateProduct,
  errorMessage,
  reactivateProduct,
  updateProduct,
} from '../../api/client';
import type {
  BatchProductInput,
  Product,
  ProductSize,
  UpdateProductInput,
} from '../../api/types';
import {
  EmptyState,
  LoadingState,
  Notice,
  PageHeader,
} from '../../components/ui';
import {
  formatMoney,
  formatProductName,
  formatSize,
} from '../../shared/format';
import { ProductForm } from './ProductForm';
import { useProductCatalog } from './useProductCatalog';

type Editor = 'new' | Product;
type CatalogStatus = 'active' | 'inactive' | 'all';

export function ProductsPage({
  canManage,
}: {
  canManage: boolean;
}): ReactElement {
  const { products, loading, error, refresh } = useProductCatalog(true);
  const [query, setQuery] = useState<string>('');
  const [status, setStatus] = useState<CatalogStatus>('active');
  const [size, setSize] = useState<ProductSize | 'all'>('all');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [toDeactivate, setToDeactivate] = useState<Product | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const searchTerms: string[] = query
    .trim()
    .toLocaleLowerCase('pt-BR')
    .split(/\s+/)
    .filter((term: string): boolean => term.length > 0);
  const filtered: Product[] = products.filter((product: Product): boolean => {
    if (status !== 'all' && product.active !== (status === 'active')) {
      return false;
    }
    if (size !== 'all' && product.size !== size) {
      return false;
    }
    const label: string =
      `${formatProductName(product.name, product.size)} #${product.id}`.toLocaleLowerCase(
        'pt-BR',
      );
    return searchTerms.every((term: string): boolean => label.includes(term));
  });

  function clearAction(): void {
    setEditor(null);
    setToDeactivate(null);
    setOperationError(null);
  }

  function openEditor(value: Editor): void {
    if (!canManage) return;
    clearAction();
    setSuccess(null);
    setEditor(value);
  }

  function askDeactivation(product: Product): void {
    if (!canManage) return;
    clearAction();
    setSuccess(null);
    setToDeactivate(product);
  }

  async function runOperation(operation: () => Promise<string>): Promise<void> {
    if (saving || !canManage) {
      return;
    }

    setSaving(true);
    setOperationError(null);
    try {
      setSuccess(await operation());
      clearAction();
      refresh();
    } catch (failure: unknown) {
      setOperationError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  async function saveNew(input: BatchProductInput): Promise<void> {
    await runOperation(async (): Promise<string> => {
      const created: Product[] = await createProducts(input);
      setStatus('active');
      setSize('all');
      setQuery('');
      const labels: string = created
        .map((product: Product): string =>
          formatProductName(product.name, product.size),
        )
        .join(' e ');

      return created.length === 1
        ? `Produto ${labels} cadastrado com sucesso.`
        : `Produtos ${labels} cadastrados com sucesso.`;
    });
  }

  async function saveEdit(
    product: Product,
    input: UpdateProductInput,
  ): Promise<void> {
    await runOperation(async (): Promise<string> => {
      const updated: Product = await updateProduct(product.id, input);
      setQuery('');
      return `Produto ${formatProductName(updated.name, updated.size)} atualizado com sucesso.`;
    });
  }

  async function confirmDeactivation(): Promise<void> {
    if (toDeactivate === null) {
      return;
    }
    const product: Product = toDeactivate;
    await runOperation(async (): Promise<string> => {
      await deactivateProduct(product.id);
      return `Produto ${formatProductName(product.name, product.size)} desativado.`;
    });
  }

  async function reactivate(product: Product): Promise<void> {
    clearAction();
    setSuccess(null);
    await runOperation(async (): Promise<string> => {
      const updated: Product = await reactivateProduct(product.id);
      return `Produto ${formatProductName(updated.name, updated.size)} reativado.`;
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produtos"
        description={
          canManage
            ? 'Gerencie os produtos por tamanho e seus preços vigentes.'
            : 'Consulte os produtos por tamanho, seus preços vigentes e saldos.'
        }
        actions={
          canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={(): void => openEditor('new')}
              disabled={saving}
            >
              <Plus size={19} aria-hidden="true" /> Novo produto
            </button>
          )
        }
      />
      {success && <Notice kind="success" message={success} />}
      {error && (
        <Notice
          kind="error"
          message={`Não foi possível atualizar o catálogo. ${error}`}
        />
      )}
      {operationError && editor === null && toDeactivate === null && (
        <Notice kind="error" message={operationError} />
      )}
      {canManage && editor === 'new' && (
        <ProductForm
          key="new"
          mode="create"
          busy={saving}
          error={operationError}
          onSave={saveNew}
          onCancel={clearAction}
        />
      )}
      {canManage && editor !== null && editor !== 'new' && (
        <ProductForm
          key={editor.id}
          mode="edit"
          product={editor}
          busy={saving}
          error={operationError}
          onSave={(input: UpdateProductInput): Promise<void> =>
            saveEdit(editor, input)
          }
          onCancel={clearAction}
        />
      )}
      {canManage && toDeactivate && (
        <section
          className="panel p-5 space-y-4"
          aria-labelledby="deactivate-title"
        >
          <div>
            <h2 id="deactivate-title" className="text-lg font-semibold">
              Desativar{' '}
              {formatProductName(toDeactivate.name, toDeactivate.size)}?
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              O produto deixará de ficar disponível para novos pedidos. Estoque,
              pedidos e retiradas já registrados serão preservados.
            </p>
          </div>
          {operationError && <Notice kind="error" message={operationError} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={clearAction}
              disabled={saving}
              autoFocus
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={(): void => {
                void confirmDeactivation();
              }}
              disabled={saving}
            >
              {saving ? 'Desativando...' : 'Confirmar desativação'}
            </button>
          </div>
        </section>
      )}
      <section className="panel" aria-labelledby="catalog-title">
        <div className="panel-header flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="catalog-title" className="text-lg font-semibold">
                {status === 'active'
                  ? 'Catálogo ativo'
                  : status === 'inactive'
                    ? 'Produtos desativados'
                    : 'Catálogo completo'}
              </h2>
              {!loading && !error && (
                <span className="badge badge-neutral">
                  {filtered.length}{' '}
                  {filtered.length === 1 ? 'produto' : 'produtos'}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-stone-500">
              {status === 'inactive'
                ? canManage
                  ? 'Reative produtos para disponibilizá-los em novos pedidos.'
                  : 'Produtos desativados estão indisponíveis em novos pedidos.'
                : 'Cada tamanho tem seu próprio preço e saldo.'}
            </p>
          </div>
          <div className="flex w-full flex-wrap items-end gap-2">
            <label className="field min-w-32">
              Status
              <select
                className="input"
                value={status}
                onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                  setStatus(event.target.value as CatalogStatus)
                }
              >
                <option value="active">Ativos</option>
                <option value="inactive">Desativados</option>
                <option value="all">Todos</option>
              </select>
            </label>
            <label className="field min-w-32">
              Tamanho
              <select
                className="input"
                aria-label="Filtrar por tamanho"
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
            <label className="relative min-w-0 basis-48 flex-1">
              <Search
                size={17}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-500"
              />
              <input
                className="input w-full !pl-10"
                type="search"
                placeholder="Buscar por nome, tamanho ou ID"
                aria-label="Buscar produto"
                value={query}
                onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                  setQuery(event.target.value)
                }
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={refresh}
              disabled={loading || saving}
              aria-label="Atualizar catálogo"
            >
              <RefreshCw size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
        {loading ? (
          <LoadingState label="Carregando produtos..." />
        ) : filtered.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Produto</th>
                  <th scope="col">Tamanho</th>
                  <th scope="col">Preço unitário</th>
                  <th scope="col">Disponível</th>
                  <th scope="col">Status</th>
                  {canManage && (
                    <th scope="col" className="text-right">
                      Ações
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((product: Product): ReactElement => (
                  <tr key={product.id}>
                    <td>
                      <div className="font-semibold">{product.name}</div>
                      <span className="text-xs text-stone-500">
                        #{product.id}
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {formatSize(product.size)}
                      </span>
                    </td>
                    <td className="tabular-nums font-medium">
                      {formatMoney(product.priceInCents)}
                    </td>
                    <td className="tabular-nums">
                      {product.stock.available}{' '}
                      <span className="text-stone-500 text-xs">un.</span>
                    </td>
                    <td>
                      <span
                        className={`badge ${product.active ? 'badge-green' : 'badge-amber'}`}
                      >
                        {product.active ? 'Ativo' : 'Desativado'}
                      </span>
                    </td>
                    {canManage && (
                      <td>
                        <div className="flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={saving}
                            aria-label={`Editar ${formatProductName(product.name, product.size)}`}
                            onClick={(): void => openEditor(product)}
                          >
                            <Pencil size={16} aria-hidden="true" /> Editar
                          </button>
                          {product.active ? (
                            <button
                              type="button"
                              className="btn btn-ghost text-red-700"
                              disabled={saving}
                              aria-label={`Desativar ${formatProductName(product.name, product.size)}`}
                              onClick={(): void => askDeactivation(product)}
                            >
                              <Trash2 size={16} aria-hidden="true" /> Desativar
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={saving}
                              aria-label={`Reativar ${formatProductName(product.name, product.size)}`}
                              onClick={(): void => {
                                void reactivate(product);
                              }}
                            >
                              <CheckCircle2 size={16} aria-hidden="true" />{' '}
                              Reativar
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : error ? (
          <EmptyState
            title="Catálogo indisponível"
            description="Tente carregar os dados novamente."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={refresh}
              >
                Tentar novamente
              </button>
            }
          />
        ) : query.trim() || size !== 'all' ? (
          <EmptyState
            title="Nenhum produto encontrado"
            description="Busque por outro nome, tamanho ou ID."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={(): void => {
                  setQuery('');
                  setSize('all');
                }}
              >
                Limpar busca
              </button>
            }
          />
        ) : status === 'inactive' ? (
          <EmptyState
            title="Nenhum produto desativado"
            description={
              canManage
                ? 'Os produtos desativados estarão disponíveis aqui para reativação.'
                : 'Produtos desativados aparecerão nesta lista.'
            }
          />
        ) : (
          <EmptyState
            title="Catálogo vazio"
            description={
              canManage
                ? 'Cadastre um produto para começar a receber pedidos.'
                : 'Os produtos cadastrados pela Gerência aparecerão aqui.'
            }
            action={
              canManage && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={(): void => openEditor('new')}
                >
                  Cadastrar primeiro produto
                </button>
              )
            }
          />
        )}
      </section>
    </div>
  );
}
