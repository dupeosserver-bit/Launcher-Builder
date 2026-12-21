// Servidor de actualizaciones de los launchers (Launcher Builder → «Mi servidor (VPS)»).
// Sin dependencias: solo Node 18+. Va detrás de Caddy/nginx (HTTPS); escucha en 127.0.0.1.
//
//   GET  /<packId>/manifest.json        público, sin caché (lo lee el launcher del jugador)
//   GET  /<packId>/<sha1>               público, caché de 1 año (el nombre es la huella: nunca cambia)
//   GET  /_api/check                    token → 200 (botón «Probar conexión» del Builder; vale el global o uno de pack)
//   Tokens: UPDATES_TOKEN (el de siempre) vale para los packs SIN token propio; tokens.json da un token a un pack
//   y entonces ese pack solo acepta el suyo (así un token filtrado no toca los demás launchers).
//   POST /_api/<packId>/missing         token, {"sha1":[...]} → {"missing":[...]}
//   PUT  /_api/<packId>/blob/<sha1>     token, el archivo; se comprueba que su sha1 sea el del nombre
//   PUT  /_api/<packId>/manifest        token, manifest.json; se rechaza si falta algún archivo
//   GET  /<packId>/news.json            público, sin caché (novedades: el launcher las lee al abrir y cada pocos minutos)
//   PUT  /_api/<packId>/news            token, news.json ({"format":1,"news":[...]}, máx. 256 KB)
//
// Las rutas se arman solo con piezas que pasan las expresiones de abajo: nunca «..», «/» ni «%».
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const PACK_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const SHA_RE = /^[a-f0-9]{40}$/;
const VERSION_RE = /^\d+(\.\d+){0,5}$/;
const MB = 1024 * 1024;

/** Ruta dentro del manifiesto: relativa, con «/», sin «..», sin «\», sin unidad ni caracteres de control. */
export function safeRelPath(p) {
  if (typeof p !== 'string' || !p || p.length > 400) return false;
  if (p.startsWith('/') || p.includes('\\') || /^[a-zA-Z]:/.test(p) || /[\u0000-\u001f]/.test(p)) return false;
  return p.split('/').every(s => s !== '' && s !== '.' && s !== '..');
}

/** Valida el manifiesto (mismo formato que packages/core/src/update/manifest.ts). Devuelve el error o null. */
export function manifestProblem(m) {
  if (!m || typeof m !== 'object' || m.format !== 1) return 'format';
  if (typeof m.packVersion !== 'string' || !VERSION_RE.test(m.packVersion)) return 'packVersion';
  const okFile = f => f && typeof f === 'object' && SHA_RE.test(f.sha1) && Number.isInteger(f.size) && f.size >= 0;
  if (!okFile(m.packJson)) return 'packJson';
  if (!Array.isArray(m.files) || m.files.length > 50_000) return 'files';
  for (const f of m.files) if (!okFile(f) || !safeRelPath(f.path)) return 'files';
  // Firma ed25519 del creador (Builder 0.2.22+): el servidor no la comprueba (no tiene la llave), solo su forma.
  if (m.signature !== undefined && (!m.signature || m.signature.alg !== 'ed25519' || typeof m.signature.value !== 'string'
    || !/^[A-Za-z0-9+/]{86}==$/.test(m.signature.value))) return 'signature';
  return null;
}

/** Valida news.json (mismo formato que packages/core/src/update/news.ts). Devuelve el error o null. */
export function newsProblem(n) {
  if (!n || typeof n !== 'object' || n.format !== 1) return 'format';
  if (!Array.isArray(n.news) || n.news.length > 50) return 'news';
  const str = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max;
  const int = v => Number.isSafeInteger(v);
  for (const x of n.news) {
    if (!x || typeof x !== 'object' || !str(x.id, 1, 40) || !str(x.title, 1, 120) || !str(x.text, 0, 2000) || !int(x.at)) return 'news';
    if (x.hidden !== undefined && typeof x.hidden !== 'boolean') return 'news';
    if (x.until !== undefined && x.until !== null && !int(x.until)) return 'news';
  }
  return null;
}
export const MAX_NEWS_BYTES = 256 * 1024;

