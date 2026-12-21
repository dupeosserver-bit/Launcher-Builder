/** fetch falso: responde con el JSON de la ruta cuyo fragmento (el más largo) aparece en la URL; si no, 404. */
export function fakeFetch(routes: Record<string, unknown>, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
  const f = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init }); const k = keys.find(x => String(url).includes(x));
    return k === undefined ? new Response('no', { status: 404 }) : new Response(JSON.stringify(routes[k]), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}
