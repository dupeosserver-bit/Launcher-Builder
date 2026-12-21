import * as core from '@lp/core';
// Client ID de Azure y Supabase: los del pack (Builder → Ajustes → APIs y autenticación) y, en desarrollo,
// LP_MS_CLIENT_ID / LP_SUPABASE_URL / LP_SUPABASE_ANON_KEY. Sin Client ID no hay login premium.
export const launcherAuth = (pack: core.Pack | null) => core.authConfig(pack, process.env);
