// «Datos del proyecto» de otros juegos (ARK, 7 Days, Bedrock…): solo el nombre, el juego y la portada/icono del proyecto.
// Nada del launcher de Minecraft (vista previa, skin, icono del .exe, música ni saludo): ese .exe todavía es solo para Minecraft.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alertDialog, Help } from '@lp/ui';
import { b, type StepProps } from '../api';
import { slugify } from '../../shared/draft';
import { SOURCE_NAME } from '../../shared/games';
import type { GameRow } from '../components/GameMods';

type Img = 'logo' | 'background';
const EXE_NOTE = 'lp-noexe-seen';

export function GameBrand({ id, draft, set }: StepProps) {
  const { t } = useTranslation();
  const [img, setImg] = useState<Partial<Record<Img, string>>>({});
  const [g, setG] = useState<GameRow | null>(null); const [art, setArt] = useState<string | null>(null);
  useEffect(() => { b.branding(id).then(setImg); }, [id]);
  useEffect(() => {
    b.exploreGames(true).then((r: any) => setG(r?.games?.find((x: GameRow) => x.id === draft.game) ?? null));   // true: también juegos no instalados
    b.gameArt().then((r: any) => r && !r.error && setArt(r[draft.game ?? ''] ?? null));
  }, [draft.game]);
  const pick = async (w: Img) => {
    const r = await b.pickImage(id, w); if (!r) return; if (r.error) return alertDialog(r.error);
    setImg({ ...img, [w]: r.url }); set(r.draft);
  };
  const clear = async (w: Img) => { const d = await b.clearImage(id, w); if (d.error) return alertDialog(d.error); set(d); setImg({ ...img, [w]: undefined }); };
  const cover = img.background ?? art;
  // Se dice una vez (la primera vez que se abre un proyecto de otro juego); en Bedrock no aplica.
  const [exeNote] = useState(() => { try { const seen = localStorage.getItem(EXE_NOTE); localStorage.setItem(EXE_NOTE, '1'); return !seen; } catch { return true; } });
  return <div className="gb">
    <div className="gb-form">
      <label>{t('brand.name')}<input value={draft.name} onChange={e => set({ ...draft, name: e.target.value,
        // El identificador sigue al nombre (aquí no se muestra: solo sirve para la carpeta del proyecto).
        id: slugify(e.target.value) })} />
        <Help text={t('juegos.brand.nameHelp')} /></label>
      {(['logo', 'background'] as Img[]).map(w => <div key={w} className="gb-img">
        <b>{t(`juegos.brand.${w}`)}</b><Help text={t(`juegos.brand.${w}Help`)} />
        {img[w] && <img className="preview" src={img[w]} alt="" />}
        <div className="row"><button onClick={() => pick(w)}>{img[w] ? t('brand.change') : t('brand.pick')}</button>
          {img[w] && <button onClick={() => clear(w)}>{t('common.remove')}</button>}</div>
      </div>)}
    </div>
    {/* Cómo se verá en Inicio y Mis proyectos: portada (la tuya o la del juego), icono, nombre y juego. */}
    <aside className="card gb-card" aria-label={t('juegos.brand.preview')}>
      <div className="gb-cover" style={cover ? { backgroundImage: `url("${cover}")` } : undefined}>
        {img.logo && <img className="gb-logo" src={img.logo} alt="" />}</div>
      <div className="gb-inf">
        <h3>{draft.name || '—'}</h3>
        <small className="muted">{g ? `${g.name} · ${g.sources.map(s => SOURCE_NAME[s]).join(' · ')}` : draft.game}</small>
        <p className="muted">{t('juegos.brand.what', { game: g?.name ?? draft.game })}</p>
        {exeNote && draft.game !== 'bedrock' && <p className="muted">{t('juegos.noExeYet')}</p>}
      </div>
    </aside>
  </div>;
}
