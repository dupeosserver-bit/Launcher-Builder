import fs from 'node:fs'; import path from 'node:path';
import AdmZip from 'adm-zip';

/** DataVersion de Minecraft (la que va en «version:» de options.txt). Sin esa línea el juego cree que el archivo
 *  es de antes de 1.13: OptionsKeyLwjgl3Fix hace parseInt de «key.keyboard.h», truena y Minecraft descarta TODO
 *  options.txt (teclas, resource packs, guiScale…). Valores leídos de los client.jar (version.json → world_version)
 *  o los conocidos de cada versión. */
const KNOWN: [string, number][] = [
  ['1.13', 1519], ['1.13.2', 1631], ['1.14.4', 1976], ['1.15.2', 2230], ['1.16.5', 2586], ['1.17.1', 2730],
  ['1.18.2', 2975], ['1.19.2', 3120], ['1.19.4', 3337], ['1.20.1', 3465], ['1.20.4', 3700], ['1.20.6', 3839],
  ['1.21', 3953], ['1.21.1', 3955], ['1.21.8', 4440], ['1.21.10', 4556], ['1.21.11', 4671],
  ['26.1', 4786], ['26.2', 4903], ['26.3', 5023],
];
const parts = (v: string) => /^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null;
const cmp = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; }
  return 0;
};

/** La DataVersion de esa versión; si no está en la tabla, la de la versión conocida anterior (una menor solo hace
 *  que Minecraft corra conversiones que no cambian nada; una mayor se saltaría las que sí hacen falta).
 *  Antes de 1.13 (teclas con números) o versiones raras (snapshots): undefined. */
export function knownDataVersion(mc: string): number | undefined {
  const v = parts(mc); if (!v) return undefined;
  let best: number | undefined;
  for (const [k, n] of KNOWN) if (cmp(parts(k)!, v) <= 0) best = n;
  return best;
}

/** La DataVersion exacta del client.jar instalado (versions/<mc>/<mc>.jar); si no se puede leer, la de la tabla. */
export function minecraftDataVersion(gameDir: string, mc: string): number | undefined {
  try {
    const jar = path.join(gameDir, 'versions', mc, `${mc}.jar`);
    if (fs.existsSync(jar)) {
      const e = new AdmZip(jar).getEntry('version.json');
      const n = e ? Number(JSON.parse(e.getData().toString('utf8')).world_version) : NaN;
      if (Number.isInteger(n) && n > 0) return n;
    }
  } catch { /* jar dañado: la tabla */ }
  return knownDataVersion(mc);
}
