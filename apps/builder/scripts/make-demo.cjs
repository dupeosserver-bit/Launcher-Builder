// Arma build/edition.json para la «edición demo»: su propia carpeta de datos (%APPDATA%\LauncherBuilderDemo) y,
// si se indica, la nube PÚBLICA de Yahir (URL y llave pública de Supabase) para que la demo busque en CurseForge por
// la función curseforge-search (con sesión y límite por usuario). Nunca lleva la llave de CurseForge ni otra llave
// secreta: antes quedaba en texto plano en resources/edition.json del instalador. Sin nube, el amigo pone su llave.
// El archivo no va al repo (.gitignore) y se borra al terminar el instalador (dist:demo).
// Uso: node scripts/make-demo.cjs [Marca] [--nube]      (--nube: toma Supabase de Ajustes → Conexiones de este Builder)
//      node scripts/make-demo.cjs --clean
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const args = process.argv.slice(2);
const out = path.join(__dirname, '..', 'build', 'edition.json');
if (args[0] === '--clean') { fs.rmSync(out, { force: true }); console.log('edition.json borrado'); process.exit(0); }
const brand = (args.find(a => !a.startsWith('--')) || 'Mexicanland').trim();
const ed = { id: 'demo', brand, dataDir: 'LauncherBuilderDemo' };
if (args.includes('--nube')) {
  const cfgFile = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'LauncherBuilder', 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));   // solo se lee
  for (const k of ['supabaseUrl', 'supabaseAnonKey']) if (typeof cfg[k] === 'string' && cfg[k].trim()) ed[k] = cfg[k].trim();
  if (!ed.supabaseUrl || !ed.supabaseAnonKey) { console.error('Falta configurar Supabase en Ajustes → Conexiones del Builder.'); process.exit(1); }
}
fs.writeFileSync(out, JSON.stringify(ed, null, 2));
console.log(`edition.json (demo «${brand}») listo: CurseForge ${ed.supabaseUrl ? 'por la nube (curseforge-search)' : 'con la llave de cada amigo'}, carpeta LauncherBuilderDemo`);
