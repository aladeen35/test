// ZIP reader over random-access reads (R2 range requests), so a 500 MB APK
// is never loaded into the Worker's memory: only the central directory, the
// manifest, the dex files we inspect and the signing block are fetched.
export class ZipReader {
  constructor(read, size) {
    this.read = read; // async (offset, length) => Uint8Array
    this.size = size;
  }
  async open() {
    const tailLen = Math.min(this.size, 65557);
    const tail = await this.read(this.size - tailLen, tailLen);
    let p = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) { p = i; break; }
    }
    if (p < 0) throw new Error("not a zip file (no end of central directory)");
    const dv = new DataView(tail.buffer, tail.byteOffset);
    let count = dv.getUint16(p + 10, true);
    let cdSize = dv.getUint32(p + 12, true);
    let cdOffset = dv.getUint32(p + 16, true);
    if (cdOffset === 0xffffffff || count === 0xffff) {
      // zip64 locator sits 20 bytes before the EOCD
      const l = p - 20;
      if (l < 0 || dv.getUint32(l, true) !== 0x07064b50) throw new Error("zip64 locator missing");
      const eocd64Off = Number(dv.getBigUint64(l + 8, true));
      const e = await this.read(eocd64Off, 56);
      const ev = new DataView(e.buffer, e.byteOffset);
      count = Number(ev.getBigUint64(32, true));
      cdSize = Number(ev.getBigUint64(40, true));
      cdOffset = Number(ev.getBigUint64(48, true));
    }
    if (cdSize > 64 * 1024 * 1024) throw new Error("central directory too large");
    this.cdOffset = cdOffset;
    const cd = await this.read(cdOffset, cdSize);
    const v = new DataView(cd.buffer, cd.byteOffset);
    const entries = [];
    let o = 0;
    const dec = new TextDecoder();
    for (let i = 0; i < count && o + 46 <= cd.length; i++) {
      if (v.getUint32(o, true) !== 0x02014b50) throw new Error("bad central directory entry");
      const flags = v.getUint16(o + 8, true);
      const method = v.getUint16(o + 10, true);
      let comp = v.getUint32(o + 20, true);
      let uncomp = v.getUint32(o + 24, true);
      const nameLen = v.getUint16(o + 28, true);
      const extraLen = v.getUint16(o + 30, true);
      const commentLen = v.getUint16(o + 32, true);
      let local = v.getUint32(o + 42, true);
      const name = dec.decode(cd.subarray(o + 46, o + 46 + nameLen));
      // zip64 extra field
      let e = o + 46 + nameLen;
      const eEnd = e + extraLen;
      while (e + 4 <= eEnd) {
        const hid = v.getUint16(e, true), hl = v.getUint16(e + 2, true);
        if (hid === 1) {
          let q = e + 4;
          if (uncomp === 0xffffffff) { uncomp = Number(v.getBigUint64(q, true)); q += 8; }
          if (comp === 0xffffffff) { comp = Number(v.getBigUint64(q, true)); q += 8; }
          if (local === 0xffffffff) { local = Number(v.getBigUint64(q, true)); }
        }
        e += 4 + hl;
      }
      entries.push({ name, method, comp, uncomp, local, encrypted: !!(flags & 1) });
      o += 46 + nameLen + extraLen + commentLen;
    }
    this.entries = entries;
    this.byName = new Map(entries.map((x) => [x.name, x]));
    return this;
  }
  async extract(entry, maxBytes = 64 * 1024 * 1024) {
    if (entry.uncomp > maxBytes) throw new Error(`${entry.name} too large to inspect`);
    if (entry.encrypted) throw new Error(`${entry.name} is encrypted`);
    const lh = await this.read(entry.local, 30);
    const lv = new DataView(lh.buffer, lh.byteOffset);
    if (lv.getUint32(0, true) !== 0x04034b50) throw new Error("bad local header");
    const start = entry.local + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
    const data = await this.read(start, entry.comp);
    if (entry.method === 0) return data;
    if (entry.method !== 8) throw new Error(`unsupported compression ${entry.method}`);
    return inflateRaw(data, entry.uncomp);
  }
}

export async function inflateRaw(data, expected) {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data]).stream().pipeThrough(ds);
  const out = new Uint8Array(expected || 0);
  let o = 0;
  const parts = [];
  for await (const chunk of stream) {
    if (expected && o + chunk.length <= out.length) out.set(chunk, o);
    else parts.push(chunk);
    o += chunk.length;
  }
  if (expected && o === expected && !parts.length) return out;
  const all = new Uint8Array(o);
  let p = 0;
  if (expected) { all.set(out.subarray(0, Math.min(o, expected)), 0); p = Math.min(o, expected); }
  for (const c of parts) { all.set(c, p); p += c.length; }
  return all;
}

export function bytesReader(bytes) {
  return async (offset, length) => bytes.subarray(offset, offset + length);
}
export function r2Reader(bucket, key) {
  return async (offset, length) => {
    if (length <= 0) return new Uint8Array(0);
    const obj = await bucket.get(key, { range: { offset, length } });
    if (!obj) throw new Error("file vanished from storage");
    return new Uint8Array(await obj.arrayBuffer());
  };
}
