import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createLog, redact } from '../src/main/log';
import { diagnosticsText, javaRuntimes, type DiagInfo } from '../src/main/support';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lp-support-'));

describe('registro de la app', () => {
  it('redact quita correos, llaves, JWT y la carpeta del usuario', () => {
    const s = redact('C:\\Users\\yahir\\AppData x C:/Users/yahir/y a@b.com key=$2a$10$abcdefghijklmnopqrstuvwxyz0123 ' +
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc sb_publishable_AbCdEf1234567890XyZ123 normal-text-sin-numeros', 'C:\\Users\\yahir');
    expect(s).toBe('~\\AppData x ~/y [correo] [oculto] [oculto] [oculto] normal-text-sin-numeros');
  });
  it('escribe, rota al pasar el tamaño y lee las últimas líneas sin datos sensibles', () => {
    const dir = tmp(); const log = createLog(dir, 200);
    for (let i = 0; i < 10; i++) log.info(`línea ${i} de prueba con relleno para pasar el tamaño`);
    log.error('falló para yo@correo.mx');
    expect(fs.existsSync(path.join(dir, 'builder.1.log'))).toBe(true);
    const t = log.tail(3);
    expect(t).toHaveLength(3);
    expect(t.at(-1)).toMatch(/ERROR falló para \[correo\]$/);
    expect(fs.readFileSync(log.file, 'utf8')).not.toContain('@');
  });
});

describe('diagnóstico', () => {
  const d: DiagInfo = { version: '0.2.14', os: 'Windows 11 Pro 10.0.26300', arch: 'x64', lang: 'es', dataDir: path.join(os.homedir(), 'AppData', 'Roaming', 'LauncherBuilder'),
    isolated: false, java: ['java-runtime-delta'], games: ['Hogwarts Legacy'], minecraft: true,
    conn: { curseforge: true, nexus: false, microsoft: false, supabase: true }, log: ['2026-11-12 ERROR algo con ABCDEFGHIJ1234567890abcdef'] };
  it('dice lo útil y nunca la carpeta del usuario ni llaves', () => {
    const s = diagnosticsText(d);
    expect(s).toContain('Launcher Builder 0.2.14');
    expect(s).toContain('Juegos detectados: Hogwarts Legacy');
    expect(s).toContain('CurseForge sí · Nexus no');
    expect(s).toContain('~');
    expect(s).not.toContain(os.homedir());
    expect(s).toContain('[oculto]');
    expect(diagnosticsText({ ...d, lang: 'en' })).toContain('Detected games: Hogwarts Legacy');
  });
  it('javaRuntimes solo cuenta las que tienen javaw.exe', () => {
    const dir = tmp(); fs.mkdirSync(path.join(dir, 'java-runtime-gamma', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'java-runtime-gamma', 'bin', 'javaw.exe'), ''); fs.mkdirSync(path.join(dir, 'a-medias'));
    expect(javaRuntimes(dir)).toEqual(['java-runtime-gamma']);
    expect(javaRuntimes(path.join(dir, 'no-existe'))).toEqual([]);
  });
});
