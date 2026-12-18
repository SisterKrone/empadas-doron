import { useEffect, useState } from 'react';
import { errorMessage, listProducts } from '../../api/client';
import type { Product } from '../../api/types';

interface ProductCatalog {
  products: Product[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useProductCatalog(
  includeInactive: boolean = false,
): ProductCatalog {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState<number>(0);

  useEffect((): (() => void) => {
    let current: boolean = true;
    setLoading(true);
    setError(null);

    async function load(): Promise<void> {
      try {
        const result: Product[] = await listProducts(includeInactive);
        if (current) {
          setProducts(result);
        }
      } catch (failure: unknown) {
        if (current) {
          setProducts([]);
          setError(errorMessage(failure));
        }
      } finally {
        if (current) {
          setLoading(false);
        }
      }
    }

    void load();
    return (): void => {
      current = false;
    };
  }, [version, includeInactive]);

  function refresh(): void {
    setLoading(true);
    setError(null);
    setVersion((previous: number): number => previous + 1);
  }

  return { products, loading, error, refresh };
}
