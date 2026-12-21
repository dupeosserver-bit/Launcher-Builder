// Compila la plantilla del instalador para compartir mods (share-template.exe) con el csc.exe que trae Windows.
// Uso: node apps/share-stub/build.cjs   →   apps/share-stub/dist/share-template.exe
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const win = process.env.WINDIR || 'C:\\Windows';
const csc = [path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), path.join(win, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')].find(f => fs.existsSync(f));
if (!csc) { console.error('No encontré csc.exe (.NET Framework 4).'); process.exit(1); }
const out = path.join(__dirname, 'dist', 'share-template.exe');
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', `/out:${out}`, `/win32manifest:${path.join(__dirname, 'app.manifest')}`,
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.IO.Compression.dll', '/r:System.Runtime.Serialization.dll',
  path.join(__dirname, 'ShareInstaller.cs')], { stdio: 'inherit' });
console.log('OK', out, fs.statSync(out).size, 'bytes');
