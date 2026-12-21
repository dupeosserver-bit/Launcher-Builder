// 0.2.17: alinear/centrar/distribuir, guías magnéticas, dirección del bloque «Servidor», servers.dat, enlaces de
// YouTube y que los proyectos viejos (sin los campos nuevos) se lean igual.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { alignBoxes, applyPositions, centerBoxes, distributeBoxes, snapBox, type Box } from '../../src/layout/align';
import { DEFAULT_LAYOUT, LayoutSchema, isAudio, newWidget, normalizeLayout, serverAddresses, serverOf } from '../../src/layout/layout';
import { hasQuickPlay, joinOptions, parseServerInput, splitAddress } from '../../src/server/address';
import { addServer, ensureServerListed, listServers, readNbt, writeNbt } from '../../src/launch/serversDat';
import { parseYoutubeUrl, youtubeEmbedUrl } from '../../src/pack/youtube';
import { parsePack } from '../../src/pack/schema';

const box = (id: string, x: number, y: number, w = 10, h = 6): Box => ({ id, x, y, w, h });

describe('alinear y centrar', () => {
  const a = box('a', 20, 30, 10), b = box('b', 60, 50, 20), c = box('c', 40, 70, 6);
  it('alinea varios por la izquierda, el centro y la derecha (bordes reales, no centros)', () => {
    expect(alignBoxes([a, b, c], 'left')).toEqual({ a: { x: 20, y: 30 }, b: { x: 25, y: 50 }, c: { x: 18, y: 70 } });
    // grupo de 15 a 70 → centro 42,5
    expect(alignBoxes([a, b, c], 'hcenter')).toEqual({ a: { x: 42.5, y: 30 }, b: { x: 42.5, y: 50 }, c: { x: 42.5, y: 70 } });
    expect(alignBoxes([a, b, c], 'right').b).toEqual({ x: 60, y: 50 });
    expect(alignBoxes([a, b, c], 'top')).toEqual({ a: { x: 20, y: 30 }, b: { x: 60, y: 30 }, c: { x: 40, y: 30 } });
    expect(alignBoxes([a, b, c], 'bottom').a).toEqual({ x: 20, y: 70 });
    expect(alignBoxes([a, b, c], 'vmiddle').c).toEqual({ x: 40, y: 50 });
  });
  it('con uno solo se alinea al área', () => {
    expect(alignBoxes([a], 'hcenter')).toEqual({ a: { x: 50, y: 30 } });
    expect(alignBoxes([a], 'left')).toEqual({ a: { x: 5, y: 30 } });
    expect(alignBoxes([a], 'bottom')).toEqual({ a: { x: 20, y: 97 } });
  });
  it('centrar horizontal, vertical o ambos mueve el grupo sin desarmarlo', () => {
    expect(centerBoxes([a], 'both')).toEqual({ a: { x: 50, y: 50 } });
    const g = centerBoxes([a, b], 'h');   // grupo de 15 a 70 → se corre 7,5
    expect(g).toEqual({ a: { x: 27.5, y: 30 }, b: { x: 67.5, y: 50 } });
    const v = centerBoxes([a, b], 'v');   // de 27 a 53 → centro 40 → +10
    expect(v).toEqual({ a: { x: 20, y: 40 }, b: { x: 60, y: 60 } });
  });
  it('«Centrar todo el menú» deja el diseño por defecto (ya centrado) donde está', () => {
    // La música y la bocina van en su esquina: «Centrar todo» no las cuenta (LayoutToolbar).
    const menu = DEFAULT_LAYOUT.items.filter(i => !isAudio(i.kind));
    const boxes = menu.map(i => box(i.id, i.x, i.y, 12, 6));
    const pos = centerBoxes(boxes, 'h');
    for (const i of menu) expect(pos[i.id].x).toBe(i.x);
    const moved = applyPositions(DEFAULT_LAYOUT, { play: { x: 10, y: 10 } });
    expect(moved.items.find(i => i.id === 'play')).toMatchObject({ x: 10, y: 10 });
    expect(moved.items.find(i => i.id === 'logo')).toMatchObject({ x: 50, y: 20 });
  });
  it('distribuir deja el mismo espacio entre bordes (3 o más; los extremos no se mueven)', () => {
    const r = distributeBoxes([box('a', 10, 50, 10), box('b', 22, 50, 10), box('c', 90, 50, 10)], 'h');
    // de 5 a 95, cajas suman 30 → 2 huecos de 30
    expect(r).toEqual({ a: { x: 10, y: 50 }, b: { x: 50, y: 50 }, c: { x: 90, y: 50 } });
    expect(distributeBoxes([a, b], 'v')).toEqual({});
  });
  it('nunca saca nada del área', () => {
    expect(alignBoxes([box('a', 5, 5, 4), box('b', 50, 50, 300)], 'left').b.x).toBeLessThanOrEqual(100);
  });
});

