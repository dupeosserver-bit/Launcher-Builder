// «Crear .exe para compartir»: plantilla share-template.exe + zip (share.json + files/<ruta en el juego>) + trailer LBSH.
// El juego NUNCA va dentro: solo los mods del proyecto y, si se pide, las configs de BepInEx/config del creador.
// Sin Electron: lo usan el IPC y las pruebas.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { allowedSharePath, CONFIG_EXT, dllBranch, isLoaderPack, isMelonPack, looseTarget, modInfoV2, pkgFolder, zipPlan, type ShareLayout } from '../shared/sharePlan';

export type ShareSource = { title: string; version: string; projectId: string; file: string };
export type ShareMeta = { id: string; name: string; version: string; author: string; gameId: string; gameName: string; appid: number; exes: string[]; layout: ShareLayout; branch?: 'il2cpp' | 'mono' | null };
export type ShareResult = { files: number; bytes: number; mods: number; configs: number; skipped: string[] };

/** Límites: que nadie arme por error un .exe gigante ni copie una carpeta entera de configs. */
export const MAX_SHARE_BYTES = 1024 * 1024 * 1024;
const MAX_CONFIG_FILE = 5 * 1024 * 1024; const MAX_CONFIGS = 2000;

/** Archivos de configuración de <juego>/BepInEx/config (o Mods/ no se toca): rutas relativas al juego. Nunca sigue enlaces. */
export function collectConfigs(gameDir: string, layout: ShareLayout): { rel: string; abs: string }[] {
  if (layout !== 'bepinex' && layout !== 'melon') return [];
  const top = layout === 'melon' ? 'UserData' : 'BepInEx/config';   // MelonLoader guarda sus configs en UserData/
  const base = path.join(gameDir, ...top.split('/')); const out: { rel: string; abs: string }[] = [];
  const walk = (dir: string, rel: string) => {
    let list: fs.Dirent[] = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list) {
      if (out.length >= MAX_CONFIGS) return;
      const abs = path.join(dir, d.name); const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory()) walk(abs, r);
      else if (d.isFile() && CONFIG_EXT.test(d.name)) { try { if (fs.statSync(abs).size <= MAX_CONFIG_FILE) out.push({ rel: `${top}/${r}`, abs }); } catch { /* ilegible */ } }
    }
  };
  walk(base, ''); return out;
}

/** Un ModInfo.xml viejo (V1) de 7 Days to Die se pasa a V2 al ponerlo; lo demás queda igual. */
export function withModInfoV2(rel: string, data: Buffer): Buffer {
  if (!/(^|\/)modinfo\.xml$/i.test(rel)) return data;
  const v2 = modInfoV2(data.toString('utf8').replace(/^\uFEFF/, '')); return v2 ? Buffer.from(v2, 'utf8') : data;
}

/** Arma el mapa ruta-en-el-juego → contenido. Orden: cargador, mods, configs (lo de después gana: tus configs mandan). */
export function planShare(layout: ShareLayout, sources: ShareSource[], configs: { rel: string; abs: string }[], branch?: 'il2cpp' | 'mono' | null) {
  const files = new Map<string, () => Buffer>(); const skipped: string[] = [];
  const put = (rel: string | null, get: () => Buffer) => { if (rel && allowedSharePath(layout, rel)) files.set(rel, get); };
  const isL = (id: string) => isLoaderPack(id) || isMelonPack(id);
  const ordered = [...sources].sort((a, b) => Number(isL(b.projectId)) - Number(isL(a.projectId)));
  for (const s of ordered) {
    if (!fs.existsSync(s.file)) { skipped.push(s.title); continue; }
    const pkg = pkgFolder(s.projectId);
    if (/\.zip$/i.test(s.file)) {
      let zip: AdmZip; try { zip = new AdmZip(s.file); } catch { skipped.push(s.title); continue; }
      const entries = zip.getEntries().filter(e => !e.isDirectory);
      let n = 0; let plan = zipPlan(layout, entries, s.projectId);
      // MelonLoader: solo los .dll de la versión del juego del creador (IL2CPP o Mono); un mod de la otra no se mete.
      if (layout === 'melon' && branch && !plan.some(x => x.loader)) {
        const bad = new Set(plan.filter(x => /\.dll$/i.test(x.rel) && (dllBranch(x.e.getData().toString('latin1')) ?? branch) !== branch).map(x => x.rel));
        if (bad.size && bad.size === plan.filter(x => /\.dll$/i.test(x.rel)).length) { skipped.push(s.title); continue; }
        plan = plan.filter(x => !bad.has(x.rel));
      }
      for (const { e, rel } of plan) {
        if (allowedSharePath(layout, rel)) { put(rel, () => withModInfoV2(rel, e.getData())); n++; }
      }
      if (!n) skipped.push(s.title);
    } else put(looseTarget(layout, path.basename(s.file), pkg), () => fs.readFileSync(s.file));
  }
  for (const c of configs) put(c.rel, () => fs.readFileSync(c.abs));
  return { files, skipped };
}

/** Escribe el .exe: [plantilla][zip][«LBSH»][u32 versión=1][i64 inicio del zip]. Se escribe a .part y se renombra. */
export function buildShareExe(template: string, outExe: string, meta: ShareMeta, sources: ShareSource[], configs: { rel: string; abs: string }[]): ShareResult {
  if (!fs.existsSync(template)) throw new Error('share.noTemplate');
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(meta.id)) throw new Error('share.badId');
  const { files, skipped } = planShare(meta.layout, sources, configs, meta.layout === 'melon' ? meta.branch : null);
  if (!files.size) throw new Error('share.empty');
  const zip = new AdmZip(); const list: { path: string; sha256: string; size: number }[] = []; let bytes = 0;
  for (const [rel, get] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const data = get(); bytes += data.length;
    if (bytes > MAX_SHARE_BYTES) throw new Error('share.tooBig');
    list.push({ path: rel, sha256: crypto.createHash('sha256').update(data).digest('hex'), size: data.length });
    zip.addFile(`files/${rel}`, data);
  }
  const info = { format: 1, ...meta, mods: sources.map(s => ({ title: s.title, version: s.version })), files: list };
  zip.addFile('share.json', Buffer.from(JSON.stringify(info, null, 1), 'utf8'));
  const body = zip.toBuffer(); const tpl = fs.readFileSync(template);
  const trailer = Buffer.alloc(16); trailer.write('LBSH', 0, 'ascii'); trailer.writeUInt32LE(1, 4); trailer.writeBigInt64LE(BigInt(tpl.length), 8);
  fs.mkdirSync(path.dirname(outExe), { recursive: true });
  const part = `${outExe}.part`;
  try { fs.writeFileSync(part, Buffer.concat([tpl, body, trailer])); fs.renameSync(part, outExe); } finally { fs.rmSync(part, { force: true }); }
  return { files: list.length, bytes, mods: sources.length, configs: list.filter(f => configs.some(c => c.rel === f.path)).length, skipped };
}
