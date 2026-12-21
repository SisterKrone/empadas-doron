import {
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import {
  ApiError,
  changePassword,
  errorMessage,
  getCurrentUser,
  logout,
} from '../../api/client';
import type { User } from '../../api/types';
import { Notice } from '../../components/ui';
import { AuthFrame } from './AuthFrame';

interface ChangePasswordPageProps {
  user: User;
  onSuccess: (user: User) => void;
  onSessionEnded: () => void;
  onCancel?: () => void;
}

export function ChangePasswordPage({
  user,
  onSuccess,
  onSessionEnded,
  onCancel,
}: ChangePasswordPageProps): ReactElement {
  const [current, setCurrent] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmation, setConfirmation] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    if (password.length < 15 || password.length > 128) {
      setError('A nova senha deve ter entre 15 e 128 caracteres.');
      return;
    }
    if (password !== confirmation) {
      setError('Confirme a nova senha corretamente.');
      return;
    }
    if (current === password) {
      setError('A nova senha deve ser diferente da senha atual.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      onSuccess(await changePassword(current, password));
    } catch (failure: unknown) {
      setError(errorMessage(failure));
      if (
        failure instanceof ApiError &&
        failure.status === 401 &&
        failure.code !== 'SESSION_CHANGED'
      ) {
        try {
          await getCurrentUser();
        } catch (sessionFailure: unknown) {
          if (
            sessionFailure instanceof ApiError &&
            sessionFailure.status === 401
          ) {
            onSessionEnded();
          }
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function leave(): Promise<void> {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await logout();
      onSessionEnded();
    } catch (failure: unknown) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title={
        user.mustChangePassword ? 'Defina sua nova senha' : 'Alterar senha'
      }
      description={
        user.mustChangePassword
          ? 'Seu acesso usa uma senha temporária. Defina uma nova senha para entrar no sistema.'
          : 'Informe sua senha atual e escolha uma nova.'
      }
    >
      {error && <Notice kind="error" message={error} />}
      <form
        className="auth-form"
        onSubmit={(event: FormEvent<HTMLFormElement>): void => {
          void submit(event);
        }}
      >
        <div className="field">
          <label htmlFor="current-password">Senha atual</label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            className="input"
            value={current}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              setCurrent(event.target.value)
            }
            required
            maxLength={128}
            autoFocus
            disabled={busy}
          />
        </div>
        <div className="field">
          <label htmlFor="new-password">Nova senha</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            className="input"
            value={password}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              setPassword(event.target.value)
            }
            required
            minLength={15}
            maxLength={128}
            disabled={busy}
            aria-describedby="password-help"
          />
          <span
            className="text-xs font-normal text-stone-500"
            id="password-help"
          >
            Use de 15 a 128 caracteres.
          </span>
        </div>
        <div className="field">
          <label htmlFor="confirm-password">Confirmar nova senha</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            className="input"
            value={confirmation}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              setConfirmation(event.target.value)
            }
            required
            minLength={15}
            maxLength={128}
            disabled={busy}
          />
        </div>
        <button
          className="btn btn-primary w-full"
          type="submit"
          disabled={busy}
        >
          <KeyRound size={17} aria-hidden="true" />{' '}
          {busy ? 'Alterando...' : 'Alterar senha'}
        </button>
        <button
          className="btn btn-secondary w-full"
          type="button"
          disabled={busy}
          onClick={
            onCancel ??
            ((): void => {
              void leave();
            })
          }
        >
          {onCancel ? (
            'Cancelar'
          ) : (
            <>
              <LogOut size={17} aria-hidden="true" /> Sair
            </>
          )}
        </button>
      </form>
    </AuthFrame>
  );
}
