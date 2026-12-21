export function parseOptions(text: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':'); if (i <= 0) continue;
    m.set(line.slice(0, i), line.slice(i + 1));
  }
  return m;
}

export function serializeOptions(m: Map<string, string>): string {
  return [...m].map(([k, v]) => `${k}:${v}`).join('\n') + '\n';
}
