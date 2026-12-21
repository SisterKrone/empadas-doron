import {
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import { LogIn } from 'lucide-react';
import { errorMessage, login } from '../../api/client';
import type { User } from '../../api/types';
import { Notice } from '../../components/ui';
import { AuthFrame } from './AuthFrame';

interface LoginPageProps {
  notice: string | null;
  onLogin: (user: User) => void;
}

export function LoginPage({ notice, onLogin }: LoginPageProps): ReactElement {
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const trimmedUsername: string = username.trim();
    if (!trimmedUsername || !password) {
      setError('Informe o nome de usuário e a senha.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const user: User = await login(trimmedUsername, password);
      onLogin(user);
    } catch (failure: unknown) {
      setError(errorMessage(failure));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Entrar no sistema"
      description="Acesse sua conta para continuar."
    >
      {notice && <Notice kind="info" message={notice} />}
      {error && <Notice kind="error" message={error} />}
      <form
        className="auth-form"
        onSubmit={(event: FormEvent<HTMLFormElement>): void => {
          void submit(event);
        }}
      >
        <div className="field">
          <label htmlFor="login-username">Nome de usuário</label>
          <input
            id="login-username"
            className="input"
            autoComplete="username"
            value={username}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              setUsername(event.target.value)
            }
            maxLength={64}
            required
            autoFocus
            disabled={busy}
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">Senha</label>
          <input
            id="login-password"
            type="password"
            className="input"
            autoComplete="current-password"
            value={password}
            onChange={(event: ChangeEvent<HTMLInputElement>): void =>
              setPassword(event.target.value)
            }
            maxLength={128}
            required
            disabled={busy}
          />
        </div>
        <button
          className="btn btn-primary w-full"
          type="submit"
          disabled={busy}
        >
          <LogIn size={17} aria-hidden="true" />{' '}
          {busy ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
    </AuthFrame>
  );
}
