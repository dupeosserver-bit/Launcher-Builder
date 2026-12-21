// Miembros del Discord de la serie, a partir de la invitación que pone el creador (discord.gg/xxxx).
// Usa la API pública de invitaciones de Discord (sin cuenta ni llave): devuelve miembros y conectados aproximados.

/** «https://discord.gg/abc», «discord.com/invite/abc» o «abc» → «abc». null si no parece una invitación. */
export function parseDiscordInvite(input: string): string | null {
  const s = input.trim(); if (!s) return null;
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,32})\/?$/.exec(s) ?? /^([A-Za-z0-9-]{2,32})$/.exec(s);
  return m ? m[1] : null;
}

export type DiscordCount = { members: number; online: number; name?: string } | null;

export async function discordCount(code: string, fetchFn: typeof fetch = fetch): Promise<DiscordCount> {
  if (!parseDiscordInvite(code)) return null;
  try {
    const r = await fetchFn(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j: any = await r.json();
    return { members: Number(j.approximate_member_count ?? 0), online: Number(j.approximate_presence_count ?? 0), name: j.guild?.name };
  } catch { return null; }
}
