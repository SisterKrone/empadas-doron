import {
  useEffect,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactElement,
} from 'react';
import {
  CalendarClock,
  ClipboardList,
  CookingPot,
  KeyRound,
  LogOut,
  Menu,
  Package,
  Plus,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PickupsPage } from './features/pickups/PickupsPage';
import { NewOrderPage } from './features/orders/NewOrderPage';
import { ProductsPage } from './features/products/ProductsPage';
import { StockPage } from './features/stock/StockPage';
import {
  ApiError,
  clearExpectedUser,
  errorMessage,
  getCurrentUser,
  hasPendingMutation,
  logout,
  subscribeToPendingMutations,
  subscribeToSessionProblems,
  type SessionProblem,
} from './api/client';
import type { User, UserRole } from './api/types';
import { EmptyState, LoadingState, Notice } from './components/ui';
import { AuthFrame } from './features/auth/AuthFrame';
import { ChangePasswordPage } from './features/auth/ChangePasswordPage';
import { LoginPage } from './features/auth/LoginPage';
import { UsersPage } from './features/users/UsersPage';
import { userRoleLabel } from './features/users/user-role';
import type { Page } from './navigation';

interface NavigationItem {
  page: Page;
  slug: string;
  label: string;
  icon: LucideIcon;
}

const navigation: NavigationItem[] = [
  {
    page: 'pickups',
    slug: 'retiradas',
    label: 'Retiradas pendentes',
    icon: CalendarClock,
  },
  { page: 'new-order', slug: 'novo-pedido', label: 'Novo pedido', icon: Plus },
  { page: 'products', slug: 'produtos', label: 'Produtos', icon: Package },
  { page: 'stock', slug: 'estoque', label: 'Estoque', icon: Warehouse },
  { page: 'users', slug: 'usuarios', label: 'Usuários', icon: Users },
];

function canNavigate(page: Page, role: UserRole): boolean {
  return page !== 'users' || role === 'manager';
}

function currentPage(role: UserRole): Page {
  return (
    navigation.find(
      (item: NavigationItem): boolean =>
        canNavigate(item.page, role) && `#${item.slug}` === location.hash,
    )?.page ?? 'pickups'
  );
}

type Session =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'anonymous'; notice: string | null }
  | { kind: 'authenticated'; user: User };

export function App(): ReactElement {
  const [session, setSession] = useState<Session>({ kind: 'loading' });
  const [revision, setRevision] = useState<number>(0);
  const [changingPassword, setChangingPassword] = useState<boolean>(false);

  function endSession(): void {
    clearExpectedUser();
    setChangingPassword(false);
    setSession({
      kind: 'anonymous',
      notice: 'Sua sessão foi encerrada. Entre novamente para continuar.',
    });
  }

  useEffect(
    (): (() => void) =>
      subscribeToSessionProblems((problem: SessionProblem): void => {
        if (problem === 'password-change-required') {
          setSession((previous: Session): Session =>
            previous.kind === 'authenticated'
              ? {
                  kind: 'authenticated',
                  user: { ...previous.user, mustChangePassword: true },
                }
              : previous,
          );
        } else {
          endSession();
        }
      }),
    [],
  );

  useEffect((): (() => void) => {
    let active: boolean = true;
    void getCurrentUser()
      .then((user: User): void => {
        if (active) setSession({ kind: 'authenticated', user });
      })
      .catch((failure: unknown): void => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 401) {
          clearExpectedUser();
          setSession({ kind: 'anonymous', notice: null });
        } else {
          setSession({ kind: 'error', message: errorMessage(failure) });
        }
      });
    return (): void => {
      active = false;
    };
  }, [revision]);

  function receiveUser(user: User): void {
    setChangingPassword(false);
    setSession({ kind: 'authenticated', user });
  }

  if (session.kind === 'loading') {
    return (
      <AuthFrame title="Verificando sessão">
        <LoadingState label="Verificando sessão…" />
      </AuthFrame>
    );
  }
  if (session.kind === 'error') {
    return (
      <AuthFrame title="Não foi possível acessar o sistema">
        <EmptyState
          title="Conexão indisponível"
          description={session.message}
          action={
            <button
              className="btn btn-primary"
              type="button"
              onClick={(): void => {
                setSession({ kind: 'loading' });
                setRevision((previous: number): number => previous + 1);
              }}
            >
              Tentar novamente
            </button>
          }
        />
      </AuthFrame>
    );
  }
  if (session.kind === 'anonymous')
    return <LoginPage notice={session.notice} onLogin={receiveUser} />;
  if (session.user.mustChangePassword || changingPassword) {
    return (
      <ChangePasswordPage
        user={session.user}
        onSuccess={receiveUser}
        onSessionEnded={endSession}
        onCancel={
          session.user.mustChangePassword
            ? undefined
            : (): void => setChangingPassword(false)
        }
      />
    );
  }
  return (
    <Workspace
      user={session.user}
      onSessionEnded={endSession}
      onChangePassword={(): void => setChangingPassword(true)}
    />
  );
}

interface WorkspaceProps {
  user: User;
  onSessionEnded: () => void;
  onChangePassword: () => void;
}

