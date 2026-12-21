// Arma build/edition.json para la «edición para amigos»: las conexiones PÚBLICAS de este Builder (URL y llave pública de
// Supabase, Client ID de Microsoft), tomadas de %APPDATA%\LauncherBuilder\config.json. Nunca la llave de CurseForge
// (esa edición busca por el servidor). El archivo no va al repo (.gitignore).
// Uso: node scripts/make-edition.cjs [Marca]
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const brand = (process.argv[2] || 'Mexicanland').trim();
const cfg = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'LauncherBuilder', 'config.json'), 'utf8'));
const out = { id: 'amigos', brand };
for (const k of ['supabaseUrl', 'supabaseAnonKey', 'msClientId']) if (typeof cfg[k] === 'string' && cfg[k].trim()) out[k] = cfg[k].trim();
if (!out.supabaseUrl || !out.supabaseAnonKey) { console.error('Falta configurar Supabase en Ajustes → Conexiones del Builder.'); process.exit(1); }
fs.writeFileSync(path.join(__dirname, '..', 'build', 'edition.json'), JSON.stringify(out, null, 2));
console.log(`edition.json listo para «${brand}» (Supabase: sí, Microsoft: ${out.msClientId ? 'sí' : 'no'}, CurseForge: por el servidor)`);
