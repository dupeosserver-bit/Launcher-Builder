import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // @lp/core es TypeScript del monorepo: se empaqueta dentro del main; sus dependencias quedan externas.
  main: { plugins: [externalizeDepsPlugin({ exclude: ['@lp/core'] })] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [react()] },
});
