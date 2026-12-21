import type { Draft } from '../shared/draft';

export const b: any = (window as any).b;
/** Estado de guardado del asistente (el mismo en la columna de pasos y en Exportar). */
export type SaveState = { dirty: boolean; saving: boolean; error: string | null; now: () => Promise<boolean> };
export type StepProps = { id: string; draft: Draft; set: (d: Draft) => void;
  /** Saltar a otro paso (p. ej. «Ir al paso 7» desde los avisos de Exportar). */
  goTo?: (step: import('../shared/wizard').StepId) => void;
  save?: SaveState };
