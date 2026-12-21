import { defineConfig } from 'vitest/config';
// jsx automático: las pruebas dibujan componentes de @lp/ui (menú del launcher) con react-dom/server.
export default defineConfig({ esbuild: { jsx: 'automatic' }, test: { include: ['test/**/*.test.ts'] } });
