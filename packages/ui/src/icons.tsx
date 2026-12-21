// Iconos simples (trazos propios, sin logos oficiales) para los botones personalizados del menú.
import type { IconId } from '@lp/core/src/layout/layout';

const P: Record<IconId, JSX.Element> = {
  discord: <><path d="M6 7c4-2 8-2 12 0l2 10c-2 2-4 2.5-5 2.5l-1-2c-2 .5-4 .5-6 0l-1 2C6 19.5 4 19 2 17z" /><circle cx="9" cy="13" r="1.3" fill="currentColor" /><circle cx="15" cy="13" r="1.3" fill="currentColor" /></>,
  youtube: <><rect x="2" y="5" width="20" height="14" rx="4" /><path d="M10 9l5 3-5 3z" fill="currentColor" /></>,
  twitch: <><path d="M4 3h16v11l-4 4h-4l-3 3v-3H4z" /><path d="M11 7v4M15 7v4" /></>,
  x: <path d="M4 4l16 16M20 4L4 20" />,
  tiktok: <><path d="M14 3v11a4 4 0 1 1-4-4" /><path d="M14 3c1 3 3 4 6 4" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" /></>,
  soundcloud: <><path d="M3 15v2M6 12v5M9 10v7M12 8v9" /><path d="M14 8.5a5 5 0 0 1 5.5 4.6A2.5 2.5 0 0 1 19 18h-5z" /></>,
  web: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>,
  folder: <path d="M3 6h6l2 2h10v11H3z" />,
  link: <><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1" /><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" /></>,
};

export function Icon({ id, size = 18 }: { id: IconId; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{P[id]}</svg>;
}
