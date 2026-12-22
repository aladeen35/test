// Minimal DER walker: enough to pull the signer certificate out of a v1
// PKCS#7 signature and read a certificate's subject and validity.
export function tlv(buf, o) {
  const tag = buf[o];
  let len = buf[o + 1];
  let h = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[o + 2 + i];
    h = 2 + n;
  }
  return { tag, start: o, hdr: h, len, end: o + h + len, body: o + h };
}
export function children(buf, t) {
  const out = [];
  let o = t.body;
  while (o < t.end) {
    const c = tlv(buf, o);
    out.push(c);
    o = c.end;
  }
  return out;
}
const OIDS = { "55 04 03": "CN", "55 04 0a": "O", "55 04 0b": "OU", "55 04 06": "C", "55 04 07": "L" };

// PKCS#7 SignedData -> first certificate's DER bytes
export function pkcs7FirstCert(buf) {
  const ci = tlv(buf, 0);
  const [, explicit] = children(buf, ci);
  const sd = tlv(buf, explicit.body);
  const parts = children(buf, sd);
  const certs = parts.find((p) => p.tag === 0xa0);
  if (!certs) return null;
  const first = tlv(buf, certs.body);
  return buf.slice(first.start, first.end);
}

export function certInfo(der) {
  try {
    const cert = tlv(der, 0);
    const [tbs] = children(der, cert);
    let f = children(der, tbs);
    if (f[0].tag === 0xa0) f = f.slice(1);
    const [, , issuer, validity, subject] = f;
    const name = (t) => {
      const r = {};
      for (const set of children(der, t)) {
        for (const atv of children(der, set)) {
          const [oid, val] = children(der, atv);
          const k = OIDS[[...der.subarray(oid.body, oid.end)].map((b) => b.toString(16).padStart(2, "0")).join(" ")];
          if (k) r[k] = new TextDecoder().decode(der.subarray(val.body, val.end));
        }
      }
      return r;
    };
    const time = (t) => {
      const s = new TextDecoder().decode(der.subarray(t.body, t.end));
      const full = t.tag === 0x17 ? (Number(s.slice(0, 2)) < 50 ? "20" : "19") + s : s;
      return `${full.slice(0, 4)}-${full.slice(4, 6)}-${full.slice(6, 8)}`;
    };
    const [nb, na] = children(der, validity);
    return { subject: name(subject), issuer: name(issuer), notBefore: time(nb), notAfter: time(na), selfSigned: JSON.stringify(name(subject)) === JSON.stringify(name(issuer)) };
  } catch {
    return {};
  }
}
