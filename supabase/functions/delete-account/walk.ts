// Todos los archivos bajo una carpeta de Storage, también los de subcarpetas (list() solo da un nivel:
// las carpetas vienen con id null). Sin Deno: se prueba con vitest desde apps/builder/test.
type Entry = { name: string; id: string | null };
type Bucket = { list: (prefix: string, opts?: { limit?: number; offset?: number }) => Promise<{ data: Entry[] | null; error: unknown }> };

export async function listAllFiles(bucket: Bucket, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 10) return [];
  const out: string[] = []; const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const { data } = await bucket.list(prefix, { limit: PAGE, offset });
    const items = data ?? [];
    for (const f of items) {
      const full = `${prefix}/${f.name}`;
      if (f.id) out.push(full); else out.push(...await listAllFiles(bucket, full, depth + 1));
    }
    if (items.length < PAGE) break;
  }
  return out;
}
