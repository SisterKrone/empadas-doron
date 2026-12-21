import {
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import { Save, UserPlus } from 'lucide-react';
import type { User, UserRole } from '../../api/types';
import { Notice } from '../../components/ui';

interface UserFormProps {
  user: User | null;
  busy: boolean;
  error: string | null;
  onSave: (username: string, role: UserRole) => Promise<void>;
  onCancel: () => void;
}

export function UserForm({
  user,
  busy,
  error,
  onSave,
  onCancel,
}: UserFormProps): ReactElement {
  const [username, setUsername] = useState<string>(user?.username ?? '');
  const [role, setRole] = useState<UserRole>(user?.role ?? 'employee');

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || !username.trim()) return;
    void onSave(username.trim(), role);
  }

  return (
    <section className="panel p-5" aria-labelledby="user-form-title">
      <h2 id="user-form-title" className="text-lg font-semibold">
        {user ? `Alterar perfil de ${user.username}` : 'Cadastrar usuário'}
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        {user
          ? 'Selecione as permissões desta conta.'
          : 'O sistema gera uma senha temporária para o primeiro acesso.'}
      </p>
      {error && <Notice kind="error" message={error} />}
      <form className="mt-4 space-y-4" onSubmit={submit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="field">
            <label htmlFor="user-username">Nome de usuário</label>
            <input
              id="user-username"
              className="input"
              value={username}
              autoComplete="off"
              onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                setUsername(event.target.value)
              }
              readOnly={Boolean(user)}
              disabled={busy}
              required
              minLength={3}
              maxLength={64}
              autoFocus={!user}
            />
          </div>
          <div className="field">
            <label htmlFor="user-role">Perfil</label>
            <select
              id="user-role"
              className="input"
              value={role}
              disabled={busy}
              required
              autoFocus={Boolean(user)}
              onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
                setRole(event.target.value as UserRole)
              }
            >
              <option value="employee">Funcionário</option>
              <option value="manager">Gerência</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={busy || user?.role === role}
          >
            {user ? (
              <Save size={17} aria-hidden="true" />
            ) : (
              <UserPlus size={17} aria-hidden="true" />
            )}
            {busy
              ? 'Salvando...'
              : user
                ? 'Salvar perfil'
                : 'Cadastrar usuário'}
          </button>
        </div>
      </form>
    </section>
  );
}
