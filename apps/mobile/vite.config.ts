import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base './' para que funcione dentro de la app de Android (archivos locales).
export default defineConfig({ plugins: [react()], base: './' });
