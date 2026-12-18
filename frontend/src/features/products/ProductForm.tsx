import {
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import { Save, X } from 'lucide-react';
import type {
  BatchProductInput,
  Product,
  ProductSize,
  UpdateProductInput,
} from '../../api/types';
import { Notice } from '../../components/ui';
import { formatSize, parsePriceInCents } from '../../shared/format';

interface SharedFormProps {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
}

type ProductFormProps = SharedFormProps &
  (
    | {
        mode: 'create';
        onSave: (input: BatchProductInput) => Promise<void>;
      }
    | {
        mode: 'edit';
        product: Product;
        onSave: (input: UpdateProductInput) => Promise<void>;
      }
  );

interface VariantDraft {
  size: ProductSize;
  selected: boolean;
  price: string;
}

export function ProductForm(props: ProductFormProps): ReactElement {
  const { busy, error, onCancel } = props;
  const product: Product | null = props.mode === 'edit' ? props.product : null;
  const [name, setName] = useState<string>(product?.name ?? '');
  const [price, setPrice] = useState<string>(
    product ? (product.priceInCents / 100).toFixed(2).replace('.', ',') : '',
  );
  const [variants, setVariants] = useState<VariantDraft[]>([
    { size: 'party', selected: false, price: '' },
    { size: 'snack', selected: false, price: '' },
  ]);
  const [validation, setValidation] = useState<string | null>(null);

  function updateVariant(
    size: ProductSize,
    changes: Partial<Pick<VariantDraft, 'selected' | 'price'>>,
  ): void {
    setVariants((current: VariantDraft[]): VariantDraft[] =>
      current.map((variant: VariantDraft): VariantDraft =>
        variant.size === size ? { ...variant, ...changes } : variant,
      ),
    );
    setValidation(null);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmedName: string = name.trim();

    if (!trimmedName) {
      setValidation('Informe o nome do produto.');
      return;
    }

    if (props.mode === 'edit') {
      const priceInCents: number | null = parsePriceInCents(price);
      if (priceInCents === null) {
        setValidation(
          'Informe um preço válido em reais, com até duas casas decimais.',
        );
        return;
      }
      const changes: UpdateProductInput = {};
      if (props.product.name !== trimmedName) {
        changes.name = trimmedName;
      }
      if (props.product.priceInCents !== priceInCents) {
        changes.priceInCents = priceInCents;
      }
      if (Object.keys(changes).length === 0) {
        setValidation('Altere o nome ou o preço para salvar.');
        return;
      }
      setValidation(null);
      void props.onSave(changes);
      return;
    }

    const selection: VariantDraft[] = variants.filter(
      (variant: VariantDraft): boolean => variant.selected,
    );
    if (selection.length === 0) {
      setValidation('Selecione pelo menos um tamanho.');
      return;
    }

    const input: BatchProductInput = { name: trimmedName, variants: [] };
    for (const variant of selection) {
      const priceInCents: number | null = parsePriceInCents(variant.price);
      if (priceInCents === null) {
        setValidation(
          `Informe um preço válido para o tamanho ${formatSize(variant.size)}, com até duas casas decimais.`,
        );
        return;
      }
      input.variants.push({ size: variant.size, priceInCents });
    }
    setValidation(null);
    void props.onSave(input);
  }

  return (
    <section className="panel" aria-labelledby="product-form-title">
      <div className="panel-header flex items-start justify-between gap-4">
        <div>
          <h2 id="product-form-title" className="text-lg font-semibold">
            {product ? 'Editar produto' : 'Cadastrar produto'}
          </h2>
          <p className="mt-1 text-sm text-stone-500">
            {product
              ? `Produto #${product.id}`
              : 'Cadastre um ou ambos os tamanhos com seus respectivos preços.'}
          </p>
        </div>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Fechar formulário"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <form className="space-y-4 p-5" onSubmit={submit}>
        <div
          className={
            product
              ? 'grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'
              : 'grid gap-4'
          }
        >
          <div className="field">
            <label htmlFor="product-name">Nome</label>
            <input
              id="product-name"
              className="input w-full"
              value={name}
              placeholder="Ex.: Empada de frango"
              onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                setName(event.target.value);
                setValidation(null);
              }}
              autoFocus
              required
              disabled={busy}
            />
          </div>
          {product && (
            <>
              <div className="field">
                <label htmlFor="product-size">Tamanho</label>
                <input
                  id="product-size"
                  className="input bg-stone-50!"
                  value={formatSize(product.size)}
                  readOnly
                />
              </div>
              <div className="field">
                <label htmlFor="product-price">Preço (R$)</label>
                <input
                  id="product-price"
                  className="input w-full"
                  value={price}
                  inputMode="decimal"
                  placeholder="4,50"
                  onChange={(event: ChangeEvent<HTMLInputElement>): void => {
                    setPrice(event.target.value);
                    setValidation(null);
                  }}
                  required
                  disabled={busy}
                />
              </div>
            </>
          )}
        </div>
        {!product && (
          <fieldset className="min-w-0 space-y-3" disabled={busy}>
            <legend className="text-sm font-semibold text-stone-700">
              Tamanhos
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {variants.map((variant: VariantDraft): ReactElement => {
                const label: string = formatSize(variant.size);
                const id: string = `product-price-${variant.size}`;
                return (
                  <div
                    key={variant.size}
                    className={`space-y-3 rounded-xl border p-4 ${variant.selected ? 'border-emerald-700 bg-emerald-50/30' : 'border-stone-200'}`}
                  >
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                      <input
                        type="checkbox"
                        className="size-4 accent-emerald-800"
                        checked={variant.selected}
                        onChange={(
                          event: ChangeEvent<HTMLInputElement>,
                        ): void =>
                          updateVariant(variant.size, {
                            selected: event.target.checked,
                          })
                        }
                      />
                      {label}
                    </label>
                    <div className="field">
                      <label htmlFor={id}>Preço {label} (R$)</label>
                      <input
                        id={id}
                        className="input disabled:bg-stone-100 disabled:text-stone-500"
                        value={variant.price}
                        inputMode="decimal"
                        placeholder="0,00"
                        onChange={(
                          event: ChangeEvent<HTMLInputElement>,
                        ): void =>
                          updateVariant(variant.size, {
                            price: event.target.value,
                          })
                        }
                        required={variant.selected}
                        disabled={!variant.selected}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>
        )}
        {validation && <Notice kind="error" message={validation} />}
        {error && <Notice kind="error" message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Save size={16} aria-hidden="true" />
            {busy
              ? 'Salvando...'
              : product
                ? 'Salvar alterações'
                : 'Cadastrar produto'}
          </button>
        </div>
      </form>
    </section>
  );
}
