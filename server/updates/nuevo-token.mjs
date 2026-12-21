// Da un token propio a un pack (se corre EN EL VPS, junto a server.mjs):
//   sudo -u updates node /opt/launcher-updates/nuevo-token.mjs <packId>          → crea o cambia el token de ese pack
//   sudo -u updates node /opt/launcher-updates/nuevo-token.mjs --quitar <packId> → el pack vuelve a usar UPDATES_TOKEN
//   sudo -u updates node /opt/launcher-updates/nuevo-token.mjs --lista           → qué packs tienen token propio
// tokens.json guarda solo la huella (sha256) del token; el token sale UNA vez en pantalla: pégalo en el Builder de quien
// publica ese pack (Ajustes → Conexiones → Mi servidor). El servidor lee el cambio solo, sin reiniciar.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { hashToken, PACK_RE } from './server.mjs';

const file = process.env.TOKENS_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'tokens.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
// Se escribe en el mismo archivo (la carpeta es de root; el archivo, del usuario updates). Si el servidor lo lee a
// medias, se queda con la lista anterior y la toma en la siguiente petición.
const write = j => fs.writeFileSync(file, JSON.stringify(j, null, 2) + '\n', { mode: 0o600 });
const [a, b] = process.argv.slice(2);

if (a === '--lista') { console.log(Object.keys(read()).join('\n') || '(ningún pack con token propio)'); process.exit(0); }
if (a === '--quitar') {
  if (!PACK_RE.test(b ?? '')) { console.error('Uso: nuevo-token.mjs --quitar <packId>'); process.exit(1); }
  const j = read(); delete j[b]; write(j); console.log(`${b} vuelve a usar UPDATES_TOKEN.`); process.exit(0);
}
if (!PACK_RE.test(a ?? '')) { console.error('Uso: nuevo-token.mjs <packId>   (minúsculas, números y «-»)'); process.exit(1); }
const token = crypto.randomBytes(32).toString('hex');
const j = read(); j[a] = hashToken(token); write(j);
console.log(`Token nuevo para «${a}» (cópialo ahora; no se vuelve a mostrar):\n${token}`);
