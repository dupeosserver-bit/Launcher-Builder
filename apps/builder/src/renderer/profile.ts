// Perfil visible (nombre + foto) compartido entre Ajustes → Cuenta y la tarjeta del menú lateral.
// Ajustes avisa cada vez que el perfil cambia (foto, nombre, entrar o salir) y el menú se actualiza sin reiniciar.
export type MiniProfile = { name: string; avatar: string | null } | null;

const EV = 'lp:profile';

export function announceProfile(p: MiniProfile): void {
  window.dispatchEvent(new CustomEvent(EV, { detail: p }));
}

export function onProfile(fn: (p: MiniProfile) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<MiniProfile>).detail);
  window.addEventListener(EV, h);
  return () => window.removeEventListener(EV, h);
}
