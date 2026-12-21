// Genera los íconos de Android («LB») a partir de apps/builder/build/logo.svg, con el Electron del proyecto.
// Uso: npx electron apps/mobile/scripts/make-icons.cjs
//  - mipmap-*/ic_launcher.png y ic_launcher_round.png: ícono completo para Android < 8.
//  - mipmap-*/ic_launcher_foreground.png: solo las letras «LB» blancas (capa de arriba del ícono adaptable).
//  - El fondo del ícono adaptable es drawable/ic_launcher_background.xml (degradado morado → rojo).
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'); const path = require('node:path');
const svg = fs.readFileSync(path.join(__dirname, '..', '..', 'builder', 'build', 'logo.svg'), 'utf8');
const res = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const LB = svg.match(/<path[^>]*d="([^"]+)"/)[1];
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// Ícono completo (cuadrado redondeado o círculo) y capa delantera (108 dp con las letras dentro de la zona segura de 66 dp).
const full = round => svg.replace(/<rect[^>]*\/>/, round ? '<circle cx="128" cy="128" r="128" fill="url(#g)"/>' : '<rect width="256" height="256" rx="58" fill="url(#g)"/>');
const fore = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><g transform="translate(5.5 9.2) scale(0.35)"><path fill="#fff" d="${LB}"/></g></svg>`;

let win; const tmp = path.join(require('node:os').tmpdir(), 'lp-icono.html');
async function render(markup, size) {
  win ??= new BrowserWindow({ width: 432, height: 432, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  win.setContentSize(size, size);
  fs.writeFileSync(tmp, `<style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`);
  await win.loadFile(tmp); await new Promise(r => setTimeout(r, 200));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.resize({ width: size, height: size }).toPNG();
}

app.whenReady().then(async () => {
  for (const [d, k] of Object.entries(DENS)) {
    const dir = path.join(res, `mipmap-${d}`);
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), await render(full(false), 48 * k));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), await render(full(true), 48 * k));
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), await render(fore, 108 * k));
  }
  fs.rmSync(tmp, { force: true }); console.log('íconos listos'); app.quit();
}).catch(e => { console.error(e); app.exit(1);
});
