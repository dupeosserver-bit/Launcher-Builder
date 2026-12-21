// ICO con imágenes PNG embebidas (Windows Vista+): ICONDIR + ICONDIRENTRY[] + datos.
export function pngsToIco(images: { size: number; png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let off = head.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i; const s = size >= 256 ? 0 : size;
    head[e] = s; head[e + 1] = s; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(off, e + 12); off += png.length;
  });
  return Buffer.concat([head, ...images.map(i => i.png)]);
}