/** Compara tokens sin filtrar cuánto coincide (mismo tiempo siempre). */
export function tokenOk(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  const h = s => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(given), h(expected));
}

/** Huella de un token para tokens.json (el archivo nunca guarda el token en claro). */
export const hashToken = t => `sha256:${crypto.createHash('sha256').update(String(t)).digest('hex')}`;
const hashOk = (given, stored) => {
  if (typeof given !== 'string' || typeof stored !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(stored)) return false;
  return crypto.timingSafeEqual(Buffer.from(hashToken(given)), Buffer.from(stored));
};

/**
 * Tokens por pack: tokens.json = { "<packId>": "sha256:<hex>" } (lo arma nuevo-token.mjs). Se vuelve a leer si cambia.
 * Un pack con token propio solo acepta ese token; los demás siguen con UPDATES_TOKEN (como antes).
 */
function packTokens(file, log) {
  let cache = {}; let stamp = '';
  return () => {
    if (!file) return cache;
    let st; try { st = fs.statSync(file); } catch { cache = {}; stamp = ''; return cache; }
    const s = `${st.size}:${st.mtimeMs}`; if (s === stamp) return cache;
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8')); const next = {};
      for (const [id, h] of Object.entries(j ?? {})) if (PACK_RE.test(id) && typeof h === 'string' && /^sha256:[a-f0-9]{64}$/.test(h)) next[id] = h;
      cache = next; stamp = s;
    } catch (e) { log(`tokens.json no se pudo leer: ${e?.message ?? e}`); }
    return cache;
  };
}

/** Freno a quien prueba tokens: `max` fallos por IP en la ventana → bloqueada hasta que pase. Con tope de IPs
 *  guardadas (se olvidan las más viejas) y limpieza de las vencidas, para que la memoria no crezca sin fin. */
export function createLimiter({ max = 20, windowMs = 15 * 60_000, maxEntries = 10_000, now = Date.now } = {}) {
  const fails = new Map();
  const expired = f => now() - f.since > windowMs;
  const sweep = () => { for (const [ip, f] of fails) if (expired(f)) fails.delete(ip); };
  return {
    blocked: ip => { const f = fails.get(ip); if (!f) return false; if (expired(f)) { fails.delete(ip); return false; } return f.n >= max; },
    failed: ip => {
      const f = fails.get(ip);
      if (f && !expired(f)) { f.n++; return; }
      fails.delete(ip);
      if (fails.size >= maxEntries) { sweep(); while (fails.size >= maxEntries) fails.delete(fails.keys().next().value); }
      fails.set(ip, { n: 1, since: now() });
    },
    sweep, size: () => fails.size,
  };
}

/**
 * @param {{ dataDir: string, token: string, tokensFile?: string, maxBlobMb?: number, maxManifestMb?: number, trustProxy?: boolean,
 *   log?: (line: string) => void }} o
 */
