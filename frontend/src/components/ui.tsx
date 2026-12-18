import type { ReactElement, ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, LoaderCircle } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps): ReactElement {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps): ReactElement {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Info size={23} aria-hidden="true" /></div>
      <h2>{title}</h2>
      <p>{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface NoticeProps {
  kind: 'error' | 'success' | 'info';
  message: string;
}

export function Notice({ kind, message }: NoticeProps): ReactElement {
  const Icon = kind === 'error' ? AlertCircle : kind === 'success' ? CheckCircle2 : Info;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={19} aria-hidden="true" className="shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function LoadingState({ label = 'Carregando…' }: { label?: string }): ReactElement {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle size={22} className="animate-spin" aria-hidden="true" /> {label}
    </div>
  );
}
