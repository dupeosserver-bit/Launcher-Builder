// Vista previa (solo mirar) de la pantalla que verá el jugador: fondo, logo, color y el diseño del menú del creador.
// Se usa en «Datos y marca» para ver en vivo cómo queda la marca mientras se cambia.
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutCanvas, WinButtons, makeBackground, seriesAttrs } from '@lp/ui';
import { normalizeLayout } from '@lp/core/src/layout/layout';
import { mediaUrlFor, useBlockRender, type Img } from './blocks';
import type { Draft } from '../../shared/draft';

export function PlayerPreview({ id, draft, img }: { id: string; draft: Draft; img: Img }) {
  const { t } = useTranslation();
  const ui = draft.launcherUi;
  const layout = normalizeLayout(ui.layout);
  // Se dibuja al tamaño real de la ventana del launcher (1100×680) y se reduce entera: así nada se encima.
  const box = useRef<HTMLDivElement>(null); const [scale, setScale] = useState(0.4);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1100)); ro.observe(el); return () => ro.disconnect();
  }, []);
  // Mismos elementos que en «Diseño del Menú», con «Steve» como jugador de muestra y sin acciones.
  const render = useBlockRender(id, draft, img);
  const bg = makeBackground(img.background, img.background, ui);
  return <figure className="player-preview" aria-label={t('brand.previewLabel')}>
    <div ref={box} className={`pv-frame pv-static ${seriesAttrs(ui.style, ui.accentColor).className}`} style={seriesAttrs(ui.style, ui.accentColor).style} aria-hidden>
      <div className="pv-real" style={{ transform: `scale(${scale})` }}>
        <LayoutCanvas layout={layout} editing={false} selected={null} onSelect={() => {}} onMove={() => {}} onPatch={() => {}} render={render} background={bg}
          mediaUrl={mediaUrlFor(id)} playerName="Steve" winControls={<WinButtons />} />
      </div>
    </div>
    <figcaption className="muted">{t('brand.previewHint')}</figcaption>
  </figure>;
}
