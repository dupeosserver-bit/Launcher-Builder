// Minecraft Bedrock: poner los add-ons del proyecto en un MUNDO (no solo importarlos).
// Causa del error (18 dic 2026, revisado en la PC de Yahir): abrir el .mcpack solo lo IMPORTA a Minecraft; no lo activa en
// ningún mundo. Además en sus 2 add-ons solo entró la parte RP (texturas): behavior_packs estaba vacío, y uno pedía
// «API Beta». Aquí se lee el manifest de cada pack, se avisa si falta la parte BP o una dependencia, se copia cada pack a
// com.mojang/<behavior|resource>_packs y se escribe world_behavior_packs.json / world_resource_packs.json del mundo.
// Nunca se toca level.dat (los experimentos se activan en el juego: se explica cómo).
import fs from 'node:fs'; import path from 'node:path';
import AdmZip from 'adm-zip';

export type PackKind = 'rp' | 'bp' | 'skin' | 'world' | 'other';
export type BedrockPack = { file: string; root: string; name: string; uuid: string; version: number[]; kind: PackKind;
  deps: string[]; beta: boolean; zip: AdmZip };
export type World = { id: string; name: string; dir: string; mojang: string; modified: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** manifest.json de Bedrock: puede traer BOM y comentarios «//». */
export function parseManifest(text: string): any {
  const t = text.replace(/^\uFEFF/, '').replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g, (m, s) => s ?? '').replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(t);
}
const vers = (v: unknown): number[] => Array.isArray(v) && v.length && v.every(n => Number.isInteger(n) && n >= 0) ? (v as number[]).slice(0, 3) : [1, 0, 0];

/** Qué es un pack según sus módulos: resources = RP; data / script / javascript = BP. */
export function packKind(modules: any[]): PackKind {
  const types = (modules ?? []).map(m => String(m?.type ?? '').toLowerCase());
  if (types.includes('data') || types.includes('script') || types.includes('javascript') || types.includes('client_data')) return 'bp';
  if (types.includes('resources')) return 'rp';
  if (types.includes('skin_pack')) return 'skin';
  if (types.includes('world_template')) return 'world';
  return 'other';
}
/** ¿Necesita «API Beta»? Script con @minecraft/server en versión «-beta», o la descripción lo pide (como «Enable: Beta APIs»). */
export function needsBeta(m: any): boolean {
  const deps: any[] = Array.isArray(m?.dependencies) ? m.dependencies : [];
  if (deps.some(d => typeof d?.module_name === 'string' && /beta/i.test(String(d.version ?? '')))) return true;
  const desc = String(m?.header?.description ?? '').replace(/§./g, '');
  return /(beta\s*apis?|api\s*beta|experimental|experimentos?|holiday creator)/i.test(desc);
}

/** Packs dentro de un .mcpack / .mcaddon / .zip (también .mcpack metidos dentro de un .mcaddon). */
export function readPacks(file: string): BedrockPack[] {
  const out: BedrockPack[] = [];
  const scan = (zip: AdmZip, label: string, depth: number) => {
    for (const e of zip.getEntries()) {
      const n = e.entryName.replace(/\\/g, '/');
      if (!e.isDirectory && /\.(mcpack|zip)$/i.test(n) && depth < 2) { try { scan(new AdmZip(e.getData()), label, depth + 1); } catch { /* no es zip */ } continue; }
      if (e.isDirectory || !/(^|\/)manifest\.json$/i.test(n)) continue;
      let m: any; try { m = parseManifest(e.getData().toString('utf8')); } catch { continue; }
      const uuid = String(m?.header?.uuid ?? ''); if (!UUID.test(uuid)) continue;
      const deps = (Array.isArray(m.dependencies) ? m.dependencies : []).map((d: any) => String(d?.uuid ?? '')).filter((u: string) => UUID.test(u));
      out.push({ file: label, root: n.slice(0, n.length - 'manifest.json'.length), name: String(m.header.name ?? uuid).replace(/§./g, '').trim(),
        uuid: uuid.toLowerCase(), version: vers(m.header.version), kind: packKind(m.modules), deps: deps.map((u: string) => u.toLowerCase()), beta: needsBeta(m), zip });
    }
  };
  scan(new AdmZip(file), path.basename(file), 0); return out;
}