describe('guías magnéticas', () => {
  const others = [box('o', 30, 20, 10, 4)];
  it('se pega al centro del área y a bordes/centros de otros', () => {
    expect(snapBox(box('m', 50.6, 80), others, { x: 1, y: 1 })).toMatchObject({ x: 50, guides: { x: [50] } });
    const s = snapBox(box('m', 70, 20.7, 10, 20), others, { x: 1, y: 1 });
    expect(s).toMatchObject({ y: 20, guides: { y: [20] } });
    // borde izquierdo (35,5) cerca del derecho del otro (35)
    expect(snapBox(box('m', 40.5, 60), others, { x: 1, y: 1 }).x).toBe(40);
  });
  it('lejos de todo no se pega', () => {
    expect(snapBox(box('m', 70, 63), others, { x: 1, y: 1 })).toEqual({ x: 70, y: 63, guides: { x: [], y: [] } });
  });
});

describe('dirección del servidor', () => {
  it('acepta dominio, IP y puerto; separa «host:puerto»', () => {
    expect(parseServerInput('play.ejemplo.com')).toEqual({ ok: true, host: 'play.ejemplo.com', port: null, address: 'play.ejemplo.com' });
    expect(parseServerInput('1.2.3.4:25565')).toEqual({ ok: true, host: '1.2.3.4', port: 25565, address: '1.2.3.4:25565' });
    expect(parseServerInput(' Play.Ejemplo.COM ', '25570')).toMatchObject({ ok: true, address: 'play.ejemplo.com:25570' });
    expect(parseServerInput('mc.xn--espaa-rta.es')).toMatchObject({ ok: true });
    expect(parseServerInput('localhost:25565')).toMatchObject({ ok: true });
  });
  it('rechaza lo que no es una dirección', () => {
    expect(parseServerInput('')).toEqual({ ok: false, error: 'empty' });
    for (const h of ['300.1.1.1', '1.2.3', 'http://play.ejemplo.com', 'play ejemplo.com', 'ejemplo', '-mal.com', 'a..b.com', '01.2.3.4', 'play.ejemplo.c0m'])
      expect(parseServerInput(h)).toEqual({ ok: false, error: 'host' });
    for (const p of ['0', '65536', 'abc', '-1']) expect(parseServerInput('play.ejemplo.com', p)).toEqual({ ok: false, error: 'port' });
    expect(parseServerInput('1.2.3.4:99999')).toEqual({ ok: false, error: 'port' });
  });
  it('splitAddress vuelve a las casillas', () => {
    expect(splitAddress('1.2.3.4:25565')).toEqual({ host: '1.2.3.4', port: '25565' });
    expect(splitAddress('play.ejemplo.com')).toEqual({ host: 'play.ejemplo.com', port: '' });
    expect(splitAddress(undefined)).toEqual({ host: '', port: '' });
  });
  it('entrar directo: Quick Play en 1.20+, --server/--port en viejas, nada en muy viejas', () => {
    expect(hasQuickPlay('1.20')).toBe(true); expect(hasQuickPlay('1.21.4')).toBe(true); expect(hasQuickPlay('23w14a')).toBe(true);
    expect(hasQuickPlay('1.19.4')).toBe(false); expect(hasQuickPlay('23w13a')).toBe(false);
    expect(joinOptions('1.20.1', 'play.ejemplo.com')).toEqual({ quickPlayMultiplayer: 'play.ejemplo.com' });
    expect(joinOptions('1.21', '1.2.3.4:25570')).toEqual({ quickPlayMultiplayer: '1.2.3.4:25570' });
    expect(joinOptions('1.12.2', '1.2.3.4:25570')).toEqual({ server: { ip: '1.2.3.4', port: 25570 } });
    expect(joinOptions('1.8.9', 'play.ejemplo.com')).toEqual({ server: { ip: 'play.ejemplo.com' } });
    expect(joinOptions('1.2.5', 'play.ejemplo.com')).toEqual({});
    expect(joinOptions('1.20.1', 'no valido')).toEqual({});
  });
  it('el esquema guarda la dirección del bloque y el bloque nuevo la trae', () => {
    const it = newWidget([], 'server', { server: 'play.ejemplo.com:25565' });
    expect(it.server).toBe('play.ejemplo.com:25565');
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...it, server: 'http://x' }] }).success).toBe(false);
  });
});

