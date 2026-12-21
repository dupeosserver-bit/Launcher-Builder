// «Nuevo proyecto»: primero se elige el juego (Minecraft sigue con sus plantillas; los demás solo traen lo que necesitan).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { b } from '../api';
import { SOURCE_NAME } from '../../shared/games';
import type { GameRow } from './GameMods';

const initials = (n: string) => n.split(/[\s:]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export function GamePicker({ onPick, onCancel }: { onPick: (game: string) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [games, setGames] = useState<GameRow[] | null>(null); const [art, setArt] = useState<Record<string, string>>({});
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Las portadas después de la lista: así también salen las de los juegos detectados solos (GTA V, Megabonk…).
    b.exploreGames().then((r: any) => { setGames(r?.games ?? []); b.gameArt().then((a: any) => a && !a.error && setArt(a)); });
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { first.current?.focus(); }, [games]);
  const list = games ?? [];
  return <div className="tp-backdrop" onClick={onCancel}>
    <section className="tp-modal" role="dialog" aria-modal="true" aria-labelledby="gp-title" onClick={e => e.stopPropagation()}>
      <h2 id="gp-title">{t('juegos.pickTitle')}</h2><p className="muted">{t('juegos.pickHint')}</p>
      {games === null ? <p className="muted">{t('explore.checking')}</p> : <div className="gp-grid">
        {list.map((g, i) => {
          const usable = g.id === 'minecraft' || g.sources.length > 0;
          return <button key={g.id} ref={i === 0 ? first : undefined} className="gp-game" disabled={!usable} onClick={() => onPick(g.id)}>
            <i style={art[g.id] ? { backgroundImage: `url("${art[g.id]}")` } : undefined}>{art[g.id] ? '' : initials(g.name)}</i>
            <strong>{g.name}</strong>
            <small>{g.id === 'minecraft' ? t('juegos.mcLauncher') : g.sources.map(s => SOURCE_NAME[s]).join(' · ') || t('juegos.noSources')}</small>
            {g.installed && <span className="chip published"><i />{t('juegos.installedChip')}</span>}
          </button>;
        })}
      </div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button onClick={onCancel}>{t('common.cancel')}</button></div>
    </section>
  </div>;
}
