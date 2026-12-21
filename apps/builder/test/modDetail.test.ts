// Detalle de mods de otros juegos: descripción limpia (HTML, BBCode de Nexus, Markdown de Thunderstore), datos de cada
// fuente, tipo y cargador de cada archivo.
import { describe, it, expect } from 'vitest';
import { cfFileKind, fileLoader, fromCurseforge, fromNexus, fromThunderstore, nexusFileKind, richText } from '../src/shared/modDetail';

const text = (r: ReturnType<typeof richText>) => r.blocks.map(b => `${b.t}:${b.parts.map(p => p.href ? `[${p.text}](${p.href})` : p.text).join('')}`);

describe('descripción limpia', () => {
  it('BBCode de Nexus: sin <br />, con títulos, listas, enlaces e imágenes aparte', () => {
    const r = richText('[size=5]Mega Mod[/size]<br />\nHace cosas &amp; más.<br /><br />[list][*]Uno[*]Dos[/list]' +
      '[url=https://ejemplo.com/a]Página[/url] y [b]negrita[/b][img]https://i.imgur.com/x.png[/img][url=javascript:alert(1)]malo[/url]', 'bbcode');
    expect(text(r)).toEqual(['h:Mega Mod', 'p:Hace cosas & más.', 'li:Uno', 'li:Dos', 'p:[Página](https://ejemplo.com/a) y negritamalo']);
    expect(r.images).toEqual(['https://i.imgur.com/x.png']);
    expect(JSON.stringify(r)).not.toMatch(/<br|\[\/?\w/);
  });
  it('HTML de CurseForge: párrafos, sin scripts ni etiquetas', () => {
    const r = richText('<h2>Título</h2><p>Hola <a href="https://x.com">enlace</a><br>línea</p><script>alert(1)</script><ul><li>A</li></ul><img src="https://media.forgecdn.net/a.png">', 'html');
    expect(text(r)).toEqual(['h:Título', 'p:Hola [enlace](https://x.com)', 'p:línea', 'li:A']);
    expect(r.images).toEqual(['https://media.forgecdn.net/a.png']);
  });
  it('Markdown de Thunderstore', () => {
    const r = richText('# Mi mod\n\nTexto con **negrita** y [doc](https://doc.io).\n\n- uno\n- dos\n\n![shot](https://cdn.x/y.png)\n\n> nota', 'markdown');
    expect(text(r)).toEqual(['h:Mi mod', 'p:Texto con negrita y [doc](https://doc.io).', 'li:uno', 'li:dos', 'quote:nota']);
    expect(r.images).toEqual(['https://cdn.x/y.png']);
  });
});

describe('archivos', () => {
  it('cargador por nombre o dependencias', () => {
    expect(fileLoader('MyMod-BepInEx-1.0.zip')).toBe('BepInEx');
    expect(fileLoader('mod.zip', ['BepInEx-BepInExPack-5.4.2100'])).toBe('BepInEx');
    expect(fileLoader('Cool (MelonLoader).zip')).toBe('MelonLoader');
    expect(fileLoader('plain.zip')).toBeNull();
  });
  it('tipo de archivo', () => {
    expect(nexusFileKind('MAIN')).toBe('main'); expect(nexusFileKind('OPTIONAL')).toBe('optional'); expect(nexusFileKind('OLD_VERSION')).toBe('old');
    expect(nexusFileKind('raro')).toBeNull(); expect(cfFileKind(0)).toBe('main'); expect(cfFileKind(3)).toBe('old');
  });
});

describe('datos de cada fuente', () => {
  it('Nexus v1', () => {
    const d = fromNexus({ mod_id: 12, description: 'Hola<br />mundo', author: 'Ana', uploaded_users_profile_url: 'https://www.nexusmods.com/users/1',
      mod_downloads: 5000, endorsement_count: 321, version: '1.2', created_timestamp: 1700000000, updated_timestamp: 1710000000,
      picture_url: 'https://staticdelivery.nexusmods.com/p.jpg', category_name: 'Gameplay' },
      [{ sizeKb: 10, category: 'OPTIONAL' }, { sizeKb: 2048, primary: true, category: 'MAIN' }], 'megabonk', { name: 'BepInEx', url: 'https://x' });
    expect(d).toMatchObject({ author: { name: 'Ana', url: 'https://www.nexusmods.com/users/1' }, downloads: 5000, likes: 321, likeKind: 'endorsements',
      version: '1.2', sizeKb: 2048, categories: ['Gameplay'], requires: [{ name: 'BepInEx' }], gallery: ['https://staticdelivery.nexusmods.com/p.jpg'],
      pageUrl: 'https://www.nexusmods.com/megabonk/mods/12', created: new Date(1700000000000).toISOString() });
    expect(d.blocks.map(b => b.parts[0].text)).toEqual(['Hola', 'mundo']);
  });
  it('CurseForge con requisitos y capturas', () => {
    const d = fromCurseforge({ id: 9, summary: 's', authors: [{ name: 'Bo', url: 'https://www.curseforge.com/members/bo' }], downloadCount: 7, thumbsUpCount: 2,
      categories: [{ name: 'Mapas' }], screenshots: [{ url: 'https://media.forgecdn.net/s.png' }], dateCreated: '2024-01-01T00:00:00Z', dateReleased: '2024-05-01T00:00:00Z',
      links: { websiteUrl: 'https://www.curseforge.com/x/mods/y' },
      latestFiles: [{ displayName: 'v2', fileDate: '2024-05-01', fileLength: 4096, dependencies: [{ modId: 5, relationType: 3 }, { modId: 6, relationType: 2 }] }] },
      '<p>Desc</p>', [{ id: 5, name: 'Lib', url: 'https://www.curseforge.com/x/mods/lib' }]);
    expect(d).toMatchObject({ downloads: 7, likes: 2, version: 'v2', sizeKb: 4, categories: ['Mapas'], requires: [{ name: 'Lib' }],
      gallery: ['https://media.forgecdn.net/s.png'], pageUrl: 'https://www.curseforge.com/x/mods/y', updated: '2024-05-01T00:00:00.000Z' });
  });
  it('Thunderstore con dependencias', () => {
    const d = fromThunderstore({ owner: 'Dev', name: 'Cool', package_url: 'https://thunderstore.io/c/megabonk/p/Dev/Cool/', rating_score: 40, categories: ['Mods'],
      date_created: '2025-01-01T00:00:00Z', date_updated: '2025-02-01T00:00:00Z',
      versions: [{ version_number: '1.0.1', downloads: 10, file_size: 2048, description: 'corto', dependencies: ['BepInEx-BepInExPack-5.4.2100'] }, { downloads: 5 }] },
      '# Cool\nLargo', 'megabonk');
    expect(d).toMatchObject({ downloads: 15, likes: 40, version: '1.0.1', sizeKb: 2, categories: ['Mods'],
      requires: [{ name: 'BepInExPack', url: 'https://thunderstore.io/c/megabonk/p/BepInEx/BepInExPack/' }], author: { name: 'Dev' } });
    expect(d.blocks[0]).toEqual({ t: 'h', parts: [{ text: 'Cool' }] });
  });
});
