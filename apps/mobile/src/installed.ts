// «Ya instalado» en el celular: la misma regla del Builder (ids propios + links de la otra página) y, para los archivos de
// CurseForge que la PC todavía no enlazó, se pregunta a Modrinth por su sha1 (una vez por archivo y sesión).
import { useEffect, useMemo, useState } from 'react';
import type { PackFile } from '../../../packages/core/src/pack/schema';
import { needsModrinthLink, withModrinthLinks } from '../../../packages/core/src/mods/alreadyAdded';
import { modrinthBySha1 } from './sources';

const found = new Map<string, string | null>();   // sha1 → proyecto de Modrinth (null = no está allí)

/** La lista con `links.modrinth` puesto en los que Modrinth reconoce por sha1. */
export function useModrinthLinks(files: PackFile[]): PackFile[] {
  const todo = needsModrinthLink(files).filter(f => !found.has(f.sha1)).map(f => f.sha1);
  const [tick, setTick] = useState(0);
  const want = todo.join(',');
  useEffect(() => {
    if (!todo.length) return; let live = true;
    modrinthBySha1(todo).then(r => { for (const h of todo) found.set(h, r[h]?.projectId ?? null); if (live) setTick(n => n + 1); }).catch(() => { /* sin red: solo por id y nombre */ });
    return () => { live = false; };
  }, [want]);
  return useMemo(() => withModrinthLinks(files, Object.fromEntries([...found].filter(([, v]) => v).map(([k, v]) => [k, { projectId: v! }]))), [files, tick]);
}
