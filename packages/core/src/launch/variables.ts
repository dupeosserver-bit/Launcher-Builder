// Variables para lanzar el juego: argumentos de Java y variables de entorno, del creador (pack) y del jugador
// (player.json). Puro: lo usan el renderer (validar al escribir) y launchGame.

export const isEnvName = (k: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k);
const clean = (s: string) => !/[\r\n\0]/.test(s);

/** Lo del jugador va después: un -Xmx o una variable repetida del jugador gana a la del creador. */
export function mergeVariables(pack: { javaArgs: string[]; env: Record<string, string> },
  player?: { javaArgs?: string[]; env?: Record<string, string> }): { javaArgs: string[]; env: Record<string, string> } {
  const javaArgs = [...pack.javaArgs, ...(player?.javaArgs ?? [])].map(a => a.trim()).filter(a => a && clean(a));
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...pack.env, ...(player?.env ?? {}) })) if (isEnvName(k) && clean(v)) env[k] = v;
  return { javaArgs, env };
}

/** PC con poca RAM (8 GB o menos; os.totalmem da un poco menos de lo que dice la etiqueta). */
export const LOW_RAM_MB = 8704;

/** Argumentos de Java recomendados para jugar (G1 de cliente, pausas cortas). Se usan si el creador no puso los suyos. */
export const RECOMMENDED_JAVA_ARGS: readonly string[] = Object.freeze([
  '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=50', '-XX:+UnlockExperimentalVMOptions',
  '-XX:+DisableExplicitGC', '-XX:+AlwaysPreTouch', '-XX:G1NewSizePercent=30', '-XX:G1MaxNewSizePercent=40',
  '-XX:G1HeapRegionSize=8M', '-XX:G1ReservePercent=20', '-XX:G1HeapWastePercent=5', '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=15', '-XX:G1MixedGCLiveThresholdPercent=90', '-XX:G1RSetUpdatingPauseTimePercent=5',
  '-XX:SurvivorRatio=32', '-XX:+PerfDisableSharedMem', '-XX:MaxTenuringThreshold=1', '-Dfile.encoding=UTF-8']);

/** -Xmx/-Xms del creador: la RAM ya va con su tope por PC (launchMemory); repetirla en los argumentos se lo saltaría. */
const isHeapArg = (a: string) => /^-Xm[xs]/i.test(a.trim());

/** Variables con las que se abre el juego: sin argumentos del creador van los recomendados; en PCs de 8 GB o menos se
 *  quita -XX:+AlwaysPreTouch (toca toda la RAM al abrir y Windows empieza a usar el disco). Los -Xmx/-Xms del jugador sí valen. */
export function gameVariables(pack: { javaArgs: string[]; env: Record<string, string> },
  player: { javaArgs?: string[]; env?: Record<string, string> } | undefined, totalMb: number) {
  const creator = pack.javaArgs.filter(a => !isHeapArg(a));
  const own = creator.some(a => a.trim());
  const v = mergeVariables({ ...pack, javaArgs: own ? creator : [...RECOMMENDED_JAVA_ARGS] }, player);
  return totalMb <= LOW_RAM_MB ? { ...v, javaArgs: v.javaArgs.filter(a => a !== '-XX:+AlwaysPreTouch') } : v;
}
