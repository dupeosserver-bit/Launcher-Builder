// 0.2.28: RAM según la PC del jugador y argumentos de Java recomendados para cliente.
import { describe, it, expect } from 'vitest';
import { generateArguments } from '@xmcl/core';
import { pcRamCapMb, pcMemory, launchMemory } from '../../src/options/presets';
import { gameVariables, RECOMMENDED_JAVA_ARGS } from '../../src/launch/variables';
import { launchOptions, totalRamMb } from '../../src/launch/launchGame';
import { parsePack } from '../../src/pack/schema';

const GB = 1024;
const panas = { minMb: 2048, maxMb: 8192 };

describe('tope de RAM según la PC', () => {
  it.each([
    [4 * GB, 4096], [7800, 4096], [8 * GB, 4096], [8 * GB + 500, 4096],
    [12 * GB, 6144], [11900, 6144], [16 * GB, Number.MAX_SAFE_INTEGER], [32 * GB, Number.MAX_SAFE_INTEGER],
  ])('PC con %i MB → tope %i', (total, cap) => expect(pcRamCapMb(total)).toBe(cap));

  it('el máximo es el menor entre el creador y la PC; el mínimo nunca pasa del máximo', () => {
    expect(pcMemory(panas, 8 * GB)).toEqual({ minMb: 2048, maxMb: 4096 });
    expect(pcMemory(panas, 12 * GB)).toEqual({ minMb: 2048, maxMb: 6144 });
    expect(pcMemory(panas, 16 * GB)).toEqual(panas);
    expect(pcMemory({ minMb: 3072, maxMb: 4096 }, 32 * GB)).toEqual({ minMb: 3072, maxMb: 4096 });   // manda el creador
    expect(pcMemory({ minMb: 6144, maxMb: 8192 }, 8 * GB)).toEqual({ minMb: 4096, maxMb: 4096 });
  });

  it('al jugar: sin RAM propia se usa el tope de la PC', () => {
    expect(launchMemory(panas, { locked: false, totalMb: 8 * GB })).toEqual({ minMb: 2048, maxMb: 4096 });
    expect(launchMemory(panas, { locked: true, totalMb: 12 * GB })).toEqual({ minMb: 2048, maxMb: 6144 });
    expect(launchMemory(panas, { locked: false, totalMb: 32 * GB })).toEqual(panas);
    // La gama tampoco pasa del tope.
    expect(launchMemory(panas, { locked: false, totalMb: 8 * GB, tierMb: 8192 }).maxMb).toBe(4096);
  });

  it('se respeta la RAM que el jugador puso en Ajustes (si no está bloqueada)', () => {
    expect(launchMemory(panas, { locked: false, totalMb: 8 * GB, chosenMb: 5120 }).maxMb).toBe(5120);
    expect(launchMemory(panas, { locked: false, totalMb: 8 * GB, chosenMb: 3072 })).toEqual({ minMb: 2048, maxMb: 3072 });
    // Bloqueada por el creador: no cuenta lo del jugador.
    expect(launchMemory(panas, { locked: true, totalMb: 8 * GB, chosenMb: 6144 }).maxMb).toBe(4096);
  });

  it('LP_FAKE_RAM_MB simula la RAM de la PC', () => {
    process.env.LP_FAKE_RAM_MB = '8192';
    try { expect(totalRamMb()).toBe(8192); } finally { delete process.env.LP_FAKE_RAM_MB; }
    expect(totalRamMb()).toBeGreaterThan(0);
  });
});

