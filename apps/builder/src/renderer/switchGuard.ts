// Cambiar de loader o de versión de Minecraft con mods dentro: antes de cambiar se avisa qué mods dejan de servir.
// «Cambiar y arreglar» cambia, pone la versión compatible de los que la tienen y quita el resto; «Cancelar» no cambia nada.
import { useTranslation } from 'react-i18next';
import { confirmDialog } from '@lp/ui';
import { b } from './api';
import type { Draft } from '../shared/draft';
import { loaderName } from './screens/Home';

export function useSwitchGuard(id: string, draft: Draft, set: (d: Draft) => void) {
  const { t } = useTranslation();
  return async (next: Draft) => {
    const changes = next.loader.type !== draft.loader.type || next.minecraft !== draft.minecraft;
    if (!changes || !draft.mods.length || next.loader.type === 'vanilla' || !next.minecraft) return set(next);
    const issues = await b.switchCheck(id, next.minecraft, next.loader.type);
    if (!Array.isArray(issues) || !issues.length) return set(next);
    const name = (f: string) => f.split('/').pop();
    const list = issues.map((i: any) => `• ${name(i.file)}: ${t(i.fix === 'update' ? 'flujo.switchUpdate' : 'flujo.switchRemove', { mc: next.minecraft })}`).join('\n');
    const ok = await confirmDialog(t('flujo.switchBroken', { count: issues.length, loader: loaderName(next.loader.type), mc: next.minecraft, list }),
      { ok: t('flujo.switchFix'), cancel: t('flujo.switchCancel') });
    if (!ok) return;   // no cambia nada: el pack no queda roto
    set(next);
    let d: any = next;
    for (const i of issues) {
      const r = await b.removeFile(id, 'mods', i.file); if (!r?.error) d = r;
      if (i.fix === 'update') { const a = await b.addRemote(id, 'mods', i.source, i.projectId); if (!a?.error && a?.draft) d = a.draft; }
    }
    set(d);
  };
}
