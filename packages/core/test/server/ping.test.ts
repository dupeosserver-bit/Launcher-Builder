// 0.2.18: el bloque «Servidor» solo informa; los nombres salen de players.sample del ping.
import { describe, it, expect } from 'vitest';
import net from 'node:net';
import { pingServer, sampleNames } from '../../src/server/ping';

describe('quiénes están en el servidor (players.sample)', () => {
  it('toma solo nombres válidos, sin repetir; sin lista → null', () => {
    expect(sampleNames({ players: { online: 3, max: 50, sample: [{ name: 'Yahir_MX', id: 'a' }, { name: 'Steve', id: 'b' }, { name: 'Steve', id: 'b' }] } }))
      .toEqual(['Yahir_MX', 'Steve']);
    expect(sampleNames({ players: { online: 4, max: 50 } })).toBeNull();
    // Servidores que esconden la lista: «Anonymous Player» o líneas de colores → no se sabe quiénes.
    expect(sampleNames({ players: { online: 4, sample: [{ name: 'Anonymous Player' }, { name: '§6¡Bienvenido!' }] } })).toBeNull();
    expect(sampleNames({ players: { online: 1, sample: [{ name: '§aAlex' }] } })).toEqual(['Alex']);
    expect(sampleNames({ players: { online: 0, sample: [] } })).toEqual([]);
  });

  it('pingServer devuelve los nombres del servidor', async () => {
    // Servidor falso que contesta un Server List Ping con 2 jugadores.
    const json = JSON.stringify({ version: { name: '1.20.1' }, players: { online: 2, max: 20, sample: [{ name: 'Ana', id: '1' }, { name: 'Beto', id: '2' }] }, description: 'Hola' });
    const vi = (n: number) => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
    const body = Buffer.concat([vi(0), vi(Buffer.byteLength(json)), Buffer.from(json)]);
    const srv = net.createServer(s => s.once('data', () => s.end(Buffer.concat([vi(body.length), body]))));
    await new Promise<void>(r => srv.listen(0, '127.0.0.1', () => r()));
    const r = await pingServer(`127.0.0.1:${(srv.address() as net.AddressInfo).port}`);
    srv.close();
    expect(r).toMatchObject({ online: true, players: 2, max: 20, names: ['Ana', 'Beto'] });
  });
});
