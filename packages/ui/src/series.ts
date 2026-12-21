// Atributos del estilo de la serie para un contenedor (.lp-series + variables CSS). Ver series.css.
import type { CSSProperties } from 'react';
import { styleClasses, styleVars } from '@lp/core/src/pack/style';

export function seriesAttrs(style: unknown, accent?: string): { className: string; style: CSSProperties } {
  return { className: styleClasses(style), style: { ...styleVars(style), ...(accent ? { '--accent': accent } : {}) } as CSSProperties };
}