export type Analysis = { packs: { name: string; kind: PackKind; uuid: string; version: number[]; file: string }[];
  /** Un add-on con solo RP o solo BP cuando su manifest dice que necesita la otra parte (o el nombre trae «RP»/«BP» sin pareja). */
  missingParts: { name: string; need: 'rp' | 'bp' }[]; unmetDeps: { name: string; uuid: string }[]; beta: string[] };

/** Revisa el proyecto: partes que faltan, dependencias que nadie trae y packs que piden «API Beta». */
export function analyze(packs: BedrockPack[], installed: Set<string> = new Set()): Analysis {
  const ids = new Set(packs.map(p => p.uuid));
  const missingParts: Analysis['missingParts'] = []; const unmetDeps: Analysis['unmetDeps'] = [];
  for (const p of packs) {
    for (const d of p.deps) if (!ids.has(d) && !installed.has(d)) unmetDeps.push({ name: p.name, uuid: d });
    // Solo RP con nombre de RP y sin ningún BP en el proyecto: lo más común es que falte el BP (y sin BP «no aparece nada»).
    // (también si el RP pide «API Beta»: eso es de scripts, que viven en el BP).
    if (p.kind === 'rp' && !packs.some(x => x.kind === 'bp') && (p.beta || /(^|[\s_\-.(\[])(rp|resources?)([\s_\-.)\]]|$)/i.test(`${p.name} ${p.file}`))) missingParts.push({ name: p.name, need: 'bp' });
    if (p.kind === 'bp' && !packs.some(x => x.kind === 'rp') && /(^|[\s_\-.(\[])(bp|behaviou?rs?)([\s_\-.)\]]|$)/i.test(`${p.name} ${p.file}`)) missingParts.push({ name: p.name, need: 'rp' });
  }
  return { packs: packs.map(p => ({ name: p.name, kind: p.kind, uuid: p.uuid, version: p.version, file: p.file })), missingParts, unmetDeps,
    beta: [...new Set(packs.filter(p => p.beta).map(p => p.name))] };
}

