import { exportLauncher, fillEmbeddedSha1 } from './exportLauncher';

const args = process.argv.slice(2);
const [template, packDir, out] = args.filter(a => !a.startsWith('--'));
if (!template || !packDir || !out) {
  console.error('Uso: lp-export <template.exe> <carpetaPack> <salida.exe> [--fill-sha1]'); process.exit(1);
}
(async () => {
  if (args.includes('--fill-sha1')) await fillEmbeddedSha1(packDir);
  const p = await exportLauncher(template, packDir, out);
  console.log(`Listo: ${out} (${p.name} v${p.packVersion})`);
})().catch(e => { console.error(e.message); process.exit(1); });
