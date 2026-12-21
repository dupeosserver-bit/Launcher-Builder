// Pruebas de la app del celular en Chromium (390×844 y 360×740 con letra al 130 %), sin cuenta real:
// Supabase, Modrinth, CurseForge (función del servidor), Nexus y Mojang se responden aquí con datos de prueba.
// Uso: con el servidor de desarrollo corriendo con una nube falsa
//   VITE_SUPABASE_URL=https://demo.supabase.co VITE_SUPABASE_ANON_KEY=demo npx vite --port 5181   (en apps/mobile)
//   node apps/mobile/scripts/e2e-movil.mjs [carpeta-de-capturas]
// Playwright: el del proyecto o el global (@playwright/cli); se puede indicar con PLAYWRIGHT=<ruta>.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const p of [process.env.PLAYWRIGHT, 'playwright', path.join(execSync('npm root -g').toString().trim(), '@playwright/cli/node_modules/playwright')].filter(Boolean)) {
    try { return require(p); } catch { /* siguiente */ }
  }
  throw new Error('No encuentro Playwright (pon PLAYWRIGHT=<ruta a playwright>).');
}
const { chromium } = loadPlaywright();
const BASE = process.env.APP_URL ?? 'http://localhost:5181/';
const SHOTS = process.argv[2] ?? null; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SB = 'https://demo.supabase.co';

// ───────── Datos de prueba ─────────
const SHA_MODMENU = 'b'.repeat(40);
const now = new Date().toISOString();
const ui = { enabled: true, accentColor: '#e11d48', afterLaunch: 'minimize', login: { style: 'cards', languages: true }, style: {}, requirements: {}, socials: [],
  music: { tracks: [], volume: 40, shuffle: false, autoplay: true, login: true, main: true }, bgSound: false,
  features: { keybinds: true, skin: true, ram: false, options: true, variables: true }, background: 'branding/fondo.svg', bgSize: { w: 1080, h: 1920 } };
const mcDraft = { name: 'Serie de Prueba', packVersion: '1.3.0', minecraft: '1.21.1', loader: { type: 'fabric', version: '0.16.5' }, memory: { minMb: 2048, maxMb: 4096 },
  performance: { defaultTier: null, playerCanChoose: false }, launcherUi: ui, news: [], game: 'minecraft', id: 'serie-de-prueba',
  mods: [{ source: 'curseforge', projectId: 248787, fileId: 1, file: 'mods/appleskin-fabric-mc1.21-3.0.5.jar', url: null, sha1: 'a'.repeat(40), links: { modrinth: 'EsAfCjCV', curseforge: 248787 } },
    { source: 'curseforge', projectId: 308702, fileId: 2, file: 'mods/modmenu-11.0.1.jar', url: null, sha1: SHA_MODMENU }], resourcePacks: [], shaderPacks: [] };
const projects = [
  { id: 'p1', name: 'Serie de Prueba', game: 'minecraft', pack_version: '1.3.0', device: 'pc', updated_at: now,
    data: { v: 2, name: 'Serie de Prueba', minecraft: '1.21.1', mods: 2, launcherUi: { accentColor: '#e11d48' }, draft: mcDraft, files: { 'branding/fondo.svg': { sha1: 'f'.repeat(40), size: 100 } } } },
  { id: 'p2', name: 'Zombis 7D', game: '7dtd', pack_version: '1.0.0', device: 'celular', updated_at: now,
    data: { v: 2, name: 'Zombis 7D', mods: 0, launcherUi: {}, draft: { ...mcDraft, name: 'Zombis 7D', game: '7dtd', minecraft: '', loader: { type: 'vanilla' }, mods: [] }, files: {} } },
];
const community = [{ id: 'c1', status: 'aprobado', created_at: now, owner: 'otro', project: null,
  card: { name: 'Isla Bedrock', game: 'minecraft-bedrock', mods: 0, packVersion: '1.0.0', description: 'Una serie en Bedrock.', tags: ['survival'], icon: 'c1/icono.svg', cover: 'c1/portada.svg', photos: ['c1/foto-1.svg'], accent: '#7c3aed' } }];
