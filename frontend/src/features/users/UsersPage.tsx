import {
  useEffect,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import {
  CheckCircle2,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  UserPlus,
  UserX,
} from 'lucide-react';
import {
  createUser,
  deactivateUser,
  errorMessage,
  listUsers,
  reactivateUser,
  resetUserPassword,
  updateUserRole,
} from '../../api/client';
import type {
  User,
  UserRole,
  UserWithTemporaryPassword,
} from '../../api/types';
import {
  EmptyState,
  LoadingState,
  Notice,
  PageHeader,
} from '../../components/ui';
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog';
import { UserForm } from './UserForm';
import { userRoleLabel } from './user-role';

type CatalogStatus = 'all' | 'active' | 'inactive';
type Editor = 'new' | User;
type Confirmation = { kind: 'deactivate' | 'reactivate' | 'reset'; user: User };

interface UsersPageProps {
  currentUser: User;
  onSessionEnded: () => void;
}

interface ConfirmationText {
  action: string;
  description: string;
  button: string;
}

const confirmationText: Record<Confirmation['kind'], ConfirmationText> = {
  deactivate: {
    action: 'Desativar',
    description:
      'As sessões do usuário serão encerradas. Seus registros e sua identidade serão preservados.',
    button: 'Confirmar desativação',
  },
  reactivate: {
    action: 'Reativar',
    description:
      'O usuário poderá voltar a acessar o sistema com as permissões de seu perfil.',
    button: 'Confirmar reativação',
  },
  reset: {
    action: 'Redefinir senha de',
    description:
      'Uma nova senha temporária será gerada, as sessões serão encerradas e o usuário deverá trocar a senha no próximo acesso.',
    button: 'Confirmar redefinição',
  },
};

export function UsersPage({
  currentUser,
  onSessionEnded,
}: UsersPageProps): ReactElement {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState<number>(0);
  const [query, setQuery] = useState<string>('');
  const [status, setStatus] = useState<CatalogStatus>('all');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [credential, setCredential] =
    useState<UserWithTemporaryPassword | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect((): (() => void) => {
    let active: boolean = true;
    setLoading(true);
    setLoadError(null);
    void listUsers()
      .then((result: User[]): void => {
        if (active) setUsers(result);
      })
      .catch((failure: unknown): void => {
        if (active) setLoadError(errorMessage(failure));
      })
      .finally((): void => {
        if (active) setLoading(false);
      });
    return (): void => {
      active = false;
    };
  }, [revision]);

  function refresh(): void {
    setRevision((previous: number): number => previous + 1);
  }

  function clearAction(): void {
    setEditor(null);
    setConfirmation(null);
    setOperationError(null);
  }

  function openEditor(value: Editor): void {
    clearAction();
    setSuccess(null);
    setEditor(value);
  }

  function askConfirmation(kind: Confirmation['kind'], user: User): void {
    clearAction();
    setSuccess(null);
    setConfirmation({ kind, user });
  }

  async function runOperation(operation: () => Promise<void>): Promise<void> {
    if (saving) return;
    setSaving(true);
    setOperationError(null);
    setSuccess(null);
    try {
      await operation();
      clearAction();
    } catch (failure: unknown) {
      setOperationError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  async function save(username: string, role: UserRole): Promise<void> {
    if (!editor) return;
    if (editor === 'new') {
      await runOperation(async (): Promise<void> => {
        const result: UserWithTemporaryPassword = await createUser(
          username,
          role,
        );
        setCredential(result);
        setQuery('');
        setStatus('all');
        setRoleFilter('all');
        setSuccess(`Usuário ${result.user.username} cadastrado com sucesso.`);
        refresh();
      });
      return;
    }
    const selectedUser: User = editor;
    await runOperation(async (): Promise<void> => {
      const updated: User = await updateUserRole(selectedUser.id, role);
      if (updated.id === currentUser.id) {
        onSessionEnded();
        return;
      }
      setSuccess(`Perfil de ${updated.username} atualizado com sucesso.`);
      refresh();
    });
  }

  async function confirm(): Promise<void> {
    if (!confirmation) return;
    const { kind, user }: Confirmation = confirmation;
    await runOperation(async (): Promise<void> => {
      if (kind === 'reset') {
        const result: UserWithTemporaryPassword = await resetUserPassword(
          user.id,
        );
        setCredential(result);
        setSuccess(`Senha de ${result.user.username} redefinida com sucesso.`);
        if (user.id !== currentUser.id) refresh();
        return;
      }
      const updated: User =
        kind === 'deactivate'
          ? await deactivateUser(user.id)
          : await reactivateUser(user.id);
      if (!updated.active && updated.id === currentUser.id) {
        onSessionEnded();
        return;
      }
      setSuccess(
        `Usuário ${updated.username} ${updated.active ? 'reativado' : 'desativado'} com sucesso.`,
      );
      refresh();
    });
  }

  function dismissCredential(): void {
    if (credential?.user.id === currentUser.id) onSessionEnded();
    setCredential(null);
  }

  const filtered: User[] = users.filter((user: User): boolean => {
    if (status !== 'all' && user.active !== (status === 'active')) return false;
    if (roleFilter !== 'all' && user.role !== roleFilter) return false;
    return user.username
      .toLocaleLowerCase('pt-BR')
      .includes(query.trim().toLocaleLowerCase('pt-BR'));
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        description="Gerencie contas, permissões e acesso ao sistema."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            disabled={saving}
            onClick={(): void => openEditor('new')}
          >
            <UserPlus size={19} aria-hidden="true" /> Novo usuário
          </button>
        }
      />
      {success && <Notice kind="success" message={success} />}
      {operationError && !editor && !confirmation && (
        <Notice kind="error" message={operationError} />
      )}
      {editor && (
        <UserForm
          key={editor === 'new' ? 'new' : editor.id}
          user={editor === 'new' ? null : editor}
          busy={saving}
          error={operationError}
          onSave={save}
          onCancel={clearAction}
        />
      )}
      {confirmation && (
        <section
          className="panel p-5 space-y-4"
          aria-labelledby="user-confirm-title"
        >
          <div>
            <h2 id="user-confirm-title" className="text-lg font-semibold">
              {confirmationText[confirmation.kind].action}{' '}
              {confirmation.user.username}?
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              {confirmationText[confirmation.kind].description}
            </p>
          </div>
          {operationError && <Notice kind="error" message={operationError} />}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className="btn btn-secondary"
              type="button"
              disabled={saving}
              onClick={clearAction}
              autoFocus
            >
              Cancelar
            </button>
            <button
              className={`btn ${confirmation.kind === 'deactivate' ? 'btn-danger' : 'btn-primary'}`}
              type="button"
              disabled={saving || loading}
              onClick={(): void => {
                void confirm();
              }}
            >
              {saving
                ? 'Salvando...'
                : confirmationText[confirmation.kind].button}
            </button>
          </div>
        </section>
      )}
      <section className="panel" aria-labelledby="user-list-title">
        <div className="panel-header">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <h2 id="user-list-title">
              Contas cadastradas{' '}
              <span className="badge badge-neutral ml-2">
                {filtered.length}
              </span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-44">
                <Search
                  size={17}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
                  aria-hidden="true"
                />
                <input
                  className="input !pl-9"
                  placeholder="Buscar usuário"
                  aria-label="Buscar usuário"
                  value={query}
                  onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                    setQuery(event.target.value)
                  }
                />
              </div>
              <select
                className="input !w-auto"
                aria-label="Filtrar status"
                value={status}
                onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                  setStatus(event.target.value as CatalogStatus)
                }
              >
                <option value="all">Todos os status</option>
                <option value="active">Ativos</option>
                <option value="inactive">Desativados</option>
              </select>
              <select
                className="input !w-auto"
                aria-label="Filtrar perfil"
                value={roleFilter}
                onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                  setRoleFilter(event.target.value as UserRole | 'all')
                }
              >
                <option value="all">Todos os perfis</option>
                <option value="manager">Gerência</option>
                <option value="employee">Funcionário</option>
              </select>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={refresh}
                disabled={loading || saving}
                aria-label="Atualizar usuários"
              >
                <RefreshCw size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        {loading ? (
          <LoadingState label="Carregando usuários…" />
        ) : loadError ? (
          <EmptyState
            title="Não foi possível carregar os usuários"
            description={loadError}
            action={
              <button
                className="btn btn-secondary"
                onClick={refresh}
                type="button"
              >
                Tentar novamente
              </button>
            }
          />
        ) : !filtered.length ? (
          <EmptyState
            title="Nenhum usuário encontrado"
            description="Ajuste a busca ou os filtros."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table users-table">
              <thead>
                <tr>
                  <th scope="col">Usuário</th>
                  <th scope="col">Perfil</th>
                  <th scope="col">Status</th>
                  <th scope="col">Senha</th>
                  <th scope="col" className="text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user: User): ReactElement => (
                  <tr key={user.id}>
                    <th scope="row" className="font-semibold">
                      {user.username}{' '}
                      {user.id === currentUser.id && (
                        <span className="badge badge-neutral ml-1">Você</span>
                      )}
                    </th>
                    <td>{userRoleLabel(user.role)}</td>
                    <td>
                      <span
                        className={`badge ${user.active ? 'badge-green' : 'badge-neutral'}`}
                      >
                        {user.active ? 'Ativo' : 'Desativado'}
                      </span>
                    </td>
                    <td>
                      {user.mustChangePassword ? (
                        <span className="badge badge-amber">
                          Troca pendente
                        </span>
                      ) : (
                        <span className="text-stone-600">Definida</span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-1">
                        <button
                          className="btn btn-ghost"
                          type="button"
                          disabled={saving}
                          onClick={(): void => openEditor(user)}
                          aria-label={`Alterar perfil de ${user.username}`}
                          title="Alterar perfil"
                        >
                          <Pencil size={16} aria-hidden="true" /> Perfil
                        </button>
                        <button
                          className="btn btn-ghost"
                          type="button"
                          disabled={saving}
                          onClick={(): void => askConfirmation('reset', user)}
                          aria-label={`Redefinir senha de ${user.username}`}
                          title="Redefinir senha"
                        >
                          <KeyRound size={16} aria-hidden="true" /> Redefinir
                          senha
                        </button>
                        <button
                          className="btn btn-ghost"
                          type="button"
                          disabled={saving}
                          onClick={(): void =>
                            askConfirmation(
                              user.active ? 'deactivate' : 'reactivate',
                              user,
                            )
                          }
                          aria-label={`${user.active ? 'Desativar' : 'Reativar'} ${user.username}`}
                        >
                          {user.active ? (
                            <UserX size={16} aria-hidden="true" />
                          ) : (
                            <CheckCircle2 size={16} aria-hidden="true" />
                          )}
                          {user.active ? 'Desativar' : 'Reativar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {credential && (
        <TemporaryPasswordDialog
          credential={credential}
          onClose={dismissCredential}
        />
      )}
    </div>
  );
}
