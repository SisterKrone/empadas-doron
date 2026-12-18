import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactElement } from 'react';
import {
  CalendarClock, ClipboardList, CookingPot, Menu, Package, Plus, Warehouse, X,
  type LucideIcon,
} from 'lucide-react';
import { PickupsPage } from './features/pickups/PickupsPage';
import { NewOrderPage } from './features/orders/NewOrderPage';
import { ProductsPage } from './features/products/ProductsPage';
import { StockPage } from './features/stock/StockPage';
import { hasPendingMutation, subscribeToPendingMutations } from './api/client';
import type { Page } from './navigation';

interface NavigationItem {
  page: Page;
  slug: string;
  label: string;
  icon: LucideIcon;
}

const navigation: NavigationItem[] = [
  { page: 'pickups', slug: 'retiradas', label: 'Retiradas pendentes', icon: CalendarClock },
  { page: 'new-order', slug: 'novo-pedido', label: 'Novo pedido', icon: Plus },
  { page: 'products', slug: 'produtos', label: 'Produtos', icon: Package },
  { page: 'stock', slug: 'estoque', label: 'Estoque', icon: Warehouse },
];

function currentPage(): Page {
  return navigation.find((item: NavigationItem): boolean => `#${item.slug}` === location.hash)?.page ?? 'pickups';
}

export function App(): ReactElement {
  const [page, setPage] = useState<Page>(currentPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const mutationPending: boolean = useSyncExternalStore(subscribeToPendingMutations, hasPendingMutation);
  const activeItem: NavigationItem = navigation.find((item: NavigationItem): boolean => item.page === page) ?? navigation[0];

  useEffect((): (() => void) => {
    function onNavigation(): void {
      if (hasPendingMutation()) {
        if (location.hash !== `#${activeItem.slug}`) {
          location.hash = activeItem.slug;
        }
        return;
      }
      setPage(currentPage());
      setMobileMenuOpen(false);
    }
    window.addEventListener('hashchange', onNavigation);
    return (): void => window.removeEventListener('hashchange', onNavigation);
  }, [activeItem]);

  useEffect((): void => {
    document.title = `${activeItem.label} | Empadas Doron`;
    window.scrollTo(0, 0);
  }, [activeItem]);

  function navigate(destination: Page): void {
    if (hasPendingMutation()) return;
    const item: NavigationItem | undefined = navigation.find((entry: NavigationItem): boolean => entry.page === destination);
    if (item) {
      location.hash = item.slug;
      setPage(destination);
      setMobileMenuOpen(false);
    }
  }

  function handleNavigationLink(event: MouseEvent<HTMLAnchorElement>): void {
    if (hasPendingMutation()) {
      event.preventDefault();
      return;
    }
    setMobileMenuOpen(false);
  }

  function renderPage(): ReactElement {
    switch (page) {
      case 'new-order': return <NewOrderPage navigate={navigate} />;
      case 'products': return <ProductsPage />;
      case 'stock': return <StockPage />;
      case 'pickups': return <PickupsPage navigate={navigate} />;
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo" onClick={(event): void => {
        event.preventDefault();
        document.getElementById('conteudo')?.focus();
      }}>Ir para o conteúdo</a>
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <a href="#retiradas" className="brand aria-disabled:opacity-60 aria-disabled:cursor-not-allowed" aria-label="Empadas Doron, retiradas pendentes" aria-disabled={mutationPending || undefined} onClick={handleNavigationLink}>
          <span className="brand-icon"><CookingPot size={25} strokeWidth={1.8} aria-hidden="true" /></span>
          <span><strong>Empadas Doron</strong><small>Gestão de pedidos</small></span>
        </a>
        <nav aria-label="Navegação principal" className="nav-list">
          <p className="nav-label">OPERAÇÃO</p>
          {navigation.map(({ page: itemPage, slug, label, icon: Icon }: NavigationItem): ReactElement => (
            <a key={itemPage} href={`#${slug}`} aria-current={itemPage === page ? 'page' : undefined} aria-disabled={mutationPending || undefined}
              onClick={handleNavigationLink} className={`nav-link aria-disabled:opacity-60 aria-disabled:cursor-not-allowed ${itemPage === page ? 'nav-active' : ''}`}>
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-footer"><ClipboardList size={16} aria-hidden="true" /> Painel de operação</div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <button type="button" className="menu-button" aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={mobileMenuOpen} onClick={(): void => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <span className="breadcrumb"><span>Operação</span><span aria-hidden="true">/</span><strong>{activeItem.label}</strong></span>
          <time className="topbar-date" dateTime={new Date().toISOString()}>{new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</time>
        </div>
        <main id="conteudo" tabIndex={-1} className="workspace-content">
          <div role="status" aria-live="polite" className={mutationPending ? 'alert alert-info' : undefined}>
            {mutationPending && 'Aguarde a conclusão da operação para navegar.'}
          </div>
          {renderPage()}
        </main>
      </div>
    </div>
  );
}
