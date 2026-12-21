import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import type { UserWithTemporaryPassword } from '../../api/types';

interface TemporaryPasswordDialogProps {
  credential: UserWithTemporaryPassword;
  onClose: () => void;
}

export function TemporaryPasswordDialog({
  credential,
  onClose,
}: TemporaryPasswordDialogProps): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string>('');

  useEffect((): (() => void) => {
    const element: HTMLDialogElement | null = dialog.current;
    if (element && !element.open) element.showModal();
    return (): void => {
      element?.close();
    };
  }, []);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(credential.temporaryPassword);
      setMessage('Senha temporária copiada.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage('A senha está selecionada. Copie-a pelo teclado.');
    }
  }

  return (
    <dialog
      ref={dialog}
      className="temporary-password-dialog panel"
      aria-labelledby="temporary-title"
      onCancel={(event): void => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-center gap-3">
        <span className="empty-icon">
          <KeyRound size={23} aria-hidden="true" />
        </span>
        <div>
          <h2 id="temporary-title" className="text-lg font-semibold">
            Senha temporária gerada
          </h2>
          <p className="text-sm text-stone-600">
            Usuário {credential.user.username}
          </p>
        </div>
      </div>
      <p className="my-4 text-sm text-stone-600">
        Entregue esta senha ao usuário de forma segura. Ele deverá trocá-la no
        próximo acesso. Ela ficará disponível somente nesta janela.
      </p>
      <div className="field">
        <label htmlFor="temporary-password">Senha temporária</label>
        <div className="flex gap-2">
          <input
            ref={input}
            id="temporary-password"
            className="input font-mono min-w-0"
            value={credential.temporaryPassword}
            readOnly
            autoFocus
          />
          <button
            className="btn btn-secondary"
            type="button"
            onClick={(): void => {
              void copy();
            }}
          >
            <Copy size={17} aria-hidden="true" /> Copiar
          </button>
        </div>
      </div>
      <p role="status" className="mt-2 min-h-5 text-xs text-stone-600">
        {message}
      </p>
      <div className="mt-4 flex justify-end">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Concluir
        </button>
      </div>
    </dialog>
  );
}
