import { describe, it, expect } from 'vitest';
import { msAccessOk } from '../../src/auth/msAccess';
import { authConfig } from '../../src/auth/auth';

const fake = (status: number, body: unknown) => { const calls: any[] = [];
  return { calls, f: (async (url: string, init: any) => { calls.push({ url, init }); return { ok: status < 300, status, json: async () => body } as any; }) as any }; };
const SB = { url: 'https://ejemplo.supabase.co/', anonKey: 'llave-publica' };

describe('acceso limitado a Microsoft', () => {
  it('pregunta a ms_access_ok con la llave pública y devuelve sí/no', async () => {
    const yes = fake(200, true); expect(await msAccessOk(SB, 'c1', yes.f)).toBe(true);
    expect(yes.calls[0].url).toBe('https://ejemplo.supabase.co/rest/v1/rpc/ms_access_ok');
    expect(JSON.parse(yes.calls[0].init.body)).toEqual({ creator: 'c1' }); expect(yes.calls[0].init.headers.apikey).toBe('llave-publica');
    expect(await msAccessOk(SB, 'c1', fake(200, false).f)).toBe(false);
    expect(await msAccessOk(SB, 'c1', fake(200, 'true').f)).toBe(false);   // solo un sí exacto cuenta
  });
  it('sin respuesta del servidor lanza error (no se da por bueno)', async () => {
    await expect(msAccessOk(SB, 'c1', fake(500, null).f)).rejects.toThrow();
  });
  it('el launcher sabe qué creador lo exportó', () => {
    expect(authConfig({ auth: { creator: '11111111-1111-1111-1111-111111111111' } }, {}).creator).toBe('11111111-1111-1111-1111-111111111111');
    expect(authConfig({}, {}).creator).toBe('');
  });
});
