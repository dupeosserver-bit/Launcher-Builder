import type { ChildProcess } from 'node:child_process';
import os from 'node:os';
import { launch } from '@xmcl/core';
import type { Pack } from '../pack/schema';
import { LogTail, isEarlyCrash } from './crash';
import { gameVariables } from './variables';
import { joinOptions } from '../server/address';

export type Session = { name: string; uuid: string; accessToken: string; userType: 'msa' | 'offline' };
export type Exit = { code: number | null; earlyCrash: boolean; tail: string[] };

/** Resuelve al salir el juego; si Java ni siquiera arranca ('error'), resuelve como crash en vez de colgar. */
export function watchProcess(proc: Pick<ChildProcess, 'on'> & Partial<Pick<ChildProcess, 'stdout' | 'stderr'>>, start: number): Promise<Exit> {
  const tail = new LogTail();
  proc.stdout?.on('data', d => tail.push(String(d)));
  proc.stderr?.on('data', d => tail.push(String(d)));
  return new Promise<Exit>(res => {
    proc.on('error', (e: Error) => { tail.push(`No se pudo iniciar Java: ${e.message}\n`); res({ code: null, earlyCrash: true, tail: tail.lines() }); });
    proc.on('exit', (code: number | null) => res({ code, earlyCrash: isEarlyCrash(code, Date.now() - start), tail: tail.lines() }));
  });
}

/** RAM total de la PC en MB. LP_FAKE_RAM_MB la simula (pruebas). */
export function totalRamMb(): number {
  const fake = Number(process.env.LP_FAKE_RAM_MB);
  return Number.isFinite(fake) && fake > 0 ? Math.floor(fake) : Math.floor(os.totalmem() / 1048576);
}

export type LaunchInput = { gameDir: string; javaPath: string; versionId: string; session: Session;
  player?: { javaArgs?: string[]; env?: Record<string, string> }; windowSize?: string; server?: string; totalMb?: number };

/** Opciones para xmcl (sin lanzar nada; las pruebas generan con ellas el comando de Java).
 *  La RAM es la de pack.memory (el launcher ya la ajustó con launchMemory). */
export function launchOptions(pack: Pack, o: LaunchInput) {
  // Tamaño de ventana elegido por el jugador (Parámetros → Juego): «1280x720» o «fullscreen».
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(o.windowSize ?? '');
  const resolution = o.windowSize === 'fullscreen' ? { fullscreen: true } : m ? { width: Number(m[1]), height: Number(m[2]) } : undefined;
  const vars = gameVariables(pack, o.player, o.totalMb ?? totalRamMb());
  return {
    gamePath: o.gameDir, javaPath: o.javaPath, version: o.versionId,
    minMemory: Math.min(pack.memory.minMb, pack.memory.maxMb), maxMemory: pack.memory.maxMb, extraJVMArgs: vars.javaArgs,
    extraExecOption: { env: { ...process.env, ...vars.env } },
    accessToken: o.session.accessToken, userType: o.session.userType === 'msa' ? 'msa' : 'legacy',
    gameProfile: { id: o.session.uuid.replace(/-/g, ''), name: o.session.name },
    launcherName: pack.name, launcherBrand: 'lp', ...(resolution ? { resolution } : {}),
    ...(o.server ? joinOptions(pack.minecraft, o.server) : {}),
  };
}

/** player: argumentos de Java y variables de entorno propios del jugador (se suman a los del pack; sin los del creador van
 *  los recomendados, RECOMMENDED_JAVA_ARGS). server: entrar directo a ese servidor al abrir (Quick Play en 1.20+, --server/--port en versiones viejas). */
export async function launchGame(pack: Pack, o: LaunchInput) {
  const start = Date.now();
  const proc = await launch(launchOptions(pack, o) as any);
  return { exited: watchProcess(proc, start) };
}
