// Instancias del Builder en disco. Sin Electron para poder testearlo con Vitest.
// instances/<id> = lo guardado; drafts/<id> = la copia de trabajo mientras se edita (se guarda con "Guardar").
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { sha1File } from '@lp/core/src/download/download';
import { safeJoin, safeChild, SAFE_ID_RE } from '@lp/core/src/fsutil/safePath';
import { walkFiles } from '@lp/core/src/fsutil/walk';
import type { PackFile } from '@lp/core/src/pack/schema';
import { kindOfPath, isCachePath } from '@lp/core/src/import/modpack';
import { readModMeta, checkModCompat, type Incompat } from '@lp/core/src/mods/modCompat';
import { normalizeLayout, mediaRefs } from '@lp/core/src/layout/layout';
import { menuMediaRefs, normalizeMenuLayout } from '@lp/core/src/layout/menuLayout';
import { newDraft, normalizeDraft, acceptFile, packFiles, diffFiles, forgetDep, KIND_FIELD, type Draft, type FileKind } from '../shared/draft';
import type { StepId } from '../shared/wizard';
import type { GameModRef } from '@lp/core/src/cloud/gameModRefs';

export type PublishEntry = { version: string; at: number };
export type Meta = { lastStep: StepId; createdAt: number; updatedAt: number; publishDir?: string;
  /** Copia de trabajo con cambios sin guardar. */
  dirty?: boolean;
  /** Terminó el asistente (pulsó «Terminar»). */
  finished?: boolean;
  /** Pasos que el creador ya abrió (la palomita solo va en esos). */
  visited?: StepId[];
  publishedVersion?: string; publishedAt?: number; history?: PublishEntry[];
  /** Archivos de contenido en la última publicación (para contar lo añadido/quitado desde entonces). */
  publishedFiles?: string[];
  /** Nube: fila de projects, cuándo se sincronizó, de qué cuenta es y sha1 de los archivos de branding/ subidos. */
  cloudId?: string; cloudAt?: number; cloudOwner?: string; cloudFiles?: Record<string, string>;
  /** Mods de otros juegos guardados desde el celular (projects.data.gameMods), listos para bajar en la PC. */
  gameMods?: GameModRef[];
  /** sha1 del pack.json de un proyecto recién creado: mientras no cambie, el proyecto está vacío y no se guarda. */
  blank?: string;
  /** Nombre de ejemplo con el que se creó (ver create(untitled)). */
  untitledName?: string };
export type Branding = 'logo' | 'background' | 'icon' | 'mascot';
export type PublishStatus = 'draft' | 'published' | 'unpublished';
export type InstanceSummary = { id: string; name: string; game: string; minecraft: string; loader: string; updatedAt: number; logoUrl?: string;
  packVersion: string; mods: number; resourcePacks: number; shaders: number; ramMb: number; tier: string | null; accent: string;
  lastStep: StepId; visited?: StepId[]; status: PublishStatus; publishedVersion?: string; finished: boolean; server?: unknown; publishedAt?: number;
  hasUpdateUrl: boolean; history: PublishEntry[]; changes?: { added: number; removed: number } };
export type Incompatible = { file: string; reason: Incompat; minecraft?: string };

/** Estado para Inicio y Mis proyectos. Publicar también guarda (unos ms después): eso no cuenta como cambio. */
export function publishStatus(m: Pick<Meta, 'publishedAt' | 'updatedAt'>): PublishStatus {
  if (!m.publishedAt) return 'draft';
  return m.updatedAt > m.publishedAt + 5000 ? 'unpublished' : 'published';
}