/** Carpetas com.mojang de Bedrock: la nueva (GDK, %APPDATA%\Minecraft Bedrock\Users\*\games) y la vieja (UWP). */
export function mojangRoots(appData = process.env.APPDATA ?? '', localAppData = process.env.LOCALAPPDATA ?? ''): string[] {
  const out: string[] = []; const users = path.join(appData, 'Minecraft Bedrock', 'Users');
  try { for (const u of fs.readdirSync(users)) { const d = path.join(users, u, 'games', 'com.mojang'); if (fs.existsSync(d)) out.push(d); } } catch { /* sin Bedrock nuevo */ }
  const uwp = path.join(localAppData, 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState', 'games', 'com.mojang');
  if (fs.existsSync(uwp)) out.push(uwp);
  return out;
}
/** Mundos (los de cada usuario; la carpeta Shared no tiene mundos). */
export function listWorlds(roots = mojangRoots()): World[] {
  const out: World[] = [];
  for (const mojang of roots) {
    const base = path.join(mojang, 'minecraftWorlds'); let ids: string[] = []; try { ids = fs.readdirSync(base); } catch { continue; }
    for (const id of ids) {
      const dir = path.join(base, id); if (!fs.existsSync(path.join(dir, 'level.dat'))) continue;
      let name = id; try { name = fs.readFileSync(path.join(dir, 'levelname.txt'), 'utf8').trim() || id; } catch { /* sin nombre */ }
      let modified = 0; try { modified = fs.statSync(path.join(dir, 'level.dat')).mtimeMs; } catch { /* sin fecha */ }
      out.push({ id, name, dir, mojang, modified });
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}
/** uuids de packs ya importados en Minecraft (para no pedir una dependencia que ya está). */
export function installedUuids(roots = mojangRoots()): Set<string> {
  const out = new Set<string>();
  for (const r of [...roots, ...roots.map(x => x.replace(/[\\/]Users[\\/][^\\/]+[\\/]games/i, `${path.sep}Users${path.sep}Shared${path.sep}games`))])
    for (const sub of ['behavior_packs', 'resource_packs']) {
      let ds: string[] = []; try { ds = fs.readdirSync(path.join(r, sub)); } catch { continue; }
      for (const d of ds) { try { const u = String(parseManifest(fs.readFileSync(path.join(r, sub, d, 'manifest.json'), 'utf8'))?.header?.uuid ?? ''); if (UUID.test(u)) out.add(u.toLowerCase()); } catch { /* sin manifest */ } }
    }
  return out;
}

const safeDir = (n: string) => n.replace(/[<>:"/\\|?*\u0000-\u001f§]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60) || 'pack';
/** Lista world_*_packs.json: [{ pack_id, version }]. Si no se puede leer, lista vacía. */
function readWorldList(f: string): { pack_id: string; version: number[] }[] {
  try { const j = parseManifest(fs.readFileSync(f, 'utf8')); return Array.isArray(j) ? j.filter(x => typeof x?.pack_id === 'string') : []; } catch { return []; }
}

export type ApplyResult = { world: string; added: string[]; already: string[]; beta: string[] };
/**
 * Pone los packs en el mundo: copia cada pack a <com.mojang>/<behavior|resource>_packs/<nombre> (si ya está con el mismo
 * uuid se reemplaza esa misma carpeta) y lo agrega a world_behavior_packs.json / world_resource_packs.json.
 * Antes guarda una copia (.lb-antes) de esos dos archivos. Solo packs RP y BP; las rutas de los zips se limpian.
 */
export function applyToWorld(packs: BedrockPack[], world: World): ApplyResult {
  const mojangReal = path.resolve(world.mojang); const worldReal = path.resolve(world.dir);
  if (!worldReal.startsWith(path.join(mojangReal, 'minecraftWorlds') + path.sep)) throw new Error('bedrock.badWorld');
  const res: ApplyResult = { world: world.name, added: [], already: [], beta: [] };
  const lists: Record<'bp' | 'rp', { file: string; list: { pack_id: string; version: number[] }[] }> = {
    bp: { file: path.join(worldReal, 'world_behavior_packs.json'), list: [] }, rp: { file: path.join(worldReal, 'world_resource_packs.json'), list: [] } };
  for (const k of ['bp', 'rp'] as const) {
    lists[k].list = readWorldList(lists[k].file);
    if (fs.existsSync(lists[k].file) && !fs.existsSync(`${lists[k].file}.lb-antes`)) fs.copyFileSync(lists[k].file, `${lists[k].file}.lb-antes`);
  }
  for (const p of packs) {
    if (p.kind !== 'bp' && p.kind !== 'rp') continue;
    const base = path.join(mojangReal, p.kind === 'bp' ? 'behavior_packs' : 'resource_packs');
    fs.mkdirSync(base, { recursive: true });
    // Carpeta: la que ya tenga este uuid, o una nueva con su nombre.
    let dest = '';
    for (const d of fs.readdirSync(base)) {
      try { if (String(parseManifest(fs.readFileSync(path.join(base, d, 'manifest.json'), 'utf8'))?.header?.uuid ?? '').toLowerCase() === p.uuid) { dest = path.join(base, d); break; } } catch { /* otro */ }
    }
    if (!dest) { dest = path.join(base, safeDir(p.name)); let i = 2; while (fs.existsSync(dest)) dest = path.join(base, `${safeDir(p.name)} ${i++}`); }
    const destReal = path.resolve(dest); if (!destReal.startsWith(path.resolve(base) + path.sep)) throw new Error('bedrock.badPath');
    fs.rmSync(destReal, { recursive: true, force: true }); fs.mkdirSync(destReal, { recursive: true });
    for (const e of p.zip.getEntries()) {
      const n = e.entryName.replace(/\\/g, '/'); if (e.isDirectory || !n.startsWith(p.root)) continue;
      const rel = n.slice(p.root.length).split('/').filter(x => x && x !== '.');
      if (!rel.length || rel.some(x => x === '..' || /[<>:"|?*]/.test(x))) continue;
      const out = path.resolve(destReal, ...rel); if (!out.startsWith(destReal + path.sep)) continue;
      fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, e.getData());
    }
    const l = lists[p.kind].list; const i = l.findIndex(x => x.pack_id.toLowerCase() === p.uuid);
    if (i >= 0 && JSON.stringify(l[i].version) === JSON.stringify(p.version)) res.already.push(p.name);
    else { if (i >= 0) l.splice(i, 1); l.unshift({ pack_id: p.uuid, version: p.version }); res.added.push(p.name); }
    if (p.beta) res.beta.push(p.name);
  }
  for (const k of ['bp', 'rp'] as const) fs.writeFileSync(lists[k].file, JSON.stringify(lists[k].list, null, 2));
  res.beta = [...new Set(res.beta)];
  return res;
}
