import { useEffect, type ReactElement, type ReactNode } from 'react';
import { CookingPot } from 'lucide-react';

interface AuthFrameProps {
  title: string;
  description?: string;
  children: ReactNode;
}

export function AuthFrame({
  title,
  description,
  children,
}: AuthFrameProps): ReactElement {
  useEffect((): void => {
    document.title = `${title} | Empadas Doron`;
  }, [title]);
  return (
    <main className="auth-screen">
      <section className="auth-card panel" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="brand-icon">
            <CookingPot size={25} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <strong>Empadas Doron</strong>
            <small>Gestão de pedidos</small>
          </div>
        </div>
        <div className="auth-card-content">
          <h1 id="auth-title" className="auth-title">
            {title}
          </h1>
          {description && <p className="auth-description">{description}</p>}
          {children}
        </div>
      </section>
    </main>
  );
}
