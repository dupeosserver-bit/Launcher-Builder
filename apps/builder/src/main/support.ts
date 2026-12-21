// Ayuda → «Copiar diagnóstico»: un texto corto para mandar a soporte. Nunca lleva llaves, correos ni contraseñas:
// de las conexiones solo dice si están puestas, y todo pasa por redact() (la carpeta del usuario sale como «~»).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { redact } from './log';

export type DiagInfo = {
  version: string; os: string; arch: string; lang: string; dataDir: string; isolated: boolean;
  java: string[]; games: string[]; minecraft: boolean;
  conn: { curseforge: boolean; nexus: boolean; microsoft: boolean; supabase: boolean };
  /** Proyecto abierto (o el último editado). */
  project?: DiagProject | null;
  log: string[];
};
export type DiagProject = { open: boolean; game: string; loader?: string; loaderVersion?: string; minecraft?: string; mods: number };

const ES = { system: 'Sistema', lang: 'idioma', data: 'Carpeta de datos', java: 'Java del Builder', noJava: 'ninguna bajada todavía',
  mc: 'Minecraft Java instalado', games: 'Juegos detectados', none: 'ninguno', conn: 'Conexiones (solo si están puestas)',
  log: 'Últimas líneas del registro', yes: 'sí', no: 'no', projOpen: 'Proyecto abierto', projLast: 'Último proyecto', mods: 'mods', mcv: 'Minecraft' };
const EN: typeof ES = { system: 'System', lang: 'language', data: 'Data folder', java: 'Builder Java', noJava: 'none downloaded yet',
  mc: 'Minecraft Java installed', games: 'Detected games', none: 'none', conn: 'Connections (only whether they are set)',
  log: 'Last log lines', yes: 'yes', no: 'no', projOpen: 'Open project', projLast: 'Last project', mods: 'mods', mcv: 'Minecraft' };

/** En español si la app está en español; si no, en inglés (lo lee quien da soporte). */
export function diagnosticsText(d: DiagInfo): string {
  const w = d.lang.startsWith('es') ? ES : EN; const yn = (b: boolean) => (b ? w.yes : w.no);
  return redact([
    `Launcher Builder ${d.version}`,
    `${w.system}: ${d.os} (${d.arch}) · ${w.lang} ${d.lang}`,
    `${w.data}: ${d.dataDir}${d.isolated ? ' (LB_DATA_DIR)' : ''}`,
    `${w.java}: ${d.java.length ? d.java.join(', ') : w.noJava}`,
    `${w.mc}: ${yn(d.minecraft)}`,
    `${w.games}: ${d.games.length ? d.games.join(', ') : w.none}`,
    ...(d.project ? [`${d.project.open ? w.projOpen : w.projLast}: ${[d.project.game, d.project.minecraft != null ? `${w.mcv} ${d.project.minecraft || '—'}` : '',
      d.project.loader ? `${d.project.loader}${d.project.loaderVersion ? ' ' + d.project.loaderVersion : ''}` : '', `${w.mods} ${d.project.mods}`].filter(Boolean).join(' · ')}`] : []),
    `${w.conn}: CurseForge ${yn(d.conn.curseforge)} · Nexus ${yn(d.conn.nexus)} · Microsoft ${yn(d.conn.microsoft)} · Supabase ${yn(d.conn.supabase)}`,
    '',
    `${w.log} (${d.log.length}):`,
    ...d.log,
  ].join('\n'));
}

/** Versiones de Java que el Builder ya bajó (carpetas de javaDir con su javaw.exe). */
export function javaRuntimes(javaDir: string): string[] {
  try { return fs.readdirSync(javaDir).filter(n => fs.existsSync(path.join(javaDir, n, 'bin', 'javaw.exe'))); } catch { return []; }
}

export const osName = () => `${os.version?.() || os.type()} ${os.release()}`;