describe('servers.dat', () => {
  it('crea el archivo y no repite el servidor', () => {
    const a = addServer(null, { name: 'Mi Serie', ip: 'play.ejemplo.com' });
    expect(a.added).toBe(true);
    expect(listServers(a.buf)).toEqual([{ name: 'Mi Serie', ip: 'play.ejemplo.com' }]);
    const b = addServer(a.buf, { name: 'Otra', ip: 'PLAY.ejemplo.com' });
    expect(b.added).toBe(false); expect(b.buf).toBe(a.buf);
  });
  it('conserva lo que ya tenía el jugador (íconos, otros datos) y pone el nuevo primero', () => {
    const root = new Map<string, any>([['servers', { type: 9, of: 10, value: [
      { type: 10, value: new Map<string, any>([['name', { type: 8, value: 'Viejo' }], ['ip', { type: 8, value: 'mc.viejo.net' }],
        ['icon', { type: 8, value: 'iVBORw0KGgo=' }], ['acceptTextures', { type: 1, value: 1 }], ['n', { type: 4, value: 5n }]]) }] }]]);
    const r = addServer(writeNbt('', root), { name: 'Mi Serie', ip: '1.2.3.4:25565' });
    expect(listServers(r.buf).map(s => s.ip)).toEqual(['1.2.3.4:25565', 'mc.viejo.net']);
    const old = (readNbt(r.buf).root.get('servers') as any).value[1].value;
    expect(old.get('icon').value).toBe('iVBORw0KGgo='); expect(old.get('acceptTextures').value).toBe(1); expect(old.get('n').value).toBe(5n);
  });
  it('ensureServerListed escribe en la carpeta del juego y no falla con un archivo roto', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-srv-'));
    expect(ensureServerListed(dir, { name: 'S', ip: 'play.ejemplo.com' })).toBe(true);
    expect(ensureServerListed(dir, { name: 'S', ip: 'play.ejemplo.com' })).toBe(false);
    fs.writeFileSync(path.join(dir, 'servers.dat'), Buffer.from([1, 2, 3]));
    expect(ensureServerListed(dir, { name: 'S', ip: 'x.com' })).toBe(false);
  });
});

