import type { CapacitorConfig } from '@capacitor/cli';

/** App de Android del Launcher Builder: empaqueta dist/ (vite build) y habla con el Supabase del creador. */
const config: CapacitorConfig = {
  appId: 'org.mexicanland.launcherbuilder',
  appName: 'Launcher Builder',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
};
export default config;
