// «Elegir carpeta del juego» solo vale para juegos que instalan en su carpeta y sin anticheat (como canPickDir de la vista).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const handlers: Record<string, (...a: unknown[]) => Promise<unknown>> = {};
const showOpenDialog = vi.fn(async () => ({ canceled: false, filePaths: [os.tmpdir()] }));
vi.mock('electron', () => ({
  app: { getVersion: () => '0.0.0', getPath: () => os.tmpdir() },
  dialog: { showOpenDialog: (...a: unknown[]) => (showOpenDialog as (...x: unknown[]) => unknown)(...a) },
  ipcMain: { handle: (name: string, fn: (...a: unknown[]) => Promise<unknown>) => { handlers[name] = fn; } },
  shell: { openExternal: async () => {} },
}));

const { registerGameIpc } = await import('../src/main/gamesIpc');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-gpd-'));
let game = 'terraria';
const store = { load: () => ({ draft: { game } }), savedData: () => ({ draft: { game } }), list: () => [] };
registerGameIpc({ root, win: () => ({ webContents: { send() {} } }) as never, store: () => store as never, cfKey: async () => '' });

describe('gamePickDir', () => {
  beforeEach(() => { showOpenDialog.mockClear(); });
  it('juego que instala en Documentos: error sin abrir el diálogo', async () => {
    game = 'terraria';
    const r = await handlers.gamePickDir({}, 'p1') as { error?: string };
    expect(r.error).toBeTruthy(); expect(showOpenDialog).not.toHaveBeenCalled();
  });
  it('juego con anticheat: error sin abrir el diálogo', async () => {
    game = 'rust';
    const r = await handlers.gamePickDir({}, 'p1') as { error?: string };
    expect(r.error).toBeTruthy(); expect(showOpenDialog).not.toHaveBeenCalled();
  });
});
