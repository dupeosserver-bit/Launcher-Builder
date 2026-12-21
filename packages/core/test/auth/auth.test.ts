import { describe, it, expect } from 'vitest';
import { offlineSession, friendlyAuthError, authConfig } from '../../src/auth/auth';

describe('auth', () => {
  it('offline uuid determinista con formato uuid v3', () => {
    const a = offlineSession('Steve'), b = offlineSession('Steve');
    expect(a.uuid).toBe(b.uuid);
    expect(a.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a.userType).toBe('offline');
  });
  it('mensajes legibles', () => {
    expect(friendlyAuthError({ name: 'error.gui.closed' })).toMatch(/cerraste/i);
    expect(friendlyAuthError({ name: 'error.auth.minecraft.entitlements' })).toMatch(/no tiene Minecraft/i);
    expect(friendlyAuthError(new Error('x'))).toMatch(/no se pudo iniciar sesión/i);
  });
  it('mensajes de configuración de la app de Azure/Mojang', () => {
    // msmc lanza { response, ts } con el código en ts.
    expect(friendlyAuthError({ ts: 'error.auth.minecraft.login', response: { status: 403 } })).toMatch(/Mojang.*aprob/i);
    expect(friendlyAuthError({ message: 'Invalid app registration, see https://aka.ms/AppRegInfo' })).toMatch(/Mojang.*aprob/i);
    expect(friendlyAuthError({ ts: 'error.auth.microsoft', response: { status: 400 } })).toMatch(/Client ID.*redirect/i);
    expect(friendlyAuthError({ name: 'error.auth.minecraft.profile' })).toMatch(/no tiene Minecraft/i);
    expect(friendlyAuthError({ ts: 'error.auth.xsts.userNotFound' })).toMatch(/Xbox/i);
  });
  it('authConfig: pack → variables de entorno → vacío', () => {
    expect(authConfig({ auth: { msClientId: 'p', supabaseUrl: 'https://a.supabase.co', supabaseAnonKey: 'k' } }, {}))
      .toEqual({ msClientId: 'p', supabase: { url: 'https://a.supabase.co', anonKey: 'k' }, creator: '' });
    expect(authConfig({ auth: {} }, { LP_MS_CLIENT_ID: 'e', LP_SUPABASE_URL: 'https://b.supabase.co', LP_SUPABASE_ANON_KEY: 'x' }))
      .toEqual({ msClientId: 'e', supabase: { url: 'https://b.supabase.co', anonKey: 'x' }, creator: '' });
    expect(authConfig(null, {})).toEqual({ msClientId: '', supabase: null, creator: '' });
    expect(authConfig({ auth: { supabaseUrl: 'https://a.supabase.co' } }, {}).supabase).toBeNull();   // falta la anon key
  });
});
