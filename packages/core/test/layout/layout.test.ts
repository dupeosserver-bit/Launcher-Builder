import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DEFAULT_LAYOUT, normalizeLayout, normalizeLoginLayout,newCustomItem, newElement, mediaRefs, isDeletable, hasText, hiddenBuiltins, LayoutSchema } from '../../src/layout/layout';
import { fileResponse, mediaType } from '../../src/fsutil/fileResponse';
import { parsePack } from '../../src/pack/schema';

describe('layout', () => {
  it('elementos estilo FancyMenu: imagen, título, personaje, panel y separador', () => {
    let items = [...DEFAULT_LAYOUT.items];
    const img = newElement(items, 'media', { src: 'pack:branding/layout/a.png' }); items.push(img);
    const img2 = newElement(items, 'media', { src: 'player:el-1.gif' }); items.push(img2);
    const title = newElement(items, 'title', { label: 'Temporada 2' }); const player = newElement(items, 'player', {});
    const panel = newElement(items, 'panel', {}); const sep = newElement(items, 'panel', { separator: true });
    expect([img.id, img2.id, title.id, player.id]).toEqual(['media-1', 'media-2', 'title-1', 'player-1']);
    expect(sep.h).toBeLessThan(panel.h!);
    for (const it of [img, title, player, panel]) expect(isDeletable(it)).toBe(true);
    expect(hasText(title)).toBe(true); expect(hasText(img)).toBe(false); expect(hasText(panel)).toBe(false);
    const l = normalizeLayout({ version: 1, items: [...items, title, player, panel, { ...title, id: 't2', rotate: 45, z: 9 }] });
    expect(l.items.find(i => i.id === 't2')).toMatchObject({ rotate: 45, z: 9 });
    expect(mediaRefs(l)).toEqual(['pack:branding/layout/a.png', 'player:el-1.gif']);
  });
  it('src de medios: solo pack:/player: y sin salir de la carpeta', () => {
    const base = { id: 'm', kind: 'media', x: 1, y: 1 };
    for (const src of ['pack:../x.png', 'file:c:/x.png', 'https://a/b.png', 'player:a/../../b', 'pack:/abs.png'])
      expect(LayoutSchema.safeParse({ version: 1, items: [{ ...base, src }] }).success).toBe(false);
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...base, src: 'pack:branding/layout/a-1.webm', rotate: -30, z: 3, color: '#ff00aa' }] }).success).toBe(true);
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...base, rotate: 400 }] }).success).toBe(false);
  });
  it('botones por defecto: se pueden quitar (menos JUGAR), volver a poner y llevar imagen o color', () => {
    const items = DEFAULT_LAYOUT.items.map(i => i.kind === 'skin' || i.kind === 'logout' ? { ...i, hidden: true } : i.kind === 'options' ? { ...i, src: 'pack:branding/layout/b.png', color: '#112233' } : i);
    const l = normalizeLayout({ version: 1, items });
    expect(hiddenBuiltins(l).map(i => i.kind)).toEqual(['skin', 'logout', 'volume']);   // siguen ahí (la bocina sola viene oculta), ocultos: se pueden restaurar
    expect(l.items.find(i => i.kind === 'options')).toMatchObject({ src: 'pack:branding/layout/b.png', color: '#112233' });
    expect(isDeletable(l.items.find(i => i.kind === 'logo')!)).toBe(true); expect(isDeletable(l.items.find(i => i.kind === 'play')!)).toBe(false);
    // JUGAR nunca queda oculto aunque el archivo lo diga.
    expect(normalizeLayout({ version: 1, items: DEFAULT_LAYOUT.items.map(i => i.kind === 'play' ? { ...i, hidden: true } : i) }).items.find(i => i.kind === 'play')!.hidden).toBeFalsy();
  });
  it('música y bocina son elementos del diseño; los proyectos viejos los reciben en su lugar de siempre', () => {
    const old = { version: 1, items: DEFAULT_LAYOUT.items.filter(i => i.kind !== 'music' && i.kind !== 'volume') };
    const l = normalizeLayout(old);
    expect(l.items.find(i => i.kind === 'music')).toMatchObject({ x: 9, y: 92 }); expect(l.items.find(i => i.kind === 'music')!.hidden).toBeFalsy();
    expect(l.items.find(i => i.kind === 'volume')!.hidden).toBe(true);   // la bocina sola solo si el creador la pone
    const login = normalizeLoginLayout({ version: 1, items: [{ id: 'loginOffline', kind: 'loginOffline', x: 50, y: 50 }] });
    expect(login.items.filter(i => i.kind === 'music')).toHaveLength(1);
    // Se pueden quitar (ocultar) y no llevan texto propio.
    const m = l.items.find(i => i.kind === 'music')!;
    expect(isDeletable(m)).toBe(true); expect(hasText(m)).toBe(false);
    expect(normalizeLayout({ version: 1, items: l.items.map(i => i.kind === 'music' ? { ...i, hidden: true, x: 70 } : i) }).items.find(i => i.kind === 'music'))
      .toMatchObject({ hidden: true, x: 70 });
  });
  it('un player.json antiguo (sin rotate/z) sigue cargando', () => {
    const old = { version: 1, items: [{ id: 'play', kind: 'play', x: 50, y: 50, scale: 1, opacity: 1 }, { id: 'custom-1', kind: 'custom', x: 5, y: 5, label: 'Hola' }] };
    const l = normalizeLayout(old); expect(l.items.find(i => i.id === 'custom-1')).toMatchObject({ label: 'Hola' });
    expect(l.items.find(i => i.id === 'play')!.rotate).toBeUndefined();
  });
  it('completa los integrados que falten y descarta duplicados o basura', () => {
    const l = normalizeLayout({ version: 1, items: [{ id: 'play', kind: 'play', x: 10, y: 90 }, { id: 'p2', kind: 'play', x: 1, y: 1 }] });
    expect(l.items.find(i => i.kind === 'play')).toMatchObject({ x: 10, y: 90, scale: 1, opacity: 1 });
    expect(l.items.filter(i => i.kind === 'play')).toHaveLength(1);
    expect(l.items).toHaveLength(DEFAULT_LAYOUT.items.length);
    expect(normalizeLayout('basura')).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ version: 1, items: [{ id: 'play', kind: 'play', x: 150, y: 0 }] })).toEqual(DEFAULT_LAYOUT);
  });

  it('botones personalizados: solo https y se pueden borrar; JUGAR no', () => {
    const c = newCustomItem(DEFAULT_LAYOUT.items, { label: 'Discord', icon: 'discord', action: { type: 'url', url: 'https://discord.gg/x' } });
    expect(c).toMatchObject({ id: 'custom-1', kind: 'custom' }); expect(isDeletable(c)).toBe(true);
    expect(isDeletable(DEFAULT_LAYOUT.items.find(i => i.kind === 'play')!)).toBe(false);
    expect(() => newCustomItem([], { label: 'x', icon: 'web', action: { type: 'url', url: 'javascript:alert(1)' } })).toThrow();
    expect(LayoutSchema.safeParse({ version: 1, items: [], background: { type: 'video', file: '../x.mp4' } }).success).toBe(false);
    const txt = newCustomItem([c], { label: 'IP: play.ejemplo.com' });
    expect(txt).toMatchObject({ id: 'custom-2', label: 'IP: play.ejemplo.com' }); expect(txt.action).toBeUndefined();
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...txt, w: 40 }] }).success).toBe(true);
    expect(LayoutSchema.safeParse({ version: 1, items: [{ ...txt, w: 400 }] }).success).toBe(false);
  });

  it('la plantilla del creador viaja en pack.json', () => {
    const p = parsePack({ schema: 1, id: 'abc', name: 'A', packVersion: '1.0.0', minecraft: '1.20.1', loader: { type: 'vanilla' },
      memory: { minMb: 1024, maxMb: 2048 }, launcherUi: { layout: DEFAULT_LAYOUT } });
    expect(p.launcherUi.layout?.items).toHaveLength(DEFAULT_LAYOUT.items.length);
  });
});

describe('fileResponse', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lp-fr-')), 'bg.mp4'); fs.writeFileSync(f, '0123456789');
  it('sirve el archivo completo o un rango', async () => {
    const all = fileResponse(f, null); expect(all.status).toBe(200); expect(await all.text()).toBe('0123456789');
    const part = fileResponse(f, 'bytes=2-5'); expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 2-5/10'); expect(await part.text()).toBe('2345');
    expect(await fileResponse(f, 'bytes=7-').text()).toBe('789');
    expect(await fileResponse(f, 'bytes=-3').text()).toBe('789');
    expect(fileResponse(f + 'x', null).status).toBe(404);
    expect(mediaType('a.MP4')).toBe('video'); expect(mediaType('a.png')).toBe('image'); expect(mediaType('a.exe')).toBeNull();
  });
});
