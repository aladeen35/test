// Android binary XML (AndroidManifest.xml inside an APK) to a small tree.
const ATTR_RES = {
  0x01010003: "name", 0x0101021b: "versionCode", 0x0101021c: "versionName", 0x0101020c: "minSdkVersion",
  0x01010270: "targetSdkVersion", 0x01010010: "exported", 0x0101000f: "debuggable", 0x01010280: "allowBackup",
  0x010104ec: "usesCleartextTraffic", 0x01010006: "permission", 0x01010001: "label", 0x01010002: "icon",
  0x010100d0: "id", 0x01010009: "protectionLevel", 0x01010024: "value",
};

export function parseAxml(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint16(0, true) !== 0x0003) throw new Error("not binary XML");
  let strings = [];
  let resMap = [];
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  let o = dv.getUint16(2, true);
  const end = Math.min(dv.getUint32(4, true), buf.length);
  while (o + 8 <= end) {
    const type = dv.getUint16(o, true);
    const size = dv.getUint32(o + 4, true);
    if (size < 8 || o + size > end) break;
    if (type === 0x0001) strings = stringPool(buf, dv, o);
    else if (type === 0x0180) {
      resMap = [];
      for (let i = o + 8; i < o + size; i += 4) resMap.push(dv.getUint32(i, true));
    } else if (type === 0x0102) {
      const nameIdx = dv.getUint32(o + 20, true);
      const attrStart = dv.getUint16(o + 24, true);
      const attrSize = dv.getUint16(o + 26, true) || 20;
      const attrCount = dv.getUint16(o + 28, true);
      const el = { tag: strings[nameIdx] || "?", attrs: {}, children: [] };
      for (let i = 0; i < attrCount; i++) {
        const a = o + 16 + attrStart + i * attrSize;
        const an = dv.getUint32(a + 4, true);
        const raw = dv.getUint32(a + 8, true);
        const dt = dv.getUint8(a + 15);
        const data = dv.getUint32(a + 16, true);
        let name = strings[an];
        const rid = resMap[an];
        if (rid && ATTR_RES[rid]) name = ATTR_RES[rid];
        if (!name) name = rid ? `0x${rid.toString(16)}` : `attr${i}`;
        let val;
        if (raw !== 0xffffffff && strings[raw] !== undefined) val = strings[raw];
        else if (dt === 0x03) val = strings[data];
        else if (dt === 0x10) val = data | 0;
        else if (dt === 0x11) val = "0x" + data.toString(16);
        else if (dt === 0x12) val = data !== 0;
        else if (dt === 0x01) val = "@0x" + data.toString(16);
        else val = data;
        el.attrs[name] = val;
      }
      stack[stack.length - 1].children.push(el);
      stack.push(el);
    } else if (type === 0x0103) {
      if (stack.length > 1) stack.pop();
    }
    o += size;
  }
  return root.children[0] || root;
}

function stringPool(buf, dv, o) {
  const count = dv.getUint32(o + 8, true);
  const flags = dv.getUint32(o + 16, true);
  const stringsStart = dv.getUint32(o + 20, true);
  const utf8 = (flags & 0x100) !== 0;
  const out = new Array(count);
  const dec8 = new TextDecoder("utf-8");
  const dec16 = new TextDecoder("utf-16le");
  for (let i = 0; i < count; i++) {
    let p = o + stringsStart + dv.getUint32(o + 28 + i * 4, true);
    try {
      if (utf8) {
        let n = buf[p++];
        if (n & 0x80) p++;
        let bl = buf[p++];
        if (bl & 0x80) bl = ((bl & 0x7f) << 8) | buf[p++];
        out[i] = dec8.decode(buf.subarray(p, p + bl));
      } else {
        let n = dv.getUint16(p, true);
        p += 2;
        if (n & 0x8000) {
          n = ((n & 0x7fff) << 16) | dv.getUint16(p, true);
          p += 2;
        }
        out[i] = dec16.decode(buf.subarray(p, p + n * 2));
      }
    } catch {
      out[i] = "";
    }
  }
  return out;
}

export function findAll(node, tag, out = []) {
  if (node.tag === tag) out.push(node);
  for (const c of node.children || []) findAll(c, tag, out);
  return out;
}
