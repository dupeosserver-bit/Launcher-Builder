export class LogTail {
  private buf: string[] = []; private partial = '';
  push(chunk: string) {
    const parts = (this.partial + chunk).split(/\r?\n/); this.partial = parts.pop() ?? '';
    this.buf.push(...parts); if (this.buf.length > 50) this.buf = this.buf.slice(-50);
  }
  lines(): string[] { return (this.partial ? [...this.buf, this.partial] : this.buf).slice(-50); }
}

export const isEarlyCrash = (code: number | null, elapsedMs: number) => code !== 0 && elapsedMs < 60_000;
