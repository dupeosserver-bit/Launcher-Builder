// Genera build/icon.png (256×256, icono del .exe y de la ventana) a partir de build/logo.svg.
// Uso: npm -w apps/builder run icon   (usa el Electron del proyecto, sin instalar nada más)
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'); const path = require('node:path');
const dir = path.join(__dirname, '..', 'build');
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(dir, 'logo.svg'), 'utf8');
  const w = new BrowserWindow({ width: 256, height: 256, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:256px;height:256px}</style>${svg}`));
  await new Promise(r => setTimeout(r, 300));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  fs.writeFileSync(path.join(dir, 'icon.png'), img.resize({ width: 256, height: 256 }).toPNG());
  console.log('icon.png listo'); app.quit();
});