describe('argumentos de Java para cliente', () => {
  const panasArgs = ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=200', '-XX:+AlwaysPreTouch', '-Dfile.encoding=UTF-8'];
  it('sin argumentos del creador van los recomendados', () => {
    expect(gameVariables({ javaArgs: [], env: {} }, undefined, 16 * GB).javaArgs).toEqual([...RECOMMENDED_JAVA_ARGS]);
    expect(RECOMMENDED_JAVA_ARGS).toContain('-XX:MaxGCPauseMillis=50');
    expect(RECOMMENDED_JAVA_ARGS).toHaveLength(19);
  });
  it('los del creador no se cambian solos', () => {
    expect(gameVariables({ javaArgs: panasArgs, env: {} }, undefined, 16 * GB).javaArgs).toEqual(panasArgs);
  });
  it('en PCs de 8 GB o menos se quita -XX:+AlwaysPreTouch (del creador, recomendados o del jugador)', () => {
    expect(gameVariables({ javaArgs: panasArgs, env: {} }, { javaArgs: ['-XX:+AlwaysPreTouch'] }, 8 * GB).javaArgs)
      .toEqual(['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=200', '-Dfile.encoding=UTF-8']);
    expect(gameVariables({ javaArgs: [], env: {} }, undefined, 7800).javaArgs).not.toContain('-XX:+AlwaysPreTouch');
    expect(gameVariables({ javaArgs: [], env: {} }, undefined, 12 * GB).javaArgs).toContain('-XX:+AlwaysPreTouch');
  });
  it('-Xmx/-Xms del creador se ignoran (no se saltan el tope por PC); los del jugador sí valen', () => {
    expect(gameVariables({ javaArgs: ['-Xmx8G', '-Xms4G', '-XX:+UseG1GC'], env: {} }, { javaArgs: ['-Xmx3G'] }, 16 * GB).javaArgs)
      .toEqual(['-XX:+UseG1GC', '-Xmx3G']);
    expect(gameVariables({ javaArgs: ['-Xmx8G'], env: {} }, undefined, 16 * GB).javaArgs).toEqual([...RECOMMENDED_JAVA_ARGS]);
  });
  it('lo del jugador va después', () => {
    const v = gameVariables({ javaArgs: [], env: { A: '1' } }, { javaArgs: ['-Dx=1'], env: { B: '2' } }, 16 * GB);
    expect(v.javaArgs.at(-1)).toBe('-Dx=1'); expect(v.env).toEqual({ A: '1', B: '2' });
  });
});

describe('comando de Java con RAM simulada', () => {
  const pack = parsePack({ schema: 1, id: 'los-panas', name: 'Los panas', packVersion: '1.8', minecraft: '1.20.1',
    loader: { type: 'vanilla' }, memory: panas, javaArgs: ['-XX:+UseG1GC', '-XX:+AlwaysPreTouch', '-XX:MaxGCPauseMillis=200'] });
  const version: any = { id: '1.20.1', minecraftVersion: '1.20.1', assets: 'x', mainClass: 'net.minecraft.client.main.Main', type: 'release',
    arguments: { jvm: [], game: [] }, libraries: [], logging: {} };
  const cmdFor = async (totalMb: number) => {
    const memory = launchMemory(pack.memory, { locked: false, totalMb });
    const o = launchOptions({ ...pack, memory }, { gameDir: 'C:/tmp/lp-game', javaPath: 'java', versionId: '1.20.1', totalMb,
      session: { name: 'Test', uuid: '00000000-0000-0000-0000-000000000000', accessToken: 'x', userType: 'offline' } });
    return generateArguments({ ...(o as any), version, gameIcon: 'x' });
  };
  it('8 GB → -Xmx4096M y sin AlwaysPreTouch', async () => {
    const cmd = await cmdFor(8 * GB);
    expect(cmd).toContain('-Xmx4096M'); expect(cmd).toContain('-Xms2048M'); expect(cmd).not.toContain('-XX:+AlwaysPreTouch');
    expect(cmd).toContain('-XX:MaxGCPauseMillis=200');
  });
  it('12 GB → -Xmx6144M; 32 GB → lo del creador (8192)', async () => {
    expect(await cmdFor(12 * GB)).toContain('-Xmx6144M');
    const big = await cmdFor(32 * GB);
    expect(big).toContain('-Xmx8192M'); expect(big).toContain('-XX:+AlwaysPreTouch');
  });
});