describe('enlaces de YouTube', () => {
  it('reconoce watch, youtu.be, shorts, embed y live', () => {
    expect(parseYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s')).toEqual({ id: 'dQw4w9WgXcQ', vertical: false });
    expect(parseYoutubeUrl('youtube.com/watch?list=x&v=dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYoutubeUrl('https://youtu.be/dQw4w9WgXcQ?si=abc')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYoutubeUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYoutubeUrl('https://www.youtube.com/shorts/abcDEF12345')).toEqual({ id: 'abcDEF12345', vertical: true });
    expect(parseYoutubeUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
  });
  it('rechaza lo que no es de YouTube', () => {
    for (const u of ['', 'https://vimeo.com/123', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=corto',
      'javascript:alert(1)', 'ftp://youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/@canal', 'https://youtu.be/dQw4w9WgXcQ extra'])
      expect(parseYoutubeUrl(u)).toBeNull();
  });
  it('reproductor sin cookies, en silencio, sin controles y en bucle', () => {
    const u = new URL(youtubeEmbedUrl('dQw4w9WgXcQ', { loop: true }));
    expect(u.origin).toBe('https://www.youtube-nocookie.com');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ autoplay: '1', mute: '1', controls: '0', loop: '1', playlist: 'dQw4w9WgXcQ' });
    expect(new URL(youtubeEmbedUrl('dQw4w9WgXcQ')).searchParams.get('loop')).toBeNull();
    expect(() => youtubeEmbedUrl('../evil')).toThrow();
  });
});

describe('proyectos viejos', () => {
  const base = { schema: 1, id: 'mi-serie', name: 'Mi Serie', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' }, memory: { minMb: 2048, maxMb: 4096 } };
  it('sin los campos nuevos se leen igual (sin fondo de YouTube ni música de YouTube)', () => {
    const p = parsePack({ ...base, launcherUi: { server: 'play.viejo.net', music: { tracks: ['branding/music/a.mp3'] }, layout: DEFAULT_LAYOUT } });
    expect(p.launcherUi.bgYoutube).toBeUndefined();
    expect(p.launcherUi.music.youtube).toBeUndefined();
    expect(p.launcherUi.layout).toEqual(DEFAULT_LAYOUT);
  });
  it('el bloque «Servidor» viejo (sin dirección) usa el servidor general', () => {
    const l = normalizeLayout({ version: 1, items: [...DEFAULT_LAYOUT.items, { id: 'server-1', kind: 'server', x: 50, y: 90, scale: 1, opacity: 1 }] });
    const srv = l.items.find(i => i.kind === 'server')!;
    expect(srv.server).toBeUndefined();
    expect(serverOf(srv, 'play.viejo.net')).toBe('play.viejo.net');
    expect(serverOf({ ...srv, server: 'otro.net' }, 'play.viejo.net')).toBe('otro.net');
    expect(serverAddresses([l, { version: 1, items: [{ ...srv, server: 'otro.net' }] }], 'play.viejo.net')).toEqual(['play.viejo.net', 'otro.net']);
  });
  it('los campos nuevos se validan', () => {
    const ok = parsePack({ ...base, launcherUi: { bgYoutube: { id: 'dQw4w9WgXcQ', sound: true, volume: 30 }, music: { youtube: ['dQw4w9WgXcQ'] } } });
    expect(ok.launcherUi.bgYoutube).toEqual({ id: 'dQw4w9WgXcQ', sound: true, volume: 30 });
    expect(() => parsePack({ ...base, launcherUi: { bgYoutube: { id: 'https://evil' } } })).toThrow();
    expect(() => parsePack({ ...base, launcherUi: { music: { youtube: ['x'] } } })).toThrow();
  });
});

import { mediaRect } from '../../src/pack/bgFit';
describe('fondo de YouTube: Llenar / Completa con punto importante', () => {
  it('Llenar cubre la caja y respeta el punto importante; Completa lo muestra entero centrado', () => {
    expect(mediaRect({ w: 1000, h: 1000 }, { w: 16, h: 9 }, 'fill', { x: 0, y: 50 })).toMatchObject({ left: 0, top: 0, height: 1000 });
    const r = mediaRect({ w: 1000, h: 1000 }, { w: 16, h: 9 }, 'fill', { x: 100, y: 50 });
    expect(Math.round(r.left)).toBe(-778); expect(Math.round(r.width)).toBe(1778);
    expect(mediaRect({ w: 1600, h: 900 }, { w: 16, h: 9 }, 'fill')).toEqual({ left: 0, top: 0, width: 1600, height: 900 });
    const c = mediaRect({ w: 1000, h: 1000 }, { w: 16, h: 9 }, 'contain', { x: 0, y: 0 });
    expect(c).toMatchObject({ left: 0, width: 1000 }); expect(Math.round(c.top)).toBe(219);
  });
});
