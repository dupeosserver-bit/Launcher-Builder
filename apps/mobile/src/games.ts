// Juegos en el celular: el mismo catálogo del Builder (sin red, así «Más juegos…» nunca sale vacío).
// Desde el celular se ven los mods y se guardan en el proyecto; bajarlos y ponerlos en el juego se hace en la PC.
import { ALL_GAMES, BEDROCK, FEATURED, MINECRAFT, SOURCE_NAME, type GameInfo } from '../../builder/src/shared/games';

export type PhoneSource = 'modrinth' | 'curseforge' | 'nexus' | 'thunderstore';
export { ALL_GAMES, BEDROCK, MINECRAFT, SOURCE_NAME, type GameInfo };

/** Arriba siempre: Minecraft (Java), Bedrock y los juegos pedidos primero. */
export const TOP_GAMES: GameInfo[] = [MINECRAFT, BEDROCK, ...FEATURED.map(id => ALL_GAMES.find(g => g.id === id)!).filter(Boolean)];
/** El resto del catálogo, por nombre. */
export const MORE_GAMES: GameInfo[] = ALL_GAMES.filter(g => !TOP_GAMES.includes(g)).sort((a, b) => a.name.localeCompare(b.name));

export const gameOf = (id: string | null | undefined): GameInfo | undefined => ALL_GAMES.find(g => g.id === (id || 'minecraft'));
/** Nombre para mostrar (nunca el id crudo: «minecraft-bedrock», «7dtd»…). */
export function gameName(id: string | null | undefined): string {
  const g = gameOf(id === 'minecraft-bedrock' ? 'bedrock' : id);
  if (g) return g.id === 'minecraft' ? 'Minecraft' : g.name;
  return String(id ?? '').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
export const isMinecraftJava = (id: string | null | undefined) => (id || 'minecraft') === 'minecraft';
/** Mismo juego (la Comunidad o proyectos viejos pueden decir «minecraft-bedrock»). */
export const sameGame = (a: string | null | undefined, b: string | null | undefined) =>
  (a === 'minecraft-bedrock' ? 'bedrock' : a || 'minecraft') === (b === 'minecraft-bedrock' ? 'bedrock' : b || 'minecraft');

/** Fuentes que el celular puede buscar para un juego. CurseForge va por el servidor (pide cuenta); Nexus y Thunderstore no. */
export function phoneSources(g: GameInfo): PhoneSource[] {
  if (g.id === 'minecraft') return ['modrinth', 'curseforge'];
  const out: PhoneSource[] = [];
  if (g.cfId != null) out.push('curseforge');
  if (g.thunderstore) out.push('thunderstore');
  if (g.nexus) out.push('nexus');
  return out;
}