function Workspace({
  user,
  onSessionEnded,
  onChangePassword,
}: WorkspaceProps): ReactElement {
  const [page, setPage] = useState<Page>((): Page => currentPage(user.role));
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const mutationPending: boolean = useSyncExternalStore(
    subscribeToPendingMutations,
    hasPendingMutation,
  );
  const activeItem: NavigationItem =
    navigation.find((item: NavigationItem): boolean => item.page === page) ??
    navigation[0];
  const visibleNavigation: NavigationItem[] = navigation.filter(
    (item: NavigationItem): boolean => canNavigate(item.page, user.role),
  );

  useEffect((): (() => void) => {
    function onNavigation(): void {
      if (hasPendingMutation()) {
        if (location.hash !== `#${activeItem.slug}`) {
          location.hash = activeItem.slug;
        }
        return;
      }
      if (location.hash === '#usuarios' && !canNavigate('users', user.role)) {
        history.replaceState(null, '', '#retiradas');
      }
      setPage(currentPage(user.role));
      setMobileMenuOpen(false);
    }
    onNavigation();
    window.addEventListener('hashchange', onNavigation);
    return (): void => window.removeEventListener('hashchange', onNavigation);
  }, [activeItem, user.role]);

  useEffect((): void => {
    document.title = `${activeItem.label} | Empadas Doron`;
    window.scrollTo(0, 0);
  }, [activeItem]);

  function navigate(destination: Page): void {
    if (hasPendingMutation() || !canNavigate(destination, user.role)) return;
    const item: NavigationItem | undefined = navigation.find(
      (entry: NavigationItem): boolean => entry.page === destination,
    );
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

  async function leave(): Promise<void> {
    if (hasPendingMutation()) return;
    setLogoutError(null);
    try {
      await logout();
      onSessionEnded();
    } catch (failure: unknown) {
      setLogoutError(errorMessage(failure));
    }
  }

  function renderPage(): ReactElement {
    switch (page) {
      case 'new-order':
        return <NewOrderPage navigate={navigate} />;
      case 'products':
        return <ProductsPage canManage={user.role === 'manager'} />;
      case 'stock':
        return <StockPage />;
      case 'pickups':
        return <PickupsPage navigate={navigate} />;
      case 'users':
        return canNavigate(page, user.role) ? (
          <UsersPage currentUser={user} onSessionEnded={onSessionEnded} />
        ) : (
          <PickupsPage navigate={navigate} />
        );
    }
  }

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#conteudo"
        onClick={(event): void => {
          event.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <a
          href="#retiradas"
          className="brand aria-disabled:opacity-60 aria-disabled:cursor-not-allowed"
          aria-label="Empadas Doron, retiradas pendentes"
          aria-disabled={mutationPending || undefined}
          onClick={handleNavigationLink}
        >
          <span className="brand-icon">
            <CookingPot size={25} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span>
            <strong>Empadas Doron</strong>
            <small>Gestão de pedidos</small>
          </span>
        </a>
        <nav aria-label="Navegação principal" className="nav-list">
          <p className="nav-label">OPERAÇÃO</p>
          {visibleNavigation.map(
            ({
              page: itemPage,
              slug,
              label,
              icon: Icon,
            }: NavigationItem): ReactElement => (
              <a
                key={itemPage}
                href={`#${slug}`}
                aria-current={itemPage === page ? 'page' : undefined}
                aria-disabled={mutationPending || undefined}
                onClick={handleNavigationLink}
                className={`nav-link aria-disabled:opacity-60 aria-disabled:cursor-not-allowed ${itemPage === page ? 'nav-active' : ''}`}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
              </a>
            ),
          )}
        </nav>
        <div className="sidebar-footer">
          <ClipboardList size={16} aria-hidden="true" /> Painel de operação
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <button
            type="button"
            className="menu-button"
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
            onClick={(): void => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <span className="breadcrumb">
            <span>Operação</span>
            <span aria-hidden="true">/</span>
            <strong>{activeItem.label}</strong>
          </span>
          <div className="topbar-account">
            <time className="topbar-date" dateTime={new Date().toISOString()}>
              {new Intl.DateTimeFormat('pt-BR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }).format(new Date())}
            </time>
            <span className="account-identity">
              <strong>{user.username}</strong>
              <small>{userRoleLabel(user.role)}</small>
            </span>
            <button
              className="btn btn-ghost account-action"
              type="button"
              disabled={mutationPending}
              aria-label="Alterar minha senha"
              title="Alterar minha senha"
              onClick={onChangePassword}
            >
              <KeyRound size={18} aria-hidden="true" />
            </button>
            <button
              className="btn btn-secondary account-action"
              type="button"
              disabled={mutationPending}
              onClick={(): void => {
                void leave();
              }}
            >
              <LogOut size={17} aria-hidden="true" /> Sair
            </button>
          </div>
        </div>
        <main id="conteudo" tabIndex={-1} className="workspace-content">
          <div
            role="status"
            aria-live="polite"
            className={mutationPending ? 'alert alert-info' : undefined}
          >
            {mutationPending && 'Aguarde a conclusão da operação para navegar.'}
          </div>
          {logoutError && <Notice kind="error" message={logoutError} />}
          {renderPage()}
        </main>
      </div>
    </div>
  );
}
