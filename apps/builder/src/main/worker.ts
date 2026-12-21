// Tareas pesadas del Builder (comprimir el .exe, exportar, importar modpacks, copiar mods) en un proceso aparte:
// mientras trabajan, la ventana sigue respondiendo. Mensajes: {id, task, args} → {id, progress} … {id, result | error}.
import * as core from '@lp/core';
import { InstanceStore } from './instances';
import { importModpack, importFolder } from './importer';
import { planModpackUpdate, applyModpackUpdate, cancelModpackUpdate, undoModpackUpdate, type UpdateOptions } from './modpackUpdate';
import type { FileKind } from '../shared/draft';
import { fetchSlimList } from './thunderstore';

type Send = (p: unknown) => void;
const clients = (key: string) => ({ modrinth: new core.Modrinth(), curseforge: () => new core.CurseForge(key) });

const TASKS: Record<string, (send: Send, ...a: any[]) => Promise<unknown>> = {
  fillEmbeddedSha1: (_s, packDir: string) => core.fillEmbeddedSha1(packDir),
  exportLauncher: (_s, tpl: string, packDir: string, out: string) => core.exportLauncher(tpl, packDir, out).then(() => null),
  exportModpack: (send, format: core.ModpackFormat, packDir: string, out: string, cacheDirs: string[]) =>
    core.exportModpack(format, packDir, out, { cacheDirs, onProgress: (label, done, total) => send({ stage: 'files', label, done, total }) }),
  buildUpdateFolder: (_s, packDir: string, outDir: string) => core.buildUpdateFolder(packDir, outDir).then(m => m.files.length),
  importModpack: (send, root: string, file: string, key: string, intoId?: string) => importModpack(new InstanceStore(root), file, clients(key),
    (label, done, total) => send({ stage: 'import', label, done, total }), intoId),
  importFolder: (_s, root: string, id: string, dir: string) => importFolder(new InstanceStore(root), id, dir),
  // 0.2.37: instancia de Mexicanland Launcher → proyecto nuevo (la ruta ya se validó en el proceso principal).
  importFolderNew: async (_s, root: string, name: string, dir: string) => {
    const store = new InstanceStore(root); const id = store.create(name);
    try { const r = await importFolder(store, id, dir); return { id, warnings: r.warnings }; } catch (e) { await store.remove(id); throw e; }
  },
  addFiles: (_s, root: string, id: string, kind: FileKind, paths: string[]) => new InstanceStore(root).addFiles(id, kind, paths),
  // «Actualizar desde modpack…» (modpackUpdate.ts): preparar y comparar → aplicar / cancelar → deshacer.
  modpackUpdatePlan: (send, root: string, id: string, file: string, key: string) => planModpackUpdate(new InstanceStore(root), id, file, clients(key),
    (label, done, total) => send({ stage: 'import', label, done, total })),
  modpackUpdateApply: (_s, root: string, id: string, token: string, opts: UpdateOptions) => applyModpackUpdate(root, new InstanceStore(root), id, token, opts),
  modpackUpdateCancel: async (_s, token: string) => cancelModpackUpdate(token),
  // 0.2.36: la lista de Thunderstore (R.E.P.O. = 35 MB) se baja y se recorta aquí, no en el proceso de la ventana.
  tsList: (_s, community: string) => fetchSlimList(community),
  modpackUpdateUndo: (_s, root: string, id: string, stamp: string) => undoModpackUpdate(root, new InstanceStore(root), id, stamp),
};

process.parentPort.on('message', async e => {
  const { id, task, args } = e.data as { id: number; task: string; args: unknown[] };
  const send: Send = p => process.parentPort.postMessage({ id, progress: p });
  try {
    const run = TASKS[task]; if (!run) throw new Error(`Tarea desconocida: ${task}`);
    process.parentPort.postMessage({ id, result: await run(send, ...args) });
  } catch (err) { process.parentPort.postMessage({ id, error: (err as Error).message }); }
});
