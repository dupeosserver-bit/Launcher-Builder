import { it, expect, vi } from 'vitest';
import { pngSize, validateSkin, fetchSkin, uploadSkinUrl } from '../../src/auth/skin';

// Cabecera PNG mínima: firma + chunk IHDR con ancho/alto.
const png = (w: number, h: number) => {
  const b = Buffer.alloc(33); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b;
};
const session = { name: 'x', uuid: 'u', accessToken: 't', userType: 'msa' } as const;
const res = (body: Buffer | string, ok = true, status = 200, withLength = true) =>
  new Response(new Uint8Array(Buffer.from(body)), { status: ok ? status : (status === 200 ? 500 : status),
    headers: withLength ? { 'content-length': String(Buffer.from(body).length) } : {} });

it('pngSize lee el IHDR; basura → null', () => {
  expect(pngSize(png(64, 32))).toEqual({ width: 64, height: 32 });
  expect(pngSize(Buffer.from('hola'))).toBeNull();
});

it('validateSkin: solo PNG 64x64 o 64x32', () => {
  expect(() => validateSkin(png(64, 64))).not.toThrow();
  expect(() => validateSkin(png(64, 32))).not.toThrow();
  expect(() => validateSkin(png(128, 128))).toThrow('errors.skinInvalid');
  expect(() => validateSkin(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).toThrow('errors.skinInvalid');
});

it('fetchSkin: solo http(s), máx. 1 MB y PNG válido', async () => {
  await expect(fetchSkin('file:///C:/skin.png')).rejects.toThrow('errors.skinUrl');
  await expect(fetchSkin('nada')).rejects.toThrow('errors.skinUrl');
  await expect(fetchSkin('http://192.168.1.1/s.png', async () => res(png(64, 64)))).rejects.toThrow('errors.skinUrl');
  // Sin content-length (chunked) también se corta al pasar de 1 MB.
  await expect(fetchSkin('https://x/s.png', async () => res(Buffer.alloc(2_000_000), true, 200, false))).rejects.toThrow('errors.skinInvalid');
  await expect(fetchSkin('https://x/s.png', async () => res(Buffer.alloc(2_000_000)))).rejects.toThrow('errors.skinInvalid');
  await expect(fetchSkin('https://x/s.png', async () => res('', false, 404))).rejects.toThrow('errors.skinDownload');
  expect(pngSize(await fetchSkin('https://x/s.png', async () => res(png(64, 64))))).toEqual({ width: 64, height: 64 });
});

it('uploadSkinUrl: valida el PNG, prueba la API con url y si falla sube el archivo', async () => {
  const calls: { url: string; body: unknown }[] = [];
  const fetcher = vi.fn(async (url: any, init?: any) => {
    calls.push({ url: String(url), body: init?.body });
    if (!init) return res(png(64, 64));                       // descarga
    return typeof init.body === 'string' ? res('', false, 400) : res('');   // JSON falla, multipart ok
  });
  await uploadSkinUrl(session, 'https://x/s.png', 'slim', fetcher as any);
  const api = calls.filter(c => c.url.includes('minecraftservices'));
  expect(JSON.parse(api[0].body as string)).toEqual({ variant: 'slim', url: 'https://x/s.png' });
  expect(api[1].body).toBeInstanceOf(FormData);
});