const readJson = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
/** Borrado con reintentos: en Windows un antivirus o el indexador pueden tener un archivo abierto un instante. */
const rmRetry = (p: string) => fs.promises.rm(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const TRASH = '.trash-';
const writeJson = (p: string, v: unknown) => fs.writeFileSync(p, JSON.stringify(v, null, 2));
const sha1Text = (b: Buffer) => crypto.createHash('sha1').update(b).digest('hex');

export class InstanceStore {
  constructor(private root: string) {
    fs.mkdirSync(this.instances(), { recursive: true }); fs.mkdirSync(this.drafts(), { recursive: true });
  }

  /** Abrir/guardar/descartar/borrar de una misma instancia van en fila: nunca se solapan sobre la misma carpeta. */
  private locks = new Map<string, Promise<unknown>>();
  private running = 0;
  private serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    this.running++;
    const next = (this.locks.get(id) ?? Promise.resolve()).catch(() => {}).then(fn).finally(() => { this.running--; });
    this.locks.set(id, next.catch(() => {}));
    return next;
  }
  /** Cambios escritos en cada copia de trabajo (sube con cada save que cambia algo). Un guardado solo deja «sin cambios»
   *  si nadie escribió mientras copiaba: si no, ese cambio (p. ej. la versión recomendada) se perdía marcado como guardado. */
  private rev = new Map<string, number>();
  /** Algo se está abriendo, guardando o borrando: la lista puede faltar un proyecto un instante (la nube espera). */
  busy(): boolean { return this.running > 0; }

  /** Retira una carpeta al instante (rename a drafts/.trash-*) y la borra en segundo plano; si queda algo, se limpia al arrancar.
   *  Devuelve false si no se pudo retirar (archivo en uso): nunca lanza. */
  private async drop(dir: string): Promise<boolean> {
    if (!fs.existsSync(dir)) return true;
    const trash = path.join(this.drafts(), `${TRASH}${path.basename(dir)}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    try { await fs.promises.rename(dir, trash); void rmRetry(trash).catch(() => {}); return true; }
    catch { return rmRetry(dir).then(() => true, () => false); }
  }

  private instances() { return path.join(this.root, 'instances'); }
  private drafts() { return path.join(this.root, 'drafts'); }
  // Ids validados: uno vacío o «.» apuntaría a instances/ o drafts/ enteras (y «Eliminar» lo borraría todo).
  private savedDir(id: string) { return safeChild(this.instances(), id); }
  private workDir(id: string) { return safeChild(this.drafts(), id); }
  /** Solo la copia de trabajo: así nada (ni un guardado tardío tras descartar) escribe en lo guardado sin "Guardar". */
  private dir(id: string) {
    const w = this.workDir(id); if (!fs.existsSync(w)) throw new Error('La instancia no está abierta para editar.');
    return w;
  }
  packDir(id: string) { return path.join(this.dir(id), 'pack'); }
  testGameDir(id: string) { return path.join(safeChild(path.join(this.root, 'test'), id), 'game'); }
  isSaved(id: string) { return fs.existsSync(path.join(this.savedDir(id), 'pack', 'pack.json')); }

  list(): InstanceSummary[] {
    return fs.readdirSync(this.instances()).filter(id => SAFE_ID_RE.test(id) && this.isSaved(id)).map(id => {
      const { draft, meta } = this.loadFrom(this.savedDir(id));
      return { id, name: draft.name, game: draft.game ?? 'minecraft', minecraft: draft.minecraft, loader: draft.loader.type, updatedAt: meta.updatedAt,
        logoUrl: this.brandingDataUrl(id, 'logo', this.savedDir(id)), packVersion: draft.packVersion,
        mods: draft.mods.length, resourcePacks: draft.resourcePacks.length, shaders: draft.shaderPacks.length,
        ramMb: draft.memory.maxMb, tier: draft.performance?.defaultTier ?? null, accent: draft.launcherUi.accentColor,
        lastStep: meta.lastStep, visited: meta.visited, status: publishStatus(meta), publishedVersion: meta.publishedVersion, finished: !!meta.finished,
        server: draft.launcherUi.server, publishedAt: meta.publishedAt, hasUpdateUrl: !!draft.updateUrl, history: meta.history ?? [],
        changes: meta.publishedFiles ? diffFiles(meta.publishedFiles, packFiles(draft)) : undefined };
    }).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Empieza a editar una instancia guardada: copia nueva de lo guardado. Si quedó una copia con cambios sin guardar
   *  (no se pudo guardar al salir), se sigue con ella: nunca se tira trabajo. */
  // Copias asíncronas: con muchos mods son cientos de MB y no deben congelar la ventana.
  open(id: string): Promise<{ draft: Draft; meta: Meta; recovered?: boolean }> {
    return this.serial(id, async () => {
      if (!this.isSaved(id)) throw new Error(`No existe la instancia ${id}`);
      const w = this.workDir(id);
      try { if (this.isDirty(id)) return { ...this.load(id), recovered: true }; } catch { /* copia dañada: se rehace */ }
      await this.drop(w);
      // Con sus fechas: así «Guardar» reconoce lo que no cambió y no lo vuelve a copiar.
      await fs.promises.cp(this.savedDir(id), w, { recursive: true, force: true, preserveTimestamps: true });
      this.setMeta(id, { dirty: false });
      return this.load(id);
    });
  }

  /** "Guardar": la copia de trabajo pasa a ser la instancia guardada (sustituye entera a la anterior). */
  /** Copia nueva → la guardada se aparta (rename) → la nueva ocupa su sitio. Si algo falla, lo guardado sigue intacto. */
  commit(id: string): Promise<void> {
    return this.serial(id, async () => {
      const w = this.workDir(id); if (!fs.existsSync(w)) throw new Error('No hay cambios abiertos para guardar.');
      // El borrador sigue «con cambios» hasta que lo nuevo ocupa su sitio: si la app muere a medias, se recupera al arrancar.
      const rev = this.rev.get(id) ?? 0;
      this.setMeta(id, { updatedAt: Date.now() });
      this.pruneLayoutMedia(id);
      await this.pruneCacheOverrides(id);
      const saved = this.savedDir(id); const tmp = `${saved}.saving`;
      await rmRetry(tmp);
      await copyTree(w, tmp, saved);
      // Archivo nuevo (no el enlace a lo guardado que puede dejar copyTree): escribir en él no toca lo guardado.
      const tmpMeta = path.join(tmp, 'builder.json'); const meta = readJson(tmpMeta);
      fs.rmSync(tmpMeta, { force: true }); writeJson(tmpMeta, { ...meta, dirty: false });
      if (fs.existsSync(saved) && !(await this.drop(saved))) {
        await rmRetry(tmp).catch(() => {});
        this.setMeta(id, { dirty: true });
        throw new Error('No se pudo guardar: algún archivo de la instancia está en uso (¿el juego de "Probar" sigue abierto?). Ciérralo y vuelve a pulsar Guardar; no se ha perdido nada.');
      }
      await fs.promises.rename(tmp, saved);
      this.setMeta(id, { dirty: (this.rev.get(id) ?? 0) !== rev });   // lo cambiado mientras se copiaba sigue sin guardar
    });
  }

  /** Música de fondo: MP3/OGG de hasta 20 MB, máximo 10 pistas; se copian a branding/music/. rejected = los que no entran. */
  addMusic(id: string, files: string[]): { draft: Draft; rejected: string[] } {
    const { draft } = this.load(id); const m = draft.launcherUi.music;
    const tracks = [...(m?.tracks ?? [])]; const rejected: string[] = [];
    files.forEach((f, i) => {
      const ext = path.extname(f).toLowerCase();
      if (!['.mp3', '.ogg'].includes(ext) || fs.statSync(f).size > 20 * 1024 * 1024 || tracks.length >= 10) { rejected.push(path.basename(f)); return; }
      // Nombre seguro (el esquema del pack solo admite [\w.-]) y único (dos pistas con el mismo nombre no se pisan).
      const stem = path.basename(f, ext).replace(/[^\w-]/g, '').slice(0, 40) || 'musica';
      const rel = `branding/music/${stem}-${Date.now()}${i}${ext}`;
      const target = safeJoin(this.packDir(id), rel);
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(f, target);
      tracks.push(rel);
    });
    draft.launcherUi.music = { ...m, tracks };
    this.save(id, draft); return { draft, rejected };
  }

  removeMusic(id: string, rel: string): Draft {
    const { draft } = this.load(id); const m = draft.launcherUi.music;
    if (!m?.tracks.includes(rel)) throw new Error('Esa pista ya no está en el proyecto.');
    fs.rmSync(safeJoin(this.packDir(id), rel), { force: true });
    draft.launcherUi.music = { ...m, tracks: m.tracks.filter(t => t !== rel) };
    this.save(id, draft); return draft;
  }

  /** Imagen/GIF/vídeo de un elemento del diseño del menú: se copia a branding/layout/ y se devuelve su src. */
  addLayoutMedia(id: string, src: string): string {
    const ext = path.extname(src).toLowerCase();
    const stem = path.basename(src, ext).replace(/[^\w-]/g, '').slice(0, 40) || 'media';
    const rel = `branding/layout/${stem}-${Date.now()}${ext}`;
    const target = safeJoin(this.packDir(id), rel);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(src, target);
    this.setMeta(id, { dirty: true });
    return `pack:${rel}`;
  }

  /** Al guardar: fuera las cachés que entraron como overrides en importaciones antiguas (mapas, logs, descargas…). */
  private async pruneCacheOverrides(id: string): Promise<void> {
    const { draft } = this.load(id);
    const junk = draft.overrides.filter(o => isCachePath(o.path)); if (!junk.length) return;
    const dir = path.join(this.packDir(id), 'overrides');
    // Una carpeta de primer nivel que solo tiene caché se borra entera (más rápido que archivo por archivo).
    for (const top of new Set(junk.map(o => o.path.split('/')[0]))) {
      const all = draft.overrides.filter(o => o.path.split('/')[0] === top);
      if (all.every(o => isCachePath(o.path)) && junk.some(o => o.path.includes('/'))) await rmRetry(safeJoin(dir, top)).catch(() => {});
    }
    for (const o of junk) await fs.promises.rm(safeJoin(dir, o.path), { force: true }).catch(() => {});
    // Se vuelve a leer: mientras se borraba pudo llegar otro cambio (no se pisa).
    const fresh = this.load(id).draft;
    this.save(id, { ...fresh, overrides: fresh.overrides.filter(o => !isCachePath(o.path)) });
  }

  /** Al guardar: fuera los medios del diseño que ya no usa ningún elemento. */
  private pruneLayoutMedia(id: string): void {
    const dir = path.join(this.packDir(id), 'branding', 'layout'); if (!fs.existsSync(dir)) return;
    const ui = this.load(id).draft.launcherUi;
    const used = new Set([...mediaRefs(normalizeLayout(ui.layout)), ...mediaRefs(normalizeLayout(ui.loginLayout)), ...menuMediaRefs(normalizeMenuLayout(ui.menuLayout))]);
    for (const f of fs.readdirSync(dir)) if (!used.has(`pack:branding/layout/${f}`)) fs.rmSync(path.join(dir, f), { force: true });
  }

  /** Salir sin guardar. */
  /** Salir sin guardar: nunca falla (lo que no se pueda borrar ahora se limpia al arrancar). */
  discard(id: string): Promise<void> {
    return this.serial(id, async () => { await this.drop(this.workDir(id)); });
  }

  /** Cambios sin guardar: instancia nueva (salvo si sigue vacía, tal como se creó) o copia modificada.
   *  También cuenta una copia más nueva que lo guardado (un «Guardar» que no terminó en versiones anteriores). */
  isDirty(id: string): boolean {
    if (!fs.existsSync(this.workDir(id))) return false;
    if (!this.isSaved(id)) return !this.isBlank(id);
    const meta: Meta = readJson(path.join(this.workDir(id), 'builder.json'));
    if (meta.dirty === true) return true;
    try { return meta.updatedAt > readJson(path.join(this.savedDir(id), 'builder.json')).updatedAt; } catch { return false; }
  }

  /** Proyecto nuevo tal como se creó (sin ningún cambio ni archivo): no se guarda; al salir o al arrancar se descarta. */
  private isBlank(id: string): boolean {
    try {
      const w = this.workDir(id); const meta: Meta = readJson(path.join(w, 'builder.json'));
      if (!meta.blank || fs.readdirSync(path.join(w, 'pack')).join() !== 'pack.json') return false;
      if (this.gameModCount(id) > 0) return false;   // otro juego: los mods bajados viven en game-mods/<id>, no en el borrador
      const pack = fs.readFileSync(path.join(w, 'pack', 'pack.json'));
      // Decisión de Yahir (12 nov): cualquier cambio (también solo elegir loader o versión) ya cuenta y el proyecto se guarda.
      return meta.blank === sha1Text(pack);
    } catch { return false; }
  }
  /** Mods de otro juego bajados para este proyecto (game-mods/<id>/mods.json). */
  private gameModCount(id: string): number {
    try { return (readJson(path.join(this.root, 'game-mods', id, 'mods.json')).items ?? []).length; } catch { return 0; }
  }
  /** Quedan restos de mods de un proyecto con este id (p. ej. de uno descartado): ese id no se vuelve a usar. */
  leftoverGameMods(id: string): boolean { return fs.existsSync(path.join(this.root, 'game-mods', id)); }
  /** Id libre: ni guardado, ni abierto, ni con restos de mods de otro proyecto. */
  private taken(id: string): boolean { return fs.existsSync(this.savedDir(id)) || fs.existsSync(this.workDir(id)) || this.leftoverGameMods(id); }
  /** Lo que tiene ahora el proyecto nuevo cuenta como «vacío» (create y el IPC que le pone juego o plantilla). */
  markBlank(id: string): void {
    this.setMeta(id, { blank: sha1Text(fs.readFileSync(path.join(this.packDir(id), 'pack.json'))) });
  }

  /** Proyectos abiertos ahora (con copia de trabajo), el último tocado primero. */
  openIds(): string[] {
    const at = (id: string) => { try { return fs.statSync(path.join(this.drafts(), id, 'pack', 'pack.json')).mtimeMs; } catch { return -1; } };
    return fs.readdirSync(this.drafts()).filter(id => !id.startsWith(TRASH) && at(id) >= 0).sort((a, b) => at(b) - at(a));
  }
  /** Copias de trabajo con cambios (para avisar al cerrar la ventana). */
  dirtyIds(): string[] {
    return fs.readdirSync(this.drafts()).filter(id => !id.startsWith(TRASH) && this.isDirty(id));
  }

  /** Al arrancar: lo que quedó sin guardar en la sesión anterior (app cerrada o caída) se guarda en vez de perderse.
   *  Devuelve los nombres recuperados. Las copias sin cambios y los restos de la papelera se borran. */
  async recoverDrafts(): Promise<string[]> {
    const names: string[] = [];
    for (const id of fs.readdirSync(this.drafts())) {
      if (!id.startsWith(TRASH)) {
        try {
          if (this.isDirty(id)) { const name = this.load(id).draft.name; await this.commit(id); names.push(name || id); }
        } catch { continue; }   // dañada o en uso: se deja tal cual (nunca se borra trabajo)
      }
      await rmRetry(path.join(this.drafts(), id)).catch(() => {});
    }
    return names;
  }

  /** untitled: name es el de ejemplo; mientras no cambie y no haya archivos ni mods, el proyecto no se guarda. */
  create(name: string, untitled = false): string {
    const base = newDraft(name).id; let id = base;
    for (let n = 2; this.taken(id); n++) id = `${base}-${n}`;
    fs.mkdirSync(path.join(this.workDir(id), 'pack'), { recursive: true });
    const now = Date.now();
    writeJson(path.join(this.dir(id), 'builder.json'), { lastStep: 'brand', createdAt: now, updatedAt: now, ...(untitled ? { untitledName: name } : {}) } satisfies Meta);
    // El identificador del pack (carpeta del juego en %APPDATA% del jugador) = el de la instancia, que es único:
    // dos instancias "Nueva serie" no deben compartir carpeta ni pisarse el pack instalado.
    writeJson(path.join(this.packDir(id), 'pack.json'), { ...newDraft(name), id });
    this.markBlank(id);
    return id;
  }

  load(id: string): { draft: Draft; meta: Meta } { return this.loadFrom(this.dir(id)); }
  private loadFrom(dir: string): { draft: Draft; meta: Meta } {
    return { draft: normalizeDraft(readJson(path.join(dir, 'pack', 'pack.json'))), meta: readJson(path.join(dir, 'builder.json')) };
  }

  /** Escribe en la copia de trabajo; solo un pack.json distinto cuenta como cambio (cambiar de paso no). */
  save(id: string, draft: Draft, step?: StepId): void {
    const packPath = path.join(this.packDir(id), 'pack.json');
    const changed = !fs.existsSync(packPath) || fs.readFileSync(packPath, 'utf8') !== JSON.stringify(draft, null, 2);
    writeJson(packPath, draft);
    if (changed) this.rev.set(id, (this.rev.get(id) ?? 0) + 1);
    const metaPath = path.join(this.dir(id), 'builder.json'); const meta: Meta = readJson(metaPath);
    if (!step) { if (changed) writeJson(metaPath, { ...meta, dirty: true }); return; }
    const visited = meta.visited?.includes(step) ? meta.visited : [...(meta.visited ?? []), step];
    writeJson(metaPath, { ...meta, lastStep: step, visited, ...(changed ? { dirty: true } : {}) });
    // En qué paso va: también en lo guardado (Inicio lo muestra) sin tener que guardar todo el proyecto.
    // Si justo se está guardando (la carpeta cambia de sitio), no pasa nada: el guardado ya lleva el paso.
    try { if (this.isSaved(id)) { const p = path.join(this.savedDir(id), 'builder.json'); writeJson(p, { ...readJson(p), lastStep: step, visited }); } } catch { /* ver arriba */ }
  }

  /** Otras instancias cuyo pack usa este identificador (compartirían carpeta del juego en el PC del jugador). */
  packIdUsers(id: string, packId: string): string[] {
    return this.list().filter(i => i.id !== id && this.loadFrom(this.savedDir(i.id)).draft.id === packId).map(i => i.name);
  }

  /** Novedades: se editan sin abrir el proyecto (sin copiar GB). Se escriben en lo guardado y, si está abierto, también en
   *  la copia de trabajo, así «Guardar» no las pisa. No cuentan como cambio sin guardar. */
  news(id: string): Draft['news'] {
    if (!this.isSaved(id)) throw new Error(`No existe la instancia ${id}`);
    return this.loadFrom(this.savedDir(id)).draft.news ?? [];
  }
  setNews(id: string, news: Draft['news']): void {
    if (!this.isSaved(id)) throw new Error(`No existe la instancia ${id}`);
    for (const dir of [this.savedDir(id), this.workDir(id)]) {
      const p = path.join(dir, 'pack', 'pack.json'); if (!fs.existsSync(p)) continue;
      writeJson(p, { ...readJson(p), news });
    }
  }

  setMeta(id: string, patch: Partial<Meta>): void {
    const p = path.join(this.dir(id), 'builder.json'); writeJson(p, { ...readJson(p), ...patch });
  }

  /** Duplicar (menú «Más»): copia completa de lo guardado con nombre «(copia)», identificador propio (otra carpeta
   *  de juego para el jugador) y sin historial de publicación. */
  async duplicate(id: string, suffix: string): Promise<string> {
    if (!this.isSaved(id)) throw new Error(`No existe la instancia ${id}`);
    const { draft } = this.loadFrom(this.savedDir(id));
    const name = `${draft.name} ${suffix}`.slice(0, 80);
    const base = newDraft(name).id; let nid = base;
    for (let n = 2; this.taken(nid); n++) nid = `${base}-${n}`;
    await fs.promises.cp(this.savedDir(id), this.savedDir(nid), { recursive: true });
    const packPath = path.join(this.savedDir(nid), 'pack', 'pack.json');
    writeJson(packPath, { ...readJson(packPath), name, id: nid, updateUrl: null });
    const now = Date.now();
    writeJson(path.join(this.savedDir(nid), 'builder.json'), { lastStep: 'brand', createdAt: now, updatedAt: now } satisfies Meta);
    return nid;
  }

  /** Nube: leer y cambiar lo guardado sin abrir el proyecto (como las novedades). Si está abierto, también la copia de trabajo. */
  savedData(id: string): { draft: Draft; meta: Meta } { return this.loadFrom(this.savedDir(id)); }
  /** Ruta de una imagen de marca del proyecto guardado (para la ficha de Comunidad), o null si no hay. */
  savedBrandingPath(id: string, which: Branding): string | null {
    const rel = this.savedData(id).draft.launcherUi[which]; if (!rel) return null;
    const p = safeJoin(path.join(this.savedDir(id), 'pack'), rel); return fs.existsSync(p) ? p : null;
  }
  setSavedMeta(id: string, patch: Partial<Meta>): void {
    for (const dir of [this.savedDir(id), this.workDir(id)]) {
      const p = path.join(dir, 'builder.json'); if (fs.existsSync(p)) writeJson(p, { ...readJson(p), ...patch });
    }
  }
  patchSavedDraft(id: string, fn: (d: Draft) => Draft): void {
    for (const dir of [this.savedDir(id), this.workDir(id)]) {
      const p = path.join(dir, 'pack', 'pack.json'); if (fs.existsSync(p)) writeJson(p, normalizeDraft(fn(normalizeDraft(readJson(p)))));
    }
  }

  /** Archivos de branding/ de lo guardado (logo, fondo, música, medios del menú): lo que se sincroniza con la nube. */
  savedBranding(id: string): { rel: string; abs: string }[] {
    const base = path.join(this.savedDir(id), 'pack'); const out: { rel: string; abs: string }[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) walk(abs); else if (e.isFile()) out.push({ rel: path.relative(base, abs).split(path.sep).join('/'), abs });
      }
    };
    walk(path.join(base, 'branding'));
    return out;
  }

  /** Archivo que cambió en el celular: se escribe en lo guardado y en la copia de trabajo si está abierta. */
  writeSavedFile(id: string, rel: string, data: Buffer): void {
    for (const dir of [this.savedDir(id), this.workDir(id)]) {
      if (!fs.existsSync(path.join(dir, 'pack'))) continue;
      const target = safeJoin(path.join(dir, 'pack'), rel);
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, data);
    }
  }

  /** Proyecto que llegó de la nube (creado en el celular): se crea y se guarda directamente. */
  async createSaved(name: string, fn: (d: Draft) => Draft, meta: Partial<Meta>): Promise<string> {
    const id = this.create(name);
    this.save(id, normalizeDraft(fn(this.load(id).draft)));
    await this.commit(id);
    this.setSavedMeta(id, meta);
    await this.drop(this.workDir(id));
    return id;
  }

  /** Carpeta de lo guardado (menú «Más» → Abrir carpeta). */
  savedPath(id: string): string {
    if (!this.isSaved(id)) throw new Error(`No existe la instancia ${id}`);
    return this.savedDir(id);
  }

  remove(id: string): Promise<void> {
    return this.serial(id, async () => {
      for (const d of [this.workDir(id), this.savedDir(id), path.dirname(this.testGameDir(id))]) await this.drop(d);
    });
  }

  /** incompatible: jars que declaran otro loader u otra versión de Minecraft (se añaden igual, solo se avisa). */
  async addFiles(id: string, kind: FileKind, paths: string[]): Promise<{ draft: Draft; rejected: string[]; incompatible: Incompatible[] }> {
    const { draft } = this.load(id); const field = KIND_FIELD[kind]; const rejected: string[] = [];
    const incompatible: Incompatible[] = [];
    fs.mkdirSync(path.join(this.packDir(id), kind), { recursive: true });
    for (const p of paths) {
      const name = path.basename(p);
      if (!acceptFile(kind, name)) { rejected.push(name); continue; }
      const rel = `${kind}/${name}`; const target = safeJoin(this.packDir(id), rel);
      fs.copyFileSync(p, target);
      if (kind === 'mods') {
        const meta = readModMeta(target); const reason = checkModCompat(meta, draft.minecraft, draft.loader.type);
        if (reason) incompatible.push({ file: name, reason, minecraft: meta.minecraft });
      }
      const entry = { source: 'embedded' as const, file: rel, sha1: await sha1File(target) };
      draft[field] = [...draft[field].filter(f => f.file !== rel), entry];
    }
    this.save(id, draft); return { draft, rejected, incompatible };
  }

  removeFile(id: string, kind: FileKind, file: string): Draft {
    if (!file.startsWith(`${kind}/`) || file.includes('..')) throw new Error(`Ruta fuera de ${kind}: ${file}`);
    const target = safeJoin(this.packDir(id), file);
    const { draft } = this.load(id); const field = KIND_FIELD[kind];
    draft[field] = forgetDep(draft[field].filter(f => f.file !== file), file); fs.rmSync(target, { force: true });
    this.save(id, draft); return draft;
  }

  addEntries(id: string, entries: PackFile[]): Draft {
    const { draft } = this.load(id);
    for (const e of entries) {
      const field = KIND_FIELD[e.file.split('/')[0] as FileKind];
      if (!field) throw new Error(`Ruta sin carpeta de contenido: ${e.file}`);
      draft[field] = [...draft[field].filter(f => f.file !== e.file), e];
    }
    this.save(id, draft); return draft;
  }

  async addOverrideTree(id: string, srcDir: string, prefix: string, only: (rel: string) => boolean = () => true): Promise<{ draft: Draft; count: number }> {
    const added: { path: string; sha1: string }[] = [];
    for (const rel of walkFiles(srcDir).filter(only)) {
      const p = prefix ? `${prefix}/${rel}` : rel; const target = safeJoin(this.packDir(id), `overrides/${p}`);
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(path.join(srcDir, rel), target);
      added.push({ path: p, sha1: await sha1File(target) });
    }
    const { draft } = this.load(id); const paths = new Set(added.map(a => a.path));
    draft.overrides = [...draft.overrides.filter(o => !paths.has(o.path)), ...added].sort((a, b) => a.path.localeCompare(b.path));
    this.save(id, draft); return { draft, count: added.length };
  }

  /** Rutas de overrides que ya existen en el pack (para pedir confirmación antes de sobrescribir). */
  overrideConflicts(id: string, plan: ConfigPlan): string[] {
    const have = new Set(this.load(id).draft.overrides.map(o => o.path));
    return plan.items.map(i => i.rel).filter(r => have.has(r));
  }

  /** Copia a overrides/ lo planificado; con overwrite=false las rutas que ya existían se dejan como estaban. */
  async addConfigs(id: string, plan: ConfigPlan, overwrite: boolean): Promise<{ draft: Draft; count: number; skipped: string[] }> {
    const conflicts = new Set(overwrite ? [] : this.overrideConflicts(id, plan));
    const added: { path: string; sha1: string }[] = [];
    for (const { src, rel } of plan.items) {
      if (conflicts.has(rel)) continue;
      const target = safeJoin(this.packDir(id), `overrides/${rel}`);
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(src, target);
      added.push({ path: rel, sha1: await sha1File(target) });
    }
    const { draft } = this.load(id); const paths = new Set(added.map(a => a.path));
    draft.overrides = [...draft.overrides.filter(o => !paths.has(o.path)), ...added].sort((a, b) => a.path.localeCompare(b.path));
    this.save(id, draft); return { draft, count: added.length, skipped: [...plan.skipped, ...conflicts] };
  }

  removeOverride(id: string, rel: string): Draft {
    const { draft } = this.load(id);
    if (!draft.overrides.some(o => o.path === rel)) throw new Error(`No está en el pack: ${rel}`);
    fs.rmSync(safeJoin(this.packDir(id), `overrides/${rel}`), { force: true });
    draft.overrides = draft.overrides.filter(o => o.path !== rel); this.save(id, draft); return draft;
  }

  removeOverrides(id: string, prefix: string): Draft {
    const { draft } = this.load(id);
    draft.overrides = draft.overrides.filter(o => !o.path.startsWith(`${prefix}/`));
    fs.rmSync(safeJoin(this.packDir(id), `overrides/${prefix}`), { recursive: true, force: true });
    this.save(id, draft); return draft;
  }

  setBranding(id: string, which: Branding, png: Buffer): Draft {
    const rel = `branding/${which}.png`; const target = safeJoin(this.packDir(id), rel);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, png);
    return this.useBranding(id, which, rel);
  }

  /** Fondo en vídeo (MP4/WebM): se copia tal cual. */
  setBrandingFile(id: string, which: Branding, src: string): Draft {
    const rel = `branding/${which}${path.extname(src).toLowerCase()}`; const target = safeJoin(this.packDir(id), rel);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(src, target);
    return this.useBranding(id, which, rel);
  }

  private useBranding(id: string, which: Branding, rel: string): Draft {
    const { draft } = this.load(id); const old = draft.launcherUi[which];
    if (old && old !== rel) fs.rmSync(safeJoin(this.packDir(id), old), { force: true });
    draft.launcherUi[which] = rel; this.save(id, draft);
    // Misma ruta (otra imagen con el mismo nombre): el pack.json no cambia, pero el archivo sí.
    this.setMeta(id, { dirty: true });
    return draft;
  }

  clearBranding(id: string, which: Branding): Draft {
    const { draft } = this.load(id); const rel = draft.launcherUi[which];
    if (rel) fs.rmSync(safeJoin(this.packDir(id), rel), { force: true });
    delete draft.launcherUi[which]; this.save(id, draft); return draft;
  }

  brandingDataUrl(id: string, which: Branding, dir?: string): string | undefined {
    dir ??= this.dir(id);
    const rel = this.loadFrom(dir).draft.launcherUi[which]; if (!rel) return undefined;
    const p = safeJoin(path.join(dir, 'pack'), rel); if (!fs.existsSync(p)) return undefined;
    // Un vídeo no cabe en un data: URL: se sirve por el protocolo lp-asset (con Range).
    return /\.(mp4|webm)$/i.test(rel) ? `lp-asset://${id}/${rel}` : 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  }
}

/** Copia src → dst. Un archivo igual (mismo tamaño y fecha) al de `same` se enlaza (hard link) en vez de copiarse:
 *  el guardado automático no vuelve a copiar cientos de MB de mods y configs que no cambiaron. */
async function copyTree(src: string, dst: string, same: string): Promise<void> {
  await fs.promises.mkdir(dst, { recursive: true });
  for (const e of await fs.promises.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name), o = path.join(same, e.name);
    if (e.isDirectory()) { await copyTree(s, d, o); continue; }
    if (!e.isFile()) continue;
    const [a, b] = await Promise.all([fs.promises.stat(s), fs.promises.stat(o).catch(() => null)]);
    if (b?.isFile() && a.size === b.size && Math.floor(a.mtimeMs) === Math.floor(b.mtimeMs))
      try { await fs.promises.link(o, d); continue; } catch { /* otro disco o sin enlaces: se copia */ }
    await fs.promises.copyFile(s, d); await fs.promises.utimes(d, a.atime, a.mtime);
  }
}

export type ConfigPlan = { items: { src: string; rel: string }[]; skipped: string[] };

/**
 * Archivos y carpetas elegidos → rutas dentro de la instancia, respetando la estructura de carpetas.
 * base 'config': todo va bajo config/ (una carpeta llamada "config" se funde con ella, no queda config/config).
 * base '': raíz de la instancia (p. ej. optionsshaders.txt o defaultconfigs/). mods/, resourcepacks/, shaderpacks/
 * y options.txt se omiten: tienen su propio paso.
 */
export function planConfigImport(paths: string[], base: 'config' | ''): ConfigPlan {
  const plan: ConfigPlan = { items: [], skipped: [] };
  const join = (...p: string[]) => p.filter(Boolean).join('/');
  const push = (src: string, rel: string) => {
    if (kindOfPath(rel) !== 'override') plan.skipped.push(rel); else plan.items.push({ src, rel });
  };
  for (const p of paths) {
    const name = path.basename(p);
    if (fs.statSync(p).isDirectory()) {
      const prefix = base === 'config' && name.toLowerCase() === 'config' ? 'config' : join(base, name);
      for (const rel of walkFiles(p)) push(path.join(p, rel), join(prefix, rel));
    } else push(p, join(base, name));
  }
  const seen = new Map(plan.items.map(i => [i.rel, i])); plan.items = [...seen.values()];
  return plan;
}

/** Si eligen la carpeta del juego (.minecraft) en vez de config/, usar su config/. */
export function resolveConfigDir(dir: string): string {
  return path.basename(dir).toLowerCase() !== 'config' && fs.existsSync(path.join(dir, 'config')) ? path.join(dir, 'config') : dir;
}

/** "Probar" reutiliza la carpeta de juego: forzar la ruta de instalación (borra mods quitados, reaplica opciones). */
export function invalidateTestInstall(gameDir: string): void {
  const p = path.join(gameDir, '.lp-installed.json'); if (!fs.existsSync(p)) return;
  writeJson(p, { ...readJson(p), packVersion: '' });
}

/** Invalida solo si el pack cambió desde la última prueba: repetir "Probar" sin cambios usa la ruta rápida (sin red). */
export function prepareTestInstall(gameDir: string, pack: unknown): void {
  const hash = crypto.createHash('sha1').update(JSON.stringify(pack)).digest('hex');
  const p = path.join(gameDir, '.lp-builder-pack.sha1');
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === hash) return;
  invalidateTestInstall(gameDir);
  fs.mkdirSync(gameDir, { recursive: true }); fs.writeFileSync(p, hash);
}
