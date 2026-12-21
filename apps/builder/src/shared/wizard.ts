import type { Draft } from './draft';
import { PACK_VERSION_RE } from '@lp/core/src/pack/schema';
import { loaderTooOld } from '@lp/core/src/versions/recommend';

/** Avance del asistente: el paso actual cuenta como hecho (paso 12 de 12 = 100 %). */
export const progressPct = (index: number, total: number, finished = false): number =>
  finished || !total ? 100 : Math.round(((index + 1) / total) * 100);

/** Pasos ya abiertos. Proyectos de antes (sin la lista): los anteriores al último paso en que quedó. */
export function initialVisited(meta: { visited?: StepId[]; lastStep: StepId }, steps: StepId[]): StepId[] {
  if (meta.visited) return meta.visited;
  return steps.slice(0, Math.max(steps.indexOf(meta.lastStep), 0) + 1);
}

export type StepId = 'brand' | 'style' | 'layout' | 'software' | 'version' | 'mods' | 'packs' | 'configs' | 'game' | 'ram' | 'menu' | 'export';
// El título de cada paso es la clave de traducción steps.<id>.
export const STEPS: { id: StepId }[] = (['brand', 'style', 'layout', 'software', 'version', 'mods', 'packs', 'configs', 'game', 'ram', 'menu', 'export'] as StepId[]).map(id => ({ id }));

/** Pasos de otros juegos (no Minecraft): solo el nombre y los mods (elegir, bajar, poner en el juego y quitarlos).
 *  El .exe del jugador todavía es solo para Minecraft, así que no hay estilo, menú ni exportar. */
export const gameSteps: StepId[] = ['brand', 'mods'];
/** Minecraft: siempre los mismos pasos (con Vanilla el paso Mods explica que necesita un loader): el total no cambia a medio camino. */
export const visibleSteps = (d: Draft): StepId[] => (d.game ?? 'minecraft') !== 'minecraft' ? gameSteps : STEPS.map(s => s.id);

/** Listas largas de versiones (104 de Minecraft, 255 de Fabric): filtro por texto y «solo estables».
 *  La versión elegida siempre se queda en la lista (si no, el desplegable mostraría otra). */
export function filterVersions<T extends { version: string; stable?: boolean }>(list: T[], q: string, onlyStable: boolean, keep?: string): T[] {
  const s = q.trim().toLowerCase();
  return list.filter(v => v.version === keep || ((!onlyStable || v.stable !== false) && (!s || v.version.toLowerCase().includes(s))));
}

/** Problemas del paso como claves de traducción (validate.*; reciben { count: nº de mods }). */
export function validateStep(step: StepId, d: Draft): string[] {
  const e: string[] = [];
  if (step === 'brand') {
    if (!d.name.trim()) e.push('validate.name');
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(d.id)) e.push('validate.id');
    if (!/^#[0-9a-fA-F]{6}$/.test(d.launcherUi.accentColor)) e.push('validate.color');
    if (!PACK_VERSION_RE.test(d.packVersion)) e.push('validate.packVersion');
  }
  // Redes sociales del menú: solo enlaces https (el launcher los abre en el navegador).
  if (step === 'layout' && (d.launcherUi.socials ?? []).some(s => !/^https:\/\/[^\s]+$/.test(s.url))) e.push('validate.socialUrl');
  if (step === 'software' && d.loader.type === 'vanilla' && d.mods.length)
    e.push('validate.vanillaMods');
  if (step === 'version' && (d.game ?? 'minecraft') === 'minecraft') {
    if (!d.minecraft) e.push('validate.mc');
    // NeoForge en 1.19.2 (o Fabric antes de 1.14): no hay versión que elegir; se pide cambiar de loader o de versión.
    else if (d.loader.type !== 'vanilla' && !d.loader.version) e.push(loaderTooOld(d.loader.type, d.minecraft) ? 'flujo.loaderTooOld' : 'validate.loader');
  }
  if (step === 'ram') {
    if (d.memory.minMb < 512) e.push('validate.ramMin');
    if (d.memory.maxMb < 1024) e.push('validate.ramMax');
    if (d.memory.maxMb < d.memory.minMb) e.push('validate.ramOrder');
  }
  // http solo en local (pruebas): por http un atacante en la red podría empujar mods a los jugadores.
  if (step === 'export' && d.updateUrl && !/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/)\S+\.json(\?\S*)?$/i.test(d.updateUrl))
    e.push('validate.updateUrl');
  return e;
}