const svg = (w, h, c) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#111"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * .7}" cy="${h * .3}" r="${w / 8}" fill="#fff"/></svg>`;
const mrHit = (id, slug, title, i = 0) => ({ project_id: id, slug, title, description: `Descripción de ${title}`, icon_url: '', downloads: 1_000_000 - i * 1000, author: 'autor', display_categories: ['utility'] });

const calls = { patch: [], post: [] };
async function mock(ctx, { slowQuery = 'appleskin' } = {}) {
  await ctx.route(`${SB}/**`, async route => {
    const r = route.request(); const u = new URL(r.url()); const m = r.method(); const one = (r.headers().accept ?? '').includes('vnd.pgrst.object');
    const json = (v, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    if (u.pathname.startsWith('/auth/v1/user')) return json({ id: 'u1', email: 'persona@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: { username: 'Persona' }, app_metadata: {}, email_confirmed_at: now });
    if (u.pathname.startsWith('/storage/v1/object/sign/') && m === 'POST') return json({ signedURL: `${u.pathname.replace('/storage/v1', '')}?token=t` });
    if (u.pathname.startsWith('/storage/v1/object/sign/')) {
      const big = u.pathname.includes('portada') || u.pathname.includes('fondo'); return route.fulfill({ contentType: 'image/svg+xml', body: big ? svg(600, 900, '#0ea5e9') : svg(200, 100, '#f59e0b') });
    }
    if (u.pathname === '/functions/v1/curseforge-search') {
      const p = JSON.parse(r.postData() ?? '{}').path ?? '';
      if (p.startsWith('/mods/search')) { const q = new URLSearchParams(p.split('?')[1]); const idx = Number(q.get('index') ?? 0);
        return json({ data: Array.from({ length: 20 }, (_, i) => ({ id: 9000 + idx + i, slug: `addon-${idx + i}`, name: `Add-on ${idx + i}`, summary: 'Un add-on', downloadCount: 5000, authors: [{ name: 'cf' }], categories: [], links: { websiteUrl: `https://www.curseforge.com/x/${idx + i}` } })), pagination: { totalCount: 60 } }); }
      return json({ data: [] });
    }
    if (u.pathname === '/rest/v1/projects') {
      if (m === 'GET') return json(projects);
      const body = JSON.parse(r.postData() ?? '{}');
      if (m === 'PATCH') { calls.patch.push(body); const id = u.searchParams.get('id')?.replace('eq.', ''); const p = projects.find(x => x.id === id); Object.assign(p, body); return json(one ? p : [p]); }
      if (m === 'POST') { calls.post.push(body); const row = { id: `n${calls.post.length}`, pack_version: '1.0.0', updated_at: now, ...body }; projects.push(row); return json(one ? row : [row], 201); }
    }
    if (u.pathname === '/rest/v1/profiles') return json(one ? { name: 'Persona', role: 'creator', avatar_url: null } : [{ name: 'Persona', role: 'creator', avatar_url: null }]);
    if (u.pathname === '/rest/v1/devices') return json([], m === 'POST' ? 201 : 200);
    if (u.pathname === '/rest/v1/community') return json(community);
    if (u.pathname === '/rest/v1/community_reviews') return json([]);
    return json([]);
  });
  await ctx.route('https://api.modrinth.com/**', async route => {
    const r = route.request(); const u = new URL(r.url());
    const json = v => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
    if (u.pathname === '/v2/version_files') return json({ [SHA_MODMENU]: { project_id: 'mOgUt4GM' } });
    if (u.pathname === '/v2/search') {
      const off = Number(u.searchParams.get('offset') ?? 0); const q = u.searchParams.get('query') ?? ''; const pack = (u.searchParams.get('facets') ?? '').includes('modpack');
      if (q === slowQuery) { await new Promise(res => setTimeout(res, 2500)); return json({ total_hits: 1, hits: [mrHit('EsAfCjCV', 'appleskin', 'AppleSkin')] }); }
      const all = pack ? Array.from({ length: 50 }, (_, i) => mrHit(`pack${i}`, `pack-${i}`, `Modpack ${i}`, i))
        : [mrHit('EsAfCjCV', 'appleskin', 'AppleSkin'), mrHit('mOgUt4GM', 'modmenu', 'Mod Menu', 1), mrHit('AANobbMI', 'sodium', 'Sodium', 2),
          ...Array.from({ length: 97 }, (_, i) => mrHit(`m${i}`, `mod-${i}`, `Mod ${i}`, i + 3))];
      return json({ total_hits: all.length, hits: all.slice(off, off + 20) });
    }
    if (/\/v2\/project\/[^/]+\/version/.test(u.pathname)) return json([{ id: 'v1', files: [{ primary: true, filename: `${u.pathname.split('/')[3]}.jar`, url: 'https://cdn.modrinth.com/x.jar', hashes: { sha1: 'c'.repeat(40) } }] }]);
    return json({});
  });
  await ctx.route('https://api.nexusmods.com/**', route => {
    const v = JSON.parse(route.request().postData() ?? '{}').variables ?? {}; const o = v.o ?? 0;
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { mods: { totalCount: 45, nodes: Array.from({ length: Math.min(20, 45 - o) }, (_, i) => ({ modId: 100 + o + i, name: `Mod 7D ${o + i}`, summary: 'Zombis', author: 'nx', downloads: 900 - i, thumbnailUrl: null })) } } }) });
  });
  await ctx.route('https://piston-meta.mojang.com/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ versions: [{ id: '1.21.1', type: 'release' }, { id: '1.20.1', type: 'release' }] }) }));
  await ctx.route('https://meta.fabricmc.net/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ loader: { version: '0.16.5', stable: true } }]) }));
}
const session = { access_token: 'x', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r',
  user: { id: 'u1', email: 'persona@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: { username: 'Persona' }, app_metadata: {}, email_confirmed_at: now, created_at: now } };

// Letra al 130 % (como Android con «Tamaño de fuente» grande): se multiplican los font-size de las hojas de estilo.
const BIG_TEXT = `(() => { const done = new WeakSet(); const scale = () => { for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; }
  const walk = list => { for (const r of list) { if (r.cssRules) walk(r.cssRules); if (!r.style || done.has(r)) continue; done.add(r);
    const fs = r.style.fontSize; if (fs && fs.endsWith('px')) r.style.fontSize = (parseFloat(fs) * 1.3) + 'px'; } }; walk(rules); } };
  addEventListener('DOMContentLoaded', () => new MutationObserver(scale).observe(document.documentElement, { childList: true, subtree: true })); addEventListener('load', scale); setInterval(scale, 300); })();`;

let failed = 0; const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failed++; };
async function newPage(browser, { w = 390, h = 844, locale = 'es-MX', signed = true, big = false, lang } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale });
  await mock(ctx);
  await ctx.addInitScript(([s, l]) => { if (s) localStorage.setItem('sb-demo-auth-token', JSON.stringify(s)); if (l) localStorage.setItem('lb-idioma', l); }, [signed ? session : null, lang ?? null]);
  if (big) await ctx.addInitScript(BIG_TEXT);
  const page = await ctx.newPage(); page.on('pageerror', e => { console.log('  error de página:', e.message); failed++; });
  await page.goto(BASE); return page;
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const tab = (page, name) => page.locator('.tabbar button', { hasText: name }).click();

/** Botones visibles de menos de 44 px (alto o ancho). */
const smallTargets = page => page.evaluate(() => [...document.querySelectorAll('button, a.btn, select, input:not([type=range]):not([type=checkbox]):not([type=file])')]
  .filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest('.m-stage, .lp-toolbar'); })
  .filter(e => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(e => `${e.tagName.toLowerCase()} «${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}» ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
/** Pestañas de la barra de abajo cortadas («…» o texto escondido). */
const cutTabs = page => page.evaluate(() => [...document.querySelectorAll('.tabbar button span')].filter(s => {
  const r = s.getBoundingClientRect(); const b = s.parentElement.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(s).lineHeight);
  return s.scrollWidth > s.clientWidth + 1 || r.left < b.left - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1 || r.height > lh * 2.5;
}).map(s => s.textContent));

const browser = await chromium.launch();
try {
  // 1) Idioma: el del teléfono y el selector de Cuenta.
  { const page = await newPage(browser, { locale: 'en-US' });
    await page.waitForSelector('.tabbar');
    ok(await page.locator('.tabbar').innerText().then(t => /Home/.test(t) && /Explore/.test(t) && /Community/.test(t)), 'Teléfono en inglés → la app sale en inglés');
    ok(await page.locator('h1', { hasText: 'My launchers' }).count() === 1, 'Inicio en inglés: «My launchers»');
    await tab(page, 'Account'); await page.locator('select').first().selectOption('es');
    ok(await page.locator('h1', { hasText: 'Cuenta' }).count() === 1, 'Cambiar a Español en Cuenta cambia la app al momento');
    await page.reload(); await page.waitForSelector('.tabbar');
    ok(await page.locator('.tabbar').innerText().then(t => /Inicio/.test(t)), 'El idioma elegido se guarda al volver a abrir');
    await shot(page, '01-cuenta-idioma'); await page.context().close(); }
  { const page = await newPage(browser, { locale: 'pt-BR', signed: false });
    await page.waitForSelector('.tabbar');
    ok(await page.locator('.tabbar').innerText().then(t => /Início/.test(t) && /Conta/.test(t)), 'Teléfono en portugués → la app sale en portugués');
    ok(await page.locator('h1').first().innerText().then(t => t === 'Entrar'), 'Pantalla de entrada en portugués');
    ok(await page.locator('.tabbar button.on').innerText().then(t => !/Home|Início|Inicio/.test(t)), 'Sin cuenta, la barra no marca Inicio mientras se ve «Entrar»');
    await page.context().close(); }

  // 2) Explorar: scroll infinito, modpacks, «Buscando…», «Ya instalado» y sin duplicar.
  { const page = await newPage(browser);
    await tab(page, 'Explorar'); await page.waitForSelector('.hit-list .row-card');
    ok(await page.getByText(/Siguiente|Anterior/).count() === 0, 'Explorar sin «‹ Anterior · Siguiente ›»');
    const before = await page.locator('.hit-list .row-card').count();
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 3000); await page.waitForTimeout(400); }
    const after = await page.locator('.hit-list .row-card').count();
    ok(before === 20 && after >= 40, `Scroll infinito: ${before} → ${after} resultados sin botón`);
    await page.evaluate(() => scrollTo(0, 0));
    const apple = page.locator('.hit-list .row-card', { hasText: 'AppleSkin' }); const modmenu = page.locator('.hit-list .row-card', { hasText: 'Mod Menu' });
    ok(await apple.innerText().then(t => /Ya en «Serie de Prueba»/.test(t)), 'AppleSkin (de CurseForge, enlazado) sale «Ya en «Serie de Prueba»»');
    await page.waitForTimeout(500);
    ok(await modmenu.innerText().then(t => /Ya en «Serie de Prueba»/.test(t)), 'Mod Menu (de CurseForge SIN enlace) también sale «Ya en…» (sha1 en Modrinth)');
    await shot(page, '02-explorar-ya-instalado');
    await modmenu.click(); await page.waitForSelector('.detail-head');
    const btn = page.locator('.row-card.static', { hasText: 'Serie de Prueba' }).locator('button');
    ok(await btn.isDisabled() && /Ya está/.test(await btn.innerText()), 'Ficha de Mod Menu: botón «Ya está» desactivado (no deja meterlo otra vez)');
    ok(await page.getByText(/Ya está \(desde CurseForge\)/).count() === 1, 'Ficha dice «Ya está (desde CurseForge)»');
    await shot(page, '03-explorar-ficha-ya-esta');
    await page.locator('button.back').click();
    // Añadir uno nuevo: se guarda una vez y luego sale «Ya está».
    await page.locator('.hit-list .row-card', { hasText: 'Sodium' }).click();
    const sbtn = page.locator('.row-card.static', { hasText: 'Serie de Prueba' }).locator('button');
    await sbtn.click(); await page.waitForTimeout(400);
    ok(calls.patch.length === 1 && calls.patch[0].data.draft.mods.length === 3, 'Añadir Sodium guarda el proyecto con 3 mods');
    ok(await sbtn.isDisabled(), 'Después de añadir, el botón queda «Ya está»');
    await page.locator('button.back').click();
    // Modpacks
    // Esperar el resultado de modpacks (la lista de mods de antes puede seguir un momento en pantalla).
    await page.locator('.seg button', { hasText: 'Modpacks' }).click();
    await page.locator('.hit-list .row-card', { hasText: 'Modpack 0' }).first().waitFor({ timeout: 5000 }).catch(() => {});
    ok(await page.locator('.hit-list .row-card').first().innerText().then(t => /Modpack 0/.test(t)), 'Hay modpacks en Explorar');
    await page.locator('.hit-list .row-card').first().click();
    ok(await page.getByText(/se importan en la PC/).count() === 1, 'Modpack: dice que se importa en la PC (sin «Añadir»)');
    await page.locator('button.back').click();
    await page.locator('.seg button', { hasText: 'Mods' }).first().click(); await page.waitForSelector('.hit-list .row-card');
    // «Buscando…» con red lenta: los resultados viejos se van al momento.
    await page.locator('input.search').fill('appleskin'); await page.waitForTimeout(600);
    const during = await page.locator('.hit-list .row-card').count();
    ok(during === 0 && await page.getByText('Buscando…').count() === 1, `Mientras busca: «Buscando…» y sin resultados viejos (${during} en pantalla)`);
    await shot(page, '04-explorar-buscando');
    await page.waitForSelector('.hit-list .row-card', { timeout: 6000 });
    ok(await page.locator('.hit-list .row-card').count() === 1, 'Llega el resultado nuevo (AppleSkin)');
    await page.context().close(); }

  // 3) Juegos: Explorar con otros juegos sin cuenta, guardar un mod de 7 Days y crear un proyecto de Bedrock.
  { const page = await newPage(browser, { signed: false });
    await tab(page, 'Explorar');
    const chips = await page.locator('.game-chips').innerText();
    ok(['Minecraft Java', 'Minecraft Bedrock', 'ARK', '7 Days to Die', 'Rust', 'Terraria', 'TCG Card Shop Simulator', 'Hogwarts Legacy'].every(n => chips.includes(n)), 'Explorar muestra Bedrock, ARK, 7 Days, Rust, Terraria, TCG y Hogwarts');
    const opts = await page.locator('select[aria-label="Más juegos…"] option').count();
    ok(opts > 5, `«Más juegos…» tiene ${opts - 1} juegos sin cuenta (no vacío)`);
    await page.locator('.game-chips button', { hasText: '7 Days to Die' }).click(); await page.waitForSelector('.hit-list .row-card');
    ok(await page.locator('.hit-list .row-card').first().innerText().then(t => /Mod 7D 0/.test(t)), '7 Days sin cuenta: busca en Nexus Mods');
    ok(await page.getByText('Solo en PC').count() >= 1, '7 Days: avisa que instalar en el juego es solo en PC');
    await page.locator('.game-chips button', { hasText: 'Rust' }).click();
    ok(await page.getByText(/anticheat/).count() >= 1, 'Rust: avisa del anticheat');
    await page.locator('.game-chips button', { hasText: 'Minecraft Bedrock' }).click(); await page.waitForTimeout(500);
    ok(await page.getByText(/Inicia sesión para buscar en CurseForge/).count() + await page.locator('.hit-list .row-card').count() > 0, 'Bedrock: busca add-ons (o pide entrar para CurseForge)');
    ok(!/minecraft-bedrock|\b7dtd\b/.test(await page.locator('main').innerText()), 'Sin textos crudos («minecraft-bedrock», «7dtd»)');
    await shot(page, '05-explorar-juegos-sin-cuenta');
    await page.context().close(); }
  { const page = await newPage(browser);
    await tab(page, 'Explorar'); await page.locator('.game-chips button', { hasText: '7 Days to Die' }).click(); await page.waitForSelector('.hit-list .row-card');
    await page.locator('.hit-list .row-card').first().click();
    const b = page.locator('.row-card.static', { hasText: 'Zombis 7D' }).locator('button');
    await b.click(); await page.waitForTimeout(300);
    const last = calls.patch.at(-1);
    ok(last?.data?.gameMods?.length === 1 && last.data.gameMods[0].source === 'nexus', 'Guardar un mod de 7 Days lo pone en data.gameMods del proyecto');
    ok(await b.isDisabled(), 'Después de guardarlo, no deja repetirlo');
    await page.locator('button.back').click();
    ok(await page.locator('.hit-list .row-card').first().innerText().then(t => /Ya en «Zombis 7D»/.test(t)), 'La lista marca el mod guardado «Ya en «Zombis 7D»»');
    await shot(page, '06-explorar-7days-guardado');
    await page.locator('.tabbar button.plus').click();
    await page.locator('input').first().fill('Mi Bedrock');
    await page.locator('.game-chips button', { hasText: 'Minecraft Bedrock' }).click();
    await shot(page, '07-nuevo-bedrock');
    await page.locator('button.primary', { hasText: 'Crear' }).click(); await page.waitForTimeout(400);
    const ins = calls.post.at(-1);
    ok(ins?.game === 'bedrock' && ins.data.draft.game === 'bedrock', '«+ Nuevo launcher» con Bedrock crea game: bedrock');
    ok(await page.locator('main').innerText().then(t => /Minecraft Bedrock/.test(t) && !/Versión\b.*Minecraft y loader/.test(t)), 'El editor del proyecto Bedrock no muestra versión/loader de Java');
    await page.context().close(); }

  // 4) Editor del menú: barra que no tapa el lienzo, modo del fondo y punto importante con el dedo.
  for (const [w, h, big] of [[390, 844, false], [360, 740, true]]) {
    const page = await newPage(browser, { w, h, big });
    await page.locator('.row-card', { hasText: 'Serie de Prueba' }).click();
    await page.locator('.sec-head', { hasText: 'Diseño del menú' }).click(); await page.waitForSelector('.m-stage');
    await page.locator('.m-stage').scrollIntoViewIfNeeded();
    const stage = await page.locator('.m-stage').boundingBox(); const tabs = await page.locator('.tabbar').boundingBox(); const bar = await page.locator('.ed-bar').boundingBox();
    const overlap = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height;
    ok(!overlap(stage, bar) && !overlap(stage, tabs), `${w}px: la barra «Guardar» y la de abajo no tapan el lienzo (lienzo ${Math.round(stage.y)}–${Math.round(stage.y + stage.height)}, arriba hasta ${Math.round(bar.y + bar.height)}, abajo desde ${Math.round(tabs.y)})`);
    ok(!/flechas del teclado|arrow keys/i.test(await page.locator('main').innerText()), `${w}px: sin «usa las flechas del teclado»`);
    await page.locator('button', { hasText: /^Fondo:/ }).click();
    await page.locator('.bgf .seg button', { hasText: 'Llenar' }).click();
    const pick = page.locator('.bgf-pick'); await pick.scrollIntoViewIfNeeded(); const pb = await pick.boundingBox();
    await page.touchscreen.tap(pb.x + pb.width * 0.8, pb.y + pb.height * 0.2);
    const val = await pick.getAttribute('aria-valuetext');
    ok(/^(7\d|8\d)% · (1\d|2\d)%$/.test(val ?? ''), `${w}px: punto importante con el dedo → ${val}`);
    await page.locator('.bgf .seg button', { hasText: 'Completa' }).click();
    ok(await page.locator('.bgf-pick').count() === 0 && await page.locator('.ed-bar button.primary', { hasText: 'Guardar' }).count() === 1, `${w}px: «Completa» y aparece «Guardar» arriba`);
    await shot(page, `08-menu-fondo-${w}`);
    const small = await smallTargets(page); ok(!small.length, `${w}px editor: botones ≥ 44 px ${small.length ? small.join(' | ') : ''}`);
    await page.context().close();
  }

  // 5) Comunidad: la ficha abierta tiene portada e icono; nada de «minecraft-bedrock».
  { const page = await newPage(browser);
    await tab(page, 'Comunidad'); await page.waitForSelector('.cm-card');
    ok(await page.locator('.cm-card').innerText().then(t => /Minecraft Bedrock/.test(t) && !/minecraft-bedrock/.test(t)), 'Tarjeta: «Minecraft Bedrock», no el id crudo');
    await page.locator('.cm-card').first().click(); await page.waitForSelector('.cm-head.big');
    ok(await page.locator('.cm-head.big img:not(.cm-icon)').count() === 1 && await page.locator('.cm-head.big img.cm-icon').count() === 1, 'Ficha abierta: portada e icono');
    await shot(page, '09-comunidad-ficha');
    await page.context().close(); }

  // 6) Accesibilidad: barra de abajo sin cortar y botones ≥ 44 px (360×740 con letra al 130 % y 390×844).
  const TABS = { 'es-MX': ['Inicio', 'Explorar', 'Comunidad', 'Novedades', 'Cuenta'], 'en-US': ['Home', 'Explore', 'Community', 'News', 'Account'],
    'de-DE': ['Start', 'Entdecken', 'Community', 'News', 'Konto'], 'ru-RU': ['Главная', 'Обзор', 'Сообщество', 'Новости', 'Аккаунт'], 'fr-FR': ['Accueil', 'Explorer', 'Communauté', 'Actus', 'Compte'] };
  for (const [w, h, big, locale] of [[360, 740, true, 'es-MX'], [360, 740, true, 'en-US'], [360, 740, true, 'de-DE'], [360, 740, true, 'ru-RU'], [360, 740, true, 'fr-FR'], [390, 844, false, 'es-MX']]) {
    const page = await newPage(browser, { w, h, big, locale }); await page.waitForSelector('.tabbar');
    await page.waitForTimeout(700);
    const cut = await cutTabs(page); ok(!cut.length, `${w}px ${big ? '130 %' : '100 %'} ${locale}: barra de abajo sin cortar ${cut.join(', ')}`);
    const bad = [];
    for (const name of TABS[locale]) {
      await tab(page, name); await page.waitForTimeout(500); bad.push(...(await smallTargets(page)).map(s => `${name}: ${s}`));
    }
    await page.locator('.tabbar button.plus').click(); await page.waitForTimeout(300); bad.push(...(await smallTargets(page)).map(s => `Nuevo: ${s}`));
    ok(!bad.length, `${w}px ${locale}: todos los botones ≥ 44 px ${bad.slice(0, 8).join(' | ')}`);
    await shot(page, `10-barra-${w}-${locale}${big ? '-130' : ''}`);
    await page.context().close();
  }
} finally { await browser.close(); }
console.log(failed ? `\n✗ ${failed} fallas` : '\n✓ Todo bien');
process.exit(failed ? 1 : 0);
