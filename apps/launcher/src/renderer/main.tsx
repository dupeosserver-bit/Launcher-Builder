/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client';
import { initI18n, DialogHost, applyTheme } from '@lp/ui';
import '@lp/ui/src/theme.css';
import '@lp/ui/src/series.css';
import { App } from './App';
import './styles.css';

// El launcher del jugador usa siempre el tema oscuro; los colores y letras los pone el estilo de la serie (series.css).
applyTheme('dark', false);

// Idioma: el guardado en player.json o, si no hay, el del sistema.
(window as any).lp.getLang().catch(() => null).then((saved: string | null) => {
  initI18n(import.meta.glob('./locales/*.json', { eager: true, import: 'default' }) as Record<string, object>, saved);
  createRoot(document.getElementById('root')!).render(<><App /><DialogHost /></>);
});