export function createUpdateServer(o) {
  if (!o.token || o.token.length < 32) throw new Error('UPDATES_TOKEN debe tener al menos 32 caracteres.');
  const dataDir = path.resolve(o.dataDir); fs.mkdirSync(dataDir, { recursive: true });
  const maxBlob = (o.maxBlobMb ?? 512) * MB; const maxManifest = (o.maxManifestMb ?? 8) * MB;
  const log = o.log ?? (() => {});
  const tokens = packTokens(o.tokensFile, log);
  // Freno a quien prueba tokens: 20 fallos en 15 min por IP → 429 hasta que pase la ventana.
  const limiter = createLimiter();
  const sweeper = setInterval(limiter.sweep, 5 * 60_000); sweeper.unref?.();
  const ipOf = req => (o.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  const blocked = ip => limiter.blocked(ip);
  const failed = ip => limiter.failed(ip);
  /** ¿Este token puede tocar este pack? (id null = «Probar conexión»: vale cualquier token conocido). */
  const allowed = (given, id) => {
    const t = tokens();
    if (id === null) return tokenOk(given, o.token) || Object.values(t).some(h => hashOk(given, h));
    return t[id] ? hashOk(given, t[id]) : tokenOk(given, o.token);
  };

  const send = (res, code, body, headers = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(code, { 'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json', 'x-content-type-options': 'nosniff', ...headers });
    res.end(text);
  };
  const packDir = id => path.join(dataDir, id);
  /** Lee el cuerpo entero con tope; null si se pasó. */
  const readBody = (req, max) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0; let over = false;
    req.on('data', c => { if (over) return; n += c.length; if (n > max) { over = true; resolve(null); req.resume(); return; } chunks.push(c); });
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });

  const serveFile = (req, res, file, cache) => {
    let st; try { st = fs.statSync(file); } catch { return send(res, 404, 'not found'); }
    if (!st.isFile()) return send(res, 404, 'not found');
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const h = { 'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': st.size,
      'cache-control': cache, etag, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, h);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };

  async function putBlob(req, res, id, sha) {
    const len = Number(req.headers['content-length']);
    if (Number.isFinite(len) && len > maxBlob) { req.resume(); return send(res, 413, 'too large'); }
    const dir = packDir(id); fs.mkdirSync(dir, { recursive: true });
    const final = path.join(dir, sha);
    const tmp = path.join(dir, `.up-${crypto.randomBytes(8).toString('hex')}`);
    const hash = crypto.createHash('sha1'); let n = 0; let over = false;
    const out = fs.createWriteStream(tmp);
    try {
      await new Promise((resolve, reject) => {
        req.on('data', c => {
          if (over) return; n += c.length;
          // Se pasó del tope: se deja de guardar y se termina de leer para poder contestar 413.
          if (n > maxBlob) { over = true; return; }
          hash.update(c); if (!out.write(c)) { req.pause(); out.once('drain', () => req.resume()); }
        });
        req.on('end', resolve); req.on('error', reject); out.on('error', reject);
      });
      await new Promise((resolve, reject) => out.end(e => e ? reject(e) : resolve()));
    } catch (e) { out.destroy(); fs.rmSync(tmp, { force: true }); throw e; }
    if (over) { fs.rmSync(tmp, { force: true }); return send(res, 413, 'too large'); }
    if (n === 0 || hash.digest('hex') !== sha) { fs.rmSync(tmp, { force: true }); return send(res, 400, { error: 'sha1' }); }
    if (fs.existsSync(final)) fs.rmSync(tmp, { force: true }); else fs.renameSync(tmp, final);
    log(`blob ${id}/${sha} ${n} B`);
    return send(res, 200, { ok: true });
  }

  async function putManifest(req, res, id) {
    const body = await readBody(req, maxManifest); if (!body) return send(res, 413, 'too large');
    let m; try { m = JSON.parse(body.toString('utf8')); } catch { return send(res, 400, { error: 'json' }); }
    const bad = manifestProblem(m); if (bad) return send(res, 400, { error: bad });
    const dir = packDir(id);
    const need = [...new Set([m.packJson, ...m.files].filter(f => f.size > 0).map(f => f.sha1))];
    const missing = need.filter(s => !fs.existsSync(path.join(dir, s)));
    if (missing.length) return send(res, 409, { error: 'missing', missing: missing.slice(0, 100) });
    const tmp = path.join(dir, `.manifest-${crypto.randomBytes(6).toString('hex')}`);
    fs.writeFileSync(tmp, JSON.stringify(m, null, 2)); fs.renameSync(tmp, path.join(dir, 'manifest.json'));   // cambio atómico
    log(`manifest ${id} v${m.packVersion} (${m.files.length} archivos)`);
    return send(res, 200, { ok: true });
  }

  async function putNews(req, res, id) {
    const body = await readBody(req, MAX_NEWS_BYTES); if (!body) return send(res, 413, 'too large');
    let n; try { n = JSON.parse(body.toString('utf8')); } catch { return send(res, 400, { error: 'json' }); }
    const bad = newsProblem(n); if (bad) return send(res, 400, { error: bad });
    // Solo los campos conocidos: lo que se sirve a los jugadores no lleva nada extra.
    const clean = { format: 1, news: n.news.map(x => ({ id: x.id, title: x.title, text: x.text, at: x.at, hidden: x.hidden === true, until: x.until ?? null })) };
    const dir = packDir(id); fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.news-${crypto.randomBytes(6).toString('hex')}`);
    fs.writeFileSync(tmp, JSON.stringify(clean)); fs.renameSync(tmp, path.join(dir, 'news.json'));   // cambio atómico
    log(`news ${id} (${clean.news.length})`);
    return send(res, 200, { ok: true });
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://x');
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.pathname.includes('%') || url.pathname.includes('\\')) return send(res, 400, 'bad path');
    if (url.pathname === '/health' && (req.method === 'GET' || req.method === 'HEAD')) return send(res, 200, 'ok');

    if (parts[0] === '_api') {
      const ip = ipOf(req);
      if (blocked(ip)) return send(res, 429, 'too many attempts');
      const auth = String(req.headers.authorization ?? '');
      const isCheck = parts.length === 2 && parts[1] === 'check' && req.method === 'GET';
      const id = isCheck ? null : parts[1];
      if (!isCheck && (!id || !PACK_RE.test(id))) { req.resume(); return send(res, 400, 'bad pack id'); }
      if (!auth.startsWith('Bearer ') || !allowed(auth.slice(7), id)) { failed(ip); req.resume(); return send(res, 401, 'token'); }
      if (isCheck) return send(res, 200, { ok: true });
      if (parts.length === 3 && parts[2] === 'missing' && req.method === 'POST') {
        const body = await readBody(req, 2 * MB); if (!body) return send(res, 413, 'too large');
        let j; try { j = JSON.parse(body.toString('utf8')); } catch { return send(res, 400, { error: 'json' }); }
        if (!Array.isArray(j?.sha1) || j.sha1.length > 50_000 || !j.sha1.every(s => SHA_RE.test(s))) return send(res, 400, { error: 'sha1' });
        return send(res, 200, { missing: j.sha1.filter(s => !fs.existsSync(path.join(packDir(id), s))) });
      }
      if (parts.length === 4 && parts[2] === 'blob' && req.method === 'PUT') {
        if (!SHA_RE.test(parts[3])) return send(res, 400, 'bad sha1');
        return putBlob(req, res, id, parts[3]);
      }
      if (parts.length === 3 && parts[2] === 'manifest' && req.method === 'PUT') return putManifest(req, res, id);
      if (parts.length === 3 && parts[2] === 'news' && req.method === 'PUT') return putNews(req, res, id);
      req.resume(); return send(res, 404, 'not found');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed', { allow: 'GET, HEAD' });
    if (parts.length === 2 && PACK_RE.test(parts[0])) {
      if (parts[1] === 'manifest.json' || parts[1] === 'news.json') return serveFile(req, res, path.join(packDir(parts[0]), parts[1]), 'no-cache');
      if (SHA_RE.test(parts[1])) return serveFile(req, res, path.join(packDir(parts[0]), parts[1]), 'public, max-age=31536000, immutable');
    }
    return send(res, 404, 'not found');
  }

  return http.createServer((req, res) => {
    handle(req, res).catch(e => { log(`error ${e?.message ?? e}`); if (!res.headersSent) send(res, 500, 'error'); else res.destroy(); });
  });
}

// Arranque directo: node server.mjs (variables en el entorno o en .env junto a este archivo).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '.env');
  if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  const env = process.env;
  // Tokens por pack (opcional): tokens.json junto a server.mjs (lo arma nuevo-token.mjs) o la ruta de TOKENS_FILE.
  const tokensFile = env.TOKENS_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'tokens.json');
  const server = createUpdateServer({ dataDir: env.DATA_DIR ?? './data', token: env.UPDATES_TOKEN ?? '', tokensFile, maxBlobMb: Number(env.MAX_BLOB_MB) || 512,
    trustProxy: env.TRUST_PROXY === '1', log: l => console.log(new Date().toISOString(), l) });
  const port = Number(env.PORT) || 8787; const host = env.HOST ?? '127.0.0.1';
  server.requestTimeout = 30 * 60_000;   // subidas grandes por conexiones lentas
  server.listen(port, host, () => console.log(`Servidor de actualizaciones en http://${host}:${port}`));
}
