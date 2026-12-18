import { StrictMode, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

const root: HTMLElement | null = document.getElementById('root');
if (!root) throw new Error('Elemento principal não encontrado.');

const application: ReactElement = (
  <StrictMode>
    <App />
  </StrictMode>
);

createRoot(root).render(application);
