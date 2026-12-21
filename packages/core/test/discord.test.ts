import { describe, it, expect } from 'vitest';
import { parseDiscordInvite, discordCount } from '../src/server/discord';

describe('Invitación de Discord', () => {
  it('saca el código de los enlaces comunes', () => {
    expect(parseDiscordInvite('https://discord.gg/Mexicanland')).toBe('Mexicanland');
    expect(parseDiscordInvite('discord.com/invite/abc-123/')).toBe('abc-123');
    expect(parseDiscordInvite('abc123')).toBe('abc123');
    expect(parseDiscordInvite('https://ejemplo.com/abc')).toBeNull();
    expect(parseDiscordInvite('')).toBeNull();
  });
  it('lee miembros y conectados', async () => {
    const fake = (async () => new Response(JSON.stringify({ approximate_member_count: 30057, approximate_presence_count: 812, guild: { name: 'Serie' } }))) as any;
    expect(await discordCount('abc123', fake)).toEqual({ members: 30057, online: 812, name: 'Serie' });
  });
  it('null si Discord falla', async () => {
    expect(await discordCount('abc123', (async () => new Response('', { status: 404 })) as any)).toBeNull();
    expect(await discordCount('abc123', (async () => { throw new Error('sin red'); }) as any)).toBeNull();
  });
});
