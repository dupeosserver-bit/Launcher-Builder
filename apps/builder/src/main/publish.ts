// Publicar: el .exe nuevo se arma con otro nombre y solo reemplaza al anterior si todo lo demás salió bien
// (carpeta update/, firma y subida al VPS). Si algo falla, queda el .exe de antes y no un .exe a medias.
import fs from 'node:fs'; import path from 'node:path';

export async function stageExe<T>(finalExe: string, build: (tmpExe: string) => Promise<void>, rest: () => Promise<T>): Promise<T> {
  const tmp = path.join(path.dirname(finalExe), `.${path.basename(finalExe)}.${process.pid}.tmp`);
  try {
    await build(tmp);
    const r = await rest();
    fs.renameSync(tmp, finalExe);
    return r;
  } finally { fs.rmSync(tmp, { force: true }); }
}
