import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // @lp/core es TypeScript del monorepo: se empaqueta dentro del main; sus dependencias quedan externas.
  // worker = proceso de tareas pesadas (utilityProcess): out/main/worker.js junto a index.js.
  main: { plugins: [externalizeDepsPlugin({ exclude: ['@lp/core'] })],
    build: { rollupOptions: { input: { index: 'src/main/index.ts', worker: 'src/main/worker.ts' } } } },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [react()] },
});
